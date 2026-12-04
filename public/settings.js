(function () {
    const form = /** @type {HTMLFormElement} */ (document.getElementById('settings-form'));
    const errorBox = document.getElementById('error');
    const savedHint = document.getElementById('saved');

    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="site_title"]'));
    const descriptionInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="site_description"]'));
    const themeSelect = /** @type {HTMLSelectElement} */ (document.getElementById('theme-select'));
    const layoutSelect = /** @type {HTMLSelectElement} */ (document.getElementById('layout-select'));
    const beianInput = /** @type {HTMLInputElement} */ (document.getElementById('beian-input'));

    function showError(message) {
        errorBox.textContent = message;
        errorBox.hidden = false;
    }

    // 主题列表由服务端扫描 public/themes/ 得到，新增主题文件后重启即可看到
    async function loadOptions() {
        const res = await fetch('/api/options');
        if (!res.ok) return;

        const data = await res.json();

        for (const name of data.themes || []) {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            themeSelect.appendChild(option);
        }
    }

    async function load() {
        await loadOptions();

        const res = await fetch('/api/settings');
        if (!res.ok) throw new Error('加载失败');

        const settings = await res.json();
        titleInput.value = settings.site_title || '';
        descriptionInput.value = settings.site_description || '';
        themeSelect.value = settings.site_theme || '';
        layoutSelect.value = settings.site_layout || 'minimal';
        beianInput.value = settings.site_beian || '';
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
                site_theme: themeSelect.value,
                site_layout: layoutSelect.value,
                site_beian: beianInput.value.trim(),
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
