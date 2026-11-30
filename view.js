function renderHome(posts){
    let items = '';

    for(const post of posts){
        items += `
            <li>
                <h2>${post.title}</h2>
                <p>${post.body}</p>
            </li>
        `;
    }

    return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>我的博客</title>
</head>
<body>
  <h1>我的博客</h1>
  <ul class="post-list">
    ${items}
  </ul>
</body>
</html>`;
}


    module.exports = {renderHome};