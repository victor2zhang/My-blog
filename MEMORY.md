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
- 前几个阶段**不碰异步**（`node:sqlite` 是同步 API）
- 前端先不做，服务端直接返回 HTML

## 路线（8 阶段）

| 阶段 | 内容 | 状态 |
|---|---|---|
| 0 | 数据建模：posts / users / sessions | ✅ 完成 |
| 1 | 最小 HTTP 服务，返回一段 HTML | ✅ 完成 |
| 2 | 接 SQLite，塞 3 条假文章，先返回 JSON | ✅ 完成 |
| 3 | 模板渲染，数据变成 HTML 页面 | 🔄 进行中 |
| 4 | 表单 + POST，从浏览器写入数据库 | ✅ 完成 |
| 5 | 详情页 `/p/:id`，动态路由 | ✅ 完成 |
| 6 | 登录：Cookie + Session | ✅ 完成 |
| 7 | 编辑 / 删除 / 草稿状态 | ✅ 完成（草稿状态未做） |
| 8 | 测试 + 部署到 Ubuntu VPS | ⬜ |

## 数据模型（阶段 0 的产出）

```
posts:     id, slug, title, body, summary, status, published_at, created_at, updated_at
users:     id, username, password_hash
sessions:  token_hash, user_id, csrf_token, expires_at
```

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
