(function () {
    const form = /** @type {HTMLFormElement} */ (document.getElementById('settings-form'));
    const errorBox = document.getElementById('error');
    const savedHint = document.getElementById('saved');

    const titleInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="site_title"]'));
    const descriptionInput = /** @type {HTMLInputElement} */ (form.querySelector('input[name="site_description"]'));
    const layoutSelect = /** @type {HTMLSelectElement} */ (document.getElementById('layout-select'));
    const fontSelect = /** @type {HTMLSelectElement} */ (document.getElementById('font-select'));
    const beianInput = /** @type {HTMLInputElement} */ (document.getElementById('beian-input'));
    const embedHostsInput = /** @type {HTMLTextAreaElement} */ (document.getElementById('embed-hosts-input'));

    function showError(message) {
        errorBox.textContent = message;
        errorBox.hidden = false;
    }

    // 字体列表来自服务端：只有真的生成了 woff2 的才会出现
    async function loadOptions() {
        try {
            const res = await fetch('/api/options');
            if (!res.ok) return;

            const data = await res.json();

            for (const font of data.fonts || []) {
                const option = document.createElement('option');
                option.value = font.id;
                option.textContent = font.label;
                fontSelect.appendChild(option);
            }
        } catch (err) {
            // 拿不到就只留“系统字体”
        }
    }

    async function load() {
        await loadOptions();

        const res = await fetch('/api/settings');
        if (!res.ok) throw new Error('加载失败');

        const settings = await res.json();
        titleInput.value = settings.site_title || '';
        descriptionInput.value = settings.site_description || '';
        layoutSelect.value = settings.site_layout || 'minimal';
        fontSelect.value = settings.site_font || '';
        beianInput.value = settings.site_beian || '';

        // 白名单：没配置过就显示当前生效的那几个，省得空白让人猜
        const options = await fetch('/api/options').then((res) => res.json()).catch(() => ({}));
        embedHostsInput.value = settings.embed_hosts || (options.embedHosts || []).join('\n');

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
                site_layout: layoutSelect.value,
                site_font: fontSelect.value,
                site_beian: beianInput.value.trim(),
                embed_hosts: embedHostsInput.value.trim(),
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
