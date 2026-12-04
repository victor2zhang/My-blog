/**
 * 媒体库选择器（可复用）
 *
 * 用法：openMediaPicker((item) => { ... })
 * - 点图直接选中
 * - 底部可以直接上传新图，上传完自动选中（不用跳走再回来）
 */
(function () {
    /**
     * @param {(item: any) => void} onPick
     */
    function openMediaPicker(onPick) {
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';

        // 带上来源，媒体库页的"返回"能回到当前编辑页
        const from = encodeURIComponent(location.pathname);

        overlay.innerHTML = `
            <div class="modal" role="dialog" aria-label="选择图片">
                <div class="modal-head">
                    <strong>选择图片</strong>
                    <button type="button" class="modal-close" aria-label="关闭">×</button>
                </div>
                <div class="modal-body">
                    <p class="modal-hint">加载中…</p>
                </div>
                <div class="modal-foot picker-foot">
                    <label class="picker-upload">
                        <input type="file" id="picker-file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
                        ＋ 上传新图片
                    </label>
                    <a href="/admin/media?from=${from}" target="_blank" rel="noopener">去媒体库管理 ↗</a>
                </div>
            </div>`;

        document.body.appendChild(overlay);

        const body = /** @type {HTMLElement} */ (overlay.querySelector('.modal-body'));
        const fileInput = /** @type {HTMLInputElement} */ (overlay.querySelector('#picker-file'));
        const uploadLabel = /** @type {HTMLElement} */ (overlay.querySelector('.picker-upload'));

        function close() {
            overlay.remove();
            document.removeEventListener('keydown', onKeydown);
        }

        function onKeydown(event) {
            if (event.key === 'Escape') close();
        }

        document.addEventListener('keydown', onKeydown);

        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) close();
        });

        /** @type {HTMLButtonElement} */ (overlay.querySelector('.modal-close'))
            .addEventListener('click', close);

        /** 一组图：小标题 + 网格 */
        function renderGroup(title, items) {
            if (!items.length) return;

            const heading = document.createElement('p');
            heading.className = 'picker-group-title';
            heading.textContent = title;
            body.appendChild(heading);

            const grid = document.createElement('div');
            grid.className = 'modal-grid';
            body.appendChild(grid);

            for (const item of items) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'modal-thumb';
                button.title = item.original_name || item.name;

                const img = document.createElement('img');
                img.src = item.url || '/uploads/' + item.filename;
                img.alt = item.original_name || item.name;
                img.loading = 'lazy';

                const caption = document.createElement('span');
                caption.textContent = item.original_name || item.name;

                button.append(img, caption);
                button.addEventListener('click', () => {
                    onPick(item);
                    close();
                });

                grid.appendChild(button);
            }
        }

        async function load() {
            const [assetsResult, mediaResult] = await Promise.all([
                fetch('/api/assets').then((res) => (res.ok ? res.json() : [])).catch(() => []),
                fetch('/api/media').then((res) => (res.ok ? res.json() : [])).catch(() => []),
            ]);

            const assets = Array.isArray(assetsResult) ? assetsResult : [];
            const media = Array.isArray(mediaResult) ? mediaResult : [];

            if (!assets.length && !media.length) {
                body.innerHTML = '<p class="modal-hint">还没有图片，点下面「上传新图片」。</p>';
                return;
            }

            body.innerHTML = '';
            renderGroup('内置素材', assets);
            renderGroup('媒体库', media);
        }

        fileInput.addEventListener('change', async () => {
            const file = fileInput.files && fileInput.files[0];
            if (!file) return;

            uploadLabel.textContent = '上传中…';

            try {
                const res = await fetch('/api/media?name=' + encodeURIComponent(file.name), {
                    method: 'POST',
                    body: file,
                });

                if (!res.ok) {
                    const data = await res.json().catch(() => ({}));
                    throw new Error(data.error || '上传失败');
                }

                const saved = await res.json();
                onPick(saved);
                close();
            } catch (err) {
                body.innerHTML = '<p class="modal-hint">上传失败：' + err.message + '</p>';
                uploadLabel.textContent = '＋ 上传新图片';
            }
        });

        uploadLabel.addEventListener('click', () => fileInput.click());

        load().catch(() => {
            body.innerHTML = '<p class="modal-hint">读取媒体库失败</p>';
        });
    }

    /** @type {any} */ (window).openMediaPicker = openMediaPicker;
})();
