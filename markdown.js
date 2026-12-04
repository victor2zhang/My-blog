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

/* ------------------------------ 代码高亮 ------------------------------ */

/**
 * 极简高亮：按"注释 / 字符串 / 数字 / 关键字"着色。
 *
 * 不是真正的语法分析，是**词法级**的着色——够好看，也不会认错。
 * 输出前每一段都会转义。
 */
const LANG_DEFS = {
    js: {
        words: 'const let var function return if else for while do switch case break continue class extends new this super async await try catch finally throw typeof instanceof in of delete void yield import export from default null true false undefined',
        line: '//',
        block: true,
    },
    ts: {
        words: 'const let var function return if else for while do switch case break continue class extends new this super async await try catch finally throw typeof instanceof in of delete void yield import export from default null true false undefined interface type enum implements readonly public private protected namespace declare as any unknown never',
        line: '//',
        block: true,
    },
    json: { words: 'true false null', line: null, block: false },
    python: {
        words: 'def class return if elif else for while in import from as pass raise try except finally with lambda yield global nonlocal assert del None True False and or not is break continue',
        line: '#',
        block: false,
    },
    bash: {
        words: 'if then else fi for do done case esac function return export local echo cd source while until',
        line: '#',
        block: false,
    },
    sql: {
        words: 'select from where insert into values update set delete create table drop alter join left right inner outer on group by order limit offset as and or not null is in like primary key foreign references distinct count sum avg min max',
        line: '--',
        block: true,
        flags: 'gi',
    },
    css: { words: 'important media supports root', line: null, block: true },
};

const LANG_ALIASES = {
    javascript: 'js',
    jsx: 'js',
    typescript: 'ts',
    tsx: 'ts',
    py: 'python',
    sh: 'bash',
    shell: 'bash',
    zsh: 'bash',
    postgres: 'sql',
    postgresql: 'sql',
    mysql: 'sql',
};

/** @type {Record<string, RegExp>} */
const PATTERN_CACHE = {};

function escapeRegex(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** @param {string} lang */
function getPattern(lang) {
    if (PATTERN_CACHE[lang]) return PATTERN_CACHE[lang];

    const def = LANG_DEFS[lang];
    if (!def) return null;

    const parts = [];

    // 注释必须在字符串前面，否则 // "abc" 会被当成字符串
    if (def.block) parts.push('(?<comment>/\\*[\\s\\S]*?\\*/)');
    if (def.line) parts.push(`(?<line>${escapeRegex(def.line)}[^\\n]*)`);

    parts.push('(?<string>"(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\'|`(?:[^`\\\\]|\\\\.)*`)');
    parts.push('(?<number>\\b\\d+(?:\\.\\d+)?\\b)');

    if (def.words) {
        const words = def.words.trim().split(/\s+/).map(escapeRegex).join('|');
        parts.push(`(?<keyword>\\b(?:${words})\\b)`);
    }

    const pattern = new RegExp(parts.join('|'), def.flags || 'g');
    PATTERN_CACHE[lang] = pattern;
    return pattern;
}

/** @param {string} code @param {string} lang */
function highlightCode(code, lang) {
    const key = LANG_ALIASES[lang] || lang;
    const pattern = getPattern(key);
    if (!pattern) return escapeHtml(code);
    const raw = String(code || '');
    let out = '';
    let last = 0;
    /** @type {RegExpExecArray|null} */
    let match;

    pattern.lastIndex = 0;

    while ((match = pattern.exec(raw)) !== null) {
        out += escapeHtml(raw.slice(last, match.index));

        const groups = /** @type {any} */ (match).groups || {};
        let cls = 'keyword';
        if (groups.comment || groups.line) cls = 'comment';
        else if (groups.string) cls = 'string';
        else if (groups.number) cls = 'number';

        out += `<span class="tok-${cls}">${escapeHtml(match[0])}</span>`;
        last = pattern.lastIndex;

        // 空匹配保护，避免死循环
        if (match.index === pattern.lastIndex) pattern.lastIndex += 1;
    }

    out += escapeHtml(raw.slice(last));
    return out;
}

const LANG_LABELS = {
    js: 'JavaScript',
    ts: 'TypeScript',
    python: 'Python',
    bash: 'Shell',
    sql: 'SQL',
    json: 'JSON',
    css: 'CSS',
};

/** 没写语言时猜一个（猜错只是颜色不对，不影响内容） */
function detectLanguage(code) {
    const text = String(code || '');

    if (/^\s*#!.*\b(bash|sh|zsh)\b/m.test(text)) return 'bash';
    if (/^\s*(def|class)\s+\w+.*:\s*$/m.test(text)) return 'python';
    if (/^\s*(import|from)\s+[\w.]+.*$/m.test(text) && /:\s*$/m.test(text)) return 'python';
    if (/\b(SELECT|INSERT\s+INTO|CREATE\s+TABLE|UPDATE\s+\w+\s+SET)\b/i.test(text)) return 'sql';
    if (/\b(const|let|var|function)\b/.test(text) || /=>/.test(text) || /\bconsole\.log\(/.test(text)) return 'js';
    if (/\b(echo|export)\b/.test(text) && /^\s*#/m.test(text)) return 'bash';

    return '';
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

/** 内嵌视频：@embed 后面可以跟地址，也可以直接跟整段 iframe 代码 */
const RE_EMBED = /^@embed\s+(.+)$/;

/**
 * 允许被 iframe 嵌入的域名白名单
 *
 * 只认这几个播放器地址：别的地址即使写成 @embed 也不会变成 iframe，
 * 否则就等于给了任何人在文章里塞任意页面的能力。
 */
const EMBED_HOSTS = [
    'player.bilibili.com',
    'www.youtube.com',
    'www.youtube-nocookie.com',
    'player.vimeo.com',
];

/** 实际生效的白名单：后台可以改，改完由 server 调 setEmbedHosts 更新 */
let activeEmbedHosts = EMBED_HOSTS.slice();

/**
 * 设置允许嵌入的域名（传空数组 = 回到内置默认）
 * @param {string[]} hosts
 */
function setEmbedHosts(hosts) {
    const list = Array.isArray(hosts)
        ? hosts.map((host) => String(host).trim().toLowerCase()).filter(Boolean)
        : [];

    activeEmbedHosts = list.length ? [...new Set(list)] : EMBED_HOSTS.slice();
}

/** @returns {string[]} */
function getEmbedHosts() {
    return activeEmbedHosts.slice();
}

/**
 * 校验内嵌地址
 * @param {string} raw
 * @returns {string} 合法就返回规范化地址，否则空串
 */
function safeEmbedUrl(raw) {
    // 兼容整段 iframe：把 src 抠出来
    let text = String(raw || '').trim();
    const iframeSrc = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(text);
    if (iframeSrc) text = iframeSrc[1].trim();

    // B站给的嵌入代码是协议相对地址（//player.bilibili.com/...），补成 https
    if (text.startsWith('//')) text = 'https:' + text;

    let url;

    try {
        url = new URL(text);
    } catch (err) {
        return '';
    }

    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (!activeEmbedHosts.includes(url.hostname.toLowerCase())) return '';

    return url.toString();
}

/**
 * 解析 @embed 后面那一串：可能是一整段 iframe，也可能是 "地址 说明"
 * @param {string} arg
 * @returns {{src: string, caption: string}}
 */
function parseEmbedArg(arg) {
    const text = String(arg || '').trim();

    // 整段 iframe 代码
    if (text.toLowerCase().startsWith('<iframe')) {
        return { src: safeEmbedUrl(text), caption: '' };
    }

    // 地址 + 可选说明
    const space = text.search(/\s/);
    const first = space === -1 ? text : text.slice(0, space);
    const rest = space === -1 ? '' : text.slice(space + 1).trim();

    return { src: safeEmbedUrl(first), caption: rest };
}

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

        // 内嵌视频：@embed 地址 [说明]，或者 @embed 整段 iframe 代码
        const embedMatch = RE_EMBED.exec(line.trim());
        if (embedMatch) {
            const { src, caption } = parseEmbedArg(embedMatch[1]);
            i += 1;

            if (!src) {
                // 地址不在白名单：明确告诉作者，而不是悄悄吞掉
                out.push(`<p class="embed-error">不支持的嵌入地址：${escapeHtml(embedMatch[1].slice(0, 120))}<br><small>只允许 ${activeEmbedHosts.join('、')}</small></p>`);
                continue;
            }

            const captionHtml = caption
                ? `<figcaption class="embed-caption">${escapeHtml(caption)}</figcaption>`
                : '';

            out.push(
                '<figure class="embed">\n' +
                `<div class="embed-frame"><iframe src="${escapeHtml(src)}" title="${escapeHtml(caption || '嵌入视频')}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"></iframe></div>\n` +
                captionHtml +
                '\n</figure>'
            );
            continue;
        }

        // 代码块
        if (RE_FENCE.test(line.trim())) {
            const declared = line.trim().slice(3).trim();
            const body = [];
            i += 1;
            while (i < lines.length && !RE_FENCE.test(lines[i].trim())) {
                body.push(lines[i]);
                i += 1;
            }
            i += 1; // 跳过结束的 ```

            const code = body.join('\n');
            // 没写语言就猜一个，猜不出就不高亮
            const lang = declared || detectLanguage(code);
            const key = LANG_ALIASES[lang] || lang;
            const label = LANG_LABELS[key] || (lang ? lang : '代码');
            const classAttr = lang ? ` class="lang-${escapeHtml(lang)}"` : '';

            // 外面的 figure 提供"语言标签 + 复制按钮"的标题栏
            out.push(
                '<figure class="code-figure">\n' +
                `<figcaption class="code-head"><span class="code-lang">${escapeHtml(label)}</span></figcaption>\n` +
                `<pre class="code-block"><code${classAttr}>${highlightCode(code, lang)}</code></pre>\n` +
                '</figure>'
            );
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

module.exports = {
    renderMarkdown, toPlainText, escapeHtml, safeUrl, highlightCode,
    safeEmbedUrl, EMBED_HOSTS, setEmbedHosts, getEmbedHosts,
};
