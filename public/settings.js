(function () {
    const form = /** @type {HTMLFormElement} */ (document.getElementById('settings-form'));
    const errorBox = document.getElementById('error');
    const savedHint = document.getElementById('saved');

    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="site_title"]'));
    const descriptionInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="site_description"]'));

    function showError(message) {
        errorBox.textContent = message;
        errorBox.hidden = false;
    }

    async function load() {
        const res = await fetch('/api/settings');
        if (!res.ok) throw new Error('加载失败');

        const settings = await res.json();
        titleInput.value = settings.site_title || '';
        descriptionInput.value = settings.site_description || '';
        document.title = '站点设置 · ' + (settings.site_title || '我的博客');
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        errorBox.hidden = true;
        savedHint.hidden = true;

        const res = await fetch('/api/settings', {
            method: 'POST',
            body: new URLSearchParams({
                site_title: titleInput.value.trim(),
                site_description: descriptionInput.value.trim(),
            }),
        });

        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            showError(data.error || '保存失败');
            return;
        }

        savedHint.hidden = false;
        setTimeout(() => { savedHint.hidden = true; }, 2000);
    });

    load().catch((err) => showError('加载失败：' + err.message));
})();
