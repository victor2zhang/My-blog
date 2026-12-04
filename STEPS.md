# 第 1 期：内容模型（已完成）

> 总路线见 [ARCHITECTURE.md](./ARCHITECTURE.md)。这一阶段把"只有一张文章表"升级成真正的 CMS 内容模型。

## 1A：分类（categories） ✅

### 做了什么

| 层 | 改动 |
|---|---|
| 数据库 | 新建 `categories` 表；`posts` 加 `category_id` 列（幂等迁移） |
| 数据层 | `listCategories`、`createCategory`、`deleteCategory`、`getCategoryById`；`listPosts`/`getPostById` 带出分类名 |
| 接口 | `GET /api/categories`、`POST /api/categories`（需登录，重名 409） |
| 前端 | 首页显示分类小标签；发布 / 编辑页有分类下拉 |
| 测试 | 新增 5 个用例，18 → 23 |

### 迁移的写法（以后每次加列都照这个来）

```js
db.exec(`CREATE TABLE IF NOT EXISTS categories(...)`);

const postColumns = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
if (!postColumns.includes('category_id')) {
    db.exec('ALTER TABLE posts ADD COLUMN category_id INTEGER REFERENCES categories(id)');
}
```

**幂等**：每次启动都跑，已经存在就跳过。项目小的时候不需要迁移框架。

### 为什么删分类要先把文章置空

```js
function deleteCategory(id) {
    db.prepare('UPDATE posts SET category_id = NULL WHERE category_id = ?').run(id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
}
```

否则文章会指向一个不存在的分类（悬空引用）——`join` 出来是 `null`，但数据里留着脏 id。

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 启动服务 | 日志可能出现「迁移：posts 新增 category_id 列」 |
| 2 | `POST /api/categories` name=技术 | 201 + id |
| 3 | 再建同名 | 409「这个分类已经存在」 |
| 4 | 首页 | 标题旁出现分类小标签（未分类不显示） |
| 5 | 发布文章时选分类 | 保存后能看到分类 |

## 1B：标签（多对多） ✅

### 做了什么

| 层 | 改动 |
|---|---|
| 数据库 | `tags` 表；`post_tags` 关联表（复合主键 `(post_id, tag_id)`）；开启 `PRAGMA foreign_keys = ON` |
| 数据层 | `listTags`、`findOrCreateTag`、`renameTag`、`deleteTag`、`getTagsByPost`、`setPostTags` |
| 接口 | `GET/POST /api/tags`、`POST /api/tags/:id`（改名）、`DELETE /api/tags/:id`；文章接口接受 `tags` 字段 |
| 前端 | 发布/编辑页有「标签（逗号分隔）」输入框；详情页底部显示 `#标签` |
| 测试 | 新增 8 个用例，23 → 31 |

### 关键点

**① 多对多必须靠中间表**

```
posts ←→ post_tags ←→ tags
```

关系数据库只能表达一对一，多对多拆成两个一对多。

**② 复合主键天然防重复**

```sql
PRIMARY KEY (post_id, tag_id)
```

同一篇文章重复打同一个标签，数据库直接拒绝。

**③ 全删全插，最简单**

```js
function setPostTags(postId, names) {
    db.prepare('DELETE FROM post_tags WHERE post_id = ?').run(postId);
    for (const name of names) {
        const tag = findOrCreateTag(name);
        db.prepare('INSERT OR IGNORE INTO post_tags(post_id, tag_id) VALUES (?, ?)').run(postId, tag.id);
    }
}
```

不用算"哪些新增、哪些删除"。

**④ 改名不用动关联表**

关联的是 `tag_id`，不是名字。所以改名只 `UPDATE tags` 一行，文章上的标签自动跟着变。

### 踩过的坑

| 坑 | 表现 |
|---|---|
| `FROM tag t` 少个 s | `no such table: tag` |
| `db.prepare(...)` 忘了 `.run()` | 只准备不执行，旧关联一条没删 |
| `post.tags = [...]` 类型报错 | 数据库行类型不接受数组字段，用 `{ ...post, tags }` 并加 `@type {any}` |

### 追加需求：标签输入体验

| 需求 | 实现 |
|---|---|
| 支持中文逗号 / 空格 / 顿号 / 回车分隔 | 服务端 `parseTags` 用正则 `[,，、\s]+` 切分；前端控件把回车、空格也当分隔符 |
| 输入时推荐已有标签 | 新控件 `public/tag-input.js`：chips + 下拉候选，按关键字过滤 |

**控件行为**

- 回车 / `,` / `，` / `、` / 空格 → 确认当前标签
- 输入框为空时按回车 → 提交表单
- 输入时弹出匹配的已有标签，点击加入
- 点标签上的 `×` 删除；空输入框按退格删最后一个
- **中文输入法选字时不会误触发**（判断 `event.isComposing`）

**真实值放在隐藏的 `<input name="tags">` 里**，用英文逗号连接，服务端再统一切分。

## 1C：草稿与发布 ✅

### 做了什么

| 层 | 改动 |
|---|---|
| 数据库 | `posts` 加 `status`（默认 published）、`published_at`；老文章自动补发布时间 |
| 数据层 | `listPosts(status)` 支持 `published`/`draft`/`all`；`createPost`/`updatePost` 接收状态 |
| 接口 | `GET /api/posts` 默认只给已发布；登录后可用 `?status=all` 看草稿；草稿详情只有登录者能读 |
| 前端 | 发布/编辑页有「状态」下拉；详情页顶部显示草稿提示 |
| 测试 | 新增 5 个用例，33 → 38 |

### 状态规则

| 场景 | 行为 |
|---|---|
| 公开列表 `GET /api/posts` | 只返回 `published` |
| `GET /api/posts?status=all` | 需登录，否则仍只给已发布 |
| 未登录读草稿详情 | 返回 404（伪装成"不存在"，不泄露草稿存在） |
| 登录读草稿详情 | 200 |
| 首次发布 | 写入 `published_at` |
| 改回草稿 | `published_at` 清空 |
| 再次发布 | 重新写入新的发布时间 |

### 迁移写法（加列的通用套路）

```js
function ensureColumn(table, column, definition) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (columns.includes(column)) return false;
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    return true;
}
```

**以后加任何列都用它**，比每次手写 PRAGMA 检查干净。

### 踩过的坑

| 坑 | 说明 |
|---|---|
| `PRAGMA table_info` 结果缓存 | 加完一列后数组就过期了，连续加多列要重新查（所以抽成了函数） |
| 草稿泄露 | 详情接口必须判断 `status !== 'published' && !user` → 404 |

## 1D：独立页面 + 站点设置 ✅

### 做了什么

| 层 | 改动 |
|---|---|
| 数据库 | `pages`（slug/title/body/status）、`settings`（key/value）；首次运行写入默认站点信息 |
| 数据层 | 页面 CRUD；`getAllSettings` / `getSetting` / `setSetting` |
| 接口 | `GET /api/settings`、`POST /api/settings`（管理员）；`GET /api/pages`、`GET /api/pages/:slug`、`POST /api/pages`、`POST /api/pages/:id`、`DELETE /api/pages/:id` |
| 前端 | 新增 `page.html` + `page.js`；首页标题从设置读；`#page-body` 样式 |
| 测试 | 新增 7 个用例，38 → 45 |

### 干净的 URL：`/about`

页面不用 `/pg/about`，而是直接 `/about`。

实现放在**所有已知路由之后**：

```js
const maybeSlug = pathname.replace(/^\/+/, '');
if (req.method === 'GET' && maybeSlug && !maybeSlug.includes('/')) {
    const page = getPageBySlug(maybeSlug);
    if (page && (page.status === 'published' || user)) {
        return serverStatic(res, '/page.html');
    }
}
```

**顺序很关键**：先让 `/`、`/login`、`/api/*` 这些已知路由处理，剩下的才当页面地址查。

### 设置用 upsert 写入

```js
function setSetting(key, value) {
    db.prepare(`
        INSERT INTO settings(key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, value);
}
```

`ON CONFLICT ... DO UPDATE` 就是 SQL 的 upsert——有就更新，没有就插入。

### 白名单

`POST /api/settings` 只接受 `site_title`、`site_description` 两个键，避免前端乱写字段。

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | `GET /api/settings` | `{site_title, site_description}` |
| 2 | 登录后改 `site_title` | 首页标题跟着变 |
| 3 | 建一个 slug=about 的页面 | 访问 `/about` 能打开 |
| 4 | 访问不存在的 slug | 404 |
| 5 | 未登录改设置 | 401 |

---

# 第 2 期：后台工作台（已完成）

> 目标：把标签、草稿、页面、设置这些"只有 API 没有界面"的功能接上入口。
> **决定**：先用现有原生写法做四个管理页，跑通再考虑是否上 React。

## 2A：后台骨架 + 文章列表 ✅

### 做了什么

| 层 | 改动 |
|---|---|
| 路由 | `/admin` 需要登录，返回 `admin.html` |
| 页面 | `admin.html` + `admin.js`：表格列出**所有**文章（含草稿），带编辑/删除 |
| 首页导航 | 登录后多一个「管理」链接 |
| 样式 | 后台表格、状态徽章（草稿/已发布）、危险操作按钮 |
| 测试 | 新增 3 个用例，45 → 48 |

### 关键点

**① 列表用 `?status=all`**

```js
const res = await fetch('/api/posts?status=all');
```

这个参数只有在登录时才生效，未登录会退化成"只看已发布"。

**② 删除后局部刷新**

```js
if (del.ok) load();   // 重新拉列表，不用整页刷新
```

**③ 徽章区分状态**

```html
<span class="badge draft">草稿</span>
<span class="badge published">已发布</span>
```

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 未登录访问 `/admin` | 跳转登录页 |
| 2 | 登录后访问 `/admin` | 表格：状态 / 标题 / 分类 / 操作 |
| 3 | 找草稿 | 两篇草稿都在列表里，带黄色「草稿」徽章 |
| 4 | 点草稿的「编辑」 | 能进编辑页 |
| 5 | 点「删除」 | 确认后消失 |

## 2B：标签管理 ✅

### 做了什么

| 层 | 改动 |
|---|---|
| 路由 | `/admin/tags` 需要登录，返回 `tags.html` |
| 页面 | 标签表格（名称 / 文章数 / 操作）+ 顶部新建表单 |
| 交互 | 点「改名」→ 原地变输入框，回车保存、Esc 取消 |
| 样式 | 新建表单、行内编辑输入框与按钮 |
| 测试 | 新增 2 个用例，48 → 50 |

### 关键点

**① 行内编辑：把单元格内容换掉**

```js
cell.innerHTML = '';
cell.append(input, save, cancel);
input.focus();
input.select();          // 直接选中原文，改起来快
```

**② 回车保存、Esc 取消**

```js
input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') commit();
    if (event.key === 'Escape') load();   // 重新拉列表 = 放弃编辑
});
```

**③ 重名由后端拦（409），前端只负责显示**

```js
if (res.ok) load();
else showError(data.error || '改名失败');
```

**不要在前后端都做同一套校验**——后端是权威，前端只显示。

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 未登录访问 `/admin/tags` | 跳登录页 |
| 2 | 登录后访问 | 标签列表 + 新建框 |
| 3 | 输入新名字点「添加」 | 列表多一行，文章数 0 |
| 4 | 点「改名」 | 名称变成输入框，回车生效 |
| 5 | 改成已存在的名字 | 提示「这个标签已经存在」 |
| 6 | 点「删除」 | 确认后标签消失，文章还在 |

## 2C：页面管理 ✅

### 做了什么

| 层 | 改动 |
|---|---|
| 路由 | `/admin/pages` 需要登录，返回 `pages.html` |
| 页面 | 页面表格（状态 / 地址 / 标题 / 操作）+ 可展开的编辑表单 |
| 交互 | 点「新建」或「编辑」→ 表单展开并预填；保存后收起、刷新列表 |
| 导航 | 文章 / 标签 / 页面 三个后台入口互相连通 |
| 测试 | 新增 2 个用例，50 → 52 |

### 关键点

**① 一个表单，两种用途**

```js
let editingId = null;      // null = 新建，有值 = 编辑

const url = editingId ? '/api/pages/' + editingId : '/api/pages';
```

**同一个表单、同一个提交处理**，靠一个变量区分"新建"还是"改现有"。

**② 表单默认隐藏，点开时预填**

```js
form.hidden = false;
slugInput.value = page ? page.slug : '';
slugInput.focus();
form.scrollIntoView({ behavior: 'smooth', block: 'start' });
```

**③ 草稿页面同样对外不可见**

`/links` 是草稿时，未登录访问返回 404——和文章一个规则。

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 未登录访问 `/admin/pages` | 跳登录页 |
| 2 | 登录后访问 | 页面列表 + 「+ 新建页面」 |
| 3 | 点新建，填 slug=links | 保存后列表多一行 |
| 4 | 访问 `/links` | 能打开 |
| 5 | 点编辑，改成草稿 | 列表徽章变黄；未登录访问 `/links` 变 404 |
| 6 | 点删除 | 确认后消失 |

## 2C 补充：页面的"线上版本 + 待发布草稿" ✅

### 问题

原来的模型只有 `status` 一个字段：把已发布页面改成 `draft`，整页就下线了——**访问者看到 404**，而不是上一版内容。

### 新模型

一张页面可以同时存在两份内容：

| 字段 | 含义 |
|---|---|
| `title` / `body` | **线上版本**（谁都能看） |
| `draft_title` / `draft_body` | **待发布草稿**（NULL = 没有草稿） |
| `status` | `published` = 有过线上版本；`draft` = 从未发布 |

### 行为

| 操作 | 结果 |
|---|---|
| 已发布页面「保存草稿」 | 线上内容不变，草稿存到 `draft_*` |
| 「保存并发布」 | 草稿内容覆盖线上，清空 `draft_*` |
| 游客访问 | 永远看到线上版本（HTTP 200） |
| 作者访问 `?preview=1` | 看到待发布草稿 |
| 从未发布过的页面 | 游客 404，作者可预览 |

### 接口

```js
GET /api/pages/:slug            // 线上版本 + has_draft
GET /api/pages/:slug?preview=1  // 需登录：草稿优先
POST /api/pages/:id             // action=draft | publish
```

### 前端按钮

表单底部两个按钮，用 `name="action"` 区分：

```html
<button type="submit" name="action" value="draft">保存草稿</button>
<button type="submit" name="action" value="publish">保存并发布</button>
```

点哪个，`FormData` 里就是哪个值——**不需要额外 JS**。

读取方式：

```js
const submitter = event.submitter;
const action = submitter && submitter.value === 'draft' ? 'draft' : 'publish';
```

### 首页与文章为什么还是老模型

文章目前是"草稿 = 下线"。要不要改成同样的"线上 + 草稿"模型，等做文章编辑体验时再定。

## 2C 补充②：文章也改成"线上版本 + 待发布草稿" ✅

### 为什么

之前文章存草稿 = **直接下线**。改一篇已发布的文章时，只能先让它消失再改——这不对。

### 新模型（和页面一致）

| 字段 | 含义 |
|---|---|
| `title` / `body` / `category_id` | 线上版本 |
| `draft_title` / `draft_body` / `draft_category_id` / `draft_tags` | 待发布草稿（NULL = 没有） |
| `status` | `published` = 有过线上版本；`draft` = 从未发布 |

**分类和标签也进草稿**（`draft_tags` 存 JSON 数组），这样"改一半"不会污染线上数据。

### 接口

```js
GET  /api/posts/:id              // 线上版本 + has_draft
GET  /api/posts/:id?preview=1    // 需登录：草稿优先
POST /api/posts                  // action=publish | draft
POST /api/posts/:id              // action=publish | draft
```

### 按钮

发布页/编辑页底部：

```html
<button type="submit" name="action" value="draft" class="button-secondary">保存草稿</button>
<button type="submit" name="action" value="publish">保存并发布</button>
```

前端读取 `event.submitter` 判断点的哪个：

```js
const submitter = event.submitter;
body.append('action', submitter && submitter.value === 'draft' ? 'draft' : 'publish');
```

**注意**：`new FormData(form)` **不包含**提交按钮的值，必须手动补。

### 后台三种状态

| 状态 | 徽章 |
|---|---|
| 从没发布过 | `草稿 · 未发布`（黄） |
| 已发布 + 有改动 | `已发布 · 有改动`（紫）+ 「预览草稿」 |
| 已发布 + 无改动 | `已发布`（绿） |

### 踩过的坑

| 坑 | 说明 |
|---|---|
| 线上接口没带 `has_draft` | `getPostById` 要显式映射，不能直接返回数据库行 |
| `FormData` 不含提交按钮 | 按钮的 `name/value` 不会自动进表单数据 |

## 2D：站点设置 ✅

### 做了什么

| 层 | 改动 |
|---|---|
| 路由 | `/admin/settings` 需要登录，返回 `settings.html` |
| 页面 | 站点标题 + 站点描述两个字段，保存后显示"已保存" |
| 前端 | 首页标题、标签页标题、`meta description` 全部从设置读 |
| 导航 | 四个后台入口（文章 / 标签 / 页面 / 设置）全部连通 |
| 测试 | 新增 2 个用例，58 → 60 |

### 关键点

**① 设置是"键值表"，不是"一堆字段"**

```sql
settings: key TEXT PRIMARY KEY, value TEXT
```

加新设置项不用改表结构，加一行数据就行。WordPress 的 `wp_options` 就是这个思路。

**② 前端用白名单写入**

```js
for (const key of ['site_title', 'site_description']) {
    const value = form.get(key);
    if (value !== null) setSetting(key, value.trim());
}
```

只接受明确列出的键，防止前端乱写。

**③ `meta description` 是给搜索引擎和分享卡片看的**

```js
const meta = document.querySelector('meta[name="description"]');
meta.setAttribute('content', settings.site_description);
```

页面上的内容靠 JS 填，这个也一样。

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 未登录访问 `/admin/settings` | 跳登录页 |
| 2 | 登录后访问 | 表单里是当前标题和描述 |
| 3 | 改标题保存 | 提示「已保存」；回首页大标题变了 |
| 4 | F12 看 `<meta name="description">` | 内容和设置一致 |

---

# 第 2 期总结（已完成）

| 步 | 内容 | 测试增量 |
|---|---|---|
| 2A | 后台骨架 + 文章列表（含草稿） | +3 |
| 2B | 标签管理 | +2 |
| 2C | 页面管理 | +2 |
| 2C①② | 文章与页面的"线上 + 草稿"版本模型 | +4 |
| 2D | 站点设置 | +2 |

**后台四个入口现在全通：文章 / 标签 / 页面 / 设置。**

测试：45 → 60 个。

---

# 第 3 期：媒体库（已完成）

## 3A：上传、列表、删除 + 正文图片 ✅

### 架构上的三个决定

**① 不引入 Express / multer**

上传的难点是解析 `multipart/form-data`。但浏览器可以**直接发文件原始字节**：

```js
fetch('/api/media?name=' + file.name, { method: 'POST', body: file });
```

`File` 就是 `Blob`，`fetch` 直接把它当请求体发出去。服务端只要把 `req` 的字节写进文件即可——**整个 multipart 解析问题绕过去了**。

| 方案 | 代价 |
|---|---|
| multipart + multer | 引入依赖 + 学它的 API |
| **原始字节（现方案）** | 不是标准表单上传，但我们两端都自己写，没问题 |

**② 上传目录就是静态目录**

文件存进 `public/uploads/`，静态服务自动能访问 `/uploads/xxx.png`——**不需要额外写下载路由**。

**③ 文件名由服务端生成**

```js
const filename = crypto.randomUUID() + ext;
```

用户提供的 `name` 只用来取扩展名和显示，**绝不参与路径拼接**——这是防路径穿越的根本办法。

### 关键代码

**上传（`server.js`）**

```js
const ext = path.extname(originalName).toLowerCase();
const ALLOWED = { '.png': 'image/png', '.jpg': 'image/jpeg', ... };
const mime = ALLOWED[ext];
if (!mime) return json(res, 400, { error: '只支持 png / jpg / gif / webp' });

const chunks = [];
let size = 0;
req.on('data', (chunk) => {
    size += chunk.length;
    if (size > 5 * 1024 * 1024) { tooBig = true; return; }
    chunks.push(chunk);
});
req.on('end', () => {
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), Buffer.concat(chunks));
    const id = createMedia(filename, originalName, mime, size);
    json(res, 201, { id, url: '/uploads/' + filename });
});
```

**为什么先攒在内存再写盘**：5MB 上限下内存占用可控，代码比流式简单得多。真要传大文件再改成流式。

**正文渲染（`public/content.js`）**

正文是纯文本，用最小 Markdown 子集渲染图片：

```js
const IMAGE_PATTERN = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
```

**关键：不用 `innerHTML` 拼字符串**，而是用 `document.createTextNode` 和 `document.createElement('img')` 一个个插进去——**天然免疫 XSS**，不需要再做转义。

### 安全清单

| 风险 | 防护 |
|---|---|
| 上传可执行文件 | 扩展名白名单，只认图片 |
| 路径穿越 | 文件名服务端生成（UUID），用户输入不拼路径 |
| 撑爆磁盘 | 单文件 5MB 上限 |
| SVG 携带脚本 | **直接不支持 SVG** |
| 未授权上传 | 接口强制登录 |

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 未登录访问 `/api/media` | 401 |
| 2 | 登录后 `/admin/media` | 上传框 + 空网格 |
| 3 | 传一张 png | 出现缩略图 |
| 4 | 点「复制片段」 | 剪贴板拿到 `![name](/uploads/xxx.png)` |
| 5 | 把片段贴进文章正文 | 详情页真的显示图片 |
| 6 | 传 `.exe` | 提示只支持图片 |
| 7 | 删除图片 | 文件也没了（再访问 404） |

---

# 第 4 期：SEO 与渲染策略（已完成）

## 4A：文章详情页服务端渲染 ✅

### 为什么

之前 `/p/13` 返回的是**空壳**，内容靠 `post.js` 从接口拉。

后果：

- 搜索引擎抓到的 HTML 里没有正文（Google 能执行 JS，但不是所有爬虫都行）
- 微信 / Twitter 分享卡片读 `og:` 标签，也读不到
- 弱网下首屏要多等一个请求

### 架构决定：混合渲染

| 页面 | 渲染方式 | 理由 |
|---|---|---|
| **公开页（`/p/:id`）** | **服务端渲染** | SEO、首屏、分享卡片 |
| 后台（`/admin/*`） | 保持 SPA | 只有自己用，交互优先 |

**这不是退步**，而是主流做法：Next.js、Rails、Django 都是"公开页 SSR + 后台独立"。

### 改动

| 文件 | 变化 |
|---|---|
| `render.js` | **新增**：`escapeHtml` / `renderBody` / `renderPostPage` / `renderNotFound` |
| `server.js` | `/p/:id` 不再发静态壳，直接渲染完整 HTML；404 返回真实 404 状态 |
| `public/post.html`、`public/post.js` | **删除**（不再需要） |
| `style.css` | 新增 `.post-actions` |

### 关键代码

**先转义，再替换图片**

```js
function renderBody(text) {
    const escaped = escapeHtml(text);            // ① 全部转义
    return escaped.replace(                      // ② 再把图片语法换成 <img>
        /!\[([^\]]*)\]\(([^)\s]+)\)/g,
        (m, alt, src) => `<img class="post-image" src="${src}" alt="${alt}" loading="lazy">`
    );
}
```

**顺序不能反**：先转义，正文里的 `<script>` 变成 `&lt;script&gt;`；再替换图片，此时 `src`/`alt` 里已经没有能逃出属性的引号。

**真实的 404**

```js
if (!post || (post.status !== 'published' && !user)) {
    const html = renderNotFound(siteTitle);
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', ... });
    res.end(html);
    return;
}
```

以前是"页面 200 + JS 里显示错误"，现在**状态码和内容一致**。

**草稿预览走同一条渲染路径**

```js
if (preview && user) {
    const data = getPostPreview(id);
    if (data) { post = data; tags = data.tags; isPreview = true; }
}
```

登录者访问 `/p/13?preview=1` 看到草稿，游客看到线上版本。

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 访问任意文章 | 内容立刻显示，不用等 JS |
| 2 | 右键「查看源代码」 | **能看到标题和正文** |
| 3 | 访问 `/p/999999` | 真 404 页面，状态码 404 |
| 4 | 正文里写 `![图](/uploads/x.png)` | 渲染成图片 |
| 5 | 登录后 `/p/13?preview=1` | 显示草稿，带黄条提示 |

## 4B：首页服务端渲染 ✅

### 为什么

首页是搜索引擎最常抓的页面，之前只返回一个空 `<ul>`。

### 改动

| 文件 | 变化 |
|---|---|
| `render.js` | 新增 `renderHomePage` |
| `server.js` | `/` 在静态服务**之前**处理；新增 `POST /logout`（普通表单，不依赖 JS） |
| `public/index.html`、`public/app.js` | **删除**（首页不再需要前端脚本） |
| `style.css` | 新增 `.inline-form`、`.site-desc`、`.empty` |

### 关键点

**① 登录状态在服务端就知道**

```js
const token = getCookie(req, 'sid');
const userId = getSessionUserId(token);
const user = userId ? getUserById(userId) : null;
```

所以导航直接渲染成"登录"或"你好 + 管理 + 写文章 + 退出"——**不需要先请求 `/api/me`**。

**② 退出登录用普通表单，不需要 JS**

```html
<form method="post" action="/logout"><button>退出</button></form>
```

```js
if (req.method === 'POST' && pathname === '/logout') {
    destroySession(token);
    res.writeHead(303, { Location: '/', 'Set-Cookie': 'sid=; Path=/; Max-Age=0' });
    res.end();
    return;
}
```

`/api/logout` 仍然保留（给后台 SPA 用）。

**③ 首页现在零 JavaScript**

打开首页 → 浏览器只加载一个 HTML 和一个 CSS。**没有 fetch、没有渲染脚本。**

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 访问首页 | 文章列表立刻出现 |
| 2 | 查看源代码 | 每篇文章标题都在 HTML 里 |
| 3 | 未登录 | 导航只有「登录」 |
| 4 | 登录后 | 「你好，admin / 管理 / 写文章 / 退出」 |
| 5 | 点「退出」 | 回到首页，变回未登录 |

## 4C：独立页面 SSR + sitemap / robots / og ✅

### 改动

| 文件 | 变化 |
|---|---|
| `render.js` | 重写：`htmlShell` 统一输出 canonical 与 Open Graph；新增 `renderPagePage` |
| `server.js` | `/:slug` 直接渲染；新增 `/sitemap.xml`、`/robots.txt` |
| `public/page.html`、`page.js`、`content.js` | **删除** |
| 测试 | 新增 4 个用例，68 → 72 |

### 关键代码

**① 一个外壳函数，统一管 meta**

```js
function htmlShell({ title, description, body, canonical, type }) {
    // <title>、description、canonical、og:title/description/type/url
}
```

三种页面（首页 / 文章 / 独立页）都走它，**SEO 标签只在一个地方维护**。

**② canonical 由请求头拼出来**

```js
const siteUrl = 'http://' + (req.headers.host || `127.0.0.1:${port}`);
```

上线后 `Host` 就是域名，**不用改代码**。以后要固定域名，把 `siteUrl` 换成 settings 里的值即可。

**③ sitemap 从数据库生成**

```js
const urls = [siteUrl + '/'];
for (const post of listPosts('published')) urls.push(`${siteUrl}/p/${post.id}`);
for (const page of listPages('published')) urls.push(`${siteUrl}/${page.slug}`);
```

**只列已发布的内容**——草稿不该出现在 sitemap 里。

**④ robots 屏蔽后台和接口**

```
User-agent: *
Disallow: /admin
Disallow: /api/

Sitemap: http://...,/sitemap.xml
```

### 验收

| # | 访问 | 应该看到 |
|---|---|---|
| 1 | `/about` | 内容直接在 HTML 里 |
| 2 | 任意文章 | `<link rel="canonical">` + `og:` 四个标签 |
| 3 | `/sitemap.xml` | 首页 + 所有已发布文章 + 所有已发布页面 |
| 4 | `/robots.txt` | 屏蔽 `/admin`、`/api/`，指向 sitemap |

---

# 第 4 期总结（已完成）

| 步 | 内容 |
|---|---|
| 4A | 文章详情 SSR + 真实 404 |
| 4B | 首页 SSR + 零 JS |
| 4C | 独立页面 SSR + sitemap / robots / og |

**公开页面现在全部服务端渲染，后台仍然是 SPA。**
测试：60 → 72。

---

# 前置阶段：前后端分离（已完成）

> **用法**：按顺序做。每一步都写清楚「目标 / 改哪个文件 / 验收标准」。
> 卡住了直接问，我在对话里讲；但**任务本身以这个文件为准**。
> 想加笔记就写在每一节末尾的「笔记」里。

## 进度

| 步 | 内容 | 状态 |
|---|---|---|
| 1 | 后端支持静态文件 | ✅ 完成 |
| 2 | 加只读 API | ✅ 完成 |
| 3 | 首页改成前端渲染 | ✅ 完成 |
| 4 | 详情页 | ✅ 完成 |
| 5 | 登录 | ✅ 完成 |
| 6 | 写文章 | ✅ 完成 |
| 7 | 编辑 + 删除 | ✅ 完成 |
| 8 | CSS 美化 | ✅ 完成 |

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

### 目标

首页不再由服务器拼 HTML，改成静态页面 + `fetch` 拿数据。

### 要改的文件

- `server.js`：`serveStatic` 里让 `/` 指向 `index.html`
- `server.js`：删掉旧的首页路由（`if (req.method === 'GET' && req.url === '/')`）
- 新建 `public/index.html`
- 新建 `public/app.js`

### 关键代码

**server.js —— serveStatic 第一行**：

```js
const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
```

**public/index.html**：

```html
<!doctype html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>我的博客</title>
</head>
<body>
    <h1>我的博客</h1>

    <ul id="post-list"></ul>
    <p id="error" hidden></p>

    <!-- 必须放在 body 最后：脚本执行时元素才存在 -->
    <script src="/app.js"></script>
</body>
</html>
```

**public/app.js**：

```js
const list = document.getElementById('post-list');
const errorBox = document.getElementById('error');

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
}

async function init() {
    const res = await fetch('/api/posts');
    const posts = await res.json();

    list.innerHTML = posts
        .map((post) => `<li><a href="/p/${post.id}">${escapeHtml(post.title)}</a></li>`)
        .join('');
}

init().catch((err) => {
    errorBox.textContent = '加载失败：' + err.message;
    errorBox.hidden = false;
});
```

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 访问 `/` | 8 篇文章标题，可点击 |
| 2 | F12 → Network | 有 `GET /api/posts`，状态 200 |
| 3 | 右键 → 查看网页源代码 | **只有骨架，没有文章内容** |
| 4 | 禁用 JS 后刷新 | 页面空白（这就是 SEO 的代价） |

### 这步学到的概念

- **`<script>` 必须放在 body 最后**（或加 `defer`），否则元素还没解析出来
- **浏览器 vs 服务器**：`document`、`fetch` 是浏览器能力，Node 里没有
- **`async` / `await`**：等异步操作完成
- **`fetch` + `res.json()`**：发请求、解析响应
- **`map` + `join`**：数组 → HTML 字符串
- **`innerHTML`**：把字符串当 HTML 插入
- **`escapeHtml`**：前端也必须转义，防止标题里的标签被执行

### 笔记

（在这里写你自己的理解或疑问）

## 第 4 步：详情页

### 目标

`/p/2` 地址不变，但页面变成"空壳 + 前端 fetch"。

### 要改的文件

- `server.js`：`/p/` 路由改成返回 `post.html` 这个壳
- 新建 `public/post.html`
- 新建 `public/post.js`

### 关键代码

**server.js**：

```js
if (req.method === 'GET' && pathname.startsWith('/p/')) {
    return serverStatic(res, '/post.html');
}
```

**public/post.html**：

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>文章</title>
</head>
<body>
    <p><a href="/">← 返回首页</a></p>

    <h1 id="post-title"></h1>
    <div id="post-body"></div>
    <p id="error" hidden></p>

    <script src="/post.js"></script>
</body>
</html>
```

**public/post.js**：

```js
(function () {
    const titleEl = document.getElementById('post-title');
    const bodyEl = document.getElementById('post-body');
    const errorBox = document.getElementById('error');

    function escapeHtml(value) {
        return String(value).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
        }[ch]));
    }

    async function init() {
        const id = location.pathname.split('/')[2];
        const res = await fetch('/api/posts/' + id);
        if (!res.ok) throw new Error('文章不存在');

        const post = await res.json();
        document.title = post.title + ' · 我的博客';
        titleEl.textContent = post.title;
        bodyEl.textContent = post.body;
    }

    init().catch((err) => {
        errorBox.textContent = '加载失败：' + err.message;
        errorBox.hidden = false;
    });
})();
```

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 首页点标题 | `/p/2` 显示文章 |
| 2 | 查看网页源代码 | 只有空壳，没有内容 |
| 3 | `/p/999` | "加载失败：文章不存在" |
| 4 | F12 → Network | `GET /api/posts/2` |

### 这步学到的概念

- **`location.pathname`**：浏览器当前路径
- **`res.ok`**：`fetch` 不会因为 404 而报错，要自己判断
- **服务端只发壳**：URL 保持漂亮，内容交给前端
- **404 语义变弱**：`/p/999` 页面本身仍是 200（这是分离的代价）

### 笔记

（在这里写你自己的理解或疑问）

## 第 5 步：登录

### 目标

浏览器端登录，导航显示登录状态。

### 后端

三个接口：

```js
// 我是谁
if (req.method === 'GET' && pathname === '/api/me') {
    return json(res, 200, { user });
}

// 登录
if (req.method === 'POST' && pathname === '/api/login') {
    let raw = '';
    req.on('data', (chunk) => { raw = raw + chunk; });
    req.on('end', () => {
        const form = new URLSearchParams(raw);
        const found = findUserByUserName(form.get('username'));

        if (!found || !verifyPassword(form.get('password'), found.password_hash)) {
            json(res, 401, { error: '用户名或密码不正确' });
            return;
        }

        const newToken = createSession(found.id);
        res.setHeader('Set-Cookie', `sid=${newToken}; Path=/; HttpOnly; SameSite=Lax`);
        json(res, 200, { user: { id: found.id, username: found.username } });
    });
    return;
}

// 登出
if (req.method === 'POST' && pathname === '/api/logout') {
    destroySession(token);
    res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0');
    return json(res, 200, { ok: true });
}
```

`/login` 页面改成静态壳：

```js
if (req.method === 'GET' && pathname === '/login') {
    return serverStatic(res, '/login.html');
}
```

### 前端

- `public/login.html`：表单
- `public/login.js`：提交到 `/api/login`
- `public/index.html`：加 `<nav id="nav"></nav>`
- `public/app.js`：`renderNav(user)` + 退出按钮

关键代码：

```js
const form = /** @type {HTMLFormElement} */ (document.getElementById('login-form'));

form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const data = new FormData(form);
    const body = new URLSearchParams();
    for (const [key, value] of data) {
        body.append(key, String(value));
    }

    const res = await fetch('/api/login', { method: 'POST', body });
    if (!res.ok) { /* 显示错误 */ return; }
    location.href = '/';
});
```

### 踩过的坑

| 坑 | 表现 | 原因 |
|---|---|---|
| JSDoc 标注位置 | 类型报错不变 | `@type` 写在 `const` 上只声明类型，不转换；要用 `(/** @type {T} */ (表达式))` 强转 |
| `serverStatic(200, '/login')` | `/login` 永久挂起 | 参数传反，函数返回 false 但没人发响应 |
| `location.reload;` | 退出后不刷新 | 少了 `()` |
| `nav.innerHTML == ...` | 登录链接不显示 | `==` 比较，不是赋值 |
| `userName` 拼写 | 前后端字段对不上 | 应为 `username` |

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 未登录首页 | 导航「登录」 |
| 2 | 错误密码 | 「用户名或密码不正确」 |
| 3 | 正确密码 | 跳首页，导航「你好，admin 退出」 |
| 4 | 点退出 | 变回「登录」 |

### 笔记

（在这里写你自己的理解或疑问）

## 第 6 步：写文章

### 目标

登录后能在 `/new` 页面写文章，提交后跳转到新文章的详情页。

### 后端

`POST /api/posts`（需要登录）：

```js
if (req.method === 'POST' && pathname === '/api/posts') {
    if (!user) return json(res, 401, { error: '请先登录' });

    let raw = '';
    req.on('data', (chunk) => { raw = raw + chunk; });

    req.on('end', () => {
        const form = new URLSearchParams(raw);
        const title = (form.get('title') || '').trim();
        const content = (form.get('body') || '').trim();

        if (!title || !content) {
            json(res, 400, { error: '标题和正文都不能为空' });
            return;
        }

        const id = createPost(title, content);
        json(res, 201, { id });
    });
    return;
}
```

`/new` 页面改成静态壳：

```js
if (req.method === 'GET' && pathname === '/new') {
    return serverStatic(res, '/new.html');
}
```

`db.js` 的 `createPost` 要返回新 id：

```js
function createPost(title, body) {
    const info = db.prepare('INSERT INTO posts(title, body) VALUES (?, ?)').run(title, body);
    return Number(info.lastInsertRowid);   // 注意：可能是 BigInt，JSON 序列化会炸
}
```

### 前端

- `public/new.html`：表单
- `public/new.js`：提交到 `/api/posts`，成功后跳 `/p/<id>`
- `public/app.js`：登录后导航加「写文章」链接

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 未登录访问 `/new` | 跳 `/login` |
| 2 | 未登录调 `POST /api/posts` | 401 |
| 3 | 登录后访问 `/new` | 表单 |
| 4 | 填完发布 | 跳到 `/p/13` 这样的详情页 |
| 5 | 首页 | 新文章出现 |
| 6 | 空标题提交 | 400「标题和正文都不能为空」 |

### 这步学到的概念

- **接口也要独立鉴权**：不能只靠页面守卫，API 自己必须查 `user`
- **`201 Created`**：新建资源成功用 201，不是 200
- **`lastInsertRowid` 可能是 BigInt**，`JSON.stringify` 会抛错，要 `Number()` 转一下
- **前后端对同一个 URL 的两套守卫**：页面跳转 vs API 返回 401

### 笔记

（在这里写你自己的理解或疑问）

## 第 7 步：编辑 + 删除

（待填写）

## 附加：自动化测试

### 命令

```powershell
npm test       # 跑 18 个用例
npm run check  # 类型检查
```

### 设计要点

| 要点 | 做法 |
|---|---|
| 不污染真实数据 | 测试前设置 `process.env.DB_PATH` 为临时文件 |
| 不占用固定端口 | `server.listen(0)` 让系统随机分配 |
| 测试完清理 | `after` 里关服务 + 删临时数据库 |
| 可测试性 | `server.js` 导出 `server`，只有 `require.main === module` 时才 listen |
| 真实链路 | 每个用例都发真实 HTTP 请求，不是直接调函数 |

### 覆盖范围

静态页面、404、列表/单篇 API、未登录拦截（401/303）、密码错误、登录、发布、校验、修改、删除、登出。

---

## 第 8 步：CSS 美化

### 目标

给所有页面加统一样式，支持深色模式。

### 改动

- 新建 `public/style.css`
- 五个 HTML 都在 `<head>` 里加一行：

```html
<link rel="stylesheet" href="/style.css">
```

### 设计要点

| 项 | 做法 |
|---|---|
| 宽度 | 正文最大 720px 居中，中文长文好读 |
| 字体 | 系统字体栈（不加载外部字体，零请求） |
| 行高 | 1.75，正文 1.9 |
| 配色 | 全部用 CSS 变量，改一处全站生效 |
| 深色模式 | `@media (prefers-color-scheme: dark)` 自动切换 |
| 响应式 | 640px 以下缩小字号和内边距 |
| 表单 | focus 时蓝色描边 + 光晕 |

### 验收

| # | 做什么 | 应该看到 |
|---|---|---|
| 1 | 打开首页 | 内容居中、标题加粗、链接蓝色 |
| 2 | 系统切深色模式 | 页面自动变深色 |
| 3 | 窗口缩到手机宽度 | 字号变小、边距收紧 |
| 4 | 登录页 | 输入框和按钮有样式，聚焦时有蓝色光圈 |

### 笔记

（在这里写你自己的理解或疑问）


---

# 设计系统：主题与布局钩子

## 三层结构

| 层 | 位置 | 作用 |
|---|---|---|
| **令牌层** | `style.css` 的 `:root` | 颜色、字体、字号、行高、间距、正文宽度 |
| **布局层** | `<html data-layout="...">` | `minimal` / `magazine` / `card` |
| **主题层** | `public/themes/*.css` | 只覆盖令牌，不碰结构 |

## 预览（不写数据库）

```
/?layout=magazine
/?layout=card
/?theme=ink
/?theme=warm&layout=magazine
```

**URL 参数优先于设置**，试好了再去设置页保存。

## 加一套主题

往 `public/themes/` 丢一个 `.css`，重启服务即可（启动时扫描目录）。

```css
:root {
  --bg: #ffffff;
  --text: #111111;
  --font-serif: Georgia, serif;
  --content-width: 680px;
}
```

## 列表结构

每条列表**同时输出**缩略图、标题、日期、摘要：

```html
<li class="post-item">
  <a class="post-thumb"><img src="..."></a>
  <div class="post-body-wrap">
    <a class="post-link">标题</a>
    <p class="post-meta">日期 分类</p>
    <p class="post-excerpt">摘要</p>
  </div>
</li>
```

**显不显示交给 CSS**：

```css
.post-thumb, .post-excerpt { display: none; }                    /* minimal */
html[data-layout="magazine"] .post-thumb { display: block; }     /* magazine */
```

这样以后加新布局**不用改渲染代码**。

## 缩略图从哪来

自动取正文里第一张图片：

```js
function extractThumbnail(body) {
    const match = /!\[[^\]]*\]\(([^)\s]+)\)/.exec(String(body || ''));
    return match ? match[1] : '';
}
```

**没有图就不显示缩略图**（`:has()` 让 magazine 布局自动退回单列）。


---

# Markdown 编辑器

## 支持的语法

| 写法 | 效果 |
|---|---|
| `# 标题` ~ `######` | 各级标题 |
| `**粗体**` | **粗体** |
| `*斜体*` | *斜体* |
| `~~删除线~~` | ~~删除线~~ |
| `\`行内代码\`` | 行内代码 |
| `\`\`\` ... \`\`\`` | 代码块 |
| `[文字](地址)` | 超链接 |
| `![说明](地址)` | 图片 |
| `- 项目` / `1. 项目` | 列表 |
| `> 引用` | 引用块 |
| `---` | 分隔线 |

## 编辑器工具栏

| 按钮 | 作用 |
|---|---|
| **B** | 给选中文字加粗 |
| *I* | 斜体 |
| H | 行首加 `## ` |
| `</>` | 行内代码 |
| ❝ | 引用 |
| • / 1. | 无序 / 有序列表 |
| 🔗 | 插入超链接（弹窗填地址） |
| 🖼 | **从媒体库选图直接插入** |
| 预览 | 用服务端渲染器预览 |

## 两个设计决定

**① 预览走服务端**

点「预览」调 `POST /api/preview`，用的是**和线上同一个渲染器**。

好处：不会出现"预览好看、线上崩了"。

**② 渲染器自己写，不用 marked / markdown-it**

- 项目零依赖原则
- 只需要常用子集，不需要完整 CommonMark
- 自己写才知道每个字符怎么处理，XSS 面可控

**安全做法**：

```js
function inline(text) {
    let s = escapeHtml(text);     // ① 先整体转义（<script> 变实体）
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, ...);  // ② 再套标记
    ...
}
```

**先转义再套标记**，所以正文里写什么都不会变成可执行标签。

**链接白名单**：

```js
function safeUrl(raw) {
    if (/^(https?:\/\/|\/|#|mailto:)/i.test(url)) return url;
    return '#';   // javascript: 之类一律拒绝
}
```

---

# 第 5 期：内容发现与阅读体验（已完成）

## 为什么开这一期

做完第 4 期后，站点可以读单篇，但**找不到第二篇**：

| 问题 | 现象 |
|---|---|
| 分类只显示，点了没去处 | `/category/技术` → 404 |
| 标签同理 | `/tag/xxx` → 404 |
| 只有首页一条流水 | 3 篇还行，50 篇就是灾难 |
| 没有订阅方式 | `/feed.xml` → 404 |
| 三套主题并存 | 每改一次样式要验三套 |

诊断先行——**先查事实，再定方案**：

```js
// 当时跑的一次体检
console.log('有分页:', /page=|下一页/.test(home));        // false
console.log('分类浏览:', (await fetch('/category/1')).status);  // 404
console.log('RSS:', (await fetch('/feed.xml')).status);         // 404
```

---

## 5A：短名、列表页与分页 ✅

### 数据

```sql
categories.slug  TEXT    -- 手填；留空退化成 cat-<id>
tags.slug        TEXT    -- 自动拼音；退化 tag-<id>
```

用 `ensureColumn()` 做幂等迁移，老标签在启动时补一次短名。

### 两种短名，两种策略

| | 分类 | 标签 |
|---|---|---|
| 谁创建 | 人在后台建 | 发文时凭空长出来 |
| 怎么来 | **手填**，留空 `cat-<id>` | **自动拼音**，`技术 → ji-shu` |
| 为什么 | 分类少，人可控 | 标签多且随手建，不可能逐个填 |

分类输入框的**灰色占位符就是拼音建议**（服务端 `toSlug(name)` 算好传过去）。

### 拼音表怎么来的

```js
// pinyin-data.js
const DATA = `a=啊阿吖…
ai=哀挨矮…
ba=八巴叭…`;
```

- 数据源：[mozillazg/pinyin-data](https://github.com/mozillazg/pinyin-data)（MIT）
- 压成 `拼音=汉字` 的行格式：**413 个无声调音节，36455 个字，约 110 KB**
- 运行时拆成 `Map<汉字, 拼音>`，**零运行时依赖**

**为什么不用 `tiny-pinyin`**：它靠 `Intl.Collator` 的排序反推拼音，ICU 版本一变结果就可能漂移。**显式字表是确定的。**

多音字只取第一读音（`长 → zhang`），冲突靠 `-2` `-3` 后缀解决。

### 地址与分页

| 地址 | 含义 |
|---|---|
| `/` `/page/2` | 首页 / 第 2 页 |
| `/category/ji-shu` | 分类页 |
| `/category/ji-shu/page/2` | 分类第 2 页 |
| `/tag/ce-shi` | 标签页 |

**规则**：每页 10 篇；只有一页时不渲染分页条；**页码超出范围返回 404**（不给空白页）。

### 分类页与标签页要有区分度

不是换个标题就完了，**结构上不一样**：

| | 分类页 | 标签页 |
|---|---|---|
| 标题 | 2.4rem 大标题 | 1.7rem，前面挂 `#` |
| 语气 | 「这个分类下的全部文章」 | 「带这个标签的文章，可能来自不同分类」 |
| 列表 | 有缩略图 | **不出图、行更紧** |

> **分类是"归属"，标签是"标记"。** 一个值得大标题，一个用于扫标题。

### 让入口真的存在

第一版做完分类页，**前台没有任何链接指向它**——分类名还是纯文字。

补上：

- 列表项里的分类胶囊 → `<a href="/category/xxx">`
- 文章页底部的标签 → `<a href="/tag/xxx">`
- 侧栏分类索引

**"功能做完了"和"用户能找到"是两件事。**

### 验收

```
/category/cat-1        200
/tag/tu-pian           200
/page/1                200
/page/999              404
/category/不存在        404
sitemap 收录分类页和标签页
```

---

## 5B：全文 RSS 与页脚 ✅

### feed.js

```js
<rss version="2.0">
  <channel>
    <title>黑鹊的博客</title>
    <link>https://example.com/</link>
    <lastBuildDate>Fri, 04 Dec 2026 09:10:06 GMT</lastBuildDate>
    <atom:link href=".../feed.xml" rel="self" type="application/rss+xml"/>

    <item>
      <title>编辑文章测试</title>
      <link>https://example.com/p/30</link>
      <guid isPermaLink="true">https://example.com/p/30</guid>
      <pubDate>…</pubDate>
      <description>&lt;h2&gt;…完整正文…</description>
    </item>
  </channel>
</rss>
```

### 必须处理的那个坑

正文里的图片是**站内相对地址**：

```html
<img src="/uploads/a.png">
```

**自己站点没问题**（浏览器自动补域名），**但阅读器里没有"你的域名"这个上下文** → 图片全裂。

所以发出去之前要重写：

```js
function absolutizeHtml(html, siteUrl) {
    return html.replace(
        /(src|href)="(\/(?!\/)[^"]*)"/g,
        (whole, attr, path) => `${attr}="${siteUrl}${path}"`
    );
}
```

**这类问题在"浏览器里看一眼"永远发现不了。**

### 其它决定

- **全文**而不是摘要（个人博客惯例）
- **草稿不进源**（只取 `published`）
- **按时间倒序**，不受置顶影响
- `<head>` 里加 `<link rel="alternate" type="application/rss+xml">`，阅读器能自动发现

### 页脚

```
© 2026 站点名
全部文章   测试   关于   友情链接 v2   RSS
京 ICP 备 12345678 号
```

- 分类只列**有文章的**，最多 6 个
- 固定页全列（这就是「页面」功能的存在感来源）
- 备案号来自设置项 `site_beian`，**留空则完全不渲染**

---

## 5C：侧栏抽屉、字体与移动端 ✅

### 主题收敛到一套

删掉 `ink.css` / `warm.css`，只留 `editorial`。

```js
const DEFAULT_THEME = 'editorial';
```

> 三套主题意味着**每改一次样式要验三遍**。收敛之后样式问题才有唯一正确答案。

### 抽屉：左侧浮层，不推挤文章

```
┌─┐
│›│        ← 贴边把手，箭头朝右
└─┘
```

| 要求 | 做法 |
|---|---|
| 在左边 | `position: fixed; left: 0` |
| 不挤动文章 | **浮层**，`transform: translateX(-100%) → 0`，不参与布局 |
| 提示可展开 | 把手箭头 `›`，展开后 `rotate(180deg)` 变 `‹` |
| 收起方式 | 点抽屉外空白处 / Esc |

**没加遮罩**——遮罩会压暗文章，和"不影响文章"矛盾。

### 分类下拉与标签篇数

```
▸ 测试                  2      ← 点名字进分类页，点别处展开
▾ 技术                  3
    为什么用 SQLite
    零依赖的代价
    查看全部 →

标签
(你猜 1)(图片 1)(草稿 1)        ← 篇数很轻，不抢标签
```

分类名是链接，靠 `stopPropagation` 阻止冒泡到 `<summary>`——**跳转照常，下拉不展开**。

### 手机：不要抽屉

`≤900px` 时把手和抽屉整体隐藏，改用列表上方一条 `<details>` 折叠条（**纯 HTML，不需要 JS**）。

### 阅读辅助

右下角两个悬浮按钮，滚过 400px 才出现：

| 按钮 | 作用 |
|---|---|
| `↑` | 回到顶部 |
| `A` | 正文字号循环 小 → 中 → 大，存 localStorage |

字号只改正文（`--reading-scale`），标题和间距不动。

### 中文字体子集化

| 字体 | 源文件 | 子集后 |
|---|---|---|
| 思源宋体 Source Han Serif SC | 23.4 MB OTF | **1.75 MB** |
| 霞鹜文楷 LXGW WenKai | 24.7 MB TTF | **0.84 MB** |

**字符范围**：GB2312 一级汉字 **3755 个**（用 Python 从编码表直接反解，不抄现成字表）+ ASCII + 标点 ≈ 3872 个字形。生僻字回退系统衬线。

**只加载选中的那一套**：服务端按设置注入 `<style>@font-face</style>`，另一套根本不下载。

```js
const FONTS = [
    { id: 'song', label: '思源宋体', family: 'SiteSong', file: 'song.woff2' },
    { id: 'kai',  label: '霞鹜文楷', family: 'SiteKai',  file: 'kai.woff2' },
];
```

`availableFonts()` 会检查文件是否存在——没生成就自动从列表消失，页面退回系统字体。

**重新生成的步骤**见 `tools/subset-font.py` 头部注释。

---

## 本期踩的四个坑

### ① PowerShell 把 UTF-8 文件写成乱码

```powershell
$text = Get-Content render.js -Raw     # 用系统 GBK 读
Set-Content render.js -Value $text     # 再写成 UTF-8
# → 整个文件变乱码，node --check 报 SyntaxError
```

**教训：改代码只用编辑工具，不要用 PowerShell 批量替换文件。**

### ② 沙箱里 pip 装不进去

```
ERROR: Could not install packages due to an OSError:
[Errno 13] Permission denied: '...\pip-unpack-xxx\fonttools.whl.metadata'
```

**绕过办法**：

1. 从 PyPI 直接下载 wheel（`fonttools` 是 `py3-none-any`，`brotli` 要 `cp312-win_amd64`）
2. `tar -xf` 解开（Windows 的 `Expand-Archive` 不认 `.whl`）
3. 把解出的目录用 `;` 连起来设进 `PYTHONPATH`

### ③ fontTools 命令行传参被吞

```powershell
python -m fontTools.subset $font --output-file=(Join-Path $out 'song.woff2')
# → MissingGlyphsSubsettingError: {'...\song.woff2'}   输出路径被当成字形名
```

**改成 Python 脚本直接调 API**，不经过命令行。

### ④ pip 残留的临时目录删不掉

```
Get-ChildItem : 对路径"...\pip-build-tracker-xxx"的访问被拒绝
```

先跑了 ACL 诊断脚本，结论是 **NOT_THIS_CLASS**（`WRITE_DAC` / `WRITE_OWNER` 都在，没有第三方包 ACE）——**说明不是权限问题，是沙箱层拦的**。最后在完全访问模式下删掉了。

---

## 本期验证

```
类型检查      exit=0
测试          115 个，全过
```

新增的测试覆盖：

| 用例 | 验什么 |
|---|---|
| 分类页可用短名访问 | 没填时 `cat-<id>` 兜底 |
| 分类短名不能重复 | 冲突返回 409 |
| 标签页用拼音短名 | `/tag/tu-pian` 能访问 |
| 分页两页不重复 | 且 `/page/999` 返回 404 |
| sitemap 收录分类/标签 | XML 里有对应 URL |
| RSS 是全文、地址绝对 | 不残留 `/uploads/` |
| 草稿不进订阅源 | 标题和正文都不出现 |
| 页脚与备案号 | 填了显示、清空消失 |
| 首页有抽屉和折叠条 | 结构存在 |
| 字体只加载选中那套 | 切到 kai 后没有 SiteSong |
| 只有 editorial 一套主题 | `/api/options` 返回 `['editorial']` |

**一个测试教训**：加了侧栏之后，`分页` 用例开始失败——因为侧栏也输出 `/p/:id` 链接，整页提取 id 会重复。**改成只截取 `<ul id="post-list">` 那一段再比对。**

---

## 这一期的三条原则

**① 先查事实，再定方案**

不猜"大概没有分页"，而是跑一遍探测脚本拿到 404/200 的确切结果。

**② 功能做完 ≠ 用户能找到**

分类页做完但没有任何链接指向它，等于没做。**入口和功能同等重要。**

**③ 新功能先回答两个问题**

> 谁会用？怎么知道它真的被用了？

答不上来的（比如 RSS 对只看微信的读者），**先不做，或者做了也不继续投入**。

---

# 嵌入视频（`@embed`）

文章里写一行：

```
@embed https://player.bilibili.com/player.html?bvid=BVxxxx 说明文字
```

渲染成 16:9 的 iframe，说明文字显示在下方。

## 为什么用白名单

如果允许任意地址变成 iframe，等于**给了任何作者在页面里塞任意网站的能力**——
钓鱼页、挖矿脚本、伪装成播放器的登录框，全都能干。

所以只认这几个播放器：

```js
const EMBED_HOSTS = [
    'player.bilibili.com',
    'www.youtube.com',
    'www.youtube-nocookie.com',
    'player.vimeo.com',
];
```

校验必须用 `new URL()` 解析后比对 **hostname**，不能用字符串包含：

```js
// ❌ 错：player.bilibili.com.evil.com 也能通过
if (raw.includes('player.bilibili.com')) ...

// ✅ 对：解析出来比域名
const url = new URL(raw);
if (!EMBED_HOSTS.includes(url.hostname.toLowerCase())) return '';
```

**地址不合法时不静默丢弃**，而是渲染一条红色提示，让作者看到"这里没生效"。

## iframe 上的几个属性

```html
<iframe
  src="…"
  title="说明"
  loading="lazy"
  referrerpolicy="strict-origin-when-cross-origin"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
  allowfullscreen
  sandbox="allow-scripts allow-same-origin allow-presentation allow-popups">
</iframe>
```

| 属性 | 作用 |
|---|---|
| `loading="lazy"` | 滚到视频位置才加载，不拖慢首屏 |
| `referrerpolicy` | 只发域名，不发完整来源地址 |
| `sandbox` | 限制播放器能做什么（要 `allow-scripts` 否则播放器跑不起来） |
| `allowfullscreen` | 允许全屏 |

## 编辑器入口

工具栏的 `▶` 弹窗：

```
播放器地址  [ https://player.bilibili.com/player.html?bvid=BV... ]
说明（可选）[ nginx 配置演示                              ]
           支持：player.bilibili.com、www.youtube.com、player.vimeo.com
                                        [ 取消 ]  [ 插入 ]
```

**可以直接粘整段 iframe 代码**——弹窗会把你贴进来的 `<iframe src="...">` 里的地址抠出来。

## 为什么不支持自托管视频

```
3 分钟 1080p ≈ 100–300 MB
一个人看完 = 拉 300MB
10 个人 = 3GB
```

VPS 带宽通常 1–5Mbps，**一个人看都卡**。而且没有转码——用户传什么格式就发什么格式，
iPhone 的 HEVC 部分浏览器放不了。

**结论：视频托管在平台（B站 / YouTube），我们只负责嵌进去。**
