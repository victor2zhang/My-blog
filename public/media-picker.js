/**
 * 媒体库选择器（可复用）
 *
 * 用法：openMediaPicker((item) => { ... })
 * item 是 { id, filename, original_name, ... }，选中后回调里自己决定怎么用。
 */
(function () {
    /**
     * @param {(item: any) => void} onPick
     */
    function openMediaPicker(onPick) {
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal" role="dialog" aria-label="选择图片">
                <div class="modal-head">
                    <strong>选择图片</strong>
                    <button type="button" class="modal-close" aria-label="关闭">×</button>
                </div>
                <div class="modal-body"><p class="modal-hint">加载中…</p></div>
                <div class="modal-foot">
                    <a href="/admin/media" target="_blank" rel="noopener">去媒体库上传新图片 ↗</a>
                </div>
            </div>`;

        document.body.appendChild(overlay);

        const body = /** @type {HTMLElement} */ (overlay.querySelector('.modal-body'));

        function close() {
            overlay.remove();
            document.removeEventListener('keydown', onKeydown);
        }

        function onKeydown(event) {
            if (event.key === 'Escape') close();
        }

        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) close();
        });

        /** @type {HTMLButtonElement} */ (overlay.querySelector('.modal-close'))
            .addEventListener('click', close);

        document.addEventListener('keydown', onKeydown);

        (async () => {
            const res = await fetch('/api/media');
            if (!res.ok) {
                body.innerHTML = '<p class="modal-hint">读取媒体库失败</p>';
                return;
            }

            const items = await res.json();
            if (!items.length) {
                body.innerHTML = '<p class="modal-hint">媒体库还是空的，先去上传一张吧。</p>';
                return;
            }

            const grid = document.createElement('div');
            grid.className = 'modal-grid';
            body.innerHTML = '';
            body.appendChild(grid);

            for (const item of items) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'modal-thumb';
                button.title = item.original_name;

                const img = document.createElement('img');
                img.src = '/uploads/' + item.filename;
                img.alt = item.original_name;
                img.loading = 'lazy';

                const caption = document.createElement('span');
                caption.textContent = item.original_name;

                button.append(img, caption);
                button.addEventListener('click', () => {
                    onPick(item);
                    close();
                });

                grid.appendChild(button);
            }
        })().catch(() => {
            body.innerHTML = '<p class="modal-hint">读取媒体库失败</p>';
        });
    }

    /** @type {any} */ (window).openMediaPicker = openMediaPicker;
})();
