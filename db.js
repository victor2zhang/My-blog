const { DatabaseSync } = require('node:sqlite');
const {hashPassword} = require('./auth');
const { toSlug } = require('./pinyin.js');

const db = new DatabaseSync(process.env.DB_PATH || 'blog.db');

db.exec(`
    CREATE TABLE IF NOT EXISTS posts(
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        title   TEXT NOT NULL,
        body    TEXT NOT NULL
    )
    `);
db.exec(`
    CREATE TABLE IF NOT EXISTS users(
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        username        TEXT NOT NULL UNIQUE,
        password_hash   TEXT NOT NULL
    )
    `);

// ---------------- 迁移（幂等：每次启动都跑，已存在就跳过） ----------------

db.exec(`
    CREATE TABLE IF NOT EXISTS categories(
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        name    TEXT NOT NULL UNIQUE
    )
    `);

db.exec(`
    CREATE TABLE IF NOT EXISTS tags(
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        name    TEXT NOT NULL UNIQUE
    )
    `);

db.exec(`
    CREATE TABLE IF NOT EXISTS post_tags(
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        tag_id  INTEGER NOT NULL REFERENCES tags(id)  ON DELETE CASCADE,
        PRIMARY KEY (post_id, tag_id)
    )
    `);

db.exec(`
    CREATE TABLE IF NOT EXISTS pages(
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        slug    TEXT NOT NULL UNIQUE,
        title   TEXT NOT NULL,
        body    TEXT NOT NULL,
        status  TEXT NOT NULL DEFAULT 'published'
    )
    `);

db.exec(`
    CREATE TABLE IF NOT EXISTS settings(
        key     TEXT PRIMARY KEY,
        value   TEXT NOT NULL
    )
    `);

db.exec(`
    CREATE TABLE IF NOT EXISTS media(
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        filename      TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        mime          TEXT NOT NULL,
        size          INTEGER NOT NULL,
        created_at    TEXT NOT NULL
    )
    `);

db.exec('PRAGMA foreign_keys = ON');

/**
 * 给表加列（幂等：已经存在就跳过）
 * @param {string} table
 * @param {string} column
 * @param {string} definition
 */
function ensureColumn(table, column, definition) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (columns.includes(column)) return false;

    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    return true;
}

if (ensureColumn('posts', 'category_id', 'INTEGER REFERENCES categories(id)')) {
    console.log('迁移：posts 新增 category_id 列');
}

if (ensureColumn('posts', 'status', "TEXT NOT NULL DEFAULT 'published'")) {
    console.log('迁移：posts 新增 status 列');
}

if (ensureColumn('posts', 'published_at', 'TEXT')) {
    // 老文章都是已发布的，补一个发布时间
    db.exec(`UPDATE posts SET published_at = datetime('now') WHERE status = 'published'`);
    console.log('迁移：posts 新增 published_at 列');
}

// 文章的"待发布草稿"（NULL 表示没有草稿）
if (ensureColumn('posts', 'draft_title', 'TEXT')) {
    console.log('迁移：posts 新增 draft_title 列');
}
if (ensureColumn('posts', 'draft_body', 'TEXT')) {
    console.log('迁移：posts 新增 draft_body 列');
}
if (ensureColumn('posts', 'draft_category_id', 'INTEGER')) {
    console.log('迁移：posts 新增 draft_category_id 列');
}
if (ensureColumn('posts', 'draft_tags', 'TEXT')) {
    console.log('迁移：posts 新增 draft_tags 列');
}

// 置顶：1 = 置顶，0 = 普通
if (ensureColumn('posts', 'pinned', 'INTEGER NOT NULL DEFAULT 0')) {
    console.log('迁移：posts 新增 pinned 列');
}

// 封面图（空 = 用正文第一张图）和自定义摘要（空 = 截取正文）
if (ensureColumn('posts', 'cover', 'TEXT')) {
    console.log('迁移：posts 新增 cover 列');
}
if (ensureColumn('posts', 'summary', 'TEXT')) {
    console.log('迁移：posts 新增 summary 列');
}
if (ensureColumn('posts', 'draft_cover', 'TEXT')) {
    console.log('迁移：posts 新增 draft_cover 列');
}
if (ensureColumn('posts', 'draft_summary', 'TEXT')) {
    console.log('迁移：posts 新增 draft_summary 列');
}

if (ensureColumn('pages', 'draft_title', 'TEXT')) {
    console.log('迁移：pages 新增 draft_title 列');
}

if (ensureColumn('pages', 'draft_body', 'TEXT')) {
    console.log('迁移：pages 新增 draft_body 列');
}

// 短名（slug）：分类可手填，标签自动拼音
if (ensureColumn('categories', 'slug', 'TEXT')) {
    console.log('迁移：categories 新增 slug 列');
}
if (ensureColumn('tags', 'slug', 'TEXT')) {
    console.log('迁移：tags 新增 slug 列');
}

// 老标签补上短名（新标签在创建时就有了）
(function backfillTagSlugs() {
    const rows = db.prepare("SELECT id, name FROM tags WHERE slug IS NULL OR slug = ''").all();

    for (const row of rows) {
        db.prepare('UPDATE tags SET slug = ? WHERE id = ?').run(uniqueTagSlug(row.name, row.id), row.id);
    }

    if (rows.length) console.log('迁移：' + rows.length + ' 个标签补上短名');
})();

const userRow = db.prepare(`SELECT COUNT(*) AS n FROM users`).get();

if(userRow.n===0){
    createUser('admin',hashPassword('admin123'));
    console.log('已创建默认管理员：admin/admin123');
    console.log('请您改成自己的密码！');
}

const { n } = db.prepare('SELECT COUNT(*) AS n FROM posts').get();

if(n===0){
    const insert = db.prepare(`INSERT INTO posts (title, body) VALUES (?, ?)`);
    insert.run('第一篇', '这是第一篇文章的正文。');
    insert.run('第二篇', '这是第二篇文章的正文。');
    insert.run('第三篇', '这是第三篇文章的正文。');
}

/**
 * 文章列表
 * @param {string} status 'published' | 'draft' | 'all'
 */
function listPosts(status = 'published') {
    const rows = db.prepare(`
        SELECT p.id, p.title, p.body, p.category_id, p.status, p.published_at,
               p.pinned, p.cover, p.summary, p.draft_title,
               c.name AS category, c.slug AS category_slug
        FROM posts p
        LEFT JOIN categories c ON c.id = p.category_id
        ORDER BY p.pinned DESC, p.id
    `).all();

    return rows
        .filter((row) => status === 'all' || row.status === status)
        .map((row) => ({
            id: row.id,
            title: row.title,
            body: row.body,
            category_id: row.category_id,
            category: row.category,
            category_slug: row.category_id ? (row.category_slug || 'cat-' + row.category_id) : '',
            status: row.status,
            published_at: row.published_at,
            pinned: Number(row.pinned) === 1,
            cover: row.cover || '',
            summary: row.summary || '',
            has_draft: row.draft_title !== null,
            draft_title: row.draft_title,
        }));
}

/** 置顶 / 取消置顶 */
function setPostPinned(id, pinned) {
    db.prepare('UPDATE posts SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id);
}

/**
 * 列表页查询：按分类或标签过滤，带分页
 * @param {{categoryId?: number|null, tagId?: number|null, limit?: number, offset?: number}} options
 */
function queryPublishedPosts(options = {}) {
    const { categoryId = null, tagId = null, limit = 10, offset = 0 } = options;

    const where = ["p.status = 'published'"];
    /** @type {(string|number)[]} */
    const params = [];

    if (categoryId != null) {
        where.push('p.category_id = ?');
        params.push(categoryId);
    }

    if (tagId != null) {
        where.push('p.id IN (SELECT post_id FROM post_tags WHERE tag_id = ?)');
        params.push(tagId);
    }

    const clause = where.join(' AND ');

    const total = Number(
        db.prepare(`SELECT COUNT(*) AS n FROM posts p WHERE ${clause}`).get(...params).n
    );

    const rows = db.prepare(`
        SELECT p.id, p.title, p.body, p.category_id, p.published_at,
               p.pinned, p.cover, p.summary,
               c.name AS category, c.slug AS category_slug
        FROM posts p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${clause}
        ORDER BY p.pinned DESC, p.id
        LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return {
        total,
        posts: rows.map((row) => ({
            id: row.id,
            title: row.title,
            body: row.body,
            category_id: row.category_id,
            category: row.category,
            category_slug: row.category_id ? (row.category_slug || 'cat-' + row.category_id) : '',
            published_at: row.published_at,
            pinned: Number(row.pinned) === 1,
            cover: row.cover || '',
            summary: row.summary || '',
        })),
    };
}

function createPost(title, body, categoryId, status = 'published', cover = '', summary = '') {
    const info = db.prepare(`
        INSERT INTO posts(title, body, category_id, cover, summary, status, published_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
        title,
        body,
        categoryId ?? null,
        cover || '',
        summary || '',
        status,
        status === 'published' ? new Date().toISOString() : null
    );

    return Number(info.lastInsertRowid);
}

/**
 * 保存为草稿
 * - 已发布过的文章：草稿另存，线上内容不动
 * - 从没发布过的文章：直接改自己
 */
function savePostDraft(id, title, body, categoryId, tags, cover, summary) {
    const row = getPostRow(id);
    if (!row) return false;

    if (row.status === 'published') {
        db.prepare(`
            UPDATE posts
            SET draft_title = ?, draft_body = ?, draft_category_id = ?, draft_tags = ?,
                draft_cover = ?, draft_summary = ?
            WHERE id = ?
        `).run(
            title, body, categoryId ?? null, JSON.stringify(tags || []),
            cover || '', summary || '', id
        );
    } else {
        db.prepare(`
            UPDATE posts SET title = ?, body = ?, category_id = ?, cover = ?, summary = ?
            WHERE id = ?
        `).run(title, body, categoryId ?? null, cover || '', summary || '', id);
        setPostTags(id, tags || []);
    }

    return true;
}

/** 发布：草稿内容变成正式内容 */
function publishPost(id, title, body, categoryId, tags, cover, summary) {
    const row = getPostRow(id);
    if (!row) return false;

    const publishedAt = row.published_at || new Date().toISOString();

    db.prepare(`
        UPDATE posts
        SET title = ?, body = ?, category_id = ?, cover = ?, summary = ?,
            status = 'published', published_at = ?,
            draft_title = NULL, draft_body = NULL, draft_category_id = NULL,
            draft_tags = NULL, draft_cover = NULL, draft_summary = NULL
        WHERE id = ?
    `).run(title, body, categoryId ?? null, cover || '', summary || '', publishedAt, id);

    setPostTags(id, tags || []);
    return true;
}

function deletePost(id){
    // 关联行有外键级联，但保险起见手动清一次
    db.prepare(`DELETE FROM post_tags WHERE post_id = ?`).run(id);
    db.prepare(`DELETE FROM posts WHERE id = ?`).run(id);

    // 清掉没人用的标签（避免打字试出来的标签永远堆在库里）
    db.prepare(`DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM post_tags)`).run();
}

function getPostRow(id) {
    return db.prepare('SELECT * FROM posts WHERE id = ?').get(id);
}

/** 线上版本（对外） */
function getPostById(id){
    const row = db.prepare(`
        SELECT p.id, p.title, p.body, p.category_id, p.status, p.published_at,
               p.cover, p.summary, p.draft_title,
               c.name AS category, c.slug AS category_slug
        FROM posts p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.id = ?
    `).get(id);

    if (!row) return null;

    return {
        id: row.id,
        title: row.title,
        body: row.body,
        category_id: row.category_id,
        category: row.category,
        category_slug: row.category_id ? (row.category_slug || 'cat-' + row.category_id) : '',
        status: row.status,
        published_at: row.published_at,
        cover: row.cover || '',
        summary: row.summary || '',
        has_draft: row.draft_title !== null,
    };
}

/** 预览：有草稿给草稿，否则给线上内容（需登录调用） */
function getPostPreview(id) {
    const row = getPostRow(id);
    if (!row) return null;

    const hasDraft = row.draft_title !== null;

    const categoryId = hasDraft ? row.draft_category_id : row.category_id;
    const category = categoryId
        ? db.prepare('SELECT name FROM categories WHERE id = ?').get(categoryId)
        : null;

    /** @type {string[]} */
    let tags;
    if (hasDraft) {
        try {
            tags = JSON.parse(String(row.draft_tags || '[]'));
        } catch (err) {
            tags = [];
        }
    } else {
        tags = /** @type {string[]} */ (getTagsByPost(id).map((t) => String(t.name)));
    }

    return {
        id: row.id,
        title: hasDraft ? row.draft_title : row.title,
        body: hasDraft ? row.draft_body : row.body,
        category_id: categoryId,
        category: category ? category.name : null,
        status: row.status,
        published_at: row.published_at,
        cover: hasDraft ? (row.draft_cover || '') : (row.cover || ''),
        summary: hasDraft ? (row.draft_summary || '') : (row.summary || ''),
        has_draft: hasDraft,
        preview: hasDraft,
        tags,
    };
}

// ---------------- 分类 ----------------

/**
 * 分类的对外短名：填了用填的，没填退化成 cat-<id>
 * @param {Record<string, any>} row
 */
function categorySlug(row) {
    return row.slug ? String(row.slug) : 'cat-' + row.id;
}

//分类列表（带有文章数量）
function listCategories() {
    const rows = db.prepare(`
        SELECT c.id, c.name, c.slug, COUNT(p.id) AS post_count
        FROM categories c
        LEFT JOIN posts p ON p.category_id = c.id
        GROUP BY c.id
        ORDER BY c.name
    `).all();

    return rows.map((row) => ({
        id: Number(row.id),
        name: String(row.name),
        slug: categorySlug(row),
        post_count: Number(row.post_count),
        suggested: toSlug(String(row.name)),
    }));
}

/** @returns {{id:number, name:string, slug:string}|null} */
function getCategoryById(id) {
    const row = db.prepare('SELECT id, name, slug FROM categories WHERE id = ?').get(id);
    if (!row) return null;
    return { id: Number(row.id), name: String(row.name), slug: categorySlug(row) };
}

/** @returns {{id:number, name:string, slug:string}|null} */
function getCategoryBySlug(slug) {
    if (!slug) return null;

    const row = db.prepare('SELECT id, name, slug FROM categories WHERE slug = ?').get(slug);
    if (row) return { id: Number(row.id), name: String(row.name), slug: categorySlug(row) };

    // 没填短名的分类用 cat-<id> 兜底
    const fallback = /^cat-(\d+)$/.exec(String(slug));
    if (fallback) {
        const byId = db.prepare('SELECT id, name, slug FROM categories WHERE id = ?').get(Number(fallback[1]));
        if (byId && !byId.slug) return { id: Number(byId.id), name: String(byId.name), slug: categorySlug(byId) };
    }

    return null;
}

function createCategory(name) {
    const info = db.prepare('INSERT INTO categories(name) VALUES (?)').run(name);
    return Number(info.lastInsertRowid);
}

function deleteCategory(id) {
    // 先把引用它的文章置空，再删分类（避免留下悬空引用）
    db.prepare('UPDATE posts SET category_id = NULL WHERE category_id = ?').run(id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
}

function renameCategory(id, name) {
    db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, id);
}

/** 设置分类短名；传空串表示恢复默认 cat-<id> */
function setCategorySlug(id, slug) {
    const clean = String(slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');

    if (clean) {
        const clash = db.prepare('SELECT id FROM categories WHERE slug = ? AND id IS NOT ?').get(clean, id);
        if (clash) return { ok: false, error: '这个短名已经被别的分类用了' };
    }

    db.prepare('UPDATE categories SET slug = ? WHERE id = ?').run(clean || null, id);
    return { ok: true, slug: clean };
}

//列出所有标签（带有文章数量）
function listTags(){
    const rows = db.prepare(`SELECT t.id, t.name, t.slug, COUNT(pt.post_id) AS post_count
        FROM tags t
        LEFT JOIN post_tags pt ON pt.tag_id = t.id
        GROUP BY t.id
        ORDER BY t.name`).all();

    return rows.map((row) => ({
        id: Number(row.id),
        name: String(row.name),
        slug: row.slug ? String(row.slug) : 'tag-' + row.id,
        post_count: Number(row.post_count),
    }));
}

/** @returns {{id:number, name:string, slug:string}|null} */
function getTagBySlug(slug) {
    if (!slug) return null;
    const row = db.prepare('SELECT id, name, slug FROM tags WHERE slug = ?').get(slug);
    if (!row) return null;
    return { id: Number(row.id), name: String(row.name), slug: String(row.slug || 'tag-' + row.id) };
}

/** 生成一个没被占用的标签短名 */
function uniqueTagSlug(name, id) {
    const base = toSlug(name) || ('tag-' + (id || ''));

    let candidate = base;
    let n = 1;
    while (true) {
        const clash = id
            ? db.prepare('SELECT id FROM tags WHERE slug = ? AND id IS NOT ?').get(candidate, id)
            : db.prepare('SELECT id FROM tags WHERE slug = ?').get(candidate);
        if (!clash) return candidate;
        n += 1;
        candidate = base + '-' + n;
    }
}

function findOrCreateTag(name){
    //带着名字找标签，没有就新建
    const found = db.prepare(`SELECT id, name, slug FROM tags WHERE name = ?`).get(name);
    if (found) return { id: found.id, name: found.name };

     const info = db.prepare('INSERT INTO tags(name) VALUES (?)').run(name);
     const id = Number(info.lastInsertRowid);
     db.prepare('UPDATE tags SET slug = ? WHERE id = ?').run(uniqueTagSlug(name, id), id);

     return { id, name };
}

function renameTag(id, name) {
    //改标签名（短名保持不变，旧链接不会失效）
    db.prepare('UPDATE tags SET name = ? WHERE id = ?').run(name, id);
}

function deleteTag(id) {
    db.prepare('DELETE FROM post_tags WHERE tag_id = ?').run(id);
    db.prepare('DELETE FROM tags WHERE id = ?').run(id);
}

function getTagsByPost(postId){
    //查一篇文章的所有标签（带短名，正文里可以直接做链接）
    const rows = db.prepare(`
            SELECT t.id, t.name, t.slug
            FROM tags t
            JOIN post_tags pt ON pt.tag_id = t.id
            WHERE pt.post_id = ?
            ORDER BY t.name
        `).all(postId);

    return rows.map((row) => ({
        id: Number(row.id),
        name: String(row.name),
        slug: row.slug ? String(row.slug) : 'tag-' + row.id,
    }));
}

/** 按名字找标签短名（草稿里的标签只有名字） */
function getTagSlugByName(name) {
    const row = db.prepare('SELECT id, slug FROM tags WHERE name = ?').get(name);
    if (!row) return '';
    return row.slug ? String(row.slug) : 'tag-' + row.id;
}

function setPostTags(postId,names){
    db.prepare('DELETE FROM post_tags WHERE post_id = ?').run(postId);

    for (const raw of names) {
        const name = raw.trim();
        if (!name) continue;

        const tag = findOrCreateTag(name);
        db.prepare('INSERT OR IGNORE INTO post_tags(post_id, tag_id) VALUES (?, ?)')
            .run(postId, tag.id);
    }
}



// ---------------- 独立页面 ----------------
//
// 一张页面可能同时有两份内容：
//   线上版本：title / body        （status = 'published' 时才对外可见）
//   待发布草稿：draft_title / draft_body（NULL 表示没有草稿）
//
// status = 'draft' 表示这个页面**从未发布过**，对外 404。

function getPageRow(slug) {
    return db.prepare('SELECT * FROM pages WHERE slug = ?').get(slug);
}

function getPageRowById(id) {
    return db.prepare('SELECT * FROM pages WHERE id = ?').get(id);
}

/** 对外可见的版本（从未发布过的返回 null） */
function getPublishedPage(slug) {
    const row = getPageRow(slug);
    if (!row || row.status !== 'published') return null;

    return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        body: row.body,
        status: 'published',
        has_draft: row.draft_title !== null,
    };
}

/** 预览：有草稿就给草稿内容，没有就给线上内容（需登录调用） */
function getPagePreview(slug) {
    const row = getPageRow(slug);
    if (!row) return null;

    const hasDraft = row.draft_title !== null;

    return {
        id: row.id,
        slug: row.slug,
        title: hasDraft ? row.draft_title : row.title,
        body: hasDraft ? row.draft_body : row.body,
        status: row.status,
        has_draft: hasDraft,
        preview: hasDraft,
    };
}

function listPages(status = 'published') {
    const rows = db.prepare('SELECT * FROM pages ORDER BY id').all();

    return rows
        .filter((row) => status === 'all' || row.status === status)
        .map((row) => ({
            id: row.id,
            slug: row.slug,
            title: row.title,
            body: row.body,
            status: row.status,
            has_draft: row.draft_title !== null,
            draft_title: row.draft_title,
        }));
}

function createPage(slug, title, body, status = 'published') {
    const info = db.prepare('INSERT INTO pages(slug, title, body, status) VALUES (?, ?, ?, ?)')
        .run(slug, title, body, status);
    return Number(info.lastInsertRowid);
}

/** 保存为草稿：已发布的页面不动线上内容，草稿放在旁边 */
function savePageDraft(id, slug, title, body) {
    const row = getPageRowById(id);
    if (!row) return false;

    if (row.status === 'published') {
        db.prepare('UPDATE pages SET slug = ?, draft_title = ?, draft_body = ? WHERE id = ?')
            .run(slug, title, body, id);
    } else {
        // 从没发布过，直接改自己
        db.prepare('UPDATE pages SET slug = ?, title = ?, body = ? WHERE id = ?')
            .run(slug, title, body, id);
    }

    return true;
}

/** 发布：把当前编辑的内容变成正式内容，并清掉草稿 */
function publishPage(id, slug, title, body) {
    if (!getPageRowById(id)) return false;

    db.prepare(`
        UPDATE pages
        SET slug = ?, title = ?, body = ?, status = 'published',
            draft_title = NULL, draft_body = NULL
        WHERE id = ?
    `).run(slug, title, body, id);

    return true;
}

function deletePage(id) {
    db.prepare('DELETE FROM pages WHERE id = ?').run(id);
}

// ---------------- 站点设置 ----------------

function getAllSettings() {
    /** @type {Record<string, string>} */
    const result = {};
    for (const row of db.prepare('SELECT key, value FROM settings').all()) {
        result[String(row.key)] = String(row.value);
    }
    return result;
}

function getSetting(key, fallback = '') {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? String(row.value) : fallback;
}

function setSetting(key, value) {
    db.prepare(`
        INSERT INTO settings(key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, value);
}

// 首次运行写入默认站点信息
if (db.prepare('SELECT COUNT(*) AS n FROM settings').get().n === 0) {
    setSetting('site_title', '我的博客');
    setSetting('site_description', '记录与分享');
    console.log('已写入默认站点设置');
}

// ---------------- 媒体 ----------------

function listMedia() {
    return db.prepare('SELECT * FROM media ORDER BY id DESC').all();
}

function getMediaById(id) {
    return db.prepare('SELECT * FROM media WHERE id = ?').get(id);
}

function createMedia(filename, originalName, mime, size) {
    const info = db.prepare(`
        INSERT INTO media(filename, original_name, mime, size, created_at)
        VALUES (?, ?, ?, ?, ?)
    `).run(filename, originalName, mime, size, new Date().toISOString());

    return Number(info.lastInsertRowid);
}

function deleteMedia(id) {
    db.prepare('DELETE FROM media WHERE id = ?').run(id);
}

// ---------------- 用户 ----------------

function findUserByUserName(username){
    return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}

function createUser(username,passwordHash){
    db.prepare(`INSERT INTO users(username,password_hash) VALUES (?,?)`).run(username,passwordHash);
}

function getUserById(id){
    return db.prepare(`SELECT id, username FROM users WHERE id=?`).get(id);
}

/**
 * 更新账号：用户名和/或密码
 * @param {number} id
 * @param {{ username: string, passwordHash?: string|null }} changes
 */
function updateUserAccount(id, { username, passwordHash }) {
    if (passwordHash) {
        db.prepare('UPDATE users SET username = ?, password_hash = ? WHERE id = ?').run(username, passwordHash, id);
    } else {
        db.prepare('UPDATE users SET username = ? WHERE id = ?').run(username, id);
    }
}

module.exports = {
    listPosts, createPost, getPostById, getPostRow, getPostPreview,
    savePostDraft, publishPost, deletePost, setPostPinned, queryPublishedPosts,
    listCategories, getCategoryById, getCategoryBySlug, setCategorySlug,
    createCategory, renameCategory, deleteCategory,
    listTags, findOrCreateTag, renameTag, deleteTag, getTagsByPost, setPostTags, getTagBySlug,
    getTagSlugByName,
    listPages, getPageRow, getPageRowById, getPublishedPage, getPagePreview,
    createPage, savePageDraft, publishPage, deletePage,
    getAllSettings, getSetting, setSetting,
    listMedia, getMediaById, createMedia, deleteMedia,
    findUserByUserName, createUser, getUserById, updateUserAccount,
};