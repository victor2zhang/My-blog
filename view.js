function escapeHtml(text){
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderHome(posts, user = null){
    let items = '';

    for(const post of posts){
      const actions = user
  ? `<p>
       <a href="/edit/${post.id}">编辑</a>
       <form method="post" action="/delete/${post.id}" style="display:inline"
             onsubmit="return confirm('确定删除这篇文章吗？')">
         <button type="submit">删除</button>
       </form>
     </p>`
  : '';
        items += `
            <li>
                <h2><a href="/p/${post.id}">${escapeHtml(post.title)}</a></h2>
                <p>${escapeHtml(post.body)}</p>
                ${actions}
            </li>
        `;
    }

    

    const nav = user 
      ? `<a href="/new">写文章</a> ｜
       <form method="post" action="/logout" style="display:inline"><button type="submit">退出登录</button></form>`
      : `<a href="/login">登录</a>`;

    return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>我的博客</title>
</head>
<body>
  <h1>我的博客</h1>
  <p>${nav}</p>
  <ul class="post-list">
    ${items}
  </ul>
</body>
</html>`;
}

function renderPost(post){
    return/*html*/`
    <!doctype html>
    <html lang="zh-CN">
    <head>
      <meta charset="UTF-8">
      <title>${escapeHtml(post.title)}</title>
    </head>
    <body>
      <article>
        <h1>${escapeHtml(post.title)}</h1>
        <p>${escapeHtml(post.body)}</p>
      </article>
      <p><a href="/">返回首页</a></p>
    </body>
    </html>
    `;
}

function renderNewForm(){
    return`<!doctype html><html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>写文章</title>
</head>
<body>
  <h1>写新文章</h1>
  <form method="post" action="/new">
    <p>
      <label>标题<br>
        <input name="title" required>
      </label>
    </p>
    <p>
      <label>正文<br>
        <textarea name="body" rows="10" required></textarea>
      </label>
    </p>
    <button type="submit">发布</button>
  </form>
  <p><a href="/">返回首页</a></p>
</body>
</html>`;
}

function renderLogin(error){
  return /*html*/`
    <!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>登录</title>
</head>
<body>
  <h1>管理员登陆</h1>
  ${error ?`<p style="color:#c00">${escapeHtml(error)}</p>` : ''}
  <form method="post" action="/login">
    <p><label>用户名<br><input name="username" required></label></p>
    <p><label>密码<br><input name="password" type="password" required></label></p>
    <button type="submit">登录</button>
    </form>
    <p><a href="/">返回首页</a></p>
  </p>
</body>
  `
}

function renderEditForm(post){
  return /*html*/`
  <!doctype html>
  <html lang="zh-CN>
  <head>
    <meta charset="utf-8">
  <title>编辑：${escapeHtml(post.title)}</title>
  </head>
  <body>
  <h1>编辑文章</h1>
  <form method="post" action="/edit/${post.id}">
    <p><label>标题<br>
      <input name="title" value="${escapeHtml(post.title)}" required>
    </label></p>
    <p><label>正文<br>
      <textarea name="body" rows="10" required>${escapeHtml(post.body)}</textarea>
    </label></p>
    <button type="submit">保存</button>
  </form>
  <p><a href="/p/${post.id}">取消</a></p>
</body>
</html>`;
}


    module.exports = {renderHome, renderNewForm, renderPost,renderLogin,renderEditForm};