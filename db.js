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

const postColumns = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);

if (!postColumns.includes('category_id')) {
    db.exec('ALTER TABLE posts ADD COLUMN category_id INTEGER REFERENCES categories(id)');
    console.log('迁移：posts 新增 category_id 列');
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

function listPosts() {
  return db.prepare(`
      SELECT p.id, p.title, p.body, p.category_id, c.name AS category
      FROM posts p
      LEFT JOIN categories c ON c.id = p.category_id
      ORDER BY p.id
  `).all();
}

function createPost(title,body,categoryId){
    const info = db.prepare(`INSERT INTO posts(title,body,category_id) VALUES (?,?,?)`)
        .run(title, body, categoryId ?? null);
    return Number(info.lastInsertRowid);
}

function updatePost(id,title,body,categoryId){
    db.prepare(`UPDATE posts SET title = ?, body = ?, category_id = ? WHERE id = ?`)
        .run(title, body, categoryId ?? null, id);
}

function deletePost(id){
    db.prepare(`DELETE FROM posts WHERE id = ?`).run(id);
}

function getPostById(id){
    return db.prepare(`
        SELECT p.id, p.title, p.body, p.category_id, c.name AS category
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
};