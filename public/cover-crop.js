/**
 * 封面裁剪
 *
 * 打开一张图，拖一个 16:10 的框，确认后：
 *   浏览器用 canvas 裁出来 → 走现有的上传接口存成新图 → 回调返回新地址
 *
 * 好处：服务器不用装图像库（sharp 那种），裁剪完全在浏览器里完成。
 */
(function () {
    const RATIO = 16 / 10;   // 封面比例：宽 / 高
    const OUT_W = 800;       // 输出尺寸
    const OUT_H = 500;

    /**
     * @param {string} imageUrl 原图地址
     * @param {(newUrl: string) => void} onDone 裁剪完成（或选择用原图）
     */
    function openCoverCropper(imageUrl, onDone) {
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';
        overlay.innerHTML = `
            <div class="modal crop-modal" role="dialog" aria-label="裁剪封面">
                <div class="modal-head">
                    <strong>裁剪封面</strong>
                    <button type="button" class="modal-close" aria-label="关闭">×</button>
                </div>
                <div class="modal-body">
                    <div class="crop-stage" id="crop-stage">
                        <img class="crop-image" id="crop-image" alt="">
                        <div class="crop-box" id="crop-box">
                            <span class="crop-handle" id="crop-handle"></span>
                        </div>
                    </div>
                    <p class="modal-hint">拖动方框选区域，拖右下角改大小。封面按 16:10 输出。</p>
                    <p class="modal-hint crop-error" id="crop-error" hidden></p>
                </div>
                <div class="modal-foot crop-foot">
                    <button type="button" class="link-button" id="crop-skip">直接用原图</button>
                    <button type="button" class="btn" id="crop-confirm">用这个区域</button>
                </div>
            </div>`;

        document.body.appendChild(overlay);

        const stage = /** @type {HTMLElement} */ (overlay.querySelector('#crop-stage'));
        const image = /** @type {HTMLImageElement} */ (overlay.querySelector('#crop-image'));
        const box = /** @type {HTMLElement} */ (overlay.querySelector('#crop-box'));
        const handle = /** @type {HTMLElement} */ (overlay.querySelector('#crop-handle'));
        const errorBox = /** @type {HTMLElement} */ (overlay.querySelector('#crop-error'));
        const confirmButton = /** @type {HTMLButtonElement} */ (overlay.querySelector('#crop-confirm'));
        const skipButton = /** @type {HTMLButtonElement} */ (overlay.querySelector('#crop-skip'));

        /** 显示尺寸（像素） */
        let displayWidth = 0;
        let displayHeight = 0;

        /** 选择框（相对 stage） */
        const rect = { x: 0, y: 0, w: 0, h: 0 };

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

        skipButton.addEventListener('click', () => {
            onDone(imageUrl);
            close();
        });

        /* ---------------------------- 选择框绘制 ---------------------------- */

        function applyRect() {
            box.style.left = rect.x + 'px';
            box.style.top = rect.y + 'px';
            box.style.width = rect.w + 'px';
            box.style.height = rect.h + 'px';
        }

        function clampRect() {
            const minW = Math.min(120, displayWidth);
            rect.w = Math.max(minW, Math.min(rect.w, displayWidth));
            rect.h = rect.w / RATIO;

            if (rect.h > displayHeight) {
                rect.h = displayHeight;
                rect.w = rect.h * RATIO;
            }

            rect.x = Math.max(0, Math.min(rect.x, displayWidth - rect.w));
            rect.y = Math.max(0, Math.min(rect.y, displayHeight - rect.h));
        }

        /* ------------------------------ 拖拽 ------------------------------ */

        let dragMode = '';   // 'move' | 'resize'
        let startX = 0;
        let startY = 0;
        let startRect = { x: 0, y: 0, w: 0, h: 0 };

        function onPointerDown(mode) {
            return (event) => {
                event.preventDefault();
                dragMode = mode;
                startX = event.clientX;
                startY = event.clientY;
                startRect = { ...rect };
                stage.setPointerCapture?.(event.pointerId);
            };
        }

        function onPointerMove(event) {
            if (!dragMode) return;

            const dx = event.clientX - startX;
            const dy = event.clientY - startY;

            if (dragMode === 'move') {
                rect.x = startRect.x + dx;
                rect.y = startRect.y + dy;
            } else {
                rect.w = startRect.w + dx;
                rect.x = startRect.x;
                rect.y = startRect.y;
            }

            clampRect();
            applyRect();
        }

        function onPointerUp() {
            dragMode = '';
        }

        box.addEventListener('pointerdown', (event) => {
            // 点在把手上就是改大小，否则是移动
            if (event.target === handle) return;
            onPointerDown('move')(event);
        });

        handle.addEventListener('pointerdown', onPointerDown('resize'));

        stage.addEventListener('pointermove', onPointerMove);
        stage.addEventListener('pointerup', onPointerUp);
        stage.addEventListener('pointercancel', onPointerUp);

        /* ------------------------------ 裁剪 ------------------------------ */

        async function confirm() {
            confirmButton.disabled = true;
            confirmButton.textContent = '处理中…';
            errorBox.hidden = true;

            try {
                const scale = image.naturalWidth / displayWidth;

                const canvas = document.createElement('canvas');
                canvas.width = OUT_W;
                canvas.height = OUT_H;

                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('浏览器不支持 canvas');

                ctx.drawImage(
                    image,
                    rect.x * scale, rect.y * scale, rect.w * scale, rect.h * scale,
                    0, 0, OUT_W, OUT_H
                );

                const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
                if (!blob) throw new Error('裁剪失败');

                const name = 'cover-' + Date.now() + '.jpg';
                const res = await fetch('/api/media?name=' + encodeURIComponent(name), {
                    method: 'POST',
                    body: blob,
                });

                if (!res.ok) {
                    const data = await res.json().catch(() => ({}));
                    throw new Error(data.error || '上传失败');
                }

                const saved = await res.json();
                onDone(saved.url);
                close();
            } catch (err) {
                errorBox.textContent = '裁剪失败：' + err.message;
                errorBox.hidden = false;
            } finally {
                confirmButton.disabled = false;
                confirmButton.textContent = '用这个区域';
            }
        }

        confirmButton.addEventListener('click', confirm);

        /* ------------------------------ 加载图 ------------------------------ */

        image.onload = () => {
            const maxW = Math.min(640, stage.clientWidth || 640);
            const maxH = 420;

            let w = image.naturalWidth;
            let h = image.naturalHeight;

            const scale = Math.min(maxW / w, maxH / h, 1);
            w = Math.round(w * scale);
            h = Math.round(h * scale);

            displayWidth = w;
            displayHeight = h;

            image.style.width = w + 'px';
            image.style.height = h + 'px';
            stage.style.width = w + 'px';
            stage.style.height = h + 'px';

            // 默认框：居中，占 80% 宽，按 16:10 算高
            rect.w = Math.min(w * 0.8, h * RATIO);
            rect.h = rect.w / RATIO;
            rect.x = (w - rect.w) / 2;
            rect.y = (h - rect.h) / 2;

            clampRect();
            applyRect();
        };

        image.onerror = () => {
            errorBox.textContent = '图片加载失败';
            errorBox.hidden = false;
        };

        image.src = imageUrl;
    }

    /** @type {any} */ (window).openCoverCropper = openCoverCropper;
})();
