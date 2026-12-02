(function () {
    const form = /** @type {HTMLFormElement} */ (document.getElementById('post-form'));
    const errorBox = document.getElementById('error');

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = new FormData(form);
        const body = new URLSearchParams();
        for (const [key, value] of data) {
            body.append(key, String(value));
        }

        try {
            const res = await fetch('/api/posts', { method: 'POST', body });
            const result = await res.json();

            if (!res.ok) {
                errorBox.textContent = result.error || '发布失败';
                errorBox.hidden = false;
                return;
            }

            // 发布成功，跳到新文章的详情页
            location.href = '/p/' + result.id;
        } catch (err) {
            errorBox.textContent = '网络错误：' + err.message;
            errorBox.hidden = false;
        }
    });
})();
