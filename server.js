const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { listPosts, createPost, getPostById, getPostRow, getPostPreview,
        savePostDraft, publishPost, deletePost, setPostPinned, queryPublishedPosts,
        findUserByUserName, getUserById, updateUserAccount,
        listCategories, getCategoryById, getCategoryBySlug, setCategorySlug,
        createCategory, renameCategory, deleteCategory,
        listTags, findOrCreateTag, renameTag, deleteTag, getTagsByPost, setPostTags, getTagBySlug,
        getTagSlugByName,
        listPages, getPageRow, getPageRowById, getPublishedPage, getPagePreview,
        createPage, savePageDraft, publishPage, deletePage,
        getAllSettings, setSetting,
        listMedia, getMediaById, createMedia, deleteMedia,
        getSetting } = require('./db.js');
const { renderPostPage, renderPagePage, renderNotFound, renderLandingPage, renderHomePage, renderListPage, renderFooter, escapeHtml } = require('./render.js');
const { renderFeed } = require('./feed.js');
const { renderMarkdown } = require('./markdown.js');
const { setEmbedHosts, getEmbedHosts } = require('./markdown.js');
const { hashPassword, verifyPassword, createSession, getSessionUserId, destroySession, destroyOtherSessions } = require('./auth.js');

const port = 3002;

const PUBLIC_DIR = path.join(__dirname,'public');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads');
const THEMES_DIR = path.join(PUBLIC_DIR, 'themes');

// 上传目录 / 主题目录不存在就建一个（幂等）
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(THEMES_DIR, { recursive: true });

const LAYOUTS = ['minimal', 'magazine', 'card'];

/** 主题收敛后只剩一套，没设置时默认用它 */
const DEFAULT_THEME = 'editorial';

/** 首页封面的默认图（后台可以替换） */
const DEFAULT_HERO = '/assets/hero-ink.jpg';

/**
 * 可选的标题字体：每套都是单独子集化的 woff2，只加载选中的那一套
 * 文件不存在时自动从列表里消失，页面退回系统字体
 */
const FONTS = [
    { id: 'song', label: '思源宋体', family: 'SiteSong', file: 'song.woff2' },
    { id: 'kai', label: '霞鹜文楷', family: 'SiteKai', file: 'kai.woff2' },
];

/** 已经生成好的字体文件 */
function availableFonts() {
    return FONTS.filter((font) => fs.existsSync(path.join(PUBLIC_DIR, 'fonts', font.file)));
}

/** 启动时扫描主题目录：往里丢一个 .css 就多一套主题（重启生效） */
function listThemes() {
    try {
        return fs.readdirSync(THEMES_DIR)
            .filter((name) => name.endsWith('.css'))
            .map((name) => name.slice(0, -4))
            .sort();
    } catch (err) {
        return [];
    }
}

const THEMES = listThemes();

/**
 * 当前页面用哪个布局、哪套主题
 * URL 参数优先（?theme=xx&layout=magazine），方便预览；否则读设置
 * 主题已经收敛到 editorial 一套，没设置时就是它
 */
function viewOptions(req) {
    const query = new URLSearchParams(req.url.split('?')[1] || '');

    const themeWanted = query.get('theme') || getSetting('site_theme', '') || DEFAULT_THEME;
    const layoutWanted = query.get('layout') || getSetting('site_layout', 'minimal');

    // 字体：只有文件真的存在才启用
    const fonts = availableFonts();
    const fontWanted = getSetting('site_font', '');
    const font = fonts.find((item) => item.id === fontWanted) || fonts[0] || null;

    return {
        layout: LAYOUTS.includes(layoutWanted) ? layoutWanted : 'minimal',
        themeFile: THEMES.includes(themeWanted) ? themeWanted + '.css' : '',
        font,
        hero: getSetting('site_hero', '') || DEFAULT_HERO,
    };
}

const MIME={
    '.html':'text/html;charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
}

function getCookie(req,name){
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')){
        const [k,v] = part.trim().split('=');
        if(k===name) return v;
    }
    return null;
}

// 标签分隔符：英文逗号、中文逗号、顿号、各种空白（空格 / 制表符 / 换行）
function parseTags(raw){
    return (raw || '').split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean);
}

// action=draft → 保存草稿；action=publish → 发布
// 兼容旧字段 status=draft
function wantedAction(form){
    const action = form.get('action');
    if (action === 'draft') return 'draft';
    if (action === 'publish') return 'publish';
    return form.get('status') === 'draft' ? 'draft' : 'publish';
}

//序列化json并发送给浏览器的函数
function json(res,status,data){
    const body = JSON.stringify(data);
    res.writeHead(status,{
        'Content-Type':'application/json;charset=utf-8',
        'Content-Length':Buffer.byteLength(body),

    });
    res.end(body);
    return;
}

/**
 * 发静态文件
 * @param {import('node:http').ServerResponse} res
 * @param {string} urlPath
 * @param {import('node:http').IncomingMessage} [req] 传了就能用 304 协商缓存
 * @returns {boolean} 是否处理了这个请求
 */function serverStatic(res, urlPath, req) {
    const rel = urlPath.replace(/^\/+/, '');

    const filePath = path.normalize(path.join(PUBLIC_DIR, rel));

    if (!filePath.startsWith(PUBLIC_DIR)) return false;

    //如果文件不存在，或者是目录，那么给后面
    if (!fs.existsSync(filePath)) return false;
    if (!fs.statSync(filePath).isFile()) return false;

    const stat = fs.statSync(filePath);
    const lastModified = stat.mtime.toUTCString();

    // 浏览器带着 If-Modified-Since 来问：没变过就直接 304，省流量
    const since = req && req.headers['if-modified-since'];
    if (since && new Date(since).getTime() >= Math.floor(stat.mtime.getTime() / 1000) * 1000) {
        res.writeHead(304, { 'Last-Modified': lastModified, 'Cache-Control': 'no-cache' });
        res.end();
        return true;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': stat.size,
        'Last-Modified': lastModified,
        // no-cache = 每次都来问一嘴，改了立刻生效（不会吃到旧样式）
        'Cache-Control': 'no-cache',
    });

    //流式发送文件内容
    fs.createReadStream(filePath).pipe(res);

    //告诉已经处理完毕了
    return true;
}

/* ------------------------------ 列表页工具 ------------------------------ */

/** 每页文章数 */
const PAGE_SIZE = 10;

/**
 * 首页侧栏用：分类带上该分类下的文章标题，做成可展开的下拉
 */
function categoriesWithPosts() {
    /** @type {Map<number, {id: number, title: string}[]>} */
    const grouped = new Map();

    for (const post of listPosts('published')) {
        if (post.category_id == null) continue;

        const key = Number(post.category_id);
        const bucket = grouped.get(key) || [];
        bucket.push({ id: Number(post.id), title: String(post.title) });
        grouped.set(key, bucket);
    }

    return listCategories()
        .filter((category) => Number(category.post_count) > 0)
        .map((category) => ({ ...category, posts: grouped.get(category.id) || [] }));
}

/**
 * 页脚：每次请求现算，数据量很小
 * @param {string} siteTitle
 */
function buildFooter(siteTitle) {
    return renderFooter({
        siteTitle,
        categories: listCategories(),
        pages: listPages('published'),
        beian: getSetting('site_beian', ''),
        police: getSetting('site_police', ''),
    });
}

/**
 * 把「允许嵌入的域名」配置拆成数组
 * 接受换行、逗号、空格分隔；顺手去掉协议和路径
 * @param {string} raw
 * @returns {string[]}
 */
function parseHostList(raw) {
    return String(raw || '')
        .split(/[\s,，;；]+/)
        .map((item) => item.trim().toLowerCase())
        .map((item) => item.replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
        .filter(Boolean);
}

/** 从设置里读白名单并应用（空 = 用内置默认） */
function applyEmbedHosts() {
    setEmbedHosts(parseHostList(getSetting('embed_hosts', '')));
}

// 启动时先应用一次
applyEmbedHosts();

/**
 * 发一个完整 HTML 页面
 * @param {import('node:http').ServerResponse} res
 * @param {string} html
 * @param {number} [status]
 */
function sendHtml(res, html, status = 200) {
    res.writeHead(status, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(html),
    });
    res.end(html);
}

/**
 * 发 404 页面
 * @param {import('node:http').ServerResponse} res
 * @param {string} siteTitle
 */
function sendNotFoundPage(res, siteTitle) {
    sendHtml(res, renderNotFound(siteTitle), 404);
}

/**
 * 认出"列表页"的地址
 * @param {string} pathname
 * @returns {{kind: 'home'|'category'|'tag', slug: string, page: number}|null}
 */
function matchListRoute(pathname) {
    if (pathname === '/home') return { kind: 'home', slug: '', page: 1 };

    let m = pathname.match(/^\/home\/page\/(\d+)$/);
    if (m) return { kind: 'home', slug: '', page: Number(m[1]) };

    m = pathname.match(/^\/(category|tag)\/([^/]+)$/);
    if (m) return { kind: /** @type {any} */ (m[1]), slug: decodeURIComponent(m[2]), page: 1 };

    m = pathname.match(/^\/(category|tag)\/([^/]+)\/page\/(\d+)$/);
    if (m) return { kind: /** @type {any} */ (m[1]), slug: decodeURIComponent(m[2]), page: Number(m[3]) };

    return null;
}

/**
 * 头图对比页：把 assets 里的图和媒体库的图铺开，点一下就能换上
 * @param {string} current 当前生效的图片地址
 * @param {any[]} mediaList 媒体库
 * @returns {string}
 */
function renderHeroPickerPage(current, mediaList) {
    const assetsDir = path.join(PUBLIC_DIR, 'assets');
    /** @type {string[]} */
    let files = [];

    try {
        files = fs.readdirSync(assetsDir).filter((name) => /\.(?:jpe?g|png|webp)$/i.test(name)).sort();
    } catch (err) {
        files = [];
    }

    const card = (url, label) => {
        const active = url === current;

        return `<form class="hero-card${active ? ' is-active' : ''}" method="post" action="/admin/hero">
    <button type="submit" name="hero" value="${escapeHtml(url)}" class="hero-card-btn" title="用这张">
        <img src="${escapeHtml(url)}" alt="${escapeHtml(label)}" loading="lazy">
    </button>
    <div class="hero-card-meta">
        <span class="hero-card-name">${escapeHtml(label)}</span>
        <span class="hero-card-tag">${active ? '当前' : '用这张'}</span>
    </div>
</form>`;
    };

    const assetCards = files.map((name) => card('/assets/' + name, name)).join('\n');
    const mediaCards = (mediaList || [])
        .map((item) => card('/uploads/' + item.filename, item.original_name))
        .join('\n');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>选头图</title>
    <link rel="stylesheet" href="/style.css">
    <script src="/theme.js"></script>
</head>
<body>
    <div class="wrap wide">
        <nav class="admin-nav">
            <a href="/" target="_blank">← 看封面</a>
            <span class="divider">/</span>
            <a href="/admin">文章</a>
            <a href="/admin/settings">设置</a>
            <strong>选头图</strong>
        </nav>

        <h1 class="hero-picker-title">封面大图</h1>
        <p class="hero-picker-hint">点任意一张就换成它。当前用的是高亮那张。</p>

        ${assetCards ? `<h2 class="picker-group-title">内置素材</h2>
        <div class="hero-grid">${assetCards}</div>` : ''}

        ${mediaCards ? `<h2 class="picker-group-title">媒体库</h2>
        <div class="hero-grid">${mediaCards}</div>` : '<p class="empty">媒体库还没有图片，去 <a href="/admin/media">媒体库</a> 上传。</p>'}
    </div>
</body>
</html>`;
}

const server = http.createServer((req, res) =>{

    const pathname = req.url.split('?')[0];

    const token = getCookie(req,'sid');
    const userId = getSessionUserId(token);
    const user = userId ? getUserById(userId) : null;

    // 站点根地址（给 canonical / og:url / sitemap 用）
    const siteUrl = 'http://' + (req.headers.host || `127.0.0.1:${port}`);

    // 账号设置页
    if (req.method === 'GET' && pathname === '/admin/account') {
        if (!user) {
            res.writeHead(302, { Location: '/login' });
            res.end();
            return;
        }

        return serverStatic(res, '/account.html', req);
    }

    // 改用户名 / 改密码
    if (req.method === 'POST' && pathname === '/api/account') {
        if (!user) return json(res, 401, { error: '请先登录' });

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const form = new URLSearchParams(raw);
            const current = form.get('current') || '';
            const nextName = (form.get('username') || '').trim();
            const nextPass = form.get('password') || '';
            const confirm = form.get('confirm') || '';

            const row = findUserByUserName(String(user.username));
            if (!row || !verifyPassword(current, String(row.password_hash))) {
                return json(res, 400, { error: '当前密码不对' });
            }

            if (!nextName) return json(res, 400, { error: '用户名不能为空' });
            if (!/^[\w\u4e00-\u9fa5.-]{2,24}$/.test(nextName)) {
                return json(res, 400, { error: '用户名只能包含中英文、数字、下划线、点或短横线，2–24 个字符' });
            }

            if (nextName !== user.username) {
                const clash = findUserByUserName(nextName);
                if (clash && Number(clash.id) !== Number(user.id)) {
                    return json(res, 409, { error: '这个用户名已经被占用' });
                }
            }

            if (nextPass) {
                if (nextPass.length < 8) return json(res, 400, { error: '新密码至少 8 位' });
                if (nextPass !== confirm) return json(res, 400, { error: '两次输入的密码不一致' });
            }

            const passwordHash = nextPass ? hashPassword(nextPass) : null;
            updateUserAccount(Number(user.id), { username: nextName, passwordHash });

            // 改了密码就把别的设备踢掉，当前这个留着
            if (passwordHash) destroyOtherSessions(Number(user.id), String(token));

            json(res, 200, { ok: true, username: nextName, passwordChanged: Boolean(passwordHash) });
        });
        return;
    }

    // 头图对比页：大图铺开，点一下换上（普通表单 POST，不需要 JS）
    if (pathname === '/admin/hero') {
        if (!user) {
            res.writeHead(302, { Location: '/login' });
            res.end();
            return;
        }

        if (req.method === 'GET') {
            const current = getSetting('site_hero', '') || DEFAULT_HERO;
            return sendHtml(res, renderHeroPickerPage(current, listMedia()));
        }

        if (req.method === 'POST') {
            let raw = '';
            req.on('data', (chunk) => { raw = raw + chunk; });

            req.on('end', () => {
                const picked = (new URLSearchParams(raw).get('hero') || '').trim();
                const ok = /^\/(?:uploads|assets)\/[\w.-]+$/.test(picked);

                if (ok) setSetting('site_hero', picked);

                res.writeHead(302, { Location: '/admin/hero' });
                res.end();
            });
            return;
        }
    }

    // 封面页：一张图 + 站名 + 入口
    if (req.method === 'GET' && pathname === '/') {
        const html = renderLandingPage({
            siteTitle: getSetting('site_title', '我的博客'),
            siteDescription: getSetting('site_description', ''),
            siteUrl,
            ...viewOptions(req),
        });

        return sendHtml(res, html);
    }

    // 老的分页地址（/page/2）跳到新位置，避免收藏的链接失效
    const legacyPage = pathname.match(/^\/page\/(\d+)$/);
    if (req.method === 'GET' && legacyPage) {
        res.writeHead(301, { Location: `/home/page/${legacyPage[1]}` });
        res.end();
        return;
    }

    // 列表页：/home / 分类页 / 标签页 / 分页（服务端渲染，SEO + 首屏）
    const listRoute = req.method === 'GET' ? matchListRoute(pathname) : null;
    if (listRoute) {
        const siteTitle = getSetting('site_title', '我的博客');
        const siteDescription = getSetting('site_description', '');

        const page = Math.max(1, listRoute.page);
        /** @type {{categoryId?: number, tagId?: number}} */
        let filter = {};
        let name = '';
        let basePath = '/';

        if (listRoute.kind === 'category') {
            const category = getCategoryBySlug(listRoute.slug);
            if (!category) return sendNotFoundPage(res, siteTitle);

            filter = { categoryId: category.id };
            name = category.name;
            basePath = '/category/' + category.slug;
        } else if (listRoute.kind === 'tag') {
            const tag = getTagBySlug(listRoute.slug);
            if (!tag) return sendNotFoundPage(res, siteTitle);

            filter = { tagId: tag.id };
            name = tag.name;
            basePath = '/tag/' + tag.slug;
        }

        const { posts, total } = queryPublishedPosts({
            ...filter,
            limit: PAGE_SIZE,
            offset: (page - 1) * PAGE_SIZE,
        });

        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

        // 页码超出范围：给 404，别让人翻到空白页
        if (page > totalPages) return sendNotFoundPage(res, siteTitle);

        let html = '';

        if (listRoute.kind === 'home') {
            html = renderHomePage({
                siteTitle, siteDescription, posts, user, siteUrl,
                page, totalPages,
                categories: categoriesWithPosts(),
                tags: listTags(),
                footer: buildFooter(siteTitle),
                ...viewOptions(req),
            });
        } else {
            html = renderListPage({
                siteTitle, kind: listRoute.kind, name, posts, total,
                page, totalPages, basePath, user, siteUrl,
                footer: buildFooter(siteTitle), ...viewOptions(req),
            });
        }

        return sendHtml(res, html);
    }

    // RSS 订阅源（全文）
    if (req.method === 'GET' && pathname === '/feed.xml') {
        const siteTitle = getSetting('site_title', '我的博客');

        // 订阅源按时间倒序，置顶不影响阅读器里的顺序
        const posts = listPosts('published')
            .slice()
            .sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));

        const xml = renderFeed({
            siteTitle,
            siteDescription: getSetting('site_description', ''),
            siteUrl,
            posts,
        });

        res.writeHead(200, {
            'Content-Type': 'application/rss+xml; charset=utf-8',
            'Content-Length': Buffer.byteLength(xml),
        });
        res.end(xml);
        return;
    }

    // 站点地图
    if (req.method === 'GET' && pathname === '/sitemap.xml') {
        const urls = [siteUrl + '/', siteUrl + '/home'];

        for (const post of listPosts('published')) urls.push(`${siteUrl}/p/${post.id}`);
        for (const page of listPages('published')) urls.push(`${siteUrl}/${page.slug}`);

        for (const category of listCategories()) {
            if (Number(category.post_count) > 0) urls.push(`${siteUrl}/category/${category.slug}`);
        }

        for (const tag of listTags()) {
            if (Number(tag.post_count) > 0) urls.push(`${siteUrl}/tag/${tag.slug}`);
        }

        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${escapeHtml(u)}</loc></url>`).join('\n')}
</urlset>
`;

        res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
        res.end(xml);
        return;
    }

    // 爬虫规则
    if (req.method === 'GET' && pathname === '/robots.txt') {
        const text = `User-agent: *
Disallow: /admin
Disallow: /api/

Sitemap: ${siteUrl}/sitemap.xml
`;

        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(text);
        return;
    }

    // 退出登录（普通表单提交，不依赖 JS）
    if (req.method === 'POST' && pathname === '/logout') {
        destroySession(token);
        res.writeHead(303, { Location: '/', 'Set-Cookie': 'sid=; Path=/; Max-Age=0' });
        res.end();
        return;
    }

    //有文件，就直接发，不用走路由
    if (serverStatic(res, pathname, req)) return;


    if(req.method === 'GET' && pathname ==='/api/me'){
        return json(res,200,{user});
    }

    if(req.method === 'POST' && pathname ==='/api/login'){
        let raw = '';
        req.on('data',(chunk)=>{raw = raw+chunk});
        req.on('end',()=>{
            const form = new URLSearchParams(raw);
            const found = findUserByUserName(form.get('username'));

            if(!found || !verifyPassword(form.get('password'),found.password_hash)){
                json(res,401,{error:'用户名或密码不正确！'});
                return;
            }

            const newToken = createSession(found.id);
            res.setHeader('Set-Cookie',`sid=${newToken};Path=/;HttpOnly;SameSite=Lax`);
            json(res,200,{user:{id: found.id, username: found.username}});
        });
        return;
    }

    if(req.method === 'POST' && pathname === '/api/logout'){
        destroySession(token);
        res.setHeader('Set-Cookie','sid=;Path=/;Max-Age=0');
        return json(res,200,{ok:true});
    }
    
    
    if(req.method === 'GET' && pathname ==='/login'){
        return serverStatic(res, '/login.html');
    }

 
    const needLogin =
        pathname === '/new' ||
        pathname.startsWith('/edit/') ||
        pathname === '/admin' ||
        pathname.startsWith('/admin/');

    if(needLogin && !userId){
        res.writeHead(303, { Location: '/login' });
        res.end();
        return;
    }

    if(req.method === 'GET' && pathname ==='/admin'){
        return serverStatic(res, '/admin.html');
    }

    if(req.method === 'GET' && pathname ==='/admin/tags'){
        return serverStatic(res, '/tags.html');
    }

    if(req.method === 'GET' && pathname ==='/admin/categories'){
        return serverStatic(res, '/categories.html');
    }

    if(req.method === 'GET' && pathname ==='/admin/pages'){
        return serverStatic(res, '/pages.html');
    }

    if(req.method === 'GET' && pathname ==='/admin/settings'){
        return serverStatic(res, '/settings.html');
    }

    if(req.method === 'GET' && pathname ==='/admin/media'){
        return serverStatic(res, '/media.html');
    }

    if(req.method ==='GET' && pathname ==='/new'){
        return serverStatic(res, '/new.html');
    }

    if(req.method === 'GET' && pathname.startsWith('/edit/')){
        return serverStatic(res,'/edit.html');
    }

    // 文章详情：服务端直接渲染完整 HTML（SEO 需要真实内容）
    if(req.method === 'GET' && pathname.startsWith('/p/')){
        const id = Number(pathname.split('/')[2]);
        const preview = new URLSearchParams(req.url.split('?')[1] || '').get('preview') === '1';
        const siteTitle = getSetting('site_title', '我的博客');

        /** @type {any} */
        let post = null;
        /** @type {{name: string, slug: string}[]} */
        let tags = [];
        let isPreview = false;

        if (preview && user) {
            const data = getPostPreview(id);
            if (data) {
                post = data;
                // 草稿里只存了标签名，这里补上短名才能做链接
                tags = /** @type {any[]} */ ((data.tags || []).map((name) => ({
                    name: String(name),
                    slug: getTagSlugByName(String(name)),
                })));
                isPreview = true;
            }
        }

        if (!post) {
            post = getPostById(id);
            if (post) tags = /** @type {any[]} */ (getTagsByPost(id));
        }

        // 不存在，或者草稿但没登录 → 真实的 404
        if (!post || (post.status !== 'published' && !user)) {
            const html = renderNotFound(siteTitle);
            res.writeHead(404, {
                'Content-Type': 'text/html; charset=utf-8',
                'Content-Length': Buffer.byteLength(html),
            });
            res.end(html);
            return;
        }

        const html = renderPostPage({ siteTitle, post, tags, user, isPreview, siteUrl, footer: buildFooter(siteTitle), ...viewOptions(req) });
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': Buffer.byteLength(html),
        });
        res.end(html);
        return;
    }

    
    

    // 置顶 / 取消置顶
    const pinMatch = pathname.match(/^\/api\/posts\/(\d+)\/pin$/);
    if (pinMatch && req.method === 'POST') {
        if (!user) return json(res, 401, { error: '请先登录' });

        const id = Number(pinMatch[1]);
        if (!getPostById(id)) return json(res, 404, { error: '文章不存在' });

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const form = new URLSearchParams(raw);
            const pinned = form.get('pinned') === '1';
            setPostPinned(id, pinned);
            json(res, 200, { ok: true, pinned });
        });
        return;
    }

    //删除以及编辑
    const m = pathname.match(/^\/api\/posts\/(\d+)$/);
    if(m && (req.method==='POST' || req.method==='DELETE')){
        if(!user) return json(res,401,{error:'请先登陆'});

        const id = Number(m[1]);
        if (!getPostById(id)) return json(res, 404, { error: '文章不存在' });

        if (req.method === 'DELETE') {
            deletePost(id);
            return json(res, 200, { ok: true });
        }

        //若不是删除，进入编辑模式
        let raw = '';
        req.on('data',(chunk)=>{raw = raw+chunk});

        req.on('end',()=>{
            const form = new URLSearchParams(raw);
            const title = (form.get('title') || '').trim();
            const content = (form.get('body') || '').trim();

            if(!title || !content){
                json(res,400,{error:'标题和正文都不能为空!'});
                return;
            }

            const action = wantedAction(form);
            const categoryId = form.get('category') ? Number(form.get('category')) : null;
            const tags = parseTags(form.get('tags'));
            const cover = (form.get('cover') || '').trim();
            const summary = (form.get('summary') || '').trim();

            if (action === 'draft') {
                savePostDraft(id, title, content, categoryId, tags, cover, summary);
            } else {
                publishPost(id, title, content, categoryId, tags, cover, summary);
            }

            json(res,200,{ok:true, action});

        });
        
        return;


    }

    if(req.method === 'GET' && pathname === '/api/posts'){
        // 默认只给已发布；登录后用 ?status=all / ?status=draft 才能看草稿
        const wanted = new URLSearchParams(req.url.split('?')[1] || '').get('status');
        const allowed = ['published', 'draft', 'all'];
        const status = wanted && user && allowed.includes(wanted) ? wanted : 'published';

        return json(res,200,listPosts(status));
    }

    // 新建文章（需登录）
    if(req.method === 'POST' && pathname === '/api/posts'){
        if(!user) return json(res, 401, { error: '请先登录' });

        let raw = '';
        req.on('data',(chunk)=>{ raw = raw + chunk; });

        req.on('end',()=>{
            const form = new URLSearchParams(raw);
            const title = (form.get('title') || '').trim();
            const content = (form.get('body') || '').trim();

            if(!title || !content){
                json(res, 400, { error: '标题和正文都不能为空' });
                return;
            }

            const categoryId = form.get('category') ? Number(form.get('category')) : null;
            const action = wantedAction(form);
            const cover = (form.get('cover') || '').trim();
            const summary = (form.get('summary') || '').trim();

            const id = createPost(
                title, content, categoryId,
                action === 'draft' ? 'draft' : 'published',
                cover, summary
            );
            setPostTags(id, parseTags(form.get('tags')));
            json(res, 201, { id, status: action === 'draft' ? 'draft' : 'published' });
        });
        return;
    }

    if(req.method === 'GET' && pathname.startsWith('/api/posts/')){
        const id = Number(pathname.split('/')[3]);
        const preview = new URLSearchParams(req.url.split('?')[1] || '').get('preview') === '1';

        // ?preview=1：登录者看"待发布草稿"（没有草稿就是线上内容）
        if (preview) {
            if (!user) return json(res,401,{error:'请先登录'});

            const data = getPostPreview(id);
            if (!data) return json(res,404,{error:'文章不存在！'});

            return json(res,200,data);
        }

        const post = getPostById(id);
        if(!post) return json(res,404,{error:'文章不存在！'});

        // 从未发布过的文章，游客看不到
        if(post.status !== 'published' && !user) return json(res,404,{error:'文章不存在！'});

        const tags = getTagsByPost(id).map((t) => t.name);
        return json(res,200, /** @type {any} */ ({ ...post, tags }));
    }

    // 编辑器预览：把 Markdown 渲染成 HTML（只给登录者）
    if (req.method === 'POST' && pathname === '/api/preview') {
        if (!user) return json(res, 401, { error: '请先登录' });

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const form = new URLSearchParams(raw);
            json(res, 200, { html: renderMarkdown(form.get('body') || '') });
        });
        return;
    }

    // ---------------- 分类 ----------------

    if (req.method === 'GET' && pathname === '/api/categories') {
        return json(res, 200, listCategories());
    }

    if (req.method === 'POST' && pathname === '/api/categories') {
        if (!user) return json(res, 401, { error: '请先登录' });

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const name = (new URLSearchParams(raw).get('name') || '').trim();
            if (!name) return json(res, 400, { error: '分类名不能为空' });

            try {
                const id = createCategory(name);
                json(res, 201, { id, name });
            } catch (err) {
                // UNIQUE 约束失败 = 重名
                json(res, 409, { error: '这个分类已经存在' });
            }
        });
        return;
    }

    // 设置分类短名（留空 = 恢复默认 cat-<id>）
    const categorySlugMatch = pathname.match(/^\/api\/categories\/(\d+)\/slug$/);
    if (categorySlugMatch && req.method === 'POST') {
        if (!user) return json(res, 401, { error: '请先登录' });

        const categoryId = Number(categorySlugMatch[1]);
        if (!getCategoryById(categoryId)) return json(res, 404, { error: '分类不存在' });

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const slug = (new URLSearchParams(raw).get('slug') || '').trim();
            const result = setCategorySlug(categoryId, slug);

            if (!result.ok) return json(res, 409, { error: result.error });
            json(res, 200, { ok: true, slug: result.slug });
        });
        return;
    }

    const categoryMatch = pathname.match(/^\/api\/categories\/(\d+)$/);
    if (categoryMatch && (req.method === 'POST' || req.method === 'DELETE')) {
        if (!user) return json(res, 401, { error: '请先登录' });

        const categoryId = Number(categoryMatch[1]);
        if (!getCategoryById(categoryId)) return json(res, 404, { error: '分类不存在' });

        if (req.method === 'DELETE') {
            deleteCategory(categoryId);
            return json(res, 200, { ok: true });
        }

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const name = (new URLSearchParams(raw).get('name') || '').trim();
            if (!name) return json(res, 400, { error: '分类名不能为空' });

            try {
                renameCategory(categoryId, name);
                json(res, 200, { ok: true });
            } catch (err) {
                json(res, 409, { error: '这个分类已经存在' });
            }
        });
        return;
    }


    // ---------------- 标签 ----------------

    if (req.method === 'GET' && pathname === '/api/tags') {
        return json(res, 200, listTags());
    }

    if (req.method === 'POST' && pathname === '/api/tags') {
        if (!user) return json(res, 401, { error: '请先登录' });

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const name = (new URLSearchParams(raw).get('name') || '').trim();
            if (!name) return json(res, 400, { error: '标签名不能为空' });

            const tag = findOrCreateTag(name);
            json(res, 201, tag);
        });
        return;
    }

    const tagMatch = pathname.match(/^\/api\/tags\/(\d+)$/);
    if (tagMatch && (req.method === 'POST' || req.method === 'DELETE')) {
        if (!user) return json(res, 401, { error: '请先登录' });

        const tagId = Number(tagMatch[1]);

        if (req.method === 'DELETE') {
            deleteTag(tagId);
            return json(res, 200, { ok: true });
        }

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const name = (new URLSearchParams(raw).get('name') || '').trim();
            if (!name) return json(res, 400, { error: '标签名不能为空' });

            try {
                renameTag(tagId, name);
                json(res, 200, { ok: true });
            } catch (err) {
                json(res, 409, { error: '这个标签已经存在' });
            }
        });
        return;
    }


    // 内置素材（public/assets）：给媒体选择器用，这些是不走上传的静态图
    if (req.method === 'GET' && pathname === '/api/assets') {
        const assetsDir = path.join(PUBLIC_DIR, 'assets');
        /** @type {{name: string, url: string, size: number}[]} */
        const items = [];

        try {
            for (const name of fs.readdirSync(assetsDir)) {
                if (!/\.(?:jpe?g|png|webp|gif|svg)$/i.test(name)) continue;

                const full = path.join(assetsDir, name);
                const stat = fs.statSync(full);
                if (!stat.isFile()) continue;

                items.push({ name, url: '/assets/' + name, size: stat.size });
            }
        } catch (err) {
            // 目录不存在就当没有
        }

        items.sort((a, b) => a.name.localeCompare(b.name));
        return json(res, 200, items);
    }

    // 可选项（主题、布局、字体、嵌入白名单、默认头图），给设置页和编辑器用
    if (req.method === 'GET' && pathname === '/api/options') {
        return json(res, 200, {
            themes: THEMES,
            layouts: LAYOUTS,
            fonts: availableFonts().map((font) => ({ id: font.id, label: font.label })),
            embedHosts: getEmbedHosts(),
            defaultHero: DEFAULT_HERO,
        });
    }

    // ---------------- 站点设置 ----------------

    if (req.method === 'GET' && pathname === '/api/settings') {
        return json(res, 200, getAllSettings());
    }

    if (req.method === 'POST' && pathname === '/api/settings') {
        if (!user) return json(res, 401, { error: '请先登录' });

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const form = new URLSearchParams(raw);

            // 只允许改这几个键，避免乱写
            for (const key of ['site_title', 'site_description']) {
                const value = form.get(key);
                if (value !== null) setSetting(key, value.trim());
            }

            // 主题和布局要校验：不在名单里就退回默认
            const theme = form.get('site_theme');
            if (theme !== null) {
                setSetting('site_theme', THEMES.includes(theme) ? theme : '');
            }

            const layout = form.get('site_layout');
            if (layout !== null) {
                setSetting('site_layout', LAYOUTS.includes(layout) ? layout : 'minimal');
            }

            // 备案号：填了就显示在页脚
            const beian = form.get('site_beian');
            if (beian !== null) setSetting('site_beian', beian.trim());

            const police = form.get('site_police');
            if (police !== null) setSetting('site_police', police.trim());

            // 字体：只接受已经生成好的那几套
            const font = form.get('site_font');
            if (font !== null) {
                const ok = availableFonts().some((item) => item.id === font);
                setSetting('site_font', ok ? font : '');
            }

            // 允许嵌入的域名：存原文，解析成数组后立即生效
            const embedHosts = form.get('embed_hosts');
            if (embedHosts !== null) {
                setSetting('embed_hosts', embedHosts.trim());
                applyEmbedHosts();
            }

            // 首页头图：只接受站内图片或 http(s) 地址，避免写进奇怪的 URL
            const hero = form.get('site_hero');
            if (hero !== null) {
                const clean = hero.trim();
                const ok = /^\/(?:uploads|assets)\/[\w.-]+$/.test(clean) || /^https?:\/\//i.test(clean);
                setSetting('site_hero', ok ? clean : '');
            }

            json(res, 200, getAllSettings());
        });
        return;
    }

    // ---------------- 独立页面 ----------------

    if (req.method === 'GET' && pathname === '/api/pages') {
        const wanted = new URLSearchParams(req.url.split('?')[1] || '').get('status');
        const status = wanted === 'all' && user ? 'all' : 'published';
        return json(res, 200, listPages(status));
    }

    if (req.method === 'GET' && pathname.startsWith('/api/pages/')) {
        const slug = decodeURIComponent((pathname.split('/')[3] || '').trim());
        const preview = new URLSearchParams(req.url.split('?')[1] || '').get('preview') === '1';

        // ?preview=1：给登录者看"待发布草稿"（没有草稿就是线上内容）
        if (preview) {
            if (!user) return json(res, 401, { error: '请先登录' });

            const data = getPagePreview(slug);
            if (!data) return json(res, 404, { error: '页面不存在' });

            return json(res, 200, data);
        }

        // 默认只给线上版本；从未发布过的页面 404
        const page = getPublishedPage(slug);
        if (!page) return json(res, 404, { error: '页面不存在' });

        return json(res, 200, page);
    }

    if (req.method === 'POST' && pathname === '/api/pages') {
        if (!user) return json(res, 401, { error: '请先登录' });

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const form = new URLSearchParams(raw);
            const slug = (form.get('slug') || '').trim();
            const title = (form.get('title') || '').trim();
            const body = (form.get('body') || '').trim();
            const action = form.get('action') === 'draft' ? 'draft' : 'publish';

            if (!slug || !title) return json(res, 400, { error: '地址和标题都不能为空' });
            if (slug.includes('/')) return json(res, 400, { error: '地址里不能有斜杠' });
            if (getPageRow(slug)) return json(res, 409, { error: '这个地址已经被占用了' });

            const id = createPage(slug, title, body, action === 'draft' ? 'draft' : 'published');
            json(res, 201, { id, slug, status: action === 'draft' ? 'draft' : 'published' });
        });
        return;
    }

    const pageMatch = pathname.match(/^\/api\/pages\/(\d+)$/);
    if (pageMatch && (req.method === 'POST' || req.method === 'DELETE')) {
        if (!user) return json(res, 401, { error: '请先登录' });

        const id = Number(pageMatch[1]);
        if (!getPageRowById(id)) return json(res, 404, { error: '页面不存在' });

        if (req.method === 'DELETE') {
            deletePage(id);
            return json(res, 200, { ok: true });
        }

        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });

        req.on('end', () => {
            const form = new URLSearchParams(raw);
            const slug = (form.get('slug') || '').trim();
            const title = (form.get('title') || '').trim();
            const body = (form.get('body') || '').trim();
            const action = form.get('action') === 'draft' ? 'draft' : 'publish';

            if (!slug || !title) return json(res, 400, { error: '地址和标题都不能为空' });

            const owner = getPageRow(slug);
            if (owner && Number(owner.id) !== id) return json(res, 409, { error: '这个地址已经被占用了' });

            if (action === 'draft') {
                savePageDraft(id, slug, title, body);
            } else {
                publishPage(id, slug, title, body);
            }

            json(res, 200, { ok: true, action });
        });
        return;
    }

    // 形如 /about 的地址：查 pages 表，直接渲染
    const maybeSlug = pathname.replace(/^\/+/, '');
    if (req.method === 'GET' && maybeSlug && !maybeSlug.includes('/')) {
        const siteTitle = getSetting('site_title', '我的博客');
        const published = getPublishedPage(maybeSlug);

        if (published) {
            const html = renderPagePage({ siteTitle, page: published, user, siteUrl, footer: buildFooter(siteTitle), ...viewOptions(req) });
            res.writeHead(200, {
                'Content-Type': 'text/html; charset=utf-8',
                'Content-Length': Buffer.byteLength(html),
            });
            res.end(html);
            return;
        }

        // 未发布的页面只有登录者能看（预览）
        if (user && getPageRow(maybeSlug)) {
            const preview = getPagePreview(maybeSlug);
            if (preview) {
                const html = renderPagePage({
                    siteTitle,
                    page: preview,
                    isPreview: Boolean(preview.preview),
                    user,
                    siteUrl,
                    ...viewOptions(req),
                });
                res.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Content-Length': Buffer.byteLength(html),
                });
                res.end(html);
                return;
            }
        }
    }


    // ---------------- 媒体 ----------------

    if (req.method === 'GET' && pathname === '/api/media') {
        if (!user) return json(res, 401, { error: '请先登录' });
        return json(res, 200, listMedia());
    }

    // 上传：请求体就是文件的原始字节（不是 multipart）
    if (req.method === 'POST' && pathname === '/api/media') {
        if (!user) return json(res, 401, { error: '请先登录' });

        const originalName = new URLSearchParams(req.url.split('?')[1] || '').get('name') || 'upload';
        const ext = path.extname(originalName).toLowerCase();

        const ALLOWED = {
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.gif': 'image/gif',
            '.webp': 'image/webp',
        };

        const mime = ALLOWED[ext];
        if (!mime) return json(res, 400, { error: '只支持 png / jpg / gif / webp' });

        const MAX = 5 * 1024 * 1024;
        /** @type {Buffer[]} */
        const chunks = [];
        let size = 0;
        let tooBig = false;

        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX) {
                tooBig = true;
                return;
            }
            chunks.push(chunk);
        });

        req.on('end', () => {
            if (tooBig) return json(res, 413, { error: '文件太大了（最多 5MB）' });

            // 文件名由服务端生成，用户没法控制路径
            const filename = crypto.randomUUID() + ext;
            fs.writeFileSync(path.join(UPLOAD_DIR, filename), Buffer.concat(chunks));

            const id = createMedia(filename, originalName, mime, size);
            json(res, 201, { id, url: '/uploads/' + filename, size, name: originalName });
        });

        return;
    }

    const mediaMatch = pathname.match(/^\/api\/media\/(\d+)$/);
    if (mediaMatch && req.method === 'DELETE') {
        if (!user) return json(res, 401, { error: '请先登录' });

        const id = Number(mediaMatch[1]);
        const row = getMediaById(id);
        if (!row) return json(res, 404, { error: '文件不存在' });

        try {
            fs.unlinkSync(path.join(UPLOAD_DIR, String(row.filename)));
        } catch (err) {
            // 文件可能已经不在了，忽略
        }

        deleteMedia(id);
        return json(res, 200, { ok: true });
    }


    res.writeHead(404,{'Content-Type': 'text/plain; charset=utf-8'});
    res.end('404 not found');
    return;
    
});

module.exports = { server };

// 只有"直接运行这个文件"时才启动
if (require.main === module) {
  server.listen(port, () => {
    console.log(`服务器已经启动：http://127.0.0.1:${port}`);
  });
}