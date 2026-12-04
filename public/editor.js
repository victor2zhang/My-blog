/**
 * Markdown 编辑器工具栏
 *
 * - 粗体 / 斜体 / 行内代码 / 链接 / 引用 / 列表 / 标题
 * - 图片：从媒体库点选，直接插入 ![说明](地址)
 * - 预览：交给服务端渲染，保证和线上一致
 */
(function () {
    const textarea = /** @type {HTMLTextAreaElement} */ (document.getElementById('body-input'));
    const toolbar = document.querySelector('.editor-toolbar');
    const previewBox = document.getElementById('editor-preview');

    if (!textarea || !toolbar || !previewBox) return;

    function notifyChange() {
        textarea.dispatchEvent(new Event('input'));
    }

    /** 用新文本替换选中区域，并重新选中内容 */
    function replaceSelection(text, selectFrom, selectTo) {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;

        textarea.focus();
        textarea.setRangeText(text, start, end, 'end');

        if (typeof selectFrom === 'number') {
            textarea.setSelectionRange(start + selectFrom, start + (selectTo == null ? selectFrom : selectTo));
        }

        notifyChange();
    }

    function wrap(before, after, placeholder) {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const selected = textarea.value.slice(start, end) || placeholder;

        replaceSelection(before + selected + after, before.length, before.length + selected.length);
    }

    function prefixLines(prefix) {
        const value = textarea.value;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;

        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        let lineEnd = value.indexOf('\n', end);
        if (lineEnd === -1) lineEnd = value.length;

        const block = value.slice(lineStart, lineEnd);
        const lines = block.split('\n').map((line) => prefix + line).join('\n');

        textarea.focus();
        textarea.setRangeText(lines, lineStart, lineEnd, 'end');
        notifyChange();
    }

    function insertImage(name, url) {
        const alt = name || '图片';
        const start = textarea.selectionStart;
        const needsNewline = start > 0 && textarea.value[start - 1] !== '\n';
        const snippet = (needsNewline ? '\n' : '') + `![${alt}](${url})\n`;

        textarea.focus();
        textarea.setRangeText(snippet, start, textarea.selectionEnd, 'end');
        notifyChange();
    }

    /** 插入代码块：默认标 js，语言名选中方便改 */
    function insertCodeBlock() {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const selected = textarea.value.slice(start, end);

        const before = start > 0 && textarea.value[start - 1] !== '\n' ? '\n' : '';
        const lang = 'js';
        const snippet = before + '```' + lang + '\n' + (selected ? selected + '\n' : '') + '```\n';

        textarea.focus();
        textarea.setRangeText(snippet, start, end, 'end');

        // 选中语言名：想写 python / bash 直接打字覆盖
        const langStart = start + before.length + 3;
        textarea.setSelectionRange(langStart, langStart + lang.length);
        notifyChange();
    }

    function openImagePicker() {
        /** @type {any} */ (window).openMediaPicker((item) => {
            insertImage(item.original_name, '/uploads/' + item.filename);
        });
    }

    /* -------------------------------- 预览 -------------------------------- */

    async function togglePreview() {
        if (!previewBox.hidden) {
            previewBox.hidden = true;
            textarea.hidden = false;
            textarea.focus();
            return;
        }

        const res = await fetch('/api/preview', {
            method: 'POST',
            body: new URLSearchParams({ body: textarea.value }),
        });

        if (!res.ok) return;

        const data = await res.json();
        previewBox.innerHTML = data.html || '<p class="modal-hint">（还没有内容）</p>';
        previewBox.hidden = false;
        textarea.hidden = true;
    }

    /* ------------------------------- 工具栏 ------------------------------- */

    toolbar.addEventListener('click', (event) => {
        const button = /** @type {HTMLElement} */ (event.target).closest('[data-md]');
        if (!button) return;

        const action = button.getAttribute('data-md');

        if (action === 'bold') wrap('**', '**', '粗体文字');
        else if (action === 'italic') wrap('*', '*', '斜体文字');
        else if (action === 'code') wrap('`', '`', '代码');
        else if (action === 'codeblock') insertCodeBlock();
        else if (action === 'link') {
            const url = window.prompt('链接地址', 'https://');
            if (url) wrap('[', `](${url})`, '链接文字');
        } else if (action === 'h2') prefixLines('## ');
        else if (action === 'quote') prefixLines('> ');
        else if (action === 'ul') prefixLines('- ');
        else if (action === 'ol') prefixLines('1. ');
        else if (action === 'image') openImagePicker();
        else if (action === 'preview') togglePreview();
    });
})();
