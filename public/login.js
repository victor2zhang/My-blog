(function () {
    const form = /** @type {HTMLFormElement} */ (document.getElementById('login-form'));
    const errorBox = document.getElementById('error');

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = new FormData(form);
        const body = new URLSearchParams();
        for (const [key, value] of data) {
            body.append(key, String(value));
        }

        try {
            const res = await fetch('/api/login', { method: 'POST', body });
            const result = await res.json();

            if (!res.ok) {
                errorBox.textContent = result.error || '登录失败';
                errorBox.hidden = false;
                return;
            }

            location.href = '/';
        } catch (err) {
            errorBox.textContent = '网络错误：' + err.message;
            errorBox.hidden = false;
        }
    });
})();
