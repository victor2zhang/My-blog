/**
 * 嵌入视频弹窗
 *
 * 作者粘贴播放器地址（或整段 iframe 代码），确认后插入一行：
 *     @embed https://player.bilibili.com/player.html?bvid=BVxxx 说明文字
 *
 * 只接受白名单域名——渲染器那边会再校验一次，这里只是提前提示。
 */
(function () {
    const HOSTS = [
        'player.bilibili.com',
        'www.youtube.com',
        'www.youtube-nocookie.com',
        'player.vimeo.com',
    ];

    /** 允许直接粘贴 <iframe ...>，把 src 抠出来 */
    function extractSrc(text) {
        const match = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(text);
        return (match ? match[1] : text).trim();
    }

    function normalize(raw) {
        let text = extractSrc(raw);
        // B站的嵌入代码是协议相对的：//player.bilibili.com/...
        if (text.startsWith('//')) text = 'https:' + text;

        try {
            const url = new URL(text);
            if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
            return HOSTS.includes(url.hostname.toLowerCase()) ? url.toString() : '';
        } catch (err) {
            return '';
        }
    }

    /**
     * @param {(line: string) => void} onInsert
     */
    function openEmbedDialog(onInsert) {
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';

        overlay.innerHTML = `
            <div class="modal" role="dialog" aria-label="嵌入视频">
                <div class="modal-head">
                    <strong>嵌入视频</strong>
                    <button type="button" class="modal-close" aria-label="关闭">×</button>
                </div>
                <div class="modal-body">
                    <label class="embed-field">播放器地址
                        <textarea id="embed-url" rows="3" spellcheck="false" placeholder="https://player.bilibili.com/player.html?bvid=BV..."></textarea>
                    </label>
                    <label class="embed-field">说明（可选，显示在视频下方）
                        <input id="embed-caption" placeholder="例如：nginx 配置演示">
                    </label>
                    <p class="modal-hint">可以直接粘贴整段 iframe 代码，会自动取出地址。</p>
                    <p class="modal-hint">支持：${HOSTS.join('、')}</p>
                    <p class="embed-error" id="embed-error" hidden></p>
                </div>
                <div class="modal-foot crop-foot">
                    <button type="button" class="link-button" id="embed-cancel">取消</button>
                    <button type="button" class="btn" id="embed-insert">插入</button>
                </div>
            </div>`;

        document.body.appendChild(overlay);

        const urlInput = /** @type {HTMLTextAreaElement} */ (overlay.querySelector('#embed-url'));
        const captionInput = /** @type {HTMLInputElement} */ (overlay.querySelector('#embed-caption'));
        const errorBox = /** @type {HTMLElement} */ (overlay.querySelector('#embed-error'));
        const insertButton = /** @type {HTMLButtonElement} */ (overlay.querySelector('#embed-insert'));

        function close() {
            overlay.remove();
            document.removeEventListener('keydown', onKeydown);
        }

        function onKeydown(event) {
            if (event.key === 'Escape') close();
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') insert();
        }

        document.addEventListener('keydown', onKeydown);

        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) close();
        });

        /** @type {HTMLButtonElement} */ (overlay.querySelector('.modal-close'))
            .addEventListener('click', close);

        /** @type {HTMLButtonElement} */ (overlay.querySelector('#embed-cancel'))
            .addEventListener('click', close);

        function insert() {
            const src = normalize(urlInput.value);

            if (!src) {
                errorBox.textContent = urlInput.value.trim()
                    ? '这个地址不在白名单里，只能嵌入：' + HOSTS.join('、')
                    : '请先填播放器地址';
                errorBox.hidden = false;
                return;
            }

            const caption = captionInput.value.trim();
            onInsert('@embed ' + src + (caption ? ' ' + caption : ''));
            close();
        }

        insertButton.addEventListener('click', insert);

        // 粘贴 iframe 代码后自动把地址放进输入框、顺手清掉换行
        urlInput.addEventListener('paste', () => {
            window.setTimeout(() => {
                const src = normalize(urlInput.value);
                if (src) urlInput.value = src;
            }, 0);
        });

        urlInput.focus();
    }

    /** @type {any} */ (window).openEmbedDialog = openEmbedDialog;
})();
