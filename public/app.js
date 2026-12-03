(function(){
    const list = document.getElementById('post-list');
    const errorBox = document.getElementById('error');
    const nav = document.getElementById('nav');

    function renderNav(user){
        if(user){
            nav.innerHTML=`<span>你好，${escapeHtml(user.username)}</span>
                <a href="/admin">管理</a>
                <a href="/new">写文章</a>
                <button id="logout">退出</button>`;
            document.getElementById('logout').addEventListener('click',async()=>{
                await fetch('/api/logout',{method:'POST'});
                location.reload();
            });
        }else{
            nav.innerHTML = `<a href="/login">登录</a>`;
        }

    }

    function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
    }

    async function init(){
        // 站点标题来自数据库
        const settingsRes = await fetch('/api/settings');
        const settings = await settingsRes.json();
        const siteTitle = settings.site_title || '我的博客';
        document.title = siteTitle;
        document.getElementById('site-title').textContent = siteTitle;

        // 站点描述写进 meta description（SEO / 分享卡片会用）
        const meta = document.querySelector('meta[name="description"]');
        if (meta) meta.setAttribute('content', settings.site_description || '');

        // 我是谁
        const meRes = await fetch('/api/me');
        const me = await meRes.json();
        renderNav(me.user);

        const res = await fetch('/api/posts');
        const posts = await res.json();

        list.innerHTML = posts
            .map((post) => {
                const badge = post.category
                    ? `<span class="cat">${escapeHtml(post.category)}</span>`
                    : '';
                return `<li><a href="/p/${post.id}">${escapeHtml(post.title)}</a>${badge}</li>`;
            })
            .join('');
    }

    init().catch((err) => {
        errorBox.textContent = '加载失败' + err.message;
        errorBox.hidden = false;
    })
})();