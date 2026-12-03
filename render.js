/**
 * 服务端渲染：公开页面直接生成完整 HTML。
 *
 * 为什么只给公开页面做 SSR：
 * - 搜索引擎和分享卡片需要真实的 HTML（CSR 的空壳抓不到内容）
 * - 后台只有自己用，SPA 的交互体验更好，没必要 SSR
 */

const SITE_FALLBACK = '我的博客';

/** 转义，任何变量进 HTML 之前都要过这一道 */
function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
}

/**
 * 正文：先整体转义，再把 ![alt](url) 换成 img。
 * 先转义再替换，所以 src/alt 里的引号已经被处理过，不会逃逸出属性。
 */
function renderBody(text) {
    const escaped = escapeHtml(text || '');
    return escaped.replace(
        /!\[([^\]]*)\]\(([^)\s]+)\)/g,
        (match, alt, src) => `<img class="post-image" src="${src}" alt="${alt}" loading="lazy">`
    );
}

/** 从正文里找第一张图，当列表缩略图 */
function extractThumbnail(body) {
    const match = /!\[[^\]]*\]\(([^)\s]+)\)/.exec(String(body || ''));
    return match ? match[1] : '';
}

/** 去掉图片语法和多余空白，截一段摘要 */
function makeExcerpt(body, max = 90) {
    const text = String(body || '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    return text.length > max ? text.slice(0, max) + '…' : text;
}

/** '2026-12-03 12:25:15' → '2026.12.03' */
function formatDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';

    const date = raw.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.replace(/-/g, '.') : '';
}

/**
 * 页面外壳：标题、描述、canonical、Open Graph、布局与主题
 * @param {{ title: string, description: string, body: string, canonical?: string, type?: string, layout?: string, themeFile?: string }} options
 */
function htmlShell({ title, description, body, canonical, type, layout, themeFile }) {
    const meta = canonical
        ? `    <link rel="canonical" href="${escapeHtml(canonical)}">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:type" content="${type || 'website'}">
    <meta property="og:url" content="${escapeHtml(canonical)}">
`
        : '';

    const layoutAttr = layout ? ` data-layout="${escapeHtml(layout)}"` : '';
    const themeLink = themeFile
        ? `\n    <link rel="stylesheet" href="/themes/${escapeHtml(themeFile)}">`
        : '';

    return `<!DOCTYPE html>
<html lang="zh-CN"${layoutAttr}>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}">
${meta}    <link rel="stylesheet" href="/style.css">${themeLink}
    <script src="/theme.js"></script>
</head>
<body>
${body}
</body>
</html>
`;
}

/* ------------------------------- 首页 ------------------------------- */

/**
 * @param {{ siteTitle: string, siteDescription: string, posts: any[], user: any, siteUrl: string, layout?: string, themeFile?: string }} options
 */
function renderHomePage({ siteTitle, siteDescription, posts, user, siteUrl, layout, themeFile }) {
    const site = siteTitle || SITE_FALLBACK;

    // 访客看不到任何入口；只有登录后才出现管理条
    const adminBar = user
        ? `<div class="admin-bar">
            <span>${escapeHtml(user.username)}</span>
            <a href="/admin">管理</a>
            <a href="/new">写文章</a>
            <form method="post" action="/logout" class="inline-form"><button type="submit">退出</button></form>
        </div>`
        : '';

    const items = posts.map((post) => {
        const date = formatDate(post.published_at);
        const category = post.category
            ? `<span class="cat">${escapeHtml(post.category)}</span>`
            : '';
        const pending = post.has_draft
            ? '<span class="badge pending">有改动</span>'
            : '';

        const thumbnail = extractThumbnail(post.body);
        const excerpt = makeExcerpt(post.body);

        // 缩略图、摘要都输出，具体显不显示交给 CSS 的 data-layout 决定
        const thumbHtml = thumbnail
            ? `<a class="post-thumb" href="/p/${post.id}" tabindex="-1" aria-hidden="true"><img src="${escapeHtml(thumbnail)}" alt="" loading="lazy"></a>`
            : '';

        const excerptHtml = excerpt
            ? `<p class="post-excerpt">${escapeHtml(excerpt)}</p>`
            : '';

        return `<li class="post-item">
                ${thumbHtml}
                <div class="post-body-wrap">
                    <a class="post-link" href="/p/${post.id}">${escapeHtml(post.title)}</a>
                    <p class="post-meta">${date ? `<time>${date}</time>` : ''}${category}${pending}</p>
                    ${excerptHtml}
                </div>
            </li>`;
    }).join('');

    const body = `<div class="wrap">
${adminBar}<header class="site-header">
    <h1 id="site-title"><a href="/">${escapeHtml(site)}</a></h1>
    ${siteDescription ? `<p class="site-desc">${escapeHtml(siteDescription)}</p>` : ''}
</header>
<main>
    <ul id="post-list">${items || '<li class="empty">还没有文章</li>'}</ul>
</main>
</div>`;

    return htmlShell({
        title: site,
        description: siteDescription || '',
        body,
        canonical: siteUrl + '/',
        type: 'website',
        layout,
        themeFile,
    });
}

/* ----------------------------- 文章详情 ----------------------------- */

/**
 * @param {{ siteTitle: string, post: any, tags: string[], user: any, isPreview?: boolean, siteUrl: string, layout?: string, themeFile?: string }} options
 */
function renderPostPage({ siteTitle, post, tags, user, isPreview, siteUrl, layout, themeFile }) {
    const site = siteTitle || SITE_FALLBACK;

    let draftBadge = '';
    if (isPreview) {
        draftBadge = '<p class="draft-badge">草稿预览 · 只有你能看到，线上仍是旧版本</p>';
    } else if (post.status === 'draft') {
        draftBadge = '<p class="draft-badge">草稿 · 从未发布，别人访问是 404</p>';
    }

    const actions = user
        ? `<div class="admin-bar">
                <a href="/edit/${post.id}">编辑</a>
                <a href="/admin">管理</a>
           </div>`
        : '';

    const date = formatDate(post.published_at);

    const tagLine = tags.length
        ? `<p id="post-tags">${tags.map((t) => '#' + escapeHtml(t)).join('  ')}</p>`
        : '';

    const summary = String(post.body || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').slice(0, 120);

    const body = `<div class="wrap">
${actions}<main class="article">
    <p class="back"><a href="/">← 返回首页</a></p>
    ${draftBadge}
    <h1 id="post-title">${escapeHtml(post.title)}</h1>
    <p class="post-meta">${date ? `<time>${date}</time>` : ''}</p>
    <div id="post-body">${renderBody(post.body)}</div>
    ${tagLine}
</main>
</div>`;

    return htmlShell({
        title: `${post.title} · ${site}`,
        description: summary,
        body,
        canonical: `${siteUrl}/p/${post.id}`,
        type: 'article',
        layout,
        themeFile,
    });
}

/* ----------------------------- 独立页面 ----------------------------- */

/**
 * @param {{ siteTitle: string, page: any, isPreview?: boolean, siteUrl: string, layout?: string, themeFile?: string }} options
 */
function renderPagePage({ siteTitle, page, isPreview, siteUrl, layout, themeFile }) {
    const site = siteTitle || SITE_FALLBACK;

    let badge = '';
    if (isPreview) {
        badge = '<p class="draft-badge">草稿预览 · 只有你能看到，线上仍是旧版本</p>';
    } else if (page.status === 'draft') {
        badge = '<p class="draft-badge">草稿 · 从未发布，别人访问是 404</p>';
    }

    const summary = String(page.body || '').slice(0, 120);

    const body = `<div class="wrap">
<main class="article">
    <p class="back"><a href="/">← 返回首页</a></p>
    ${badge}
    <h1 id="page-title">${escapeHtml(page.title)}</h1>
    <div id="page-body">${renderBody(page.body)}</div>
</main>
</div>`;

    return htmlShell({
        title: `${page.title} · ${site}`,
        description: summary,
        body,
        canonical: `${siteUrl}/${page.slug}`,
        type: 'article',
        layout,
        themeFile,
    });
}

/* -------------------------------- 404 -------------------------------- */

function renderNotFound(siteTitle) {
    const site = siteTitle || SITE_FALLBACK;

    const body = `<div class="wrap">
<main class="article">
    <p class="back"><a href="/">← 返回首页</a></p>
    <h1>404</h1>
    <p>这个页面不存在，或者已经被删除了。</p>
</main>
</div>`;

    return htmlShell({ title: `页面不存在 · ${site}`, description: '', body });
}

module.exports = {
    escapeHtml,
    renderBody,
    renderHomePage,
    renderPostPage,
    renderPagePage,
    renderNotFound,
};
