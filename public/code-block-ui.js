/**
 * 代码块增强：给每个代码块加"复制"按钮
 *
 * 语言名由服务端渲染在标题栏里，这里只补按钮和行为。
 * 预览区每次替换 HTML 后调用 window.enhanceCodeBlocks(容器) 重新绑定。
 */
(function () {
    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (err) {
            // 非安全上下文可能没有 clipboard API，退回老办法
            try {
                const area = document.createElement('textarea');
                area.value = text;
                area.style.position = 'fixed';
                area.style.opacity = '0';
                document.body.appendChild(area);
                area.select();
                const ok = document.execCommand('copy');
                area.remove();
                return ok;
            } catch (err2) {
                return false;
            }
        }
    }

    function enhance(root) {
        const scope = root || document;

        scope.querySelectorAll('.code-figure').forEach((element) => {
            const figure = /** @type {HTMLElement} */ (element);
            if (figure.dataset.enhanced === '1') return;
            figure.dataset.enhanced = '1';

            const head = figure.querySelector('.code-head');
            const code = figure.querySelector('code');
            if (!head || !code) return;

            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'code-copy';
            button.textContent = '复制';

            button.addEventListener('click', async () => {
                const ok = await copyText(code.textContent || '');
                button.textContent = ok ? '已复制' : '复制失败';
                button.classList.toggle('is-done', ok);
                setTimeout(() => {
                    button.textContent = '复制';
                    button.classList.remove('is-done');
                }, 1500);
            });

            head.appendChild(button);
        });
    }

    /** @type {any} */ (window).enhanceCodeBlocks = enhance;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => enhance());
    } else {
        enhance();
    }
})();
