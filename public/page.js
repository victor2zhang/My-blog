(function () {
    const titleEl = document.getElementById('page-title');
    const bodyEl = document.getElementById('page-body');
    const errorBox = document.getElementById('error');

    async function init() {
        // 地址就是 slug：/about → 'about'
        const slug = decodeURIComponent(location.pathname.replace(/^\/+/, ''));

        const res = await fetch('/api/pages/' + encodeURIComponent(slug));
        if (!res.ok) throw new Error('页面不存在');

        const page = await res.json();

        document.title = page.title;
        titleEl.textContent = page.title;
        bodyEl.textContent = page.body;
    }

    init().catch((err) => {
        errorBox.textContent = '加载失败：' + err.message;
        errorBox.hidden = false;
    });
})();
