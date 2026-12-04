(function () {
    const form = /** @type {HTMLFormElement} */ (document.getElementById('post-form'));
    const errorBox = document.getElementById('error');
    const categorySelect = /** @type {HTMLSelectElement} */ (document.getElementById('category-select'));
    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="title"]'));
    const bodyInput = /** @type {HTMLTextAreaElement} */ (document.getElementById('body-input'));
    const summaryInput = /** @type {HTMLTextAreaElement} */ (document.getElementById('summary-input'));

    const coverInput = /** @type {HTMLInputElement} */ (document.getElementById('cover-input'));
    const coverPreview = /** @type {HTMLElement} */ (document.getElementById('cover-preview'));
    const coverImage = /** @type {HTMLImageElement} */ (document.getElementById('cover-image'));
    const coverPick = document.getElementById('cover-pick');
    const coverClear = document.getElementById('cover-clear');

    // 标签输入控件（tag-input.js 提供的全局函数）
    const createTagInput = /** @type {any} */ (window).createTagInput;
    const tagInput = createTagInput(document.getElementById('tag-field'), [], []);

    /* ------------------------------ 封面 ------------------------------ */

    function renderCover(url) {
        coverInput.value = url || '';

        if (url) {
            coverImage.src = url;
            coverPreview.hidden = false;
            coverPick.textContent = '更换封面…';
        } else {
            coverImage.removeAttribute('src');
            coverPreview.hidden = true;
            coverPick.textContent = '选择封面…';
        }
    }

    coverPick.addEventListener('click', () => {
        /** @type {any} */ (window).openMediaPicker((item) => {
            const original = item.url || '/uploads/' + item.filename;
            /** @type {any} */ (window).openCoverCropper(original, (finalUrl) => {
                renderCover(finalUrl);
            });
        });
    });

    coverClear.addEventListener('click', () => renderCover(''));

    /* ---------------------------- 本地草稿 ---------------------------- */

    const createEditorDraft = /** @type {any} */ (window).createEditorDraft;
    const draft = createEditorDraft(
        'new',
        () => ({
            title: titleInput.value,
            body: bodyInput.value,
            category: categorySelect.value,
            tags: tagInput.getTags(),
            cover: coverInput.value,
            summary: summaryInput.value,
        }),
        (data) => {
            titleInput.value = data.title || '';
            bodyInput.value = data.body || '';
            summaryInput.value = data.summary || '';
            renderCover(data.cover || '');
            if (data.category) categorySelect.value = String(data.category);
            tagInput.setTags(data.tags || []);
        },
        form
    );

    /* ---------------------------- 分类与标签候选 ---------------------------- */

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

    let lastCategoryId = '';

    async function loadCategories() {
        const res = await fetch('/api/categories');
        const categories = await res.json();

        for (const category of categories) {
            const option = document.createElement('option');
            option.value = String(category.id);
            option.textContent = category.name;
            categorySelect.appendChild(option);
        }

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
            // 分类加载失败不影响发文章
        })
        .then(() => {
            draft.restoreIfAny();
            draft.watch([titleInput, bodyInput, summaryInput, categorySelect, form]);
        });

    /* ------------------------------ 提交 ------------------------------ */

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = new FormData(form);
        const body = new URLSearchParams();
        for (const [key, value] of data) {
            body.append(key, String(value));
        }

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

            draft.clear();
            location.href = '/p/' + result.id;
        } catch (err) {
            errorBox.textContent = '网络错误：' + err.message;
            errorBox.hidden = false;
        }
    });
})();
