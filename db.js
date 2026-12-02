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
  return db.prepare(`SELECT id, title, body FROM posts ORDER BY id`).all();
}

function createPost(title,body){
    const info = db.prepare(`INSERT INTO posts(title,body) VALUES (?,?)`).run(title,body);
    return Number(info.lastInsertRowid);
}

function updatePost(id,title,body){
    db.prepare(`UPDATE posts SET title = ?, body = ? WHERE id = ?`).run(title,body,id);
}

function deletePost(id){
    db.prepare(`DELETE FROM posts WHERE id = ?`).run(id);
}

function getPostById(id){
    return db.prepare(`SELECT id,title,body FROM posts WHERE id =?`).get(id);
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

module.exports = { listPosts, createPost, getPostById,findUserByUserName,createUser,getUserById,updatePost,deletePost};