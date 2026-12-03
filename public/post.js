(function(){ 
    
    const titleEl = document.getElementById('post-title');
    const bodyEl = document.getElementById('post-body');
    const errorBox = document.getElementById('error');

    async function init(){
        const id = location.pathname.split('/')[2];
        const preview = new URLSearchParams(location.search).get('preview') === '1';

        const res = await fetch('/api/posts/' + id + (preview ? '?preview=1' : ''));
        if(!res.ok) throw new Error('文章不存在！');

        const post = await res.json();

        document.title = post.title +'.我的博客';
        titleEl.textContent = post.title;
        /** @type {any} */ (window).renderContent(bodyEl, post.body);

        // 草稿提示
        if (post.preview) {
            const badge = document.createElement('p');
            badge.className = 'draft-badge';
            badge.textContent = '草稿预览 · 只有你能看到，线上仍是旧版本';
            document.body.insertBefore(badge, titleEl);
        } else if (post.status === 'draft') {
            const badge = document.createElement('p');
            badge.className = 'draft-badge';
            badge.textContent = '草稿 · 从未发布，别人访问是 404';
            document.body.insertBefore(badge, titleEl);
        }

        const tagsEl = document.getElementById('post-tags');
        tagsEl.textContent = (post.tags || []).map((t) => '#' + t).join('  ');

        const meRes = await fetch('/api/me');
        const me = await meRes.json();

        if (me.user) {
            const actions = document.createElement('div');
            actions.innerHTML = `
                <a href="/edit/${post.id}">编辑</a>
                <button id="delete-btn">删除</button>
            `;
            document.body.insertBefore(actions, titleEl);

            document.getElementById('delete-btn').addEventListener('click', async () => {
                if (!confirm('确定删除这篇文章吗？')) return;
                const del = await fetch('/api/posts/' + post.id, { method: 'DELETE' });
                if (del.ok) location.href = '/';
            });
        }

    }

    init().catch((err) => {
        errorBox.textContent = '加载失败：' + err.message;
        errorBox.hidden = false;
    });
   })();