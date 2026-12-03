(function(){
    const form = /** @type {HTMLFormElement} */ (document.getElementById('edit-form'));
    const errorBox = document.getElementById('error');

    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="title"]'));
    const bodyInput = /** @type {HTMLTextAreaElement} */ (form.querySelector('textarea[name="body"]'));
    const categorySelect = /** @type {HTMLSelectElement} */ (document.getElementById('category-select'));

    // 标签输入控件（tag-input.js 提供的全局函数）
    const createTagInput = /** @type {any} */ (window).createTagInput;
    const tagInput = createTagInput(document.getElementById('tag-field'), [], []);

    async function loadTagCandidates() {
        try {
            const res = await fetch('/api/tags');
            const tags = await res.json();
            tagInput.setCandidates(tags.map((tag) => tag.name));
        } catch (err) {
            // 候选加载失败不影响手动输入
        }
    }

    loadTagCandidates();

    const id = location.pathname.split('/')[2];

    // 记住当前选中项：点"编辑分类"跳走后能还原
    let lastCategoryId = '';

    async function loadCategories(selectedId) {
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

        categorySelect.value = selectedId ? String(selectedId) : '';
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

    async function init() {
        // ?preview=1：有草稿就编辑草稿，否则就是线上内容
        const res = await fetch('/api/posts/' + id + '?preview=1');
        if (!res.ok) throw new Error('文章不存在');

        const post = await res.json();
        titleInput.value = post.title;      // 预填
        bodyInput.value = post.body;
        tagInput.setTags(post.tags || []);
        document.title = '编辑：' + post.title;

        await loadCategories(post.category_id);
    }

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
            const res = await fetch('/api/posts/' + id, { method: 'POST', body });
            const result = await res.json();

            if (!res.ok) {
                errorBox.textContent = result.error || '保存失败';
                errorBox.hidden = false;
                return;
            }

            location.href = '/p/' + id;
        } catch (err) {
            errorBox.textContent = '网络错误：' + err.message;
            errorBox.hidden = false;
        }
    });

     init().catch((err) => {
        errorBox.textContent = '加载失败：' + err.message;
        errorBox.hidden = false;
    });
})()