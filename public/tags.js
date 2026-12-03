(function () {
    const tbody = document.getElementById('tag-rows');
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

    /* ------------------------------ 渲染 ------------------------------ */

    function renderRow(tag) {
        return `
            <tr data-id="${tag.id}">
                <td class="name-cell"><span class="name-text">${escapeHtml(tag.name)}</span></td>
                <td>${tag.post_count}</td>
                <td class="actions">
                    <button type="button" class="rename">改名</button>
                    <button type="button" class="link-danger delete">删除</button>
                </td>
            </tr>
        `;
    }

    async function load() {
        const res = await fetch('/api/tags');
        if (!res.ok) throw new Error('加载失败');

        const tags = await res.json();

        if (!tags.length) {
            tbody.innerHTML = '<tr><td colspan="3" class="empty">还没有标签</td></tr>';
            return;
        }

        tbody.innerHTML = tags.map(renderRow).join('');

        tbody.querySelectorAll('tr[data-id]').forEach((element) => {
            const row = /** @type {HTMLTableRowElement} */ (element);
            const tag = tags.find((t) => String(t.id) === row.dataset.id);
            if (!tag) return;

            /** @type {HTMLButtonElement} */ (row.querySelector('.rename'))
                .addEventListener('click', () => startRename(row, tag));

            /** @type {HTMLButtonElement} */ (row.querySelector('.delete'))
                .addEventListener('click', () => removeTag(tag));
        });
    }

    /* ------------------------------ 改名 ------------------------------ */

    function startRename(row, tag) {
        const cell = /** @type {HTMLElement} */ (row.querySelector('.name-cell'));
        cell.innerHTML = '';

        const input = document.createElement('input');
        input.className = 'rename-input';
        input.value = tag.name;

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

            if (!name || name === tag.name) {
                load();
                return;
            }

            const res = await fetch('/api/tags/' + tag.id, {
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

    async function removeTag(tag) {
        if (!confirm(`确定删除标签「${tag.name}」吗？\n用到它的文章不会删除。`)) return;

        const res = await fetch('/api/tags/' + tag.id, { method: 'DELETE' });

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

        const res = await fetch('/api/tags', {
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
