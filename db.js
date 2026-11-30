const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync('blog.db');

db.exec(`
    CREATE TABLE IF NOT EXISTS posts(
        id      INTEGER PRIMARY KEY AUTOINCREMENT,
        title   TEXT NOT NULL,
        body    TEXT NOT NULL
    )
    `);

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
    db.prepare(`INSERT INTO posts(title,body) VALUES (?,?)`).run(title,body);
}

function getPostById(id){
    return db.prepare(`SELECT id,title,body FROM posts WHERE id =?`).get(id);
}

module.exports = { listPosts, createPost, getPostById};