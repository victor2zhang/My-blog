(function () {
    const titleEl = document.getElementById('page-title');
    const bodyEl = document.getElementById('page-body');
    const errorBox = document.getElementById('error');

    const params = new URLSearchParams(location.search);
    const preview = params.get('preview') === '1';

    function showBadge(text) {
        const badge = document.createElement('p');
        badge.className = 'draft-badge';
        badge.textContent = text;
        document.body.insertBefore(badge, titleEl);
    }

    async function init() {
        // 地址就是 slug：/about → 'about'
        const slug = decodeURIComponent(location.pathname.replace(/^\/+/, ''));
        const url = '/api/pages/' + encodeURIComponent(slug) + (preview ? '?preview=1' : '');

        const res = await fetch(url);
        if (!res.ok) throw new Error('页面不存在');

        const page = await res.json();

        document.title = page.title;
        titleEl.textContent = page.title;
        /** @type {any} */ (window).renderContent(bodyEl, page.body);

        if (page.preview) {
            // 正在看"待发布的修改"，线上版本还是旧的
            showBadge('草稿预览 · 只有你能看到，线上仍是旧版本');
        } else if (page.status === 'draft') {
            // 这个页面从来没发布过
            showBadge('草稿 · 从未发布，别人访问是 404');
        }
    }

    init().catch((err) => {
        errorBox.textContent = '加载失败：' + err.message;
        errorBox.hidden = false;
    });
})();
