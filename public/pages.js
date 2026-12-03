(function () {
    const tbody = document.getElementById('page-rows');
    const errorBox = document.getElementById('error');
    const form = /** @type {HTMLFormElement} */ (document.getElementById('page-form'));
    const formTitle = document.getElementById('form-title');
    const newButton = document.getElementById('new-page');
    const cancelButton = document.getElementById('cancel-edit');

    const slugInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="slug"]'));
    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="title"]'));
    const bodyInput = /** @type {HTMLTextAreaElement} */ (form.querySelector('textarea[name="body"]'));

    // null = 新建；有值 = 正在编辑那一条
    let editingId = null;

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[ch]));
    }

    function showError(message) {
        errorBox.textContent = message;
        errorBox.hidden = false;
    }

    function statusBadge(page) {
        if (page.status === 'draft') return '<span class="badge draft">草稿 · 未发布</span>';
        if (page.has_draft) return '<span class="badge pending">已发布 · 有改动</span>';
        return '<span class="badge published">已发布</span>';
    }

    /* ------------------------------ 列表 ------------------------------ */

    function renderRow(page) {
        const href = '/' + encodeURIComponent(page.slug);
        const previewLink = page.has_draft
            ? `<a href="${href}?preview=1" target="_blank">预览草稿</a>`
            : '';

        return `
            <tr data-id="${page.id}">
                <td>${statusBadge(page)}</td>
                <td><a href="${href}" target="_blank">/${escapeHtml(page.slug)}</a></td>
                <td>${escapeHtml(page.title)}</td>
                <td class="actions">
                    <button type="button" class="edit">编辑</button>
                    ${previewLink}
                    <button type="button" class="link-danger delete">删除</button>
                </td>
            </tr>
        `;
    }

    async function load() {
        const res = await fetch('/api/pages?status=all');
        if (!res.ok) throw new Error('加载失败');

        const pages = await res.json();

        if (!pages.length) {
            tbody.innerHTML = '<tr><td colspan="4" class="empty">还没有页面</td></tr>';
            return;
        }

        tbody.innerHTML = pages.map(renderRow).join('');

        tbody.querySelectorAll('tr[data-id]').forEach((element) => {
            const row = /** @type {HTMLTableRowElement} */ (element);
            const page = pages.find((p) => String(p.id) === row.dataset.id);
            if (!page) return;

            /** @type {HTMLButtonElement} */ (row.querySelector('.edit'))
                .addEventListener('click', () => openForm(page));

            /** @type {HTMLButtonElement} */ (row.querySelector('.delete'))
                .addEventListener('click', () => removePage(page));
        });
    }

    /* ------------------------------ 编辑表单 ------------------------------ */

    /** @param {any} page 传 null 表示新建 */
    async function openForm(page) {
        editingId = page ? page.id : null;
        formTitle.textContent = page ? '编辑页面' : '新建页面';

        let content = { slug: '', title: '', body: '' };

        if (page) {
            // 用预览接口拿"当前可编辑的内容"（有草稿就是草稿）
            const res = await fetch('/api/pages/' + encodeURIComponent(page.slug) + '?preview=1');
            if (res.ok) content = await res.json();
        }

        slugInput.value = content.slug || (page ? page.slug : '');
        titleInput.value = content.title || '';
        bodyInput.value = content.body || '';

        form.hidden = false;
        slugInput.focus();
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function closeForm() {
        form.hidden = true;
        editingId = null;
    }

    newButton.addEventListener('click', () => openForm(null));
    cancelButton.addEventListener('click', closeForm);

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        errorBox.hidden = true;

        // 点的是"保存草稿"还是"保存并发布"，由按钮的 value 决定
        const submitter = /** @type {HTMLButtonElement|undefined} */ (event.submitter);
        const action = submitter && submitter.value === 'draft' ? 'draft' : 'publish';

        const url = editingId ? '/api/pages/' + editingId : '/api/pages';

        const res = await fetch(url, {
            method: 'POST',
            body: new URLSearchParams({
                slug: slugInput.value.trim(),
                title: titleInput.value.trim(),
                body: bodyInput.value,
                action,
            }),
        });

        if (res.ok) {
            closeForm();
            load();
        } else {
            const data = await res.json().catch(() => ({}));
            showError(data.error || '保存失败');
        }
    });

    /* ------------------------------ 删除 ------------------------------ */

    async function removePage(page) {
        if (!confirm(`确定删除页面「${page.title}」吗？`)) return;

        const res = await fetch('/api/pages/' + page.id, { method: 'DELETE' });

        if (res.ok) {
            load();
        } else {
            showError('删除失败');
        }
    }

    load().catch((err) => showError('加载失败：' + err.message));
})();
