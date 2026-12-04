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

    /** 插入代码块：弹窗里选语言、粘代码，不用手打 ``` */
    function insertCodeBlock() {
        const selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);

        /** @type {any} */ (window).openCodeBlock({
            code: selected,
            onInsert: (fenced) => {
                const start = textarea.selectionStart;
                const end = textarea.selectionEnd;
                const needsNewline = start > 0 && textarea.value[start - 1] !== '\n';
                const snippet = (needsNewline ? '\n' : '') + fenced + '\n';

                textarea.focus();
                textarea.setRangeText(snippet, start, end, 'end');
                notifyChange();
            },
        });
    }

    /* --------------------------- 粘贴代码自动包起来 --------------------------- */

    /** 光标前面有几个 ```（奇数 = 已经在代码块里） */
    function insideFence() {
        const before = textarea.value.slice(0, textarea.selectionStart);
        const fences = (before.match(/^```/gm) || []).length;
        return fences % 2 === 1;
    }

    /** 粗略判断这段文本是不是代码 */
    function looksLikeCode(text) {
        if (text.split('\n').length < 2) return false;
        if (/^```/m.test(text)) return false;          // 已经带了围栏

        const hints = /(;\s*$|\{\s*$|\}\s*$|=>|\bfunction\b|\bdef\s|\bclass\s|\bimport\b|#include|\bSELECT\b|<[a-z][\w-]*>)/m;
        if (!hints.test(text)) return false;

        // 中文比例高的多半是文章，不是代码
        const cjk = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
        return cjk / Math.max(text.length, 1) < 0.15;
    }

    textarea.addEventListener('paste', (event) => {
        const clipboard = event.clipboardData;
        if (!clipboard) return;

        const text = clipboard.getData('text/plain');
        if (!text || !looksLikeCode(text) || insideFence()) return;

        // 自动包成代码块：不写语言，交给服务端猜
        event.preventDefault();

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const needsNewline = start > 0 && textarea.value[start - 1] !== '\n';
        const snippet = (needsNewline ? '\n' : '') + '```\n' + text.replace(/\n+$/, '') + '\n```\n';

        textarea.setRangeText(snippet, start, end, 'end');
        notifyChange();
    });

    function openImagePicker() {
        /** @type {any} */ (window).openMediaPicker((item) => {
            insertImage(item.original_name || item.name, item.url || '/uploads/' + item.filename);
        });
    }

    /* --------------------------- 嵌入视频 --------------------------- */

    /** 插入独立成块的 @embed 行，前后留空行才能被当成块 */
    function insertEmbed(line) {
        const value = textarea.value;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;

        const before = value.slice(0, start);
        const after = value.slice(end);

        let prefix = '';
        if (before.length > 0 && !before.endsWith('\n')) prefix = '\n\n';
        else if (before.length > 0 && !before.endsWith('\n\n')) prefix = '\n';

        const suffix = after.startsWith('\n') ? '\n' : '\n\n';

        textarea.focus();
        textarea.setRangeText(prefix + line + suffix, start, end, 'end');
        notifyChange();
    }

    /** 光标所在的那一行 */
    function currentLine() {
        const value = textarea.value;
        const start = textarea.selectionStart;
        const lineStart = value.lastIndexOf('\n', start - 1) + 1;

        let lineEnd = value.indexOf('\n', start);
        if (lineEnd === -1) lineEnd = value.length;

        return { lineStart, lineEnd, text: value.slice(lineStart, lineEnd) };
    }

    function openEmbedPicker() {
        const line = currentLine();
        // 光标停在已有的一行 @embed 上时，就是编辑它而不是再插一条
        const initial = /^\s*@embed\s+/.test(line.text) ? line.text.trim() : '';

        /** @type {any} */ (window).openEmbedDialog({
            initial,
            onInsert: (newLine) => {
                if (initial) {
                    textarea.focus();
                    textarea.setRangeText(newLine, line.lineStart, line.lineEnd, 'end');
                    notifyChange();
                    return;
                }

                insertEmbed(newLine);
            },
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

        // 预览区是刚插进来的 HTML，得重新给代码块绑定复制按钮
        /** @type {any} */ (window).enhanceCodeBlocks?.(previewBox);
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
        else if (action === 'embed') openEmbedPicker();
        else if (action === 'preview') togglePreview();
    });
})();
