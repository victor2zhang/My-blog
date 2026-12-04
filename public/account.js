(function () {
    const form = /** @type {HTMLFormElement} */ (document.getElementById('account-form'));
    const errorBox = document.getElementById('error');
    const savedHint = document.getElementById('saved');

    const currentInput = /** @type {HTMLInputElement} */ (document.getElementById('current-input'));
    const usernameInput = /** @type {HTMLInputElement} */ (document.getElementById('username-input'));
    const passwordInput = /** @type {HTMLInputElement} */ (document.getElementById('password-input'));
    const confirmInput = /** @type {HTMLInputElement} */ (document.getElementById('confirm-input'));

    function showError(message) {
        errorBox.textContent = message;
        errorBox.hidden = false;
    }

    // 先读出当前用户名，省得让人凭记忆填
    (async () => {
        try {
            const res = await fetch('/api/me');
            if (!res.ok) return;

            const me = await res.json();
            usernameInput.value = (me.user && me.user.username) || '';
        } catch (err) {
            // 读不到就让用户自己填
        }
    })();

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        errorBox.hidden = true;
        savedHint.hidden = true;

        const password = passwordInput.value;
        const confirm = confirmInput.value;

        if (password && password !== confirm) {
            showError('两次输入的密码不一致');
            return;
        }

        const body = new URLSearchParams({
            current: currentInput.value,
            username: usernameInput.value.trim(),
            password,
            confirm,
        });

        const res = await fetch('/api/account', { method: 'POST', body });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            showError(data.error || '保存失败');
            return;
        }

        savedHint.textContent = data.passwordChanged
            ? '已保存。密码已更新，其他设备上的登录已失效。'
            : '已保存。';

        savedHint.hidden = false;

        // 密码框清空，避免浏览器里留着
        currentInput.value = '';
        passwordInput.value = '';
        confirmInput.value = '';
        usernameInput.value = data.username || usernameInput.value;
    });
})();
