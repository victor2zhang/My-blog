/**
 * 主题切换：自动（跟随系统）/ 浅色 / 深色
 *
 * - 在 <head> 里同步加载，避免刷新时闪一下白底
 * - 选择存在 localStorage，下次打开沿用
 * - 页面没有 [data-theme-toggle] 按钮时，自动在右上角挂一个
 */
(function () {
    const KEY = 'blog-theme';
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    /** @returns {'auto'|'light'|'dark'} */
    function readMode() {
        try {
            const value = localStorage.getItem(KEY);
            return value === 'light' || value === 'dark' ? value : 'auto';
        } catch (err) {
            return 'auto';
        }
    }

    /** @param {'auto'|'light'|'dark'} mode */
    function resolve(mode) {
        if (mode === 'light' || mode === 'dark') return mode;
        return media.matches ? 'dark' : 'light';
    }

    /** @param {'auto'|'light'|'dark'} mode */
    function apply(mode) {
        const resolved = resolve(mode);
        root.setAttribute('data-theme', resolved);
        root.setAttribute('data-theme-mode', mode);
        root.style.colorScheme = resolved;
    }

    /** @param {'auto'|'light'|'dark'} mode */
    function label(mode) {
        if (mode === 'light') return '☀ 浅色';
        if (mode === 'dark') return '☾ 深色';
        return '◐ 自动';
    }

    /** @returns {HTMLButtonElement[]} */
    function buttons() {
        return Array.from(document.querySelectorAll('[data-theme-toggle]'))
            .map((el) => /** @type {HTMLButtonElement} */ (el));
    }

    let mode = readMode();
    apply(mode);

    function renderButtons() {
        for (const button of buttons()) {
            button.textContent = label(mode);
            button.title = '切换主题：自动 / 浅色 / 深色';
            button.setAttribute('aria-label', '当前' + label(mode) + '，点击切换');
        }
    }

    /** @param {'auto'|'light'|'dark'} next */
    function setMode(next) {
        mode = next;
        try {
            localStorage.setItem(KEY, next);
        } catch (err) {
            // 隐私模式下可能写不了，忽略
        }
        apply(mode);
        renderButtons();
    }

    function cycle() {
        setMode(mode === 'auto' ? 'light' : mode === 'light' ? 'dark' : 'auto');
    }

    function init() {
        if (!buttons().length) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'theme-toggle theme-toggle-floating';
            button.setAttribute('data-theme-toggle', '');
            document.body.appendChild(button);
        }

        for (const button of buttons()) {
            button.addEventListener('click', cycle);
        }

        renderButtons();
    }

    // 选了"自动"时，系统切换深浅色要立刻跟上
    media.addEventListener('change', () => {
        if (mode === 'auto') apply(mode);
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
