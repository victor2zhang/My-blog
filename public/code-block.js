/**
 * 代码块弹窗
 *
 * 目的：写代码块时不用手打 ``` 围栏。
 * 选语言、粘代码、看高亮预览，点插入就进正文。
 */
(function () {
    const LANGS = [
        ['js', 'JavaScript'],
        ['ts', 'TypeScript'],
        ['python', 'Python'],
        ['bash', 'Shell / Bash'],
        ['sql', 'SQL'],
        ['json', 'JSON'],
        ['css', 'CSS'],
        ['', '纯文本（不高亮）'],
    ];

    /**
     * @param {{ code?: string, onInsert: (fenced: string) => void }} options
     */
    function openCodeBlock(options) {
        const initialCode = options.code || '';

        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay';

        const langOptions = LANGS
            .map(([value, label]) => `<option value="${value}">${label}</option>`)
            .join('');

        overlay.innerHTML = `
            <div class="modal code-modal" role="dialog" aria-label="插入代码块">
                <div class="modal-head">
                    <strong>插入代码块</strong>
                    <button type="button" class="modal-close" aria-label="关闭">×</button>
                </div>
                <div class="modal-body">
                    <div class="code-toolbar">
                        <label class="code-lang-label">语言
                            <select id="code-lang">${langOptions}</select>
                        </label>
                        <span class="modal-hint">直接粘贴代码，下面会实时显示效果</span>
                    </div>
                    <textarea id="code-input" rows="10" spellcheck="false" placeholder="把代码粘到这里…"></textarea>
                    <div class="editor-preview code-preview" id="code-preview" hidden></div>
                </div>
                <div class="modal-foot crop-foot">
                    <button type="button" class="link-button" id="code-cancel">取消</button>
                    <button type="button" class="btn" id="code-insert">插入</button>
                </div>
            </div>`;

        document.body.appendChild(overlay);

        const langSelect = /** @type {HTMLSelectElement} */ (overlay.querySelector('#code-lang'));
        const input = /** @type {HTMLTextAreaElement} */ (overlay.querySelector('#code-input'));
        const preview = /** @type {HTMLElement} */ (overlay.querySelector('#code-preview'));
        const insertButton = /** @type {HTMLButtonElement} */ (overlay.querySelector('#code-insert'));

        input.value = initialCode;

        function close() {
            overlay.remove();
            document.removeEventListener('keydown', onKeydown);
        }

        function onKeydown(event) {
            if (event.key === 'Escape') close();
            // Ctrl/Cmd + Enter 直接插入
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') insert();
        }

        document.addEventListener('keydown', onKeydown);

        overlay.addEventListener('click', (event) => {
            if (event.target === overlay) close();
        });

        /** @type {HTMLButtonElement} */ (overlay.querySelector('.modal-close'))
            .addEventListener('click', close);

        /** @type {HTMLButtonElement} */ (overlay.querySelector('#code-cancel'))
            .addEventListener('click', close);

        /* ------------------------------ 预览 ------------------------------ */

        let timer = 0;

        function schedulePreview() {
            window.clearTimeout(timer);
            timer = window.setTimeout(renderPreview, 350);
        }

        async function renderPreview() {
            const code = input.value;
            if (!code.trim()) {
                preview.hidden = true;
                return;
            }

            const fenced = '```' + langSelect.value + '\n' + code + '\n```';

            try {
                const res = await fetch('/api/preview', {
                    method: 'POST',
                    body: new URLSearchParams({ body: fenced }),
                });
                if (!res.ok) return;

                const data = await res.json();
                preview.innerHTML = data.html;
                preview.hidden = false;

                /** @type {any} */ (window).enhanceCodeBlocks?.(preview);
            } catch (err) {
                // 预览失败不影响插入
            }
        }

        input.addEventListener('input', schedulePreview);
        langSelect.addEventListener('change', renderPreview);

        /* ------------------------------ 插入 ------------------------------ */

        function insert() {
            const code = input.value.replace(/\n+$/, '');
            if (!code.trim()) {
                close();
                return;
            }

            const fenced = '```' + langSelect.value + '\n' + code + '\n```';
            options.onInsert(fenced);
            close();
        }

        insertButton.addEventListener('click', insert);

        input.focus();
        if (initialCode) schedulePreview();
    }

    /** @type {any} */ (window).openCodeBlock = openCodeBlock;
})();
