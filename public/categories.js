(function () {
    const tbody = document.getElementById('category-rows');
    const errorBox = document.getElementById('error');
    const createForm = /** @type {HTMLFormElement} */ (document.getElementById('create-form'));

    /* -------------------- 从编辑页跳过来：返回时回到编辑页 -------------------- */

    (function handleReturnTo() {
        const from = new URLSearchParams(location.search).get('from');

        // 只接受站内绝对路径，避免被拿来做跳转
        if (!from || !from.startsWith('/') || from.startsWith('//')) return;

        const back = document.querySelector('.admin-nav a[href="/"]');
        if (!back) return;

        back.setAttribute('href', from);
        back.textContent = '← 返回编辑';
    })();

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[ch]));
    }

    function showError(message) {
        errorBox.textContent = message;
        errorBox.hidden = false;
    }

    /* ------------------------------ 列表 ------------------------------ */

    function renderRow(category) {
        // 没填短名的分类会退化成 cat-<id>，输入框里留空更诚实
        const slugValue = /^cat-\d+$/.test(category.slug) ? '' : category.slug;

        return `
            <tr data-id="${category.id}">
                <td class="name-cell"><span class="name-text">${escapeHtml(category.name)}</span></td>
                <td class="slug-cell">
                    <input class="slug-input" value="${escapeHtml(slugValue)}" placeholder="${escapeHtml(category.suggested || category.slug)}" spellcheck="false">
                    <span class="slug-hint">/category/${escapeHtml(category.slug)}</span>
                </td>
                <td>${category.post_count}</td>
                <td class="actions">
                    <button type="button" class="rename">改名</button>
                    <button type="button" class="link-danger delete">删除</button>
                </td>
            </tr>
        `;
    }

    async function load() {
        const res = await fetch('/api/categories');
        if (!res.ok) throw new Error('加载失败');

        const categories = await res.json();

        if (!categories.length) {
            tbody.innerHTML = '<tr><td colspan="4" class="empty">还没有分类</td></tr>';
            return;
        }

        tbody.innerHTML = categories.map(renderRow).join('');

        tbody.querySelectorAll('tr[data-id]').forEach((element) => {
            const row = /** @type {HTMLTableRowElement} */ (element);
            const category = categories.find((c) => String(c.id) === row.dataset.id);
            if (!category) return;

            /** @type {HTMLButtonElement} */ (row.querySelector('.rename'))
                .addEventListener('click', () => startRename(row, category));

            /** @type {HTMLButtonElement} */ (row.querySelector('.delete'))
                .addEventListener('click', () => remove(category));

            const slugInput = /** @type {HTMLInputElement} */ (row.querySelector('.slug-input'));
            slugInput.addEventListener('change', () => saveSlug(slugInput, category));
            slugInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') slugInput.blur();
            });
        });
    }

    /* ------------------------------ 短名 ------------------------------ */

    async function saveSlug(input, category) {
        const typed = input.value.trim().toLowerCase();
        const current = /^cat-\d+$/.test(category.slug) ? '' : category.slug;

        if (typed === current) return;

        const res = await fetch('/api/categories/' + category.id + '/slug', {
            method: 'POST',
            body: new URLSearchParams({ slug: typed }),
        });

        const data = await res.json().catch(() => ({}));

        if (res.ok) {
            load();
        } else {
            showError(data.error || '短名保存失败');
            input.value = current;
        }
    }

    /* ------------------------------ 改名 ------------------------------ */

    function startRename(row, category) {
        const cell = /** @type {HTMLElement} */ (row.querySelector('.name-cell'));
        cell.innerHTML = '';

        const input = document.createElement('input');
        input.className = 'rename-input';
        input.value = category.name;

        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'rename-save';
        save.textContent = '保存';

        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'rename-cancel';
        cancel.textContent = '取消';

        cell.append(input, save, cancel);
        input.focus();
        input.select();

        async function commit() {
            const name = input.value.trim();

            if (!name || name === category.name) {
                load();
                return;
            }

            const res = await fetch('/api/categories/' + category.id, {
                method: 'POST',
                body: new URLSearchParams({ name }),
            });

            if (res.ok) {
                load();
            } else {
                const data = await res.json().catch(() => ({}));
                showError(data.error || '改名失败');
                load();
            }
        }

        save.addEventListener('click', commit);
        cancel.addEventListener('click', () => load());

        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') commit();
            if (event.key === 'Escape') load();
        });
    }

    /* ------------------------------ 删除 ------------------------------ */

    async function remove(category) {
        const tip = category.post_count > 0
            ? `确定删除分类「${category.name}」吗？\n有 ${category.post_count} 篇文章属于它，删除后这些文章会变成「未分类」。`
            : `确定删除分类「${category.name}」吗？`;

        if (!confirm(tip)) return;

        const res = await fetch('/api/categories/' + category.id, { method: 'DELETE' });

        if (res.ok) {
            load();
        } else {
            showError('删除失败');
        }
    }

    /* ------------------------------ 新建 ------------------------------ */

    createForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        errorBox.hidden = true;

        const data = new FormData(createForm);
        const name = String(data.get('name') || '').trim();
        if (!name) return;

        const res = await fetch('/api/categories', {
            method: 'POST',
            body: new URLSearchParams({ name }),
        });

        if (res.ok) {
            createForm.reset();
            load();
        } else {
            const result = await res.json().catch(() => ({}));
            showError(result.error || '添加失败');
        }
    });

    load().catch((err) => showError('加载失败：' + err.message));
})();
