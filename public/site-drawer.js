/**
 * 首页侧栏抽屉
 *
 * 桌面端：默认收起，点按钮展开成两栏；状态记在 localStorage，下次保持。
 * 手机端：CSS 会把抽屉藏起来，改用列表上方的「分类」折叠条（纯 details，不需要 JS）。
 */
(function () {
    const button = document.getElementById('drawer-toggle');
    if (!button) return;

    const root = document.documentElement;
    const KEY = 'blog-drawer';

    function isOpen() {
        return root.classList.contains('drawer-open');
    }

    function sync() {
        button.setAttribute('aria-expanded', isOpen() ? 'true' : 'false');
        button.textContent = isOpen() ? '收起分类' : '分类与标签';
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

    button.addEventListener('click', () => {
        root.classList.toggle('drawer-open');

        try {
            window.localStorage.setItem(KEY, isOpen() ? 'open' : 'closed');
        } catch (err) {
            // 存不了就算了，本次会话仍然可用
        }

        sync();
    });
})();
