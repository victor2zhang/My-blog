(function(){
    const form = /** @type {HTMLFormElement} */ (document.getElementById('edit-form'));
    const errorBox = document.getElementById('error');

    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="title"]'));
    const bodyInput = /** @type {HTMLTextAreaElement} */ (form.querySelector('textarea[name="body"]'));

    const id = location.pathname.split('/')[2];

    async function init() {
        const res = await fetch('/api/posts/' + id);
        if (!res.ok) throw new Error('文章不存在');

        const post = await res.json();
        titleInput.value = post.title;      // 预填
        bodyInput.value = post.body;
        document.title = '编辑：' + post.title;
    }

         form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = new FormData(form);
        const body = new URLSearchParams();
        for (const [key, value] of data) {
            body.append(key, String(value));
        }

        try {
            const res = await fetch('/api/posts/' + id, { method: 'POST', body });
            const result = await res.json();

            if (!res.ok) {
                errorBox.textContent = result.error || '保存失败';
                errorBox.hidden = false;
                return;
            }

            location.href = '/p/' + id;
        } catch (err) {
            errorBox.textContent = '网络错误：' + err.message;
            errorBox.hidden = false;
        }
    });

     init().catch((err) => {
        errorBox.textContent = '加载失败：' + err.message;
        errorBox.hidden = false;
    });
})()