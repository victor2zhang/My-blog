(function(){ 
    
    const titleEl = document.getElementById('post-title');
    const bodyEl = document.getElementById('post-body');
    const errorBox = document.getElementById('error');

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[ch]));
    }

    async function init(){
        const id = location.pathname.split('/')[2];

        const res = await fetch('/api/posts/'+id);
        if(!res.ok) throw new Error('文章不存在！');

        const post = await res.json();

        document.title = post.title +'.我的博客';
        titleEl.textContent = post.title;
        bodyEl.textContent = post.body;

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