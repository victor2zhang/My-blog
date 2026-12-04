/**
 * 嵌入视频弹窗
 *
 * 作者粘贴播放器地址（或整段 iframe 代码），勾选播放器选项，
 * 确认后插入一行：
 *     @embed https://player.bilibili.com/player.html?bvid=BVxxx&autoplay=0&danmaku=0 说明
 *
 * 选项直接写进地址参数——这样存档的就是最终效果，不依赖渲染端再解释。
 */
(function () {
    const DEFAULT_HOSTS = [
        'player.bilibili.com',
        'www.youtube.com',
        'www.youtube-nocookie.com',
        'player.vimeo.com',
    ];

    /** 实际白名单：从后台设置读，读不到就用默认 */
    let HOSTS = DEFAULT_HOSTS.slice();

    fetch('/api/options')
        .then((res) => res.json())
        .then((data) => {
            if (Array.isArray(data.embedHosts) && data.embedHosts.length) HOSTS = data.embedHosts;
        })
        .catch(() => {
            // 拿不到就用默认
        });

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
     * 把选项写进地址参数
     * @param {string} urlString
     * @param {{ autoplay: boolean, danmaku: boolean, highQuality: boolean }} options
     */
    function withOptions(urlString, options) {
        const url = new URL(urlString);
        const params = url.searchParams;
        const host = url.hostname.toLowerCase();
        const isBili = host.includes('bilibili');

        params.set('autoplay', options.autoplay ? '1' : '0');

        if (isBili) {
            params.set('danmaku', options.danmaku ? '1' : '0');
            if (options.highQuality) params.set('high_quality', '1');
            else params.delete('high_quality');
        }

        // YouTube 的自动播放基本需要静音才生效，这里顺带带上
        if (host.includes('youtube') && options.autoplay) params.set('mute', '1');

        return url.toString();
    }

    /** 从已有的一行里读出地址、说明和选项 */
    function parseExisting(line) {
        const body = line.replace(/^@embed\s+/, '').trim();

        // 整段 iframe 也认：把 src 抠出来，其它属性丢掉
        const iframeMatch = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(body);

        let address = '';
        let caption = '';

        if (iframeMatch) {
            address = iframeMatch[1];
        } else {
            const space = body.search(/\s/);
            address = space === -1 ? body : body.slice(0, space);
            caption = space === -1 ? '' : body.slice(space + 1).trim();
        }

        const src = normalize(address);

        let options = { autoplay: false, danmaku: false, highQuality: true };

        if (src) {
            const params = new URL(src).searchParams;
            options = {
                autoplay: params.get('autoplay') === '1',
                danmaku: params.get('danmaku') === '1',
                highQuality: params.get('high_quality') === '1',
            };
        }

        return { src, caption, options };
    }

    /**
     * @param {{ initial?: string, onInsert: (line: string) => void }} config
     *        initial 传现有的一行，就是在编辑它
     */
    function openEmbedDialog(config) {
        const existing = config.initial ? parseExisting(config.initial) : null;

        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';

        overlay.innerHTML = `
            <div class="modal" role="dialog" aria-label="嵌入视频">
                <div class="modal-head">
                    <strong>${existing ? '编辑嵌入的视频' : '嵌入视频'}</strong>
                    <button type="button" class="modal-close" aria-label="关闭">×</button>
                </div>
                <div class="modal-body">
                    <label class="embed-field">播放器地址
                        <textarea id="embed-url" rows="3" spellcheck="false" placeholder="https://player.bilibili.com/player.html?bvid=BV..."></textarea>
                    </label>
                    <label class="embed-field">说明（可选，显示在视频下方）
                        <input id="embed-caption" placeholder="例如：nginx 配置演示">
                    </label>

                    <div class="embed-options">
                        <label><input type="checkbox" id="opt-autoplay"> 自动播放</label>
                        <label><input type="checkbox" id="opt-danmaku"> 显示弹幕</label>
                        <label><input type="checkbox" id="opt-hq"> 高清</label>
                    </div>
                    <p class="modal-hint">浏览器通常会阻止带声音的自动播放；B站/YouTube 也需要静音或用户已允许。选项会写进地址参数。</p>

                    <p class="modal-hint">可以直接粘贴整段 iframe 代码，会自动取出地址。</p>
                    <p class="modal-hint">支持：${HOSTS.join('、')}</p>
                    <p class="embed-error" id="embed-error" hidden></p>
                </div>
                <div class="modal-foot crop-foot">
                    <button type="button" class="link-button" id="embed-cancel">取消</button>
                    <button type="button" class="btn" id="embed-insert">${existing ? '更新' : '插入'}</button>
                </div>
            </div>`;

        document.body.appendChild(overlay);

        const urlInput = /** @type {HTMLTextAreaElement} */ (overlay.querySelector('#embed-url'));
        const captionInput = /** @type {HTMLInputElement} */ (overlay.querySelector('#embed-caption'));
        const autoplayBox = /** @type {HTMLInputElement} */ (overlay.querySelector('#opt-autoplay'));
        const danmakuBox = /** @type {HTMLInputElement} */ (overlay.querySelector('#opt-danmaku'));
        const hqBox = /** @type {HTMLInputElement} */ (overlay.querySelector('#opt-hq'));
        const errorBox = /** @type {HTMLElement} */ (overlay.querySelector('#embed-error'));
        const insertButton = /** @type {HTMLButtonElement} */ (overlay.querySelector('#embed-insert'));

        if (existing) {
            urlInput.value = existing.src || '';
            captionInput.value = existing.caption;
            autoplayBox.checked = existing.options.autoplay;
            danmakuBox.checked = existing.options.danmaku;
            hqBox.checked = existing.options.highQuality;
        }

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

            const finalUrl = withOptions(src, {
                autoplay: autoplayBox.checked,
                danmaku: danmakuBox.checked,
                highQuality: hqBox.checked,
            });

            const caption = captionInput.value.trim();
            config.onInsert('@embed ' + finalUrl + (caption ? ' ' + caption : ''));
            close();
        }

        insertButton.addEventListener('click', insert);

        // 粘贴 iframe 代码后自动把地址放进输入框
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
