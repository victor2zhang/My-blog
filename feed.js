/**
 * RSS 2.0 全文订阅源
 *
 * 个人博客的惯例是全文——订阅者不用点回来。
 * 代价是正文里的相对地址要改成绝对地址，否则阅读器里图片全裂。
 */
const { renderMarkdown, escapeHtml } = require('./markdown.js');

/** 一次最多放多少篇，避免 feed 无限膨胀 */
const MAX_ITEMS = 20;

/** 把 /uploads/x.png 这种站内地址补成完整地址 */
function absoluteUrl(url, siteUrl) {
    const value = String(url || '');
    if (!value) return value;
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith('//')) return 'https:' + value;
    if (value.startsWith('/')) return siteUrl + value;
    return value;
}

/** 正文 HTML 里的 href/src 全部补成绝对地址 */
function absolutizeHtml(html, siteUrl) {
    return String(html).replace(
        /(src|href)="(\/(?!\/)[^"]*)"/g,
        (whole, attr, path) => `${attr}="${siteUrl}${path}"`
    );
}

/** ISO 时间 → RFC 822（RSS 要求） */
function toRfc822(value) {
    const date = value ? new Date(value) : new Date();
    const safe = Number.isNaN(date.getTime()) ? new Date() : date;
    return safe.toUTCString();
}

/**
 * @param {{ siteTitle: string, siteDescription: string, siteUrl: string, posts: any[] }} options
 */
function renderFeed({ siteTitle, siteDescription, siteUrl, posts }) {
    const items = posts.slice(0, MAX_ITEMS).map((post) => {
        const link = `${siteUrl}/p/${post.id}`;
        const content = absolutizeHtml(renderMarkdown(String(post.body || '')), siteUrl);

        return `<item>
  <title>${escapeHtml(post.title)}</title>
  <link>${escapeHtml(link)}</link>
  <guid isPermaLink="true">${escapeHtml(link)}</guid>
  <pubDate>${toRfc822(post.published_at)}</pubDate>
  <description>${escapeHtml(content)}</description>
</item>`;
    }).join('\n');

    const lastBuildDate = toRfc822(posts[0] && posts[0].published_at);

    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${escapeHtml(siteTitle)}</title>
  <link>${escapeHtml(siteUrl + '/')}</link>
  <description>${escapeHtml(siteDescription || '')}</description>
  <language>zh-CN</language>
  <lastBuildDate>${lastBuildDate}</lastBuildDate>
  <atom:link href="${escapeHtml(siteUrl + '/feed.xml')}" rel="self" type="application/rss+xml"/>
${items}
</channel>
</rss>
`;
}

module.exports = { renderFeed, absoluteUrl, absolutizeHtml, toRfc822 };
