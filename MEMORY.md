# 项目记忆 — 全栈学习版博客

> 新会话开始时，先读这个文件再动手。

## 学习者

- 有 C / Java / C# 基础，做过小项目
- **Web 开发零经验**：不熟 HTTP、API、JSON、数据库只略懂
- **没学过异步编程**（C# 的 async/await 也没学过）
- 目标：通过从零重写一个博客，搞懂前后端完整流程
- 次要目标：最终得到一个能用的博客

## 环境

| 项 | 值 |
|---|---|
| Node | v26.13.1（系统安装） |
| npm | 11.20.0 |
| Git | 2.56.1 |
| 编辑器 | VS Code 1.130.0 |
| 系统 | Windows |
| 代理 | Clash for Windows（`D:\clash`），TUN 模式，规则模式 |

## 两个项目

- **`blog/`** —— 早期由 agent 一次性写好的参考实现（零依赖、约 2200 行、24 项测试通过）。
  **只读，不要修改。** 用来对照和学习。
- **`blog-learn/`** —— 学习版，从零开始。
  **核心代码由学习者编写，agent 只负责讲解、审查、搭脚手架。**

## 教学约定

1. 每阶段开始：agent 给出「文件清单 + 验收标准」，学习者动手写。
2. 学习者卡住超过 15 分钟 → agent 讲思路，**不给完整代码**；实在写不出再给参考。
3. 每阶段结束 commit 一次，保证可回滚。
4. agent 不修改学习者正在写的文件，避免冲突。
5. 术语不懂就直接问，用 C#/Java 做类比。

## 技术选型

- Node 内置 `node:http` + `node:sqlite`，**零第三方依赖**
- 第二阶段起改为**前后端分离**：后端只出 JSON，前端是 `public/` 下的静态文件
- 浏览器端脚本用 **IIFE** 包裹，避免顶层变量冲突
- 类型检查：`npm run check`（`tsc --noEmit`，`noImplicitAny: false` 只保留真正的错误）
- 自动化测试：`npm test`（**115 个用例**，用临时数据库，不碰 `blog.db`）
- `server.js` 导出 `server`，只有直接运行时才 `listen` —— 为了可测试

## 路线

### 第一阶段：能跑起来（已全部完成）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 0 | 数据建模 | ✅ |
| 1 | 最小 HTTP 服务 | ✅ |
| 2 | 接 SQLite，返回 JSON | ✅ |
| 3 | 服务端模板渲染 | ✅ |
| 4 | 表单 + POST | ✅ |
| 5 | 详情页 `/p/:id` | ✅ |
| 6 | 登录（密码哈希 + 会话） | ✅ |
| 7 | 编辑 / 删除 | ✅（草稿状态未做） |

### 第二阶段：前后端分离（已完成）

| 步 | 内容 | 状态 |
|---|---|---|
| 1 | 后端支持静态文件 | ✅ |
| 2 | 加只读 API | ✅ |
| 3 | 首页改成前端渲染 | ✅ |
| 4 | 详情页 | ✅ |
| 5 | 登录 | ✅ |
| 6 | 写文章 | ✅ |
| 7 | 编辑 + 删除 | ✅ |
| 8 | CSS 美化 | ✅ |

### 第 1 期：内容模型（已完成）

分类、标签、草稿与发布、独立页面、站点设置。

### 第 2 期：后台工作台（已完成）

文章 / 分类 / 标签 / 页面 / 媒体 / 设置 六个管理页。
文章与页面都支持「线上版本 + 待发布草稿」双份内容。

### 第 3 期：媒体库（已完成）

原始字节上传（不走 multipart）、列表、删除、正文图片渲染。

### 第 4 期：SEO 与渲染策略（已完成）

公开页全部服务端渲染（首页 / 文章 / 独立页），后台仍是 SPA。
sitemap.xml、robots.txt、canonical、Open Graph。

### 第 5 期：内容发现与阅读体验（已完成）

分类短名与拼音表、分类页 / 标签页、分页、全文 RSS、页脚、侧栏抽屉、移动端折叠条、
返回顶部与字号三档、中文字体子集化。

**这一期定的边界**：主题收敛到 editorial 一套；标签自动拼音、分类手填短名。

### 编辑器（已完成）

自研零依赖 Markdown 渲染器、工具栏、媒体库选图插入、服务端预览、本地草稿自动保存。

**细节都在 `STEPS.md`。**

## 数据模型

```
posts:       id, title, body, category_id, status(draft|published), published_at,
             pinned, cover, summary,
             draft_title, draft_body, draft_category_id, draft_tags(JSON),
             draft_cover, draft_summary
categories:  id, name, slug            -- slug 手填，空 = cat-<id>
tags:        id, name, slug            -- slug 自动拼音，空 = tag-<id>
post_tags:   post_id, tag_id（复合主键）
pages:       id, slug, title, body, status, draft_title, draft_body
settings:    key, value                -- 含 site_title/site_description/site_layout/site_theme/site_font/site_beian
media:       id, filename, original_name, size, ...
users:       id, username, password_hash
sessions:    内存 Map（不在数据库里）
```

**草稿模型**：`title/body` 是线上版本，`draft_*` 是待发布修改（NULL = 没有）。`status='draft'` 表示从未发布过。

**前台不暴露登录入口**：访客看到的是纯展示页，没有任何交互按钮。管理员直接访问 `/login` 登录，登录后才出现管理条。

## 视觉与设计系统

**方向**：编辑式杂志（editorial）——纸白底、衬线大标题、左图右文的列表、单一朱红强调色。
视觉用语的准确含义见 **`GLOSSARY.md`**（头图 / 编辑式杂志 / 列表项）。

**三层结构**：

| 层 | 位置 | 说明 |
|---|---|---|
| 令牌 | `public/style.css` 的 `:root` | 颜色、字体、字号、行高、间距、正文宽度 |
| 布局 | `<html data-layout="minimal\|magazine\|card">` | 列表形态 |
| 主题 | `public/themes/*.css` | 只覆盖令牌（editorial） |

**预览不用改数据库**：`/?theme=editorial&layout=magazine`，URL 参数优先于设置。

**加主题**：往 `public/themes/` 丢一个 `.css`，重启服务即可（启动时扫描目录）。

**现在只剩 editorial 一套。** 多主题维护成本高，2026-12 已收敛。

## 封面页（根路径）

`/` 是一屏封面：满屏大图 + 站名 + 「进入网站」，文章列表在 `/home`。

| 地址 | 内容 |
|---|---|
| `/` | 封面（无导航、无页脚、只有一个按钮） |
| `/home` `/home/page/N` | 文章列表与分页 |
| `/page/N` | 301 → `/home/page/N` |

手机（`≤900px`）不出图，只留深色底上的站名和按钮。

头图素材：`public/assets/hero-girl.jpg`（墙纸站 wallhaven，票选榜二次元少女）。
备选：`hero-anime.jpg`（夕阳天台）、`hero-ink.jpg`（生成的水墨底）、`hero-editorial.jpg`（早期渐变底）。
**版权未清**——用户明确说不介意；以后要长期公开，建议换成自己拍的或 CC0 素材。
后台「站点设置 → 首页头图」可以随时换，也能「恢复默认」。

## 字体（中文子集）

标题字体是**自托管的子集 woff2**，不是 CDN：

| 文件 | 字体 | 大小 |
|---|---|---|
| `public/fonts/song.woff2` | 思源宋体 Source Han Serif SC | 1.75 MB |
| `public/fonts/kai.woff2` | 霞鹜文楷 LXGW WenKai | 0.84 MB |

**只加载选中的那一套**：服务端按设置注入 `<style>@font-face</style>`，另一套不会被下载。
设置项 `site_font`（`song` / `kai` / 空）。

**字符范围**：GB2312 一级汉字 3755 个 + ASCII + 常用标点 ≈ 3872 个字形。生僻字回退系统衬线。

**怎么重新生成**（换字体或加字）：

```powershell
# 1. 装工具（沙箱里 pip 会失败，要下 wheel 解压，见 STEPS.md）
# 2. 子集化
python tools/subset-font.py <原字体> <字符文件> public/fonts/song.woff2
```

**注意**：`python -m fontTools.subset --output-file=...` 在 PowerShell 里传参会被吞，要用 Python 脚本调 API。

## 内容发现

| 地址 | 内容 |
|---|---|
| `/` `/page/N` | 首页与分页，每页 10 篇 |
| `/category/<slug>` | 分类页（大标题、有缩略图） |
| `/tag/<slug>` | 标签页（`#` 前缀、无缩略图、更紧凑） |
| `/feed.xml` | 全文 RSS，站内地址已补成绝对地址 |

**分类与标签是两种东西**：分类是"归属"（一篇最多一个），标签是"跨分类的标记"（一篇可多个）。

## 嵌入视频

文章里写一行：

```
@embed https://player.bilibili.com/player.html?bvid=BVxxxx 说明文字
```

渲染成 16:9 的 iframe。**只有白名单域名会变成 iframe**：

```
player.bilibili.com   www.youtube.com   www.youtube-nocookie.com   player.vimeo.com
```

其它地址渲染成一条红色提示（不静默吞掉）。编辑器工具栏的 `▶` 会弹窗帮你拼这一行，
**可以直接粘整段 iframe 代码**，会自动抠出 `src`。

**为什么不做自托管视频**：一个 3 分钟 1080p ≈ 100–300 MB，VPS 带宽扛不住，而且没有转码。

页面右侧（桌面）有一个**左侧浮层抽屉**：贴边把手 `›`，展开不推挤文章，点空白或 Esc 收起。
手机（`≤900px`）没有抽屉，用列表上方的 `<details>` 折叠条。

## 部署（2026-12-08 上线，IP 可访问）

| 项 | 值 |
|---|---|
| 服务器 | 腾讯云 `82.157.166.41`（Ubuntu 26.04，3.6 GB 内存） |
| SSH | `ssh dafeiyu`（`~/.ssh/config` 已配好，密钥 `id_ed25519_dafeiyu`） |
| 代码 | `/srv/blog`（从 GitHub clone） |
| Node | **`/opt/node22/bin/node`**（v22.20.0）；系统 node 20 留给 SillyTavern |
| 服务 | systemd `blog.service`，`WorkingDirectory=/srv/blog`，`DB_PATH=/srv/blog/blog.db` |
| 反代 | nginx 80 → `127.0.0.1:3002`，配置 `/etc/nginx/sites-available/blog` |
| 数据库 | `/srv/blog/blog.db`（从本机 scp 过去的） |
| 更新 | `cd /srv/blog && git pull && sudo systemctl restart blog` |
| 日志 | `journalctl -u blog -f` |

**同机还有 SillyTavern**：`/home/ubuntu/myTavern/SillyTavern-release`，占用 8000 端口，跑在系统 node 20 上——**不要动它**。

**待办**：域名解析 + certbot 上 HTTPS；ufw 限制 3002/8000 只走 nginx。

**已在 2026-12-08 完成**：`https://yangxili.art` 上线（Let's Encrypt 证书，80 自动跳 443）。

> ⚠️ 在服务器上跑任何脚本，**必须显式 `DB_PATH=/srv/blog/blog.db`**，或者在 `/srv/blog` 目录里跑。
> 否则 `db.js` 会用相对路径 `blog.db`，在 cwd（比如 `/home/ubuntu`）**新建一个空库**，还会自动建 admin 账号。
> 2026-12-08 就因此误建过一个 `/home/ubuntu/blog.db`（已删）。

## 账号

`/admin/account`（后台导航「账号」）：改用户名和密码，**任何改动都要先验证当前密码**。

- 用户名：中英文、数字、下划线、点、短横线，2–24 字符
- 密码：至少 8 位，两次输入要一致
- **改密码会让其他设备上的会话失效**（`destroyOtherSessions`），当前这个保留

空库首次启动会建 `admin / admin123`——**上线前必须改掉**。

## 两个会话并行开发

本项目同时有多个对话在改。**每次接手先做三件事**：

1. `git log --oneline -5` 看别人提交了什么
2. `git status --short` 看有没有没提交的新文件
3. 读 `GLOSSARY.md` 和本文件，避免用错术语、重复造轮子

## 踩过的坑

- 系统 Node 曾是 20.19，**没有 `node:sqlite`**，必须 ≥ 22.5
- Clash 处于 **Global 模式且 GLOBAL 组 = DIRECT** → 所有流量直连，表现像"代理没生效"
- **VS Code 的 Git 集成 ≠ 命令行 git**，命令行需要单独安装 Git for Windows
- 读配置文件时可能带出明文密钥（VS Code settings.json 里曾有一个 API key），要留意
- **改端口要改 `server.listen()` 的参数**，日志里那串文字只是文案，不决定实际监听端口
- nvm-windows 把 `C:\Program Files\nodejs` 做成了符号链接；**不能用官方安装器装 Node**，会写穿链接把两套 npm 混在一起
- `return` 必须写在**处理请求的外层函数**里；写在 `req.on('end', ...)` 回调里面的 return 只结束回调，外层会继续执行并重复发响应 → `ERR_HTTP_HEADERS_SENT` 进程崩溃
- HTTP 头参数 `charset = utf-8` 里 `=` 两边不能有空格，解析器会把参数名和值切错
- **状态码写错不会报错**：详情页误写成 400，浏览器照样渲染内容，肉眼完全看不出；要用 F12 → Network 核对
- **`<script>` 必须放在 `<body>` 内部最后一行**（紧贴 `</body>`）。放 `<head>` 里执行时元素还没解析出来，`getElementById` 拿到 `null`
- **JSDoc `@type` 标在变量上只是"声明"，不做强转**；要转类型得写 `(/** @type {T} */ (表达式))`
- **函数返回 `false` 但没人发响应** → 请求永久挂起（比报错更难查）。传给 `serverStatic` 的参数顺序必须是 `(res, 路径)`
- 编辑文件偶尔遇到 `ReplaceFileW EIO`（被 VS Code / 杀软占用），重试一次即可
- **静态服务的 MIME 表要覆盖所有会被访问的扩展名**：漏了 `.jpg` 会把图片当 `application/octet-stream` 发出去
- **多会话并行时先看 `git status`**：别人可能已经加了文件但没提交，直接覆盖会丢东西
- **不要用 PowerShell 批量改代码文件**：`Get-Content -Raw` 按系统 GBK 读、`Set-Content` 按 UTF-8 写，中文全变乱码。改代码只用编辑工具
- **沙箱里 `pip install` 会失败**（写不了临时目录的 `.whl.metadata`）；改下 wheel + `tar -xf` 解压 + `PYTHONPATH`
- **Windows 的 `Expand-Archive` 不认 `.whl`**，用 `tar -xf` 才行
- **pip 残留的 `pip-*` 临时目录可能删不掉**，那是沙箱层拦的（ACL 诊断会报 `NOT_THIS_CLASS`），要在完全访问模式下删
- **给列表加侧栏会污染"整页提取链接"的测试**：侧栏也输出 `/p/:id`，比较分页时要先截取 `<ul id="post-list">` 那一段
