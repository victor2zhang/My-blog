/**
 * 服务端渲染：公开页面直接生成完整 HTML。
 *
 * 为什么只给公开页面做 SSR：
 * - 搜索引擎和分享卡片需要真实的 HTML（CSR 的空壳抓不到内容）
 * - 后台只有自己用，SPA 的交互体验更好，没必要 SSR
 */

const { renderMarkdown, toPlainText, escapeHtml } = require('./markdown.js');

const SITE_FALLBACK = '我的博客';

/** 正文：按 Markdown 渲染（内部先转义再套标记） */
function renderBody(text) {
    return renderMarkdown(text);
}

/** 从正文里找第一张图，当列表缩略图 */
function extractThumbnail(body) {
    const match = /!\[[^\]]*\]\(([^)\s]+)\)/.exec(String(body || ''));
    return match ? match[1] : '';
}

/** 去掉 Markdown 标记，截一段纯文本摘要 */
function makeExcerpt(body, max = 90) {
    return toPlainText(body, max);
}

/** '2026-12-03 12:25:15' → '2026.12.03' */
function formatDate(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';

    const date = raw.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.replace(/-/g, '.') : '';
}

/**
 * 字体样式：只声明当前选中的那一套，另一套不会被下载
 * @param {{ family: string, file: string }|null|undefined} font
 */
function fontStyleTag(font) {
    if (!font) return '';

    return `
    <style>
@font-face {
  font-family: "${font.family}";
  src: url("/fonts/${font.file}") format("woff2");
  font-display: swap;
}
:root { --font-serif: "${font.family}", "Noto Serif SC", "Songti SC", "STSong", serif; }
    </style>`;
}

/**
 * 首页头图样式：覆盖主题里的 --hero-image
 * @param {string|undefined|null} hero
 */
function heroStyleTag(hero) {
    if (!hero) return '';

    // 只留简单 URL 字符，别让它把 CSS 写坏
    const safe = String(hero).replace(/["'()\\\s]/g, '');
    if (!safe) return '';

    return `
    <style>
:root { --hero-image: url("${safe}"); }
    </style>`;
}

/**
 * 页面外壳：标题、描述、canonical、Open Graph、布局与主题
 * @param {{ title: string, description: string, body: string, canonical?: string, type?: string, layout?: string, themeFile?: string, footer?: string, font?: any, hero?: string }} options
 */
function htmlShell({ title, description, body, canonical, type, layout, themeFile, footer, font, hero }) {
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
${meta}    <link rel="stylesheet" href="/style.css">${themeLink}${fontStyleTag(font)}${heroStyleTag(hero)}
    <link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml">
    <script src="/theme.js"></script>
</head>
<body>
${body}
${footer || ''}
<script src="/reading.js"></script>
<script src="/code-block-ui.js"></script>
</body>
</html>
`;
}
/* ------------------------------- 页脚 ------------------------------- */

/**
 * 页脚：全部文章 + 分类入口 + 固定页 + RSS + 备案号
 * @param {{ siteTitle: string, categories?: any[], pages?: any[], beian?: string, police?: string }} options
 */
function renderFooter({ siteTitle, categories, pages, beian, police }) {
    const year = new Date().getFullYear();

    const pageLinks = (pages || [])
        .map((page) => `<a href="/${escapeHtml(page.slug)}">${escapeHtml(page.title)}</a>`)
        .join('');

    const catLinks = (categories || [])
        .filter((category) => Number(category.post_count) > 0)
        .slice(0, 6)
        .map((category) => `<a href="/category/${escapeHtml(category.slug)}">${escapeHtml(category.name)}</a>`)
        .join('');

    // ICP 备案号必须链到工信部
    const icpHtml = beian
        ? `<a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener">${escapeHtml(beian)}</a>`
        : '';

    // 公安备案号要带查询参数：只有数字部分
    const policeDigits = String(police || '').replace(/\D/g, '');
    const policeHtml = police
        ? `<a href="https://beian.mps.gov.cn/#/query/webSearch?code=${encodeURIComponent(policeDigits)}" target="_blank" rel="noopener">${escapeHtml(police)}</a>`
        : '';

    const filings = [icpHtml, policeHtml].filter(Boolean).join('<span class="footer-dot">·</span>');

    return `<footer class="site-footer">
  <div class="footer-inner">
    <p class="footer-brand">© ${year} ${escapeHtml(siteTitle)}</p>
    <nav class="footer-nav">
      <a href="/home">全部文章</a>
      ${catLinks}
      ${pageLinks}
      <a href="/feed.xml">RSS</a>
    </nav>
    ${filings ? `<p class="footer-beian">${filings}</p>` : ''}
  </div>
</footer>`;
}

/* ---------------------------- 列表项（共用） ---------------------------- */

/**
 * 把文章数组渲染成一串 <li>，首页 / 分类页 / 标签页共用
 * @param {any[]} posts
 */
function renderPostItems(posts) {
    return posts.map((post) => {
        const date = formatDate(post.published_at);
        const category = post.category
            ? `<a class="cat" href="/category/${escapeHtml(post.category_slug || '')}">${escapeHtml(post.category)}</a>`
            : '';
        const pending = post.has_draft
            ? '<span class="badge pending">有改动</span>'
            : '';
        const pinned = post.pinned
            ? '<span class="badge pinned">置顶</span>'
            : '';

        // 封面优先用手动指定的，没指定就取正文第一张图
        const thumbnail = post.cover || extractThumbnail(post.body);
        const excerpt = post.summary || makeExcerpt(post.body);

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
                    <p class="post-meta">${pinned}${date ? `<time>${date}</time>` : ''}${category}${pending}</p>
                    ${excerptHtml}
                </div>
            </li>`;
    }).join('');
}

/** 分页条：只有一页时不渲染 */
function renderPagination({ page, totalPages, basePath }) {
    if (totalPages <= 1) return '';

    const base = basePath.replace(/\/+$/, '');
    const link = (n) => (n === 1 ? base + '/' : `${base}/page/${n}`);

    const parts = [];

    if (page > 1) {
        parts.push(`<a href="${link(page - 1)}" rel="prev">← 上一页</a>`);
    }

    parts.push(`<span class="page-now">${page} / ${totalPages}</span>`);

    if (page < totalPages) {
        parts.push(`<a href="${link(page + 1)}" rel="next">下一页 →</a>`);
    }

    return `<nav class="pagination">${parts.join('')}</nav>`;
}

/** 登录后的管理条（首页和列表页共用） */
function renderAdminBar(user) {
    if (!user) return '';

    return `<div class="admin-bar">
            <span>${escapeHtml(user.username)}</span>
            <a href="/admin">管理</a>
            <a href="/new">写文章</a>
            <form method="post" action="/logout" class="inline-form"><button type="submit">退出</button></form>
        </div>`;
}

/* ------------------------------- 落地页 ------------------------------- */

/**
 * 根路径的封面页：一张大图 + 站名 + 一个入口
 *
 * 按 taste skill 的规则：一屏只放这一件事，图下不写说明，只有一个主动作。
 * 手机端不出图（用纯色底），只留文字和按钮。
 *
 * @param {{ siteTitle: string, siteDescription: string, hero?: string, siteUrl: string, themeFile?: string, font?: any }} options
 */
function renderLandingPage({ siteTitle, siteDescription, hero, siteUrl, themeFile, font }) {
    const site = siteTitle || SITE_FALLBACK;

    const body = `<main class="landing">
    <div class="landing-inner">
        <p class="landing-kicker">${escapeHtml(siteDescription || '个人博客')}</p>
        <h1 class="landing-title">${escapeHtml(site)}</h1>
        <a class="landing-enter" href="/home">
            <span>进入网站</span>
            <span class="landing-arrow" aria-hidden="true">→</span>
        </a>
    </div>
</main>`;

    return htmlShell({
        title: site,
        description: siteDescription || '',
        body,
        canonical: siteUrl + '/',
        type: 'website',
        layout: 'minimal',
        themeFile,
        font,
        hero,
    });
}

/* ------------------------------- 首页 ------------------------------- */

/**
 * @param {{ siteTitle: string, siteDescription: string, posts: any[], user: any, siteUrl: string, layout?: string, themeFile?: string, page?: number, totalPages?: number, footer?: string, categories?: any[], tags?: any[], font?: any, hero?: string }} options
 */
function renderHomePage({ siteTitle, siteDescription, posts, user, siteUrl, layout, themeFile, page = 1, totalPages = 1, footer, categories = [], tags = [], font, hero }) {
    const site = siteTitle || SITE_FALLBACK;
    const adminBar = renderAdminBar(user);
    const items = renderPostItems(posts);
    const pagination = renderPagination({ page, totalPages, basePath: '/home' });

    /* 侧栏内容：分类做成可展开的下拉，标签带篇数 */
    const categoryBlocks = categories
        .filter((category) => Number(category.post_count) > 0)
        .map((category) => {
            const postLinks = (category.posts || [])
                .map((post) => `<li><a href="/p/${post.id}">${escapeHtml(post.title)}</a></li>`)
                .join('');

            return `<details class="side-cat">
                <summary>
                    <a class="side-name" href="/category/${escapeHtml(category.slug)}">${escapeHtml(category.name)}</a>
                    <span class="side-count">${category.post_count}</span>
                </summary>
                <ul class="side-posts">
                    ${postLinks || '<li class="side-empty">这个分类下还没有文章</li>'}
                    <li class="side-more"><a href="/category/${escapeHtml(category.slug)}">查看全部 →</a></li>
                </ul>
            </details>`;
        })
        .join('');

    const tagLinks = tags
        .filter((tag) => Number(tag.post_count) > 0)
        .map((tag) => `<a href="/tag/${escapeHtml(tag.slug)}">${escapeHtml(tag.name)}<span class="side-tag-count">${tag.post_count}</span></a>`)
        .join('');

    const sidebar = `<button type="button" class="drawer-toggle" id="drawer-toggle" aria-controls="home-side" aria-expanded="false" aria-label="展开分类与标签">
    <span class="drawer-arrow">›</span>
</button>
<aside class="home-side" id="home-side" aria-label="分类与标签">
    <div class="side-block">
        <h2 class="side-title">分类</h2>
        ${categoryBlocks || '<p class="side-empty">还没有分类</p>'}
    </div>
    <div class="side-block">
        <h2 class="side-title">标签</h2>
        <div class="side-tags">${tagLinks || '<span class="side-empty">还没有标签</span>'}</div>
    </div>
</aside>`;

    // 手机上不用抽屉：一条折叠条就够了（分类下拉复用同一份内容）
    const mobileCategories = `<details class="mobile-cats">
        <summary>分类</summary>
        <div class="mobile-cats-body">${categoryBlocks || '<p class="side-empty">还没有分类</p>'}</div>
    </details>`;

    const body = `<div class="wrap home-wrap">
${adminBar}<header class="site-header">
    <h1 id="site-title"><a href="/home">${escapeHtml(site)}</a></h1>
    ${siteDescription ? `<p class="site-desc">${escapeHtml(siteDescription)}</p>` : ''}
</header>
<div class="home-columns">
    <div class="home-main">
        ${mobileCategories}
        <main>
            <ul id="post-list">${items || '<li class="empty">还没有文章</li>'}</ul>
            ${pagination}
        </main>
    </div>
</div>
</div>
${sidebar}
<script src="/site-drawer.js"></script>`;

    return htmlShell({
        title: site,
        description: siteDescription || '',
        body,
        canonical: siteUrl + (page > 1 ? `/page/${page}` : '/'),
        type: 'website',
        layout,
        themeFile,
        font,
        hero,
        footer,
    });
}

/* ---------------------------- 分类页 / 标签页 ---------------------------- */

/**
 * @param {{ siteTitle: string, kind: 'category'|'tag', name: string, posts: any[], total: number, page: number, totalPages: number, basePath: string, user: any, siteUrl: string, layout?: string, themeFile?: string, footer?: string, font?: any }} options
 */
function renderListPage({ siteTitle, kind, name, posts, total, page, totalPages, basePath, user, siteUrl, layout, themeFile, footer, font }) {
    const site = siteTitle || SITE_FALLBACK;
    const adminBar = renderAdminBar(user);
    const items = renderPostItems(posts);
    const pagination = renderPagination({ page, totalPages, basePath });

    const kicker = kind === 'category' ? '分类' : '标签';
    const pageSuffix = page > 1 ? ` · 第 ${page} 页` : '';
    const title = `${name}${pageSuffix} · ${site}`;

    // 分类和标签是两种东西：分类是"归属"，标签是"跨分类的标记"
    const isCategory = kind === 'category';
    const titleHtml = isCategory
        ? escapeHtml(name)
        : `<span class="list-hash">#</span>${escapeHtml(name)}`;

    const note = isCategory
        ? `这个分类下的全部文章，共 ${total} 篇${pageSuffix}。`
        : `带这个标签的文章，可能来自不同分类，共 ${total} 篇${pageSuffix}。`;

    const body = `<div class="wrap list-page list-${kind}">
${adminBar}<header class="list-header">
    <p class="list-kicker">${kicker}</p>
    <h1 class="list-title">${titleHtml}</h1>
    <p class="list-note">${note}</p>
</header>
<main>
    <ul id="post-list">${items || '<li class="empty">这个' + kicker + '下还没有文章</li>'}</ul>
    ${pagination}
    <p class="back"><a href="/home">← 返回首页</a></p>
</main>
</div>`;

    return htmlShell({
        title,
        description: `${kicker}「${name}」下的全部文章，共 ${total} 篇。`,
        body,
        canonical: siteUrl + (page > 1 ? `${basePath}/page/${page}` : basePath),
        type: 'website',
        layout,
        themeFile,
        font,
        footer,
    });
}

/* ----------------------------- 文章详情 ----------------------------- */

/**
 * @param {{ siteTitle: string, post: any, tags: {name: string, slug?: string}[], user: any, isPreview?: boolean, siteUrl: string, layout?: string, themeFile?: string, footer?: string, font?: any }} options
 */
function renderPostPage({ siteTitle, post, tags, user, isPreview, siteUrl, layout, themeFile, footer, font }) {
    const site = siteTitle || SITE_FALLBACK;

    let draftBadge = '';
    if (isPreview) {
        draftBadge = '<p class="draft-badge">草稿预览 · 只有你能看到，线上仍是旧版本</p>';
    } else if (post.status === 'draft') {
        draftBadge = '<p class="draft-badge">草稿 · 从未发布，别人访问是 404</p>';
    }

    const actions = user
        ? `<div class="article-actions">
                <a class="btn" href="/edit/${post.id}">编辑这篇文章</a>
                <a class="btn btn-secondary" href="/admin">管理后台</a>
            </div>`
        : '';

    const date = formatDate(post.published_at);

    // 「分类」「标签」各占一行；用胶囊和箭头暗示它们能点
    const taxRows = [];

    if (post.category) {
        taxRows.push(`<div class="tax-row">
        <span class="tax-label">分类</span>
        <a class="tax-chip" href="/category/${escapeHtml(post.category_slug || '')}">${escapeHtml(post.category)}</a>
    </div>`);
    }

    if (tags.length) {
        const chips = tags
            .map((tag) => (tag.slug
                ? `<a class="tax-chip" href="/tag/${escapeHtml(tag.slug)}">${escapeHtml(tag.name)}</a>`
                : `<span class="tax-chip tax-chip-plain">${escapeHtml(tag.name)}</span>`))
            .join('');

        taxRows.push(`<div class="tax-row">
        <span class="tax-label">标签</span>
        ${chips}
    </div>`);
    }

    const taxonomy = taxRows.length
        ? `<div class="post-taxonomy">${taxRows.join('')}</div>`
        : '';

    const summary = post.summary || toPlainText(post.body, 120);

    const body = `<div class="wrap">
<main class="article">
    <p class="back"><a href="/home">← 返回首页</a></p>
    ${draftBadge}
    <h1 id="post-title">${escapeHtml(post.title)}</h1>
    <p class="post-meta">${date ? `<time>${date}</time>` : ''}</p>
    ${taxonomy}
    <div id="post-body">${renderBody(post.body)}</div>
    ${actions}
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
        font,
        footer,
    });
}

/* ----------------------------- 独立页面 ----------------------------- */

/**
 * @param {{ siteTitle: string, page: any, isPreview?: boolean, user?: any, siteUrl: string, layout?: string, themeFile?: string, footer?: string, font?: any }} options
 */
function renderPagePage({ siteTitle, page, isPreview, user, siteUrl, layout, themeFile, footer, font }) {
    const site = siteTitle || SITE_FALLBACK;

    let badge = '';
    if (isPreview) {
        badge = '<p class="draft-badge">草稿预览 · 只有你能看到，线上仍是旧版本</p>';
    } else if (page.status === 'draft') {
        badge = '<p class="draft-badge">草稿 · 从未发布，别人访问是 404</p>';
    }

    const actions = user
        ? `<div class="article-actions">
                <a class="btn" href="/admin/pages">编辑这个页面</a>
                <a class="btn btn-secondary" href="/admin">管理后台</a>
            </div>`
        : '';

    const summary = toPlainText(page.body, 120);

    const body = `<div class="wrap">
<main class="article">
    <p class="back"><a href="/home">← 返回首页</a></p>
    ${badge}
    <h1 id="page-title">${escapeHtml(page.title)}</h1>
    <div id="page-body">${renderBody(page.body)}</div>
    ${actions}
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
        font,
        footer,
    });
}

/* -------------------------------- 404 -------------------------------- */

function renderNotFound(siteTitle) {
    const site = siteTitle || SITE_FALLBACK;

    const body = `<div class="wrap">
<main class="article">
    <p class="back"><a href="/home">← 返回首页</a></p>
    <h1>404</h1>
    <p>这个页面不存在，或者已经被删除了。</p>
</main>
</div>`;

    return htmlShell({ title: `页面不存在 · ${site}`, description: '', body });
}

module.exports = {
    escapeHtml,
    renderBody,
    renderLandingPage,
    renderHomePage,
    renderListPage,
    renderPostPage,
    renderPagePage,
    renderFooter,
    renderNotFound,
};
