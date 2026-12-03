(function(){
    const form = /** @type {HTMLFormElement} */ (document.getElementById('edit-form'));
    const errorBox = document.getElementById('error');

    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="title"]'));
    const bodyInput = /** @type {HTMLTextAreaElement} */ (form.querySelector('textarea[name="body"]'));
    const categorySelect = /** @type {HTMLSelectElement} */ (document.getElementById('category-select'));
    const statusSelect = /** @type {HTMLSelectElement} */ (document.getElementById('status-select'));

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

    async function loadCategories(selectedId) {
        const res = await fetch('/api/categories');
        const categories = await res.json();

        for (const category of categories) {
            const option = document.createElement('option');
            option.value = String(category.id);
            option.textContent = category.name;
            categorySelect.appendChild(option);
        }

        categorySelect.value = selectedId ? String(selectedId) : '';
    }

    async function init() {
        const res = await fetch('/api/posts/' + id);
        if (!res.ok) throw new Error('文章不存在');

        const post = await res.json();
        titleInput.value = post.title;      // 预填
        bodyInput.value = post.body;
        tagInput.setTags(post.tags || []);
        statusSelect.value = post.status || 'published';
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