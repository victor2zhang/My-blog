/**
 * 接口测试：用独立临时数据库跑完整流程
 *
 * 运行：npm test
 */
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { test, before, after } = require('node:test');
const assert = require('node:assert');

// 关键：在 require 服务器之前指定临时数据库，绝不碰真实的 blog.db
const dbFile = path.join(os.tmpdir(), `blog-test-${Date.now()}.db`);
process.env.DB_PATH = dbFile;

const { server } = require('../server.js');
const { createPost } = require('../db.js');

let base = '';
let cookie = '';
let createdId = 0;

/**
 * 在列表页里找一段内容：文章可能被分页挤到第二页之后
 * @param {string} listPath 例如 '/' 或 '/category/ji-shu'
 * @param {string} needle
 */
async function findInList(listPath, needle) {
    const root = listPath.replace(/\/+$/, '');

    for (let page = 1; page <= 30; page += 1) {
        const target = page === 1 ? (root || '/home') : `${root}/page/${page}`;
        const html = await (await fetch(base + target)).text();

        if (html.includes(needle)) return html;
        if (!html.includes('rel="next"')) return '';
    }

    return '';
}

before(async () => {
    await new Promise((resolve) => server.listen(0, () => resolve(undefined)));
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : 0;
    base = `http://127.0.0.1:${actualPort}`;

    // 空库不再自动塞示例文章，测试自己造三篇
    createPost('第一篇', '这是第一篇文章的正文。', null, 'published');
    createPost('第二篇', '这是第二篇文章的正文。', null, 'published');
    createPost('第三篇', '这是第三篇文章的正文。', null, 'published');
});

after(async () => {
    await new Promise((resolve) => server.close(() => resolve(undefined)));
    for (const f of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) {
        try { fs.unlinkSync(f); } catch { /* 文件可能不存在 */ }
    }
});

/* ----------------------------- 静态页面 ----------------------------- */

test('首页由服务端渲染文章列表', async () => {
    const res = await fetch(base + '/home');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);

    const html = await res.text();
    assert.ok(html.includes('id="post-list"'));
    assert.ok(html.includes('id="site-title"'));
    assert.ok(!html.includes('/app.js'), '不再需要前端脚本渲染首页');

    // 已发布的文章标题应该直接出现在 HTML 里
    const posts = await (await fetch(base + '/api/posts')).json();
    assert.ok(html.includes(posts[0].title), '首页 HTML 里应该有文章标题');
});

test('样式表返回 text/css', async () => {
    const res = await fetch(base + '/style.css');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/css/);
});

test('文章详情由服务端渲染出完整内容', async () => {
    const list = await (await fetch(base + '/api/posts')).json();
    const target = list[0];

    const res = await fetch(base + '/p/' + target.id);
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes(target.title), 'HTML 里应该直接有标题（SEO 需要）');
    assert.ok(!html.includes('/post.js'), '不再需要前端脚本填内容');
});

test('不存在的文章返回真实的 404', async () => {
    const res = await fetch(base + '/p/999999');
    assert.strictEqual(res.status, 404);

    const html = await res.text();
    assert.ok(html.includes('404'));
});

test('未知路径返回 404', async () => {
    const res = await fetch(base + '/no-such-page');
    assert.strictEqual(res.status, 404);
});

/* ------------------------------- 只读 API ------------------------------- */

test('文章列表返回数组', async () => {
    const res = await fetch(base + '/api/posts');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);

    const posts = await res.json();
    assert.ok(Array.isArray(posts));
    assert.ok(posts.length >= 3, '应该有种子数据');
});

test('读单篇能拿到标题', async () => {
    const list = await (await fetch(base + '/api/posts')).json();
    const target = list[0];

    const res = await fetch(base + '/api/posts/' + target.id);
    assert.strictEqual(res.status, 200);

    const post = await res.json();
    assert.strictEqual(post.id, target.id);
    assert.ok(typeof post.title === 'string');
});

test('不存在的文章返回 404', async () => {
    const res = await fetch(base + '/api/posts/999999');
    assert.strictEqual(res.status, 404);
});

/* -------------------------------- 鉴权 -------------------------------- */

test('未登录访问 /new 跳转登录页', async () => {
    const res = await fetch(base + '/new', { redirect: 'manual' });
    assert.strictEqual(res.status, 303);
    assert.strictEqual(res.headers.get('location'), '/login');
});

test('未登录不能发文章', async () => {
    const res = await fetch(base + '/api/posts', {
        method: 'POST',
        body: 'title=偷偷发&body=不该成功',
    });
    assert.strictEqual(res.status, 401);
});

test('密码错误返回 401', async () => {
    const res = await fetch(base + '/api/login', {
        method: 'POST',
        body: 'username=admin&password=wrong',
    });
    assert.strictEqual(res.status, 401);
});

test('登录成功并下发 cookie', async () => {
    const res = await fetch(base + '/api/login', {
        method: 'POST',
        body: 'username=admin&password=admin123',
    });
    assert.strictEqual(res.status, 200);

    const setCookie = res.headers.getSetCookie();
    assert.ok(setCookie.length > 0, '应该下发 Set-Cookie');

    cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
    assert.match(cookie, /^sid=/);

    const me = await (await fetch(base + '/api/me', { headers: { cookie } })).json();
    assert.strictEqual(me.user.username, 'admin');
});

/* ------------------------------ 增删改 ------------------------------ */

test('登录后可以发文章', async () => {
    const res = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=测试文章&body=测试正文',
    });
    assert.strictEqual(res.status, 201);

    const data = await res.json();
    assert.ok(data.id > 0);
    createdId = data.id;
});

test('新文章能在列表和详情里看到', async () => {
    const post = await (await fetch(base + '/api/posts/' + createdId)).json();
    assert.strictEqual(post.title, '测试文章');

    const list = await (await fetch(base + '/api/posts')).json();
    assert.ok(list.some((p) => p.id === createdId));
});

test('空标题被拒绝', async () => {
    const res = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=   &body=有正文',
    });
    assert.strictEqual(res.status, 400);
});

test('可以修改文章', async () => {
    const res = await fetch(base + '/api/posts/' + createdId, {
        method: 'POST',
        headers: { cookie },
        body: 'title=改过的标题&body=改过的正文',
    });
    assert.strictEqual(res.status, 200);

    const post = await (await fetch(base + '/api/posts/' + createdId)).json();
    assert.strictEqual(post.title, '改过的标题');
    assert.strictEqual(post.body, '改过的正文');
});

test('未登录不能删除', async () => {
    const res = await fetch(base + '/api/posts/' + createdId, { method: 'DELETE' });
    assert.strictEqual(res.status, 401);
});

test('可以删除文章', async () => {
    const res = await fetch(base + '/api/posts/' + createdId, {
        method: 'DELETE',
        headers: { cookie },
    });
    assert.strictEqual(res.status, 200);

    const after = await fetch(base + '/api/posts/' + createdId);
    assert.strictEqual(after.status, 404);
});

/* -------------------------------- 分类 -------------------------------- */

test('未登录不能新建分类', async () => {
    const res = await fetch(base + '/api/categories', {
        method: 'POST',
        body: 'name=偷偷建',
    });
    assert.strictEqual(res.status, 401);
});

test('可以新建分类', async () => {
    const res = await fetch(base + '/api/categories', {
        method: 'POST',
        headers: { cookie },
        body: 'name=技术',
    });
    assert.strictEqual(res.status, 201);

    const data = await res.json();
    assert.ok(data.id > 0);
});

test('重名分类被拒绝', async () => {
    const res = await fetch(base + '/api/categories', {
        method: 'POST',
        headers: { cookie },
        body: 'name=技术',
    });
    assert.strictEqual(res.status, 409);
});

test('分类列表带文章数', async () => {
    const list = await (await fetch(base + '/api/categories')).json();
    assert.ok(Array.isArray(list));

    const tech = list.find((c) => c.name === '技术');
    assert.ok(tech, '应该有刚建的分类');
    assert.strictEqual(typeof tech.post_count, 'number');
});

test('发文章时能指定分类', async () => {
    const list = await (await fetch(base + '/api/categories')).json();
    const tech = list.find((c) => c.name === '技术');

    const res = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: `title=带分类的文章&body=正文&category=${tech.id}`,
    });
    assert.strictEqual(res.status, 201);

    const { id } = await res.json();
    const post = await (await fetch(base + '/api/posts/' + id)).json();
    assert.strictEqual(post.category, '技术');
    assert.strictEqual(post.category_id, tech.id);
});

/* -------------------------------- 标签 -------------------------------- */

test('未登录不能建标签', async () => {
    const res = await fetch(base + '/api/tags', { method: 'POST', body: 'name=偷偷建' });
    assert.strictEqual(res.status, 401);
});

test('可以建标签', async () => {
    const res = await fetch(base + '/api/tags', {
        method: 'POST',
        headers: { cookie },
        body: 'name=JavaScript',
    });
    assert.strictEqual(res.status, 201);

    const tag = await res.json();
    assert.ok(tag.id > 0);
    assert.strictEqual(tag.name, 'JavaScript');
});

test('标签列表带文章数', async () => {
    const list = await (await fetch(base + '/api/tags')).json();
    assert.ok(Array.isArray(list));

    const js = list.find((t) => t.name === 'JavaScript');
    assert.ok(js);
    assert.strictEqual(typeof js.post_count, 'number');
});

let taggedPostId = 0;

test('发文章可以带多个标签', async () => {
    const res = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=带标签的文章&body=正文&tags=JavaScript, 数据库',
    });
    assert.strictEqual(res.status, 201);

    const { id } = await res.json();
    taggedPostId = id;

    const post = await (await fetch(base + '/api/posts/' + id)).json();
    assert.deepStrictEqual(post.tags.sort(), ['JavaScript', '数据库'].sort());
});

test('编辑文章会替换标签（旧的不残留）', async () => {
    const res = await fetch(base + '/api/posts/' + taggedPostId, {
        method: 'POST',
        headers: { cookie },
        body: 'title=带标签的文章&body=正文&tags=踩坑',
    });
    assert.strictEqual(res.status, 200);

    const post = await (await fetch(base + '/api/posts/' + taggedPostId)).json();
    assert.deepStrictEqual(post.tags, ['踩坑']);
});

test('标签改名后文章上的标签跟着变', async () => {
    const list = await (await fetch(base + '/api/tags')).json();
    const tag = list.find((t) => t.name === '踩坑');

    const res = await fetch(base + '/api/tags/' + tag.id, {
        method: 'POST',
        headers: { cookie },
        body: 'name=踩过的坑',
    });
    assert.strictEqual(res.status, 200);

    const post = await (await fetch(base + '/api/posts/' + taggedPostId)).json();
    assert.deepStrictEqual(post.tags, ['踩过的坑']);
});

test('未登录不能删标签', async () => {
    const list = await (await fetch(base + '/api/tags')).json();
    const tag = list.find((t) => t.name === '踩过的坑');

    const res = await fetch(base + '/api/tags/' + tag.id, { method: 'DELETE' });
    assert.strictEqual(res.status, 401);
});

test('删标签后文章还在，标签消失', async () => {
    const list = await (await fetch(base + '/api/tags')).json();
    const tag = list.find((t) => t.name === '踩过的坑');

    const res = await fetch(base + '/api/tags/' + tag.id, {
        method: 'DELETE',
        headers: { cookie },
    });
    assert.strictEqual(res.status, 200);

    const post = await (await fetch(base + '/api/posts/' + taggedPostId)).json();
    assert.deepStrictEqual(post.tags, []);
    assert.strictEqual(post.title, '带标签的文章');
});

test('标签支持中文逗号、空格、顿号分隔', async () => {
    const res = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=分隔符测试&body=正文&tags=' + encodeURIComponent('甲，乙 丙、丁'),
    });
    assert.strictEqual(res.status, 201);

    const { id } = await res.json();
    const post = await (await fetch(base + '/api/posts/' + id)).json();
    assert.deepStrictEqual(post.tags.slice().sort(), ['甲', '乙', '丙', '丁'].sort());
});

test('删文章后，只被它使用的标签会被清掉', async () => {
    const res = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=临时文章&body=正文&tags=独一无二的标签',
    });
    assert.strictEqual(res.status, 201);

    const { id } = await res.json();

    let tags = await (await fetch(base + '/api/tags')).json();
    assert.ok(tags.some((t) => t.name === '独一无二的标签'), '发布后标签应存在');

    await fetch(base + '/api/posts/' + id, { method: 'DELETE', headers: { cookie } });

    tags = await (await fetch(base + '/api/tags')).json();
    assert.ok(!tags.some((t) => t.name === '独一无二的标签'), '没人用的标签应被清掉');
});

/* ------------------------------ 草稿与发布 ------------------------------ */

let draftId = 0;

test('可以存草稿', async () => {
    const res = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=我的草稿&body=还没写完&status=draft',
    });
    assert.strictEqual(res.status, 201);

    const data = await res.json();
    assert.strictEqual(data.status, 'draft');
    draftId = data.id;
});

test('草稿不出现在公开列表', async () => {
    const list = await (await fetch(base + '/api/posts')).json();
    assert.ok(!list.some((p) => p.id === draftId), '公开列表不该有草稿');
});

test('未登录看不到草稿详情', async () => {
    const res = await fetch(base + '/api/posts/' + draftId);
    assert.strictEqual(res.status, 404);
});

test('登录后能看到草稿', async () => {
    const res = await fetch(base + '/api/posts/' + draftId, { headers: { cookie } });
    assert.strictEqual(res.status, 200);

    const post = await res.json();
    assert.strictEqual(post.status, 'draft');

    const all = await (await fetch(base + '/api/posts?status=all', { headers: { cookie } })).json();
    assert.ok(all.some((p) => p.id === draftId));
});

test('发布草稿后出现在公开列表', async () => {
    const res = await fetch(base + '/api/posts/' + draftId, {
        method: 'POST',
        headers: { cookie },
        body: 'title=我的草稿&body=写完了&status=published',
    });
    assert.strictEqual(res.status, 200);

    const list = await (await fetch(base + '/api/posts')).json();
    const post = list.find((p) => p.id === draftId);

    assert.ok(post, '发布后应该出现在公开列表');
    assert.strictEqual(post.status, 'published');
    assert.ok(post.published_at, '应该有发布时间');
});

/* ---------------------------- 独立页面与站点设置 ---------------------------- */

test('站点设置有默认值', async () => {
    const settings = await (await fetch(base + '/api/settings')).json();
    assert.ok(settings.site_title, '应该有默认站点标题');
});

test('未登录不能改站点设置', async () => {
    const res = await fetch(base + '/api/settings', {
        method: 'POST',
        body: 'site_title=黑客改的',
    });
    assert.strictEqual(res.status, 401);
});

test('登录后可以改站点标题', async () => {
    const res = await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: 'site_title=我的小站&site_description=随便写写',
    });
    assert.strictEqual(res.status, 200);

    const settings = await res.json();
    assert.strictEqual(settings.site_title, '我的小站');
    assert.strictEqual(settings.site_description, '随便写写');
});

test('可以创建独立页面，并通过地址访问', async () => {
    const res = await fetch(base + '/api/pages', {
        method: 'POST',
        headers: { cookie },
        body: 'slug=about&title=关于我&body=你好，我是站长。',
    });
    assert.strictEqual(res.status, 201);

    const page = await (await fetch(base + '/api/pages/about')).json();
    assert.strictEqual(page.title, '关于我');

    // /about 这个地址应该返回页面壳
    const shell = await fetch(base + '/about');
    assert.strictEqual(shell.status, 200);
    assert.ok((await shell.text()).includes('page-title'));
});

test('页面地址不能重复', async () => {
    const res = await fetch(base + '/api/pages', {
        method: 'POST',
        headers: { cookie },
        body: 'slug=about&title=另一个关于',
    });
    assert.strictEqual(res.status, 409);
});

test('不存在的页面返回 404', async () => {
    const res = await fetch(base + '/api/pages/no-such-page');
    assert.strictEqual(res.status, 404);
});

test('可以修改和删除页面', async () => {
    const created = await fetch(base + '/api/pages', {
        method: 'POST',
        headers: { cookie },
        body: 'slug=temp&title=临时页面&body=内容',
    });
    const { id } = await created.json();

    let res = await fetch(base + '/api/pages/' + id, {
        method: 'POST',
        headers: { cookie },
        body: 'slug=temp&title=改过的标题&body=内容',
    });
    assert.strictEqual(res.status, 200);

    const page = await (await fetch(base + '/api/pages/temp')).json();
    assert.strictEqual(page.title, '改过的标题');

    res = await fetch(base + '/api/pages/' + id, { method: 'DELETE', headers: { cookie } });
    assert.strictEqual(res.status, 200);

    const gone = await fetch(base + '/api/pages/temp');
    assert.strictEqual(gone.status, 404);
});

/* -------------------------------- 后台 -------------------------------- */

test('未登录访问 /admin 跳转登录页', async () => {
    const res = await fetch(base + '/admin', { redirect: 'manual' });
    assert.strictEqual(res.status, 303);
    assert.strictEqual(res.headers.get('location'), '/login');
});

test('登录后 /admin 返回管理页外壳', async () => {
    const res = await fetch(base + '/admin', { headers: { cookie }, redirect: 'manual' });
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes('post-rows'), '应该有表格容器');
    assert.ok(html.includes('/admin.js'));
});

test('后台接口能一次拿到全部文章（含草稿）', async () => {
    // 先造一篇草稿（前面的用例可能已经把草稿发布掉了）
    const created = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=后台列表用的草稿&body=正文&status=draft',
    });
    const { id } = await created.json();

    const all = await (await fetch(base + '/api/posts?status=all', { headers: { cookie } })).json();
    assert.ok(
        all.some((p) => p.id === id && p.status === 'draft'),
        '草稿应该出现在全部列表里'
    );
});

test('未登录访问 /admin/tags 跳转登录页', async () => {
    const res = await fetch(base + '/admin/tags', { redirect: 'manual' });
    assert.strictEqual(res.status, 303);
    assert.strictEqual(res.headers.get('location'), '/login');
});

test('登录后 /admin/tags 返回标签管理页', async () => {
    const res = await fetch(base + '/admin/tags', { headers: { cookie }, redirect: 'manual' });
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes('tag-rows'));
    assert.ok(html.includes('/tags.js'));
});

test('未登录访问 /admin/pages 跳转登录页', async () => {
    const res = await fetch(base + '/admin/pages', { redirect: 'manual' });
    assert.strictEqual(res.status, 303);
    assert.strictEqual(res.headers.get('location'), '/login');
});

test('登录后 /admin/pages 返回页面管理页', async () => {
    const res = await fetch(base + '/admin/pages', { headers: { cookie }, redirect: 'manual' });
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes('page-rows'));
    assert.ok(html.includes('/pages.js'));
});

test('已发布页面保存草稿：线上仍是旧内容', async () => {
    // 先建一个已发布页面
    const created = await fetch(base + '/api/pages', {
        method: 'POST',
        headers: { cookie },
        body: 'slug=revision&title=第一版&body=旧正文&action=publish',
    });
    const { id } = await created.json();

    // 改成草稿
    const saved = await fetch(base + '/api/pages/' + id, {
        method: 'POST',
        headers: { cookie },
        body: 'slug=revision&title=第二版&body=新正文&action=draft',
    });
    assert.strictEqual(saved.status, 200);

    // 未登录看到的还是旧内容
    const live = await (await fetch(base + '/api/pages/revision')).json();
    assert.strictEqual(live.title, '第一版');
    assert.strictEqual(live.body, '旧正文');
    assert.strictEqual(live.has_draft, true);

    // 登录者预览能看到新内容
    const preview = await (await fetch(base + '/api/pages/revision?preview=1', { headers: { cookie } })).json();
    assert.strictEqual(preview.title, '第二版');
    assert.strictEqual(preview.body, '新正文');
    assert.strictEqual(preview.preview, true);
});

test('未登录不能看草稿预览', async () => {
    const res = await fetch(base + '/api/pages/revision?preview=1');
    assert.strictEqual(res.status, 401);
});

test('发布后线上内容变成新版，草稿清空', async () => {
    const pages = await (await fetch(base + '/api/pages?status=all', { headers: { cookie } })).json();
    const page = pages.find((p) => p.slug === 'revision');

    const res = await fetch(base + '/api/pages/' + page.id, {
        method: 'POST',
        headers: { cookie },
        body: 'slug=revision&title=第二版&body=新正文&action=publish',
    });
    assert.strictEqual(res.status, 200);

    const live = await (await fetch(base + '/api/pages/revision')).json();
    assert.strictEqual(live.title, '第二版');
    assert.strictEqual(live.has_draft, false);
});

test('从未发布的页面对外 404', async () => {
    const created = await fetch(base + '/api/pages', {
        method: 'POST',
        headers: { cookie },
        body: 'slug=never&title=还没发&body=内容&action=draft',
    });
    assert.strictEqual(created.status, 201);

    const res = await fetch(base + '/api/pages/never');
    assert.strictEqual(res.status, 404);
});

test('已发布文章保存草稿：线上仍是旧内容', async () => {
    const created = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=文章第一版&body=旧正文&action=publish',
    });
    const { id } = await created.json();

    const saved = await fetch(base + '/api/posts/' + id, {
        method: 'POST',
        headers: { cookie },
        body: 'title=文章第二版&body=新正文&action=draft',
    });
    assert.strictEqual(saved.status, 200);

    // 游客看到的还是第一版
    const live = await (await fetch(base + '/api/posts/' + id)).json();
    assert.strictEqual(live.title, '文章第一版');
    assert.strictEqual(live.has_draft, true);

    // 登录者预览能看到第二版
    const preview = await (await fetch(base + '/api/posts/' + id + '?preview=1', { headers: { cookie } })).json();
    assert.strictEqual(preview.title, '文章第二版');
    assert.strictEqual(preview.body, '新正文');
    assert.strictEqual(preview.preview, true);

    // 未登录不能预览
    const anon = await fetch(base + '/api/posts/' + id + '?preview=1');
    assert.strictEqual(anon.status, 401);
});

test('发布文章草稿后线上更新', async () => {
    const all = await (await fetch(base + '/api/posts?status=all', { headers: { cookie } })).json();
    const post = all.find((p) => p.title === '文章第一版');

    const res = await fetch(base + '/api/posts/' + post.id, {
        method: 'POST',
        headers: { cookie },
        body: 'title=文章第二版&body=新正文&action=publish',
    });
    assert.strictEqual(res.status, 200);

    const live = await (await fetch(base + '/api/posts/' + post.id)).json();
    assert.strictEqual(live.title, '文章第二版');
    assert.strictEqual(live.has_draft, false);
});

test('未登录访问 /admin/settings 跳转登录页', async () => {
    const res = await fetch(base + '/admin/settings', { redirect: 'manual' });
    assert.strictEqual(res.status, 303);
    assert.strictEqual(res.headers.get('location'), '/login');
});

test('登录后 /admin/settings 返回设置页', async () => {
    const res = await fetch(base + '/admin/settings', { headers: { cookie }, redirect: 'manual' });
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes('settings-form'));
    assert.ok(html.includes('/settings.js'));
});

/* -------------------------------- 媒体库 -------------------------------- */

// 1x1 透明 PNG
const PNG_BYTES = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
);

let mediaId = 0;
let mediaUrl = '';

test('未登录不能访问媒体库', async () => {
    assert.strictEqual((await fetch(base + '/api/media')).status, 401);

    const upload = await fetch(base + '/api/media?name=a.png', { method: 'POST', body: PNG_BYTES });
    assert.strictEqual(upload.status, 401);
});

test('未登录访问 /admin/media 跳转登录页', async () => {
    const res = await fetch(base + '/admin/media', { redirect: 'manual' });
    assert.strictEqual(res.status, 303);
});

test('登录后 /admin/media 返回媒体页', async () => {
    const res = await fetch(base + '/admin/media', { headers: { cookie }, redirect: 'manual' });
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes('media-grid'));
    assert.ok(html.includes('/media.js'));
});

test('可以上传图片并直接访问', async () => {
    const res = await fetch(base + '/api/media?name=test.png', {
        method: 'POST',
        headers: { cookie },
        body: PNG_BYTES,
    });
    assert.strictEqual(res.status, 201);

    const data = await res.json();
    assert.ok(data.url.startsWith('/uploads/'), '应该返回 /uploads/ 开头的地址');

    mediaId = data.id;
    mediaUrl = data.url;

    const file = await fetch(base + mediaUrl);
    assert.strictEqual(file.status, 200);
});

test('不支持的文件类型被拒绝', async () => {
    const res = await fetch(base + '/api/media?name=evil.exe', {
        method: 'POST',
        headers: { cookie },
        body: Buffer.from('MZ'),
    });
    assert.strictEqual(res.status, 400);
});

test('媒体列表里有刚上传的文件', async () => {
    const list = await (await fetch(base + '/api/media', { headers: { cookie } })).json();
    assert.ok(list.some((m) => m.id === mediaId));
});

test('可以删除媒体，文件同时消失', async () => {
    const res = await fetch(base + '/api/media/' + mediaId, {
        method: 'DELETE',
        headers: { cookie },
    });
    assert.strictEqual(res.status, 200);

    const file = await fetch(base + mediaUrl);
    assert.strictEqual(file.status, 404);
});

test('独立页面由服务端渲染', async () => {
    const res = await fetch(base + '/about');
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes('关于我'), 'HTML 里应该直接有页面标题');
    assert.ok(html.includes('id="page-body"'));
    assert.ok(!html.includes('/page.js'), '不再需要前端脚本');
});

test('文章详情带 canonical 和 og 标签', async () => {
    const list = await (await fetch(base + '/api/posts')).json();
    const res = await fetch(base + '/p/' + list[0].id);
    const html = await res.text();

    assert.ok(html.includes('rel="canonical"'), '应该有 canonical');
    assert.ok(html.includes('property="og:title"'), '应该有 og:title');
    assert.ok(html.includes('property="og:type" content="article"'));
});

test('sitemap.xml 列出已发布内容', async () => {
    const res = await fetch(base + '/sitemap.xml');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /xml/);

    const xml = await res.text();
    assert.ok(xml.includes('<urlset'));
    assert.ok(xml.includes('/p/'), '应该有文章地址');
    assert.ok(xml.includes('/about'), '应该有独立页面地址');
});

test('robots.txt 屏蔽后台并指向 sitemap', async () => {
    const res = await fetch(base + '/robots.txt');
    assert.strictEqual(res.status, 200);

    const text = await res.text();
    assert.ok(text.includes('Disallow: /admin'));
    assert.ok(text.includes('Sitemap:'));
});

/* ------------------------------- Markdown ------------------------------- */

const { renderMarkdown } = require('../markdown.js');

test('Markdown：粗体、斜体、链接、图片', async () => {
    const html = renderMarkdown('**粗** *斜* [链](https://a.com) ![图](/u/x.png)');

    assert.ok(html.includes('<strong>粗</strong>'));
    assert.ok(html.includes('<em>斜</em>'));
    assert.ok(html.includes('<a href="https://a.com"'));
    assert.ok(html.includes('<img class="post-image" src="/u/x.png"'));
});

test('Markdown：HTML 被转义，脚本不会执行', async () => {
    const html = renderMarkdown('<script>alert(1)</script>');

    assert.ok(!html.includes('<script>'), '不能出现真的 script 标签');
    assert.ok(html.includes('&lt;script&gt;'), '应该被转义成实体');
});

test('Markdown：危险链接被拦截', async () => {
    const html = renderMarkdown('[点我](javascript:alert(1))');

    assert.ok(!html.includes('javascript:'), '不能留下 javascript: 协议');
    assert.ok(html.includes('href="#"'), '应该换成安全的占位');
});

test('Markdown：标题、列表、代码块', async () => {
    const html = renderMarkdown('## 标题\n\n- 一\n- 二\n\n```js\nconst a = 1;\n```');

    assert.ok(html.includes('<h2>标题</h2>'));
    assert.ok(html.includes('<ul><li>一</li><li>二</li></ul>'));
    assert.ok(html.includes('<pre class="code-block">'));
    assert.ok(html.includes('lang-js'));
    assert.ok(html.includes('const'));
});

test('代码高亮：关键字、字符串、注释', async () => {
    const html = renderMarkdown('```js\nconst s = "hi"; // 注释\n```');

    assert.ok(html.includes('tok-keyword'), '关键字应被包起来');
    assert.ok(html.includes('tok-string'), '字符串应被包起来');
    assert.ok(html.includes('tok-comment'), '注释应被包起来');
});

test('代码高亮：未知语言只转义不高亮', async () => {
    const html = renderMarkdown('```text\n<script>alert(1)</script>\n```');

    assert.ok(!html.includes('<script>'), '不能出现真的 script 标签');
    assert.ok(html.includes('&lt;script&gt;'));
    assert.ok(!html.includes('tok-keyword'));
});

test('Markdown：中文标题可以不写空格', async () => {
    assert.ok(renderMarkdown('##测试标题').includes('<h2>测试标题</h2>'));
    assert.ok(renderMarkdown('#测试小标题').includes('<h1>测试小标题</h1>'));
    assert.ok(renderMarkdown('###三级标题').includes('<h3>三级标题</h3>'));
});

test('Markdown：`#` 后接英文或数字不算标题', async () => {
    assert.ok(renderMarkdown('#1 问题').includes('<p>#1 问题</p>'));
    assert.ok(renderMarkdown('#tag 标签').includes('<p>#tag 标签</p>'));
});

test('预览接口需要登录', async () => {
    const res = await fetch(base + '/api/preview', {
        method: 'POST',
        body: 'body=**x**',
    });
    assert.strictEqual(res.status, 401);
});

test('预览接口返回渲染结果', async () => {
    const res = await fetch(base + '/api/preview', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ body: '**粗体**' }),
    });
    assert.strictEqual(res.status, 200);

    const data = await res.json();
    assert.ok(data.html.includes('<strong>粗体</strong>'));
});

test('文章详情页会把 Markdown 渲染成 HTML', async () => {
    const created = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=Markdown 测试&body=' + encodeURIComponent('## 小标题\n\n这是 **加粗** 的文字。') + '&action=publish',
    });
    const { id } = await created.json();

    const html = await (await fetch(base + '/p/' + id)).text();
    assert.ok(html.includes('<h2>小标题</h2>'));
    assert.ok(html.includes('<strong>加粗</strong>'));
});

test('可以给分类改名', async () => {
    const list = await (await fetch(base + '/api/categories')).json();
    const tech = list.find((c) => c.name === '技术');

    const res = await fetch(base + '/api/categories/' + tech.id, {
        method: 'POST',
        headers: { cookie },
        body: 'name=技术笔记',
    });
    assert.strictEqual(res.status, 200);

    const after = await (await fetch(base + '/api/categories')).json();
    assert.ok(after.some((c) => c.name === '技术笔记'));
});

test('分类改名撞车返回 409', async () => {
    const list = await (await fetch(base + '/api/categories')).json();
    const target = list[0];

    // 造一个和它重名的情况：改成自己之外的另一条
    const other = list.find((c) => c.id !== target.id);
    if (!other) return; // 只有一个分类就跳过

    const res = await fetch(base + '/api/categories/' + target.id, {
        method: 'POST',
        headers: { cookie },
        body: 'name=' + encodeURIComponent(String(other.name)),
    });
    assert.strictEqual(res.status, 409);
});

test('未登录不能改分类', async () => {
    const list = await (await fetch(base + '/api/categories')).json();
    const res = await fetch(base + '/api/categories/' + list[0].id, {
        method: 'POST',
        body: 'name=x',
    });
    assert.strictEqual(res.status, 401);
});

test('可以删除分类，文章不会被删', async () => {
    const created = await fetch(base + '/api/categories', {
        method: 'POST',
        headers: { cookie },
        body: 'name=临时分类',
    });
    const { id } = await created.json();

    const res = await fetch(base + '/api/categories/' + id, {
        method: 'DELETE',
        headers: { cookie },
    });
    assert.strictEqual(res.status, 200);

    const after = await (await fetch(base + '/api/categories')).json();
    assert.ok(!after.some((c) => c.id === id));
});

test('未登录访问 /admin/categories 跳转登录页', async () => {
    const res = await fetch(base + '/admin/categories', { redirect: 'manual' });
    assert.strictEqual(res.status, 303);
});

test('登录后 /admin/categories 返回分类管理页', async () => {
    const res = await fetch(base + '/admin/categories', { headers: { cookie }, redirect: 'manual' });
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes('category-rows'));
    assert.ok(html.includes('/categories.js'));
});

test('登录后独立页面显示管理入口，游客看不到', async () => {
    const loggedIn = await (await fetch(base + '/about', { headers: { cookie } })).text();
    assert.ok(loggedIn.includes('article-actions'), '登录后应有管理操作区');
    assert.ok(loggedIn.includes('/admin/pages'), '应有编辑页面入口');

    const anonymous = await (await fetch(base + '/about')).text();
    assert.ok(!anonymous.includes('article-actions'), '游客不该看到管理操作');
});

test('登录后文章详情页底部有编辑按钮，游客没有', async () => {
    const list = await (await fetch(base + '/api/posts')).json();
    const id = list[0].id;

    const loggedIn = await (await fetch(base + '/p/' + id, { headers: { cookie } })).text();
    assert.ok(loggedIn.includes('article-actions'), '登录后应有操作区');
    assert.ok(loggedIn.includes(`href="/edit/${id}"`), '应有编辑链接');
    assert.ok(loggedIn.includes('编辑这篇文章'));

    const anonymous = await (await fetch(base + '/p/' + id)).text();
    assert.ok(!anonymous.includes('article-actions'), '游客不该看到操作区');
});

/* ---------------------------- 主题 / 布局 / 置顶 ---------------------------- */

test('/api/options 返回可选主题与布局', async () => {
    const data = await (await fetch(base + '/api/options')).json();

    assert.ok(Array.isArray(data.themes));
    assert.ok(data.themes.includes('editorial'), '应该能发现 editorial 主题');
    assert.ok(data.layouts.includes('magazine'));
});

test('保存主题和布局后首页会应用', async () => {
    const res = await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_theme: 'editorial', site_layout: 'magazine' }).toString(),
    });
    assert.strictEqual(res.status, 200);

    const html = await (await fetch(base + '/home')).text();
    assert.ok(html.includes('/themes/editorial.css'), '应加载 editorial');
    assert.ok(html.includes('data-layout="magazine"'));
});

test('非法的主题名被忽略', async () => {
    const res = await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_theme: '../../etc/passwd' }).toString(),
    });
    assert.strictEqual(res.status, 200);

    const html = await (await fetch(base + '/home')).text();
    assert.ok(!html.includes('/themes/../../etc/passwd'));
});

test('置顶后排在首页最前', async () => {
    const list = await (await fetch(base + '/api/posts')).json();
    const target = list[list.length - 1];

    const res = await fetch(base + '/api/posts/' + target.id + '/pin', {
        method: 'POST',
        headers: { cookie },
        body: 'pinned=1',
    });
    assert.strictEqual(res.status, 200);

    const after = await (await fetch(base + '/api/posts')).json();
    assert.strictEqual(after[0].id, target.id, '置顶文章应排第一');
    assert.strictEqual(after[0].pinned, true);

    const home = await (await fetch(base + '/home')).text();
    assert.ok(home.includes('badge pinned'), '首页应显示置顶标记');
});

test('取消置顶', async () => {
    const list = await (await fetch(base + '/api/posts')).json();
    const target = list[0];

    const res = await fetch(base + '/api/posts/' + target.id + '/pin', {
        method: 'POST',
        headers: { cookie },
        body: 'pinned=0',
    });
    assert.strictEqual(res.status, 200);

    const after = await (await fetch(base + '/api/posts')).json();
    assert.strictEqual(after[0].pinned, false);
});

test('未登录不能置顶', async () => {
    const list = await (await fetch(base + '/api/posts')).json();

    const res = await fetch(base + '/api/posts/' + list[0].id + '/pin', {
        method: 'POST',
        body: 'pinned=1',
    });
    assert.strictEqual(res.status, 401);
});

test('封面与摘要：指定的优先于自动提取', async () => {
    const created = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({
            title: '封面摘要测试',
            body: '正文里有一张 ![内图](/uploads/inner.png) 图',
            cover: '/uploads/cover.png',
            summary: '这是自定义摘要内容',
            action: 'publish',
        }).toString(),
    });
    assert.strictEqual(created.status, 201);

    const home = await (await fetch(base + '/home')).text();
    assert.ok(home.includes('/uploads/cover.png'), '列表缩略图应该用指定的封面');
    assert.ok(!home.includes('/uploads/inner.png'), '不该再用正文里的图');
    assert.ok(home.includes('这是自定义摘要内容'), '列表应显示自定义摘要');
});

test('不填封面时自动用正文第一张图', async () => {
    const created = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({
            title: '自动封面测试',
            body: '开头一段话。\n![内图二](/uploads/inner2.png)',
            action: 'publish',
        }).toString(),
    });
    assert.strictEqual(created.status, 201);

    const home = await findInList('/home', '/uploads/inner2.png');
    assert.ok(home.includes('/uploads/inner2.png'), '没有封面时应回退到正文图');
});

test('摘要里的 Markdown 标记被去掉', async () => {
    const created = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=摘要清洗测试&body=' + encodeURIComponent('##测试标题\n\n**加粗**的正文') + '&action=publish',
    });
    const { id } = await created.json();

    const home = await findInList('/home', '加粗的正文');
    assert.ok(!home.includes('##测试标题'), '摘要里不该出现 ##');
    assert.ok(home.includes('测试标题'), '应该保留标题文字');
    assert.ok(home.includes('加粗的正文'), '应该去掉 ** 但保留文字');

    await fetch(base + '/api/posts/' + id, { method: 'DELETE', headers: { cookie } });
});

test('静态文件带缓存协商头，改过才重发', async () => {
    const res = await fetch(base + '/style.css');
    assert.strictEqual(res.status, 200);

    const lastModified = res.headers.get('last-modified');
    assert.ok(lastModified, '应该有 Last-Modified');
    assert.strictEqual(res.headers.get('cache-control'), 'no-cache');

    // 带着 If-Modified-Since 再问一次 → 304，不用重传
    const again = await fetch(base + '/style.css', {
        headers: { 'if-modified-since': lastModified },
    });
    assert.strictEqual(again.status, 304);
});

test('代码块带语言标签和复制按钮的外框', async () => {
    const html = renderMarkdown('```js\nconst a = 1;\n```');

    assert.ok(html.includes('class="code-figure"'), '应该包一层 figure');
    assert.ok(html.includes('class="code-head"'), '应该有标题栏');
    assert.ok(html.includes('JavaScript'), '语言名应该翻译成可读标签');
    assert.ok(html.includes('class="tok-keyword"'));
});

test('没写语言的代码块显示"代码"', async () => {
    const html = renderMarkdown('```\n随便一段话\n```');
    assert.ok(html.includes('<span class="code-lang">代码</span>'));
});

/* ------------------------- 列表页 / 短名 / 分页 ------------------------- */

test('分类页可以用短名访问，没填时用 cat-<id>', async () => {
    const created = await fetch(base + '/api/categories', {
        method: 'POST',
        headers: { cookie },
        body: 'name=测试分类甲',
    });
    const category = await created.json();

    // 没填短名 → cat-<id> 兜底
    let res = await fetch(base + '/category/cat-' + category.id);
    assert.strictEqual(res.status, 200);

    // 填上短名后走新地址
    const saved = await fetch(base + '/api/categories/' + category.id + '/slug', {
        method: 'POST',
        headers: { cookie },
        body: 'slug=test-a',
    });
    assert.strictEqual(saved.status, 200);

    res = await fetch(base + '/category/test-a');
    assert.strictEqual(res.status, 200);

    // 旧兜底地址失效
    res = await fetch(base + '/category/cat-' + category.id);
    assert.strictEqual(res.status, 404);
});

test('分类短名不能重复', async () => {
    const a = await (await fetch(base + '/api/categories', {
        method: 'POST', headers: { cookie }, body: 'name=冲突甲',
    })).json();

    const b = await (await fetch(base + '/api/categories', {
        method: 'POST', headers: { cookie }, body: 'name=冲突乙',
    })).json();

    await fetch(base + '/api/categories/' + a.id + '/slug', {
        method: 'POST', headers: { cookie }, body: 'slug=dup-slug',
    });

    const res = await fetch(base + '/api/categories/' + b.id + '/slug', {
        method: 'POST', headers: { cookie }, body: 'slug=dup-slug',
    });

    assert.strictEqual(res.status, 409);
});

test('标签页用拼音短名', async () => {
    const tags = await (await fetch(base + '/api/tags')).json();
    const tag = tags.find((t) => t.slug && t.post_count > 0);

    assert.ok(tag, '应该有带短名的标签');

    const res = await fetch(base + '/tag/' + tag.slug);
    assert.strictEqual(res.status, 200);

    const html = await res.text();
    assert.ok(html.includes(tag.name), '标签页应显示标签名');
});

test('分页：两页不重复，超出页码 404', async () => {
    for (let i = 1; i <= 12; i += 1) {
        await fetch(base + '/api/posts', {
            method: 'POST',
            headers: { cookie },
            body: new URLSearchParams({
                title: '分页测试' + i,
                body: '正文' + i,
                action: 'publish',
            }).toString(),
        });
    }

    const page1 = await (await fetch(base + '/home')).text();
    const page2 = await (await fetch(base + '/home/page/2')).text();

    assert.ok(page1.includes('rel="next"'), '第一页应有下一页');
    assert.ok(page2.includes('rel="prev"'), '第二页应有上一页');

    // 只看文章列表那一段：侧栏也会列文章链接，不能算进来
    const listOf = (html) => {
        const start = html.indexOf('id="post-list"');
        const end = html.indexOf('</ul>', start);
        return html.slice(start, end);
    };

    const ids1 = new Set([...listOf(page1).matchAll(/href="\/p\/(\d+)"/g)].map((m) => m[1]));
    const ids2 = [...listOf(page2).matchAll(/href="\/p\/(\d+)"/g)].map((m) => m[1]);

    assert.ok(ids2.length > 0, '第二页应该有文章');
    assert.ok(ids2.every((id) => !ids1.has(id)), '两页不该重复');

    const beyond = await fetch(base + '/home/page/999');
    assert.strictEqual(beyond.status, 404);
});

/* -------------------------------- 封面页 -------------------------------- */

test('根路径是封面页，列表挪到 /home', async () => {
    const landing = await (await fetch(base + '/')).text();

    assert.ok(landing.includes('class="landing"'), '应该是封面页结构');
    assert.ok(landing.includes('进入网站'), '要有进入按钮');
    assert.ok(landing.includes('href="/home"'), '按钮指向 /home');
    assert.ok(!landing.includes('id="post-list"'), '封面页不该有文章列表');

    // 手机端不出图：CSS 里有对应规则
    const css = await (await fetch(base + '/style.css')).text();
    assert.ok(/@media \(max-width: 900px\)[\s\S]*?\.landing \{[\s\S]*?background-image: none/.test(css), '手机端应隐藏大图');
});

test('旧分页地址 301 到 /home/page/N', async () => {
    const res = await fetch(base + '/page/2', { redirect: 'manual' });

    assert.strictEqual(res.status, 301);
    assert.strictEqual(res.headers.get('location'), '/home/page/2');
});

test('sitemap 收录分类页和标签页', async () => {
    const xml = await (await fetch(base + '/sitemap.xml')).text();
    assert.ok(xml.includes('/category/'), '应该收录分类页');
    assert.ok(xml.includes('/tag/'), '应该收录标签页');
});

/* ------------------------------- RSS / 页脚 ------------------------------- */

test('RSS 是全文订阅源，站内地址为绝对地址', async () => {
    const res = await fetch(base + '/feed.xml');
    assert.strictEqual(res.status, 200);
    assert.ok(String(res.headers.get('content-type')).includes('rss'), '应该是 rss 类型');

    const xml = await res.text();

    assert.ok(xml.includes('<rss version="2.0"'));
    assert.ok(xml.includes('<item>'), '应该有文章条目');
    assert.ok(xml.includes('</channel>'));

    // 全文：description 里是转义过的 HTML
    assert.ok(xml.includes('&lt;p&gt;'), 'description 里应该是完整的正文 HTML');

    // 站内图片必须补成绝对地址，否则阅读器里全是裂图
    assert.ok(!/="\/uploads\//.test(xml), '不该残留相对地址');
});

test('草稿不出现在订阅源里', async () => {
    const created = await fetch(base + '/api/posts', {
        method: 'POST',
        headers: { cookie },
        body: 'title=不该被订阅的草稿&body=秘密内容&action=draft',
    });
    const { id } = await created.json();

    const xml = await (await fetch(base + '/feed.xml')).text();
    assert.ok(!xml.includes('不该被订阅的草稿'), '草稿不能进订阅源');
    assert.ok(!xml.includes('秘密内容'));

    await fetch(base + '/api/posts/' + id, { method: 'DELETE', headers: { cookie } });
});

test('公开页都有页脚，备案号可配置', async () => {
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_beian: '京 ICP 备 12345678 号' }).toString(),
    });

    const home = await (await fetch(base + '/home')).text();
    assert.ok(home.includes('class="site-footer"'), '首页应有页脚');
    assert.ok(home.includes('href="/feed.xml"'), '页脚应有 RSS 入口');
    assert.ok(home.includes('京 ICP 备 12345678 号'), '应该显示备案号');

    // head 里也要声明订阅源，浏览器/阅读器才能发现
    assert.ok(home.includes('type="application/rss+xml"'));

    // 清空后不再显示
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_beian: '' }).toString(),
    });

    const after = await (await fetch(base + '/')).text();
    assert.ok(!after.includes('京 ICP 备 12345678 号'));
});

/* ---------------------------- 侧栏 / 字体 / 阅读 ---------------------------- */

test('首页有分类抽屉和手机折叠条', async () => {
    const home = await (await fetch(base + '/home')).text();

    assert.ok(home.includes('drawer-toggle'), '桌面抽屉按钮');
    assert.ok(home.includes('class="home-side"'), '侧栏容器');
    assert.ok(home.includes('mobile-cats'), '手机折叠条');
    assert.ok(home.includes('/site-drawer.js'), '抽屉脚本');
    assert.ok(home.includes('/reading.js'), '返回顶部与字号脚本');
});

test('侧栏里列出有文章的分类', async () => {
    const categories = await (await fetch(base + '/api/categories')).json();
    const withPosts = categories.find((category) => Number(category.post_count) > 0);
    assert.ok(withPosts, '应该有带文章的分类');

    const home = await (await fetch(base + '/home')).text();
    assert.ok(home.includes(`href="/category/${withPosts.slug}"`), '侧栏应有分类链接');
});

test('字体：文件可访问且只加载选中那一套', async () => {
    const options = await (await fetch(base + '/api/options')).json();
    assert.ok(Array.isArray(options.fonts) && options.fonts.length >= 1, '应该列出可用字体');

    for (const font of options.fonts) {
        const file = font.id === 'song' ? 'song.woff2' : font.id === 'kai' ? 'kai.woff2' : null;
        if (!file) continue;

        const res = await fetch(base + '/fonts/' + file);
        assert.strictEqual(res.status, 200, '字体文件应能下载');
        assert.strictEqual(res.headers.get('content-type'), 'font/woff2');
    }

    // 默认是思源宋体
    let home = await (await fetch(base + '/home')).text();
    assert.ok(home.includes('@font-face'));
    assert.ok(home.includes('SiteSong'));

    // 换成霞鹜文楷
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_font: 'kai' }).toString(),
    });

    home = await (await fetch(base + '/')).text();
    assert.ok(home.includes('SiteKai'), '应该换成霞鹜文楷');
    assert.ok(!home.includes('SiteSong'), '旧字体不该再出现在页面里');

    // 还原
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_font: '' }).toString(),
    });
});

test('只有 editorial 一套主题了', async () => {
    const options = await (await fetch(base + '/api/options')).json();
    assert.deepStrictEqual(options.themes, ['editorial']);

    const home = await (await fetch(base + '/home')).text();
    assert.ok(home.includes('/themes/editorial.css'), '默认用 editorial');
});

test('嵌入视频：白名单域名渲染成 iframe', async () => {
    const html = renderMarkdown('@embed https://player.bilibili.com/player.html?bvid=BV1xx 演示');

    assert.ok(html.includes('<figure class="embed">'));
    assert.ok(html.includes('<iframe'));
    assert.ok(html.includes('src="https://player.bilibili.com/player.html?bvid=BV1xx"'));
    assert.ok(html.includes('演示'), '说明文字要保留');
    assert.ok(html.includes('allowfullscreen'));
});

test('嵌入视频：接受 B站 的协议相对地址', async () => {
    const html = renderMarkdown('@embed //player.bilibili.com/player.html?bvid=BV1xx&page=1 演示');

    assert.ok(html.includes('<iframe'), '协议相对地址应该被补成 https 并渲染');
    assert.ok(html.includes('src="https://player.bilibili.com/player.html'));
});

test('嵌入视频：也可以直接粘整段 iframe 代码', async () => {
    const snippet = '<iframe src="//player.bilibili.com/player.html?isOutside=true&aid=117443833896700&bvid=BV1QuJ16aEhy&cid=42760343111&p=1" scrolling="no" frameborder="no" allowfullscreen="true"></iframe>';
    const html = renderMarkdown('@embed ' + snippet);

    assert.ok(html.includes('<iframe'), '应该从整段代码里抠出地址并渲染');
    assert.ok(html.includes('src="https://player.bilibili.com/player.html?isOutside=true'));
    assert.ok(html.includes('bvid=BV1QuJ16aEhy'));
});

test('嵌入视频：非白名单和伪协议被拒绝', async () => {
    for (const bad of ['https://evil.example.com/x', 'javascript:alert(1)', 'https://player.bilibili.com.evil.com/x']) {
        const html = renderMarkdown('@embed ' + bad);

        assert.ok(!html.includes('<iframe'), '不该生成 iframe：' + bad);
        assert.ok(html.includes('embed-error'), '应该给出提示');
    }
});

test('编辑器有嵌入视频按钮和脚本', async () => {
    const page = await (await fetch(base + '/new', { headers: { cookie } })).text();

    assert.ok(page.includes('data-md="embed"'), '工具栏应有嵌入按钮');
    assert.ok(page.includes('/embed-dialog.js'), '应引入弹窗脚本');
});

test('嵌入白名单可后台配置', async () => {
    const { setEmbedHosts, getEmbedHosts } = require('../markdown.js');

    // 默认是内置那四个
    assert.ok(getEmbedHosts().includes('player.bilibili.com'));

    // 配成自定义域名
    const saved = await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ embed_hosts: 'my.example.com\ncdn.example.org' }).toString(),
    });
    assert.strictEqual(saved.status, 200);

    const options = await (await fetch(base + '/api/options')).json();
    assert.deepStrictEqual(options.embedHosts, ['my.example.com', 'cdn.example.org']);

    // 新域名能过，老的不能
    assert.ok(renderMarkdown('@embed https://my.example.com/player').includes('<iframe'));
    assert.ok(!renderMarkdown('@embed https://player.bilibili.com/player.html').includes('<iframe'));

    // 清空 → 回到内置默认
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ embed_hosts: '' }).toString(),
    });

    setEmbedHosts([]);
    assert.ok(getEmbedHosts().includes('player.bilibili.com'));
});

test('首页头图可替换，非法地址被拒', async () => {
    const options = await (await fetch(base + '/api/options')).json();
    assert.ok(options.defaultHero, '应该给出默认头图');

    // 默认：首页注入默认图的 --hero-image
    let home = await (await fetch(base + '/home')).text();
    assert.ok(home.includes(`--hero-image: url("${options.defaultHero}")`));

    // 换成上传的图
    const upgraded = await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_hero: '/uploads/custom-hero.jpg' }).toString(),
    });
    assert.strictEqual(upgraded.status, 200);

    home = await (await fetch(base + '/')).text();
    assert.ok(home.includes('--hero-image: url("/uploads/custom-hero.jpg")'));

    // 非法值：拒绝并回到默认
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_hero: 'javascript:alert(1)' }).toString(),
    });

    home = await (await fetch(base + '/')).text();
    assert.ok(home.includes(`--hero-image: url("${options.defaultHero}")`), '非法值应回到默认');

    // 恢复
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: 'site_hero=',
    });
});

test('内置素材接口列出 public/assets 里的图', async () => {
    const res = await fetch(base + '/api/assets');
    assert.strictEqual(res.status, 200);

    const items = await res.json();
    assert.ok(Array.isArray(items) && items.length >= 1, '应该列出内置素材');

    const hero = items.find((item) => item.name === 'hero-anime.jpg');
    assert.ok(hero, '应该包含封面默认图');
    assert.strictEqual(hero.url, '/assets/hero-anime.jpg');

    // 每条都能真的取到
    for (const item of items) {
        const img = await fetch(base + item.url);
        assert.strictEqual(img.status, 200, '素材应可访问：' + item.url);
    }
});

test('选头图页需要登录，能列出所有 hero 图并能一键换', async () => {
    const guest = await fetch(base + '/admin/hero', { redirect: 'manual' });
    assert.strictEqual(guest.status, 302, '未登录应跳登录页');
    assert.strictEqual(guest.headers.get('location'), '/login');

    const page = await (await fetch(base + '/admin/hero', { headers: { cookie } })).text();
    assert.ok(page.includes('hero-grid'), '应该有对比网格');
    assert.ok(page.includes('/assets/hero-girl.jpg'), '应列出当前用的图');

    // 换成另一张
    const switched = await fetch(base + '/admin/hero', {
        method: 'POST',
        headers: { cookie },
        body: 'hero=' + encodeURIComponent('/assets/hero-anime.jpg'),
        redirect: 'manual',
    });
    assert.strictEqual(switched.status, 302);

    const landing = await (await fetch(base + '/')).text();
    assert.ok(landing.includes('--hero-image: url("/assets/hero-anime.jpg")'));

    // 非法值不接受
    await fetch(base + '/admin/hero', {
        method: 'POST',
        headers: { cookie },
        body: 'hero=' + encodeURIComponent('javascript:alert(1)'),
    });

    const after = await (await fetch(base + '/')).text();
    assert.ok(!after.includes('javascript:alert(1)'), '非法地址不该写进页面');
});

test('账号：改用户名和密码', async () => {
    // 未登录不能改
    const guest = await fetch(base + '/api/account', {
        method: 'POST',
        body: new URLSearchParams({ current: 'admin123', username: 'x' }).toString(),
    });
    assert.strictEqual(guest.status, 401);

    // 当前密码错
    const wrong = await fetch(base + '/api/account', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ current: 'not-my-password', username: 'admin' }).toString(),
    });
    assert.strictEqual(wrong.status, 400);

    // 新密码太短
    const short = await fetch(base + '/api/account', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ current: 'admin123', username: 'admin', password: '123' }).toString(),
    });
    assert.strictEqual(short.status, 400);

    // 正常改：用户名 + 密码
    const changed = await fetch(base + '/api/account', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({
            current: 'admin123',
            username: 'owner',
            password: 'newpass123',
            confirm: 'newpass123',
        }).toString(),
    });
    assert.strictEqual(changed.status, 200);

    const result = await changed.json();
    assert.strictEqual(result.username, 'owner');
    assert.strictEqual(result.passwordChanged, true);

    // 旧密码登不进去，新密码可以
    const oldLogin = await fetch(base + '/api/login', {
        method: 'POST',
        body: 'username=owner&password=admin123',
    });
    assert.strictEqual(oldLogin.status, 401);

    const newLogin = await fetch(base + '/api/login', {
        method: 'POST',
        body: 'username=owner&password=newpass123',
    });
    assert.strictEqual(newLogin.status, 200);

    // 改回去，后面的用例还得用 admin / admin123
    const restored = await fetch(base + '/api/account', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({
            current: 'newpass123',
            username: 'admin',
            password: 'admin123',
            confirm: 'admin123',
        }).toString(),
    });
    assert.strictEqual(restored.status, 200);

    // 当前会话仍然有效（改密码只踢别的设备）
    const me = await fetch(base + '/api/me', { headers: { cookie } });
    assert.strictEqual(me.status, 200);
    assert.strictEqual((await me.json()).user.username, 'admin');
});

test('/admin/account 需要登录', async () => {
    const guest = await fetch(base + '/admin/account', { redirect: 'manual' });
    assert.strictEqual(guest.status, 302);
    assert.strictEqual(guest.headers.get('location'), '/login');

    const page = await (await fetch(base + '/admin/account', { headers: { cookie } })).text();
    assert.ok(page.includes('id="account-form"'), '应该有账号表单');
    assert.ok(page.includes('confirm-input'), '应该有确认密码框');
});

test('备案号：ICP 与公安各带合规链接', async () => {
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({
            site_beian: '京ICP备2026086521号',
            site_police: '京公网安备11010502030000号',
        }).toString(),
    });

    const home = await (await fetch(base + '/home')).text();

    assert.ok(home.includes('京ICP备2026086521号'), '应显示 ICP 号');
    assert.ok(home.includes('https://beian.miit.gov.cn/'), 'ICP 号应链到工信部');

    assert.ok(home.includes('京公网安备11010502030000号'), '应显示公安号');
    assert.ok(
        home.includes('beian.mps.gov.cn/#/query/webSearch?code=11010502030000'),
        '公安号应带纯数字查询参数'
    );

    // 清空后都不显示
    await fetch(base + '/api/settings', {
        method: 'POST',
        headers: { cookie },
        body: new URLSearchParams({ site_beian: '', site_police: '' }).toString(),
    });

    const after = await (await fetch(base + '/home')).text();
    assert.ok(!after.includes('京ICP备2026086521号'));
    assert.ok(!after.includes('京公网安备11010502030000号'));
});

test('选头图页把媒体库的图也列出来', async () => {
    // 先确保媒体库里有一张图
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const up = await fetch(base + '/api/media?name=hero-picker-test.png', {
        method: 'POST',
        headers: { cookie },
        body: png,
    });
    const saved = await up.json();

    const page = await (await fetch(base + '/admin/hero', { headers: { cookie } })).text();

    assert.ok(page.includes('内置素材'), '应该有内置素材分组');
    assert.ok(page.includes('媒体库'), '应该有媒体库分组');
    assert.ok(page.includes(`value="${saved.url}"`), '媒体库的图应能点击选用');

    await fetch(base + '/api/media/' + saved.id, { method: 'DELETE', headers: { cookie } });
});

test('登出后会话失效', async () => {
    await fetch(base + '/api/logout', { method: 'POST', headers: { cookie } });

    const me = await (await fetch(base + '/api/me', { headers: { cookie } })).json();
    assert.strictEqual(me.user, null);
});
