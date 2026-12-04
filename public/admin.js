(function () {
    const tbody = document.getElementById('post-rows');
    const errorBox = document.getElementById('error');

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[ch]));
    }

    function statusBadge(post) {
        if (post.status === 'draft') return '<span class="badge draft">草稿 · 未发布</span>';
        if (post.has_draft) return '<span class="badge pending">已发布 · 有改动</span>';
        return '<span class="badge published">已发布</span>';
    }

    function renderRow(post) {
        const badge = statusBadge(post);
        const pinned = post.pinned ? '<span class="badge pinned">置顶</span>' : '';
        const category = post.category ? escapeHtml(post.category) : '—';
        const previewLink = post.has_draft
            ? `<a href="/p/${post.id}?preview=1" target="_blank">预览草稿</a>`
            : '';

        const pinLabel = post.pinned ? '取消置顶' : '置顶';

        return `
            <tr>
                <td>${badge}${pinned}</td>
                <td><a href="/p/${post.id}">${escapeHtml(post.title)}</a></td>
                <td>${category}</td>
                <td class="actions">
                    <a href="/edit/${post.id}">编辑</a>
                    <button type="button" class="link-plain pin" data-id="${post.id}" data-pinned="${post.pinned ? 1 : 0}">${pinLabel}</button>
                    ${previewLink}
                    <button type="button" class="link-danger delete" data-id="${post.id}">删除</button>
                </td>
            </tr>
        `;
    }

    async function load() {
        const res = await fetch('/api/posts?status=all');
        if (!res.ok) throw new Error('加载失败');

        const posts = await res.json();

        if (!posts.length) {
            tbody.innerHTML = '<tr><td colspan="4" class="empty">还没有文章</td></tr>';
            return;
        }

        tbody.innerHTML = posts.map(renderRow).join('');

        // 每行的置顶开关
        tbody.querySelectorAll('.pin').forEach((element) => {
            const btn = /** @type {HTMLButtonElement} */ (element);

            btn.addEventListener('click', async () => {
                const next = btn.dataset.pinned === '1' ? 0 : 1;

                const res = await fetch('/api/posts/' + btn.dataset.id + '/pin', {
                    method: 'POST',
                    body: new URLSearchParams({ pinned: String(next) }),
                });

                if (res.ok) {
                    load();
                } else {
                    errorBox.textContent = '操作失败';
                    errorBox.hidden = false;
                }
            });
        });

        // 每行的删除按钮
        tbody.querySelectorAll('.delete').forEach((element) => {
            const btn = /** @type {HTMLButtonElement} */ (element);

            btn.addEventListener('click', async () => {
                if (!confirm('确定删除这篇文章吗？')) return;

                const del = await fetch('/api/posts/' + btn.dataset.id, { method: 'DELETE' });
                if (del.ok) {
                    load();
                } else {
                    errorBox.textContent = '删除失败';
                    errorBox.hidden = false;
                }
            });
        });
    }

    load().catch((err) => {
        errorBox.textContent = '加载失败：' + err.message;
        errorBox.hidden = false;
    });
})();
