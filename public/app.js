(function(){
    const list = document.getElementById('post-list');
    const errorBox = document.getElementById('error');

    function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
    }

    async function init(){
        const res = await fetch('/api/posts');
        const posts = await res.json();

        list.innerHTML = posts
            .map((post)=>`<li><a href="/p/${post.id}">${escapeHtml(post.title)}</a></li>`)
            .join('');
    }

    init().catch((err) => {
        errorBox.textContent = '加载失败' + err.message;
        errorBox.hidden = false;
    })
})();