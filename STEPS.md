# 重构路线：前后端分离（8 步）

> **用法**：按顺序做。每一步都写清楚「目标 / 改哪个文件 / 验收标准」。
> 卡住了直接问，我在对话里讲；但**任务本身以这个文件为准**。
> 想加笔记就写在每一节末尾的「笔记」里。

## 进度

| 步 | 内容 | 状态 |
|---|---|---|
| 1 | 后端支持静态文件 | ✅ 完成 |
| 2 | 加只读 API | ✅ 完成 |
| 3 | 首页改成前端渲染 | 🔄 进行中 |
| 4 | 详情页 | ⬜ |
| 5 | 登录 | ⬜ |
| 6 | 写文章 | ⬜ |
| 7 | 编辑 + 删除 | ⬜ |
| 8 | CSS 美化 | ⬜ |

---

## 第 1 步：后端支持静态文件

### 目标

让服务器能返回 `public/` 目录下的文件，**同时不影响任何现有页面**。

### 要改的文件

- `server.js`：加 `fs`/`path`、`PUBLIC_DIR`、`MIME`、`serveStatic()`，请求处理开头加一行
- 新建 `public/hello.html`：用来验证的测试页

### 关键代码

```js
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function serveStatic(res, urlPath) {
  const rel = urlPath.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));

  if (!filePath.startsWith(PUBLIC_DIR)) return false;
  if (!fs.existsSync(filePath)) return false;
  if (!fs.statSync(filePath).isFile()) return false;

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
  return true;
}
```

请求处理开头加：

```js
const pathname = req.url.split('?')[0];
if (serveStatic(res, pathname)) return;
```

### 验收

| # | 访问 | 应该看到 |
|---|---|---|
| 1 | `/hello.html` | 测试页面 |
| 2 | `/` | **原来的首页，没变** |
| 3 | `/p/1` | **原来的详情页，没变** |
| 4 | `/nope.html` | 404 |
| 5 | F12 → Network → hello.html | `Content-Type: text/html` |

### 这步学到的概念

- **MIME**：浏览器靠 `Content-Type` 判断文件类型，给错就不渲染
- **流**：`pipe` 边读边发，大文件不占内存
- **路径穿越**：`normalize` + `startsWith` 防止读到 `public/` 之外的文件

### 笔记

（在这里写你自己的理解或疑问）

---

## 第 2 步：加只读 API

### 目标

后端提供 JSON 接口，**前端以后靠它拿数据**。这一步仍然不改任何现有页面。

### 要改的文件

- `server.js`：加一个 `json()` 小工具 + 两个 GET 路由

### 关键代码

```js
function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}
```

路由（放在 404 兜底之前）：

```js
// 列表
if (req.method === 'GET' && pathname === '/api/posts') {
  return json(res, 200, listPosts());
}

// 单篇
if (req.method === 'GET' && pathname.startsWith('/api/posts/')) {
  const id = Number(pathname.split('/')[3]);
  const post = getPostById(id);
  if (!post) return json(res, 404, { error: '文章不存在' });
  return json(res, 200, post);
}
```

### 验收

| # | 访问 | 应该看到 |
|---|---|---|
| 1 | `/api/posts` | JSON 数组（8 篇） |
| 2 | `/api/posts/2` | 单个文章对象 |
| 3 | `/api/posts/999` | `{"error":"文章不存在"}`，状态 404 |
| 4 | `/` 和 `/p/2` | **和以前完全一样** |

### 这步学到的概念

- **JSON API**：只给数据，不给页面
- **Content-Length**：告诉浏览器响应体有多少字节
- **`return` + 函数调用**：`return json(...)` 一行完成"返回并结束"
- **路由顺序**：`/api/posts/2` 必须写在兜底之前

### 笔记

（在这里写你自己的理解或疑问）

## 第 3 步：首页改成前端渲染

（待填写）

## 第 4 步：详情页

（待填写）

## 第 5 步：登录

（待填写）

## 第 6 步：写文章

（待填写）

## 第 7 步：编辑 + 删除

（待填写）

## 第 8 步：CSS 美化

（待填写）
