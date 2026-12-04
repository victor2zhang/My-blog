/**
 * 首页左侧抽屉
 *
 * 桌面上是一块浮层：从左边缘滑出，压住内容而不挤动它。
 * 把手是贴边的细长条，箭头朝右表示"可以拉出来"，展开后箭头翻过来。
 * 手机端 CSS 会整体隐藏，改用列表上方的折叠条。
 */
(function () {
    const button = document.getElementById('drawer-toggle');
    const panel = document.getElementById('home-side');
    if (!button) return;

    const root = document.documentElement;
    const KEY = 'blog-drawer';

    function isOpen() {
        return root.classList.contains('drawer-open');
    }

    function sync() {
        button.setAttribute('aria-expanded', isOpen() ? 'true' : 'false');
        button.setAttribute('aria-label', isOpen() ? '收起分类与标签' : '展开分类与标签');
    }

    function open(state) {
        root.classList.toggle('drawer-open', state);

        try {
            window.localStorage.setItem(KEY, state ? 'open' : 'closed');
        } catch (err) {
            // 存不了也能用
        }

        sync();
    }

    // 恢复上次的状态
    try {
        if (window.localStorage.getItem(KEY) === 'open') {
            root.classList.add('drawer-open');
        }
    } catch (err) {
        // 隐私模式下读不了，保持默认收起
    }

    sync();

    button.addEventListener('click', () => open(!isOpen()));

    // 点抽屉外面收起（不加遮罩，文章保持原样）
    document.addEventListener('click', (event) => {
        if (!isOpen()) return;

        const target = /** @type {Node} */ (event.target);
        if (button.contains(target)) return;
        if (panel && panel.contains(target)) return;

        open(false);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isOpen()) open(false);
    });

    /* 分类名是链接：点它应该进分类页，而不是展开下拉
       （阻止冒泡到 <summary>，但不阻止默认跳转） */
    document.querySelectorAll('.side-cat summary a').forEach((link) => {
        link.addEventListener('click', (event) => event.stopPropagation());
    });
})();
