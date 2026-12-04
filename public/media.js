(function () {
    const grid = document.getElementById('media-grid');
    const errorBox = document.getElementById('error');
    const fileInput = /** @type {HTMLInputElement} */ (document.getElementById('file-input'));
    const uploadButton = /** @type {HTMLButtonElement} */ (document.getElementById('upload-button'));

    /* -------------------- 从编辑页跳过来：返回时回到编辑页 -------------------- */

    (function handleReturnTo() {
        const from = new URLSearchParams(location.search).get('from');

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

    function formatSize(bytes) {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    }

    /* ------------------------------ 列表 ------------------------------ */

    async function load() {
        const res = await fetch('/api/media');
        if (!res.ok) throw new Error('加载失败');

        const items = await res.json();

        if (!items.length) {
            grid.innerHTML = '<p class="media-empty">还没有上传过图片</p>';
            return;
        }

        grid.innerHTML = items.map((item) => `
            <figure class="media-item" data-id="${item.id}">
                <img src="/uploads/${escapeHtml(item.filename)}" alt="${escapeHtml(item.original_name)}" loading="lazy">
                <figcaption>
                    <span class="media-name">${escapeHtml(item.original_name)}</span>
                    <span class="media-size">${formatSize(Number(item.size))}</span>
                </figcaption>
                <div class="media-actions">
                    <button type="button" class="copy">复制片段</button>
                    <button type="button" class="link-danger delete">删除</button>
                </div>
            </figure>
        `).join('');

        grid.querySelectorAll('figure[data-id]').forEach((element) => {
            const figure = /** @type {HTMLElement} */ (element);
            const item = items.find((i) => String(i.id) === figure.dataset.id);
            if (!item) return;

            const copyButton = /** @type {HTMLButtonElement} */ (figure.querySelector('.copy'));
            copyButton.addEventListener('click', () => copySnippet(copyButton, item));

            /** @type {HTMLButtonElement} */ (figure.querySelector('.delete'))
                .addEventListener('click', () => remove(item));
        });
    }

    /* ------------------------------ 复制 ------------------------------ */

    async function copySnippet(button, item) {
        const url = '/uploads/' + item.filename;
        const snippet = `![${item.original_name}](${url})`;

        try {
            await navigator.clipboard.writeText(snippet);
            button.textContent = '已复制';
            setTimeout(() => { button.textContent = '复制片段'; }, 1500);
        } catch (err) {
            showError('复制失败，手动复制这段：' + snippet);
        }
    }

    /* ------------------------------ 删除 ------------------------------ */

    async function remove(item) {
        if (!confirm(`确定删除「${item.original_name}」吗？\n已经引用它的文章会出现坏图。`)) return;

        const res = await fetch('/api/media/' + item.id, { method: 'DELETE' });

        if (res.ok) {
            load();
        } else {
            showError('删除失败');
        }
    }

    /* ------------------------------ 上传 ------------------------------ */

    uploadButton.addEventListener('click', async () => {
        errorBox.hidden = true;

        const file = fileInput.files && fileInput.files[0];
        if (!file) {
            showError('先选一张图片');
            return;
        }

        uploadButton.disabled = true;
        uploadButton.textContent = '上传中…';

        try {
            // 请求体直接就是文件本身（不是 multipart），服务端按原始字节写盘
            const res = await fetch('/api/media?name=' + encodeURIComponent(file.name), {
                method: 'POST',
                body: file,
            });

            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                showError(data.error || '上传失败');
                return;
            }

            fileInput.value = '';
            load();
        } catch (err) {
            showError('上传失败：' + err.message);
        } finally {
            uploadButton.disabled = false;
            uploadButton.textContent = '上传';
        }
    });

    load().catch((err) => showError('加载失败：' + err.message));
})();
