/**
 * 正文渲染：把纯文本里的 ![alt](url) 变成真正的图片，其余原样显示。
 *
 * 不拼 HTML 字符串——全部用 DOM 接口构建，天然免疫 XSS。
 */
(function () {
    const IMAGE_PATTERN = /!\[([^\]]*)\]\(([^)\s]+)\)/g;

    /**
     * @param {HTMLElement} container
     * @param {string} text
     */
    function renderContent(container, text) {
        container.textContent = '';

        const source = String(text || '');
        let lastIndex = 0;
        let match;

        IMAGE_PATTERN.lastIndex = 0;

        while ((match = IMAGE_PATTERN.exec(source)) !== null) {
            if (match.index > lastIndex) {
                container.appendChild(document.createTextNode(source.slice(lastIndex, match.index)));
            }

            const img = document.createElement('img');
            img.src = match[2];
            img.alt = match[1];
            img.className = 'post-image';
            img.loading = 'lazy';

            container.appendChild(img);
            lastIndex = IMAGE_PATTERN.lastIndex;
        }

        if (lastIndex < source.length) {
            container.appendChild(document.createTextNode(source.slice(lastIndex)));
        }
    }

    /** @type {any} */ (window).renderContent = renderContent;
})();
