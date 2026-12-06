# my-blog

个人博客 / 迷你 CMS。**零运行时依赖**——只用 Node 内置模块（`node:http`、`node:sqlite`、`node:crypto`），没有 Express、没有框架、没有构建步骤。

```
Node ≥ 22.5   （node:sqlite 是 22.5 才进的内置模块）
运行时依赖    0 个
代码规模      后端约 2600 行 / 前端原生 JS 约 2000 行
测试          128 个接口测试
```

## 跑起来

```bash
node server.js          # 默认 http://127.0.0.1:3002
npm test                # 128 个接口测试（用临时数据库，不碰 blog.db）
npm run check           # 类型检查（tsc --noEmit + JSDoc）
```

首次启动会自动建库，并创建默认管理员 **admin / admin123**——**上线前务必在 `/admin/account` 改掉**。

## 有什么

**公开页（服务端渲染，访客不需要 JS）**

- `/` 封面页：满屏大图 + 站名 + 入口
- `/home` 文章列表，每页 10 篇，置顶优先
- 分类页 `/category/:slug`、标签页 `/tag/:slug`（两种视觉语言）
- 文章详情：Markdown 渲染、代码高亮与复制、视频嵌入、分类标签胶囊
- `/feed.xml` 全文 RSS、`/sitemap.xml`、`/robots.txt`
- 固定页（关于 / 友链）
- 深色模式、正文字号三档、中文字体两套可切换

**后台（`/admin` 起）**

- 文章 / 分类 / 标签 / 页面 / 媒体 / 设置 / 账号
- 「线上版本 + 待发布草稿」双份内容，可预览草稿
- 封面图选择 + canvas 框选裁剪、自定义摘要
- 编辑器本地草稿（localStorage），跳页回来不丢
- 媒体库批量上传、拖拽上传
- 头图大图对比页 `/admin/hero`

## 结构

```
server.js      HTTP 服务：静态文件、SSR 调度、REST API
db.js          数据层（所有 SQL 与迁移）
render.js      页面外壳与页面模板
markdown.js    自研 Markdown 渲染器 + 代码高亮
feed.js        RSS 2.0
pinyin.js      汉字 → 短名（分类/标签的 slug）
auth.js        scrypt 密码哈希 + 内存会话
public/        前端：html / js / css / themes / assets
tests/         接口测试
```

## 文档

| 文件 | 内容 |
|---|---|
| `MEMORY.md` | 环境、数据模型、踩过的坑 |
| `STEPS.md` | 每一期具体怎么做的 |
| `ARCHITECTURE.md` | 为什么这样做、放弃了什么 |
| `GLOSSARY.md` | 视觉与领域用语 |

## 图片素材

仓库里只有 `public/assets/hero-ink.jpg`——**代码生成的**，无版权问题。

其他头图（`hero-anime.jpg`、`hero-girl.jpg`、`hero-01..08.jpg`）来自壁纸站，**版权未清，故意不进这个仓库**，只在你本地存在。

## License

代码没有附 License 文件——默认「保留所有权利」。想开源的话加一个 MIT。
