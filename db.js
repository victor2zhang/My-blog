const { DatabaseSync } = require('node:sqlite');
const {hashPassword} = require('./auth');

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
  if (status === 'all') {
      return db.prepare(`
          SELECT p.id, p.title, p.body, p.category_id, p.status, p.published_at, c.name AS category
          FROM posts p
          LEFT JOIN categories c ON c.id = p.category_id
          ORDER BY p.id
      `).all();
  }

  return db.prepare(`
      SELECT p.id, p.title, p.body, p.category_id, p.status, p.published_at, c.name AS category
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.status = ?
      ORDER BY p.id
  `).all(status);
}

function createPost(title,body,categoryId,status='published'){
    const info = db.prepare(`
        INSERT INTO posts(title, body, category_id, status, published_at)
        VALUES (?, ?, ?, ?, ?)
    `).run(
        title,
        body,
        categoryId ?? null,
        status,
        status === 'published' ? new Date().toISOString() : null
    );

    return Number(info.lastInsertRowid);
}

function updatePost(id,title,body,categoryId,status='published'){
    const current = db.prepare('SELECT status, published_at FROM posts WHERE id = ?').get(id);

    // 第一次发布时记下时间；之后一直沿用；改回草稿则清空
    const publishedAt = status === 'published'
        ? (current?.published_at || new Date().toISOString())
        : null;

    db.prepare(`
        UPDATE posts SET title = ?, body = ?, category_id = ?, status = ?, published_at = ?
        WHERE id = ?
    `).run(title, body, categoryId ?? null, status, publishedAt, id);
}

function deletePost(id){
    // 关联行有外键级联，但保险起见手动清一次
    db.prepare(`DELETE FROM post_tags WHERE post_id = ?`).run(id);
    db.prepare(`DELETE FROM posts WHERE id = ?`).run(id);

    // 清掉没人用的标签（避免打字试出来的标签永远堆在库里）
    db.prepare(`DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM post_tags)`).run();
}

function getPostById(id){
    return db.prepare(`
        SELECT p.id, p.title, p.body, p.category_id, p.status, p.published_at, c.name AS category
        FROM posts p
        LEFT JOIN categories c ON c.id = p.category_id
        WHERE p.id = ?
    `).get(id);
}

// ---------------- 分类 ----------------

function listCategories() {
    return db.prepare(`
        SELECT c.id, c.name, COUNT(p.id) AS post_count
        FROM categories c
        LEFT JOIN posts p ON p.category_id = c.id
        GROUP BY c.id
        ORDER BY c.name
    `).all();
}

function getCategoryById(id) {
    return db.prepare('SELECT id, name FROM categories WHERE id = ?').get(id);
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

//列出所有标签（带有文章数量）
function listTags(){
    return db.prepare(`SELECT t.id, t.name, COUNT(pt.post_id) AS post_count
        FROM tags t
        LEFT JOIN post_tags pt ON pt.tag_id = t.id
        GROUP BY t.id
        ORDER BY t.name`).all();
}

function findOrCreateTag(name){
    //带着名字找标签，没有就新建
    const found = db.prepare(`SELECT id, name FROM tags WHERE name = ?`).get(name);
    if (found) return found;

     const info = db.prepare('INSERT INTO tags(name) VALUES (?)').run(name);
     return { id: Number(info.lastInsertRowid), name };
}

function renameTag(id, name) {
    //改标签名
    db.prepare('UPDATE tags SET name = ? WHERE id = ?').run(name, id);
}

function deleteTag(id) {
    db.prepare('DELETE FROM post_tags WHERE tag_id = ?').run(id);
    db.prepare('DELETE FROM tags WHERE id = ?').run(id);
}

function getTagsByPost(postId){
    //查一篇文章的所有标签
    return db.prepare(`
            SELECT t.id, t.name
            FROM tags t
            JOIN post_tags pt ON pt.tag_id = t.id
            WHERE pt.post_id = ?
            ORDER BY t.name
        `).all(postId);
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



function findUserByUserName(username){
    return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}

function createUser(username,passwordHash){
    db.prepare(`INSERT INTO users(username,password_hash) VALUES (?,?)`).run(username,passwordHash);
}

function getUserById(id){
    return db.prepare(`SELECT id, username FROM users WHERE id=?`).get(id);
}

module.exports = {
    listPosts, createPost, getPostById, updatePost, deletePost,
    listCategories, getCategoryById, createCategory, deleteCategory,
    findUserByUserName, createUser, getUserById,
    listTags, findOrCreateTag, renameTag, deleteTag, getTagsByPost, setPostTags,
};