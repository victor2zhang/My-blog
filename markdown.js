/**
 * 极简 Markdown 渲染器（零依赖）
 *
 * 支持的语法：
 *   标题 # ~ ######
 *   粗体 **x**  斜体 *x*  删除线 ~~x~~
 *   行内代码 `x`  代码块 ```...```
 *   链接 [文字](地址)  图片 ![说明](地址)
 *   无序列表 - / *   有序列表 1.
 *   引用 >   分隔线 ---
 *
 * 安全原则：**先整体转义，再套标记**。
 * 所以正文里的 <script> 永远是文字，不会被当成标签。
 */

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
}

/** 只放行常见协议，挡住 javascript: 之类 */
function safeUrl(raw) {
    const url = String(raw || '').trim();
    if (!url) return '#';
    if (/^(https?:\/\/|\/|#|mailto:)/i.test(url)) return url;
    return '#';
}

/* ------------------------------ 行内规则 ------------------------------ */

function inline(text) {
    let s = escapeHtml(text);

    // 图片必须在链接之前，否则 ![x](y) 会被链接规则先吃掉
    s = s.replace(
        /!\[([^\]]*)\]\(([^)\s]+)\)/g,
        (match, alt, src) => `<img class="post-image" src="${safeUrl(src)}" alt="${alt}" loading="lazy">`
    );

    s = s.replace(
        /\[([^\]]+)\]\(([^)\s]+)\)/g,
        (match, label, href) => `<a href="${safeUrl(href)}" rel="noopener">${label}</a>`
    );

    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

    return s;
}

/* ------------------------------ 块级规则 ------------------------------ */

const RE_HEADING = /^(#{1,6})(?:[ \t]+(.*)|([^\x20-\x7E].*))$/;
const RE_HR = /^(-{3,}|\*{3,}|_{3,})$/;
const RE_QUOTE = /^>\s?/;
const RE_UL = /^[-*+]\s+/;
const RE_OL = /^\d+\.\s+/;
const RE_FENCE = /^```/;

/**
 * @param {string} source
 * @returns {string} HTML
 */
function renderMarkdown(source) {
    const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        // 代码块
        if (RE_FENCE.test(line.trim())) {
            const body = [];
            i += 1;
            while (i < lines.length && !RE_FENCE.test(lines[i].trim())) {
                body.push(lines[i]);
                i += 1;
            }
            i += 1; // 跳过结束的 ```
            out.push(`<pre class="code-block"><code>${escapeHtml(body.join('\n'))}</code></pre>`);
            continue;
        }

        // 空行
        if (!line.trim()) {
            i += 1;
            continue;
        }

        // 标题
        const heading = RE_HEADING.exec(line);
        if (heading) {
            const level = heading[1].length;
            // 两种写法都收：# 后面有空格，或者后面直接跟非 ASCII 字符（中文习惯）
            const text = heading[2] != null ? heading[2] : heading[3];
            out.push(`<h${level}>${inline(text)}</h${level}>`);
            i += 1;
            continue;
        }

        // 分隔线
        if (RE_HR.test(line.trim())) {
            out.push('<hr>');
            i += 1;
            continue;
        }

        // 引用（内部递归渲染，支持多段）
        if (RE_QUOTE.test(line)) {
            const body = [];
            while (i < lines.length && RE_QUOTE.test(lines[i])) {
                body.push(lines[i].replace(RE_QUOTE, ''));
                i += 1;
            }
            out.push(`<blockquote>${renderMarkdown(body.join('\n'))}</blockquote>`);
            continue;
        }

        // 无序列表
        if (RE_UL.test(line)) {
            const items = [];
            while (i < lines.length && RE_UL.test(lines[i])) {
                items.push(lines[i].replace(RE_UL, ''));
                i += 1;
            }
            out.push(`<ul>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</ul>`);
            continue;
        }

        // 有序列表
        if (RE_OL.test(line)) {
            const items = [];
            while (i < lines.length && RE_OL.test(lines[i])) {
                items.push(lines[i].replace(RE_OL, ''));
                i += 1;
            }
            out.push(`<ol>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</ol>`);
            continue;
        }

        // 段落：连续的普通行，单个换行保留为 <br>
        const paragraph = [];
        while (
            i < lines.length &&
            lines[i].trim() &&
            !RE_HEADING.test(lines[i]) &&
            !RE_FENCE.test(lines[i].trim()) &&
            !RE_QUOTE.test(lines[i]) &&
            !RE_UL.test(lines[i]) &&
            !RE_OL.test(lines[i]) &&
            !RE_HR.test(lines[i].trim())
        ) {
            paragraph.push(lines[i]);
            i += 1;
        }

        const html = inline(paragraph.join('\n')).replace(/\n/g, '<br>');
        out.push(`<p>${html}</p>`);
    }

    return out.join('\n');
}

/** 去掉 Markdown 标记，得到纯文本（用于摘要、meta description） */
function toPlainText(source, max = 0) {
    let text = String(source || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        // 标题：后面是空白或中文都算（和标题渲染规则保持一致）
        .replace(/^#{1,6}[ \t]*(?=[^\x20-\x7E]|\s|$)/gm, '')
        .replace(/^>\s?/gm, '')
        .replace(/^[-*+]\s+/gm, '')
        .replace(/^\d+\.\s+/gm, '')
        .replace(/^[ \t]*[-*_]{3,}[ \t]*$/gm, '')
        .replace(/[*_~`]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (max > 0 && text.length > max) text = text.slice(0, max) + '…';
    return text;
}

module.exports = { renderMarkdown, toPlainText, escapeHtml, safeUrl };
