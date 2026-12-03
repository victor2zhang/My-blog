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

        // 草稿只有登录的人能看到，但要明确标出来，否则会以为已经对外发布了
        if (page.status === 'draft') {
            const badge = document.createElement('p');
            badge.className = 'draft-badge';
            badge.textContent = '草稿 · 只有你能看到，别人访问是 404';
            document.body.insertBefore(badge, titleEl);
        }
    }

    init().catch((err) => {
        errorBox.textContent = '加载失败：' + err.message;
        errorBox.hidden = false;
    });
})();
