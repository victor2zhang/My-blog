(function () {
    const form = /** @type {HTMLFormElement} */ (document.getElementById('post-form'));
    const errorBox = document.getElementById('error');
    const categorySelect = /** @type {HTMLSelectElement} */ (document.getElementById('category-select'));
    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="title"]'));
    const bodyInput = /** @type {HTMLTextAreaElement} */ (document.getElementById('body-input'));

    // 标签输入控件（tag-input.js 提供的全局函数）
    const createTagInput = /** @type {any} */ (window).createTagInput;
    const tagInput = createTagInput(document.getElementById('tag-field'), [], []);

    // 本地草稿：跳去管理标签/分类再回来，内容不会丢
    const createEditorDraft = /** @type {any} */ (window).createEditorDraft;
    const draft = createEditorDraft(
        'new',
        () => ({
            title: titleInput.value,
            body: bodyInput.value,
            category: categorySelect.value,
            tags: tagInput.getTags(),
        }),
        (data) => {
            titleInput.value = data.title || '';
            bodyInput.value = data.body || '';
            if (data.category) categorySelect.value = String(data.category);
            tagInput.setTags(data.tags || []);
        },
        form
    );

    async function loadTagCandidates() {
        try {
            const res = await fetch('/api/tags');
            const tags = await res.json();
            tagInput.setCandidates(tags.map((tag) => tag.name));   // 已有标签作为候选
        } catch (err) {
            // 候选加载失败不影响手动输入
        }
    }

    loadTagCandidates();

    // 记住当前选中项：点"编辑分类"跳走后能还原
    let lastCategoryId = '';

    // 用 DOM 接口插入选项，textContent 自动转义，不用手写 escapeHtml
    async function loadCategories() {
        const res = await fetch('/api/categories');
        const categories = await res.json();

        for (const category of categories) {
            const option = document.createElement('option');
            option.value = String(category.id);
            option.textContent = category.name;
            categorySelect.appendChild(option);
        }

        // 下拉最后一项：直接去管理分类
        const manage = document.createElement('option');
        manage.value = '__manage__';
        manage.textContent = '＋ 编辑分类…';
        categorySelect.appendChild(manage);

        lastCategoryId = categorySelect.value;
    }

    categorySelect.addEventListener('change', () => {
        if (categorySelect.value === '__manage__') {
            window.open('/admin/categories?from=' + encodeURIComponent(location.pathname), '_blank', 'noopener');
            categorySelect.value = lastCategoryId;
            return;
        }

        lastCategoryId = categorySelect.value;
    });

    loadCategories()
        .catch(() => {
            // 分类加载失败不影响发文章，文章会存成"未分类"
        })
        .then(() => {
            // 分类选项就绪后再恢复草稿，否则选中值会被清掉
            draft.restoreIfAny();
            draft.watch([titleInput, bodyInput, categorySelect, form]);
        });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = new FormData(form);
        const body = new URLSearchParams();
        for (const [key, value] of data) {
            body.append(key, String(value));
        }

        // 点的是"保存草稿"还是"保存并发布"
        const submitter = /** @type {HTMLButtonElement|undefined} */ (event.submitter);
        body.append('action', submitter && submitter.value === 'draft' ? 'draft' : 'publish');

        try {
            const res = await fetch('/api/posts', { method: 'POST', body });
            const result = await res.json();

            if (!res.ok) {
                errorBox.textContent = result.error || '发布失败';
                errorBox.hidden = false;
                return;
            }

            // 已经存进数据库了，本地草稿可以清掉
            draft.clear();

            // 发布成功，跳到新文章的详情页
            location.href = '/p/' + result.id;
        } catch (err) {
            errorBox.textContent = '网络错误：' + err.message;
            errorBox.hidden = false;
        }
    });
})();
