/**
 * 阅读辅助：返回顶部 + 正文字号三档
 *
 * 两个都在右下角叠成一列，滚动到 400px 之后才出现。
 * 字号存 localStorage，和主题、抽屉各自独立。
 */
(function () {
    const root = document.documentElement;

    /* ------------------------------ 字号 ------------------------------ */

    const FONT_KEY = 'blog-fontsize';
    const SIZES = ['s', 'm', 'l'];

    /** @type {string} */
    let size = 'm';

    try {
        const saved = window.localStorage.getItem(FONT_KEY);
        if (saved && SIZES.includes(saved)) size = saved;
    } catch (err) {
        // 忽略
    }

    function applySize() {
        root.setAttribute('data-fontsize', size);
        if (fontButton) fontButton.textContent = size === 's' ? 'A-' : size === 'l' ? 'A+' : 'A';
    }

    const fontButton = document.createElement('button');
    fontButton.type = 'button';
    fontButton.className = 'float-button float-font';
    fontButton.title = '切换正文字号';

    fontButton.addEventListener('click', () => {
        const index = SIZES.indexOf(size);
        size = SIZES[(index + 1) % SIZES.length];
        applySize();

        try {
            window.localStorage.setItem(FONT_KEY, size);
        } catch (err) {
            // 忽略
        }
    });

    /* ---------------------------- 返回顶部 ---------------------------- */

    const topButton = document.createElement('button');
    topButton.type = 'button';
    topButton.className = 'float-button float-top';
    topButton.title = '回到顶部';
    topButton.textContent = '↑';
    topButton.hidden = true;

    topButton.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    /* ---------------------------- 挂到页面上 ---------------------------- */

    const stack = document.createElement('div');
    stack.className = 'float-stack';
    stack.append(topButton, fontButton);
    document.body.appendChild(stack);

    applySize();

    function onScroll() {
        topButton.hidden = window.scrollY < 400;
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
})();
