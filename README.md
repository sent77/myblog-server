# myblog-server —— 个人博客系统 myblog-vue 的后端服务

按《个人博客系统（myblog-vue）前后端 / 数据库对接文档 v1.0》实现的后端 API 服务：
对应前端仓库 [`ChaosTakeTheWorld/myblog-vue`](https://github.com/ChaosTakeTheWorld/myblog-vue)（Vue 3 + Vite + Vue Router 4），
种子数据与前端 `src/data/seed.js` 完全一致（原 `db_Blog` 示例数据）。

| 项目 | 说明 |
|---|---|
| 运行环境 | Node.js ≥ 22.5（使用内置 `node:sqlite`，无需另装数据库服务） |
| Web 框架 | Express 5 |
| 数据库 | SQLite（`data/myblog.db`，首次启动自动建表 + 写入种子数据） |
| 密码 | bcrypt 哈希存储，任何接口不返回 `PassWord` |
| 会话 | HttpOnly + SameSite=Lax Cookie（`myblog_sid`），服务端 `session` 表 |
| 匿名访客 | 点赞/收藏使用 HttpOnly Cookie `myblog_vid` 标识访客（也可传 `X-Visitor-Id` 头），无需登录即可落库且互不串号 |
| 上传 | multer 内存存储，仅 `image/*`、≤ 5MB，保存到 `public/uploads/`，通过 `/uploads/xxx` 访问 |
| 端口 | `http://127.0.0.1:3001`（可用环境变量 `PORT` / `HOST` / `DB_FILE` 覆盖） |

## 一、快速开始

```bash
cd myblog-server

# 安装依赖（如 npmmirror 下载超时，务必指定官方源）
npm install --registry=https://registry.npmjs.org

# 启动服务（首次自动建表 + 种子数据）
npm start            # http://127.0.0.1:3001 ，健康检查 GET /api/health
npm run dev          # 开发模式（node --watch，改代码自动重启）

npm test             # 接口冒烟测试（独立临时库，217 项断言）
npm run seed         # 删除 data/myblog.db 并重建数据库 + 种子数据
```

## 二、演示账号（种子数据，密码已 bcrypt 哈希入库）

| 身份 | 用户名 | 密码 | 说明 |
|---|---|---|---|
| 博主 | `mingrifdw` | `123456` | `BlogID = 1`，方大伟，演示数据主要归属博客 |
| 博主 | `wjn` / `zfq` / `hsm` | `123456` | `BlogID = 2 / 3 / 4` |
| 系统管理员 | `admin` | `admin` | `SuperAdmin = '1'`（超级管理员） |
| 系统管理员 | `mingrisoft` | `123456` | `SuperAdmin = '0'`（普通管理员） |

## 三、目录结构

```
myblog-server/
├─ server.js                  启动入口（监听 127.0.0.1:3001）
├─ package.json               依赖与脚本（start / dev / seed / test）
├─ database/
│  ├─ schema.sql              SQLite 表结构（运行时由 src/db/schema.js 自动执行）
│  └─ schema.mysql.sql        MySQL 8 参考 DDL（文档 9.2）
├─ data/myblog.db             SQLite 数据文件（自动生成，勿提交）
├─ public/uploads/            上传的图片（/uploads/** 静态访问）
├─ scripts/
│  ├─ reset-db.js             重建数据库 + 种子数据（npm run seed）
│  └─ smoke-test.js           217 项接口冒烟测试（npm test）
└─ src/
   ├─ app.js                  Express 装配：JSON、CORS、会话、静态资源、路由、错误处理
   ├─ config.js               端口 / 数据库路径 / 上传限制 / 会话 Cookie / 重置开关
   ├─ db/
   │  ├─ index.js             node:sqlite 封装：all / get / run / tx / 初始化 / 重置
   │  ├─ schema.js            建表 SQL + 索引
   │  ├─ seed.js              种子导入（密码 bcrypt 哈希）
   │  └─ seed-data.json       由前端 seed.js 导出的初始数据（4 博主 / 2 管理员 / 8 分类 / 15 文章 / 24 评论 / 10 留言 / 5 友链 / 4 图片 / 5 联系人）
   ├─ middleware/
   │  ├─ session.js           Cookie 解析、创建 / 销毁会话、更新会话用户名
   │  ├─ auth.js              requireLogin / requireAdmin / scopeBlogId / safeBlog / safeAdmin
   │  └─ error.js             404 与统一错误响应
   ├─ utils/
   │  ├─ response.js          AppError、错误码 CODE、ok()
   │  ├─ http.js              校验 / 分页 / LIKE 转义 / respondList
   │  └─ time.js              YYYY-MM-DD HH:mm、YYYY-MM-DD
   └─ routes/
      ├─ auth.js              /api/auth/**        登录 / 退出 / me
      ├─ blogs.js             /api/blogs/**       查重 / 注册 / 资料 / 改密
      ├─ articles.js          /api/articles/**    文章列表 / 推荐 / 详情 / 上下篇 / 阅读量 / 评论 / 后台增改删
      ├─ replies.js           /api/replies/**     最新评论
      ├─ categories.js        /api/categories/**  分类列表（带 count）
      ├─ messages.js          /api/messages/**    留言列表 / 发表 / 回复 / 删除 / 批量
      ├─ links.js             /api/links/**       友链列表
      ├─ pictures.js          /api/pictures/**    图片列表
      ├─ stats.js             /api/stats/**       统计（全站 / 单博客）
      ├─ upload.js            /api/upload/**      图片上传
      ├─ admin.js             /api/admin/**       分类 / 评论 / 联系人 / 友链 / 图片 / 资料 / 概览 / 重置
      └─ sys.js               /api/sys/**         博客管理（级联删除）/ 管理员管理
```

## 四、接口清单（与对接文档第 6 节一一对应）

> 统一响应包：`{ "code": 0, "message": "ok", "data": ... }`；错误时 `data` 为 `null`，`message` 可直接展示给用户。

| 错误码 | HTTP | 含义 |
|---|---|---|
| 0 | 200 / 201 | 成功 |
| 40000 | 400 | 参数校验失败（message 为中文提示） |
| 40100 | 401 | 未登录 / 会话过期 |
| 40300 | 403 | 无权限（越权 / 非管理员访问 `/api/sys/**`） |
| 40400 | 404 | 资源不存在 |
| 40900 | 409 | 唯一性冲突（用户名 / 分类名重复） |
| 50000 | 500 | 服务器内部错误 |

### 4.1 认证与博主账号

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | `/api/auth/blogger/login` | 公开 | `{ userName, passWord }` → `{ session, blog }`，失败 `40000 用户名或密码错误` |
| POST | `/api/auth/admin/login` | 公开 | `{ userName, passWord }` → `{ session, admin }` |
| POST | `/api/auth/logout` | 公开 | 销毁会话并清 Cookie → `null` |
| GET | `/api/auth/me` | 登录 | 未登录 `40100`；返回 `{ session, blog? }`（博主带 blog） |
| GET | `/api/blogs/check-username?userName=` | 公开 | `{ taken: boolean }` |
| POST | `/api/blogs/register` | 公开 | 校验用户名非空唯一、密码 ≥6 位、邮箱格式；成功直接建立会话并返回新 Blog（不含密码） |
| GET | `/api/blogs`、`/api/blogs/:id` | 公开 | 博主列表 / 单个博主（均不含密码） |
| PUT | `/api/blogs/:id` | 本人 / 管理员 | 修改资料；校验用户名非空且唯一、邮箱格式；改名同步更新会话 |
| PUT | `/api/blogs/:id/password` | 本人 / 管理员 | `{ oldPassword, newPassword }`；原密码错 `当前密码不正确`；新密码 ≥6 位 |

### 4.2 前台文章与首页

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/articles` | 公开 | `cId / blogId / keyword / sort=date\|hit\|re / date / page / pageSize`；**带 page 或 pageSize 返回 `{ list, total, page, pageSize }`，否则返回数组** |
| GET | `/api/articles/recommended?limit=6` | 公开 | `n_iscmd = 1`，`n_date` 倒序 |
| GET | `/api/articles/:id` | 公开 | 详情；不存在 `40400 文章不存在` |
| GET | `/api/articles/:id/neighbors` | 公开 | `{ prev, next }`（按 `n_date` 比较，可为 `null`） |
| POST | `/api/articles/:id/hit` | 公开 | 原子自增 `n_hit = n_hit + 1`，返回 `{ n_hit }` |
| GET | `/api/articles/:id/replies` | 公开 | 评论数组，`r_date` 倒序 |
| GET | `/api/articles/:id/reactions` | 公开 | `{ liked, bookmarked, likeCount, bookmarkCount }`，首次访问签发匿名访客 Cookie `myblog_vid` |
| PUT | `/api/articles/:id/reactions` | 公开 | `{ kind: 'like'\|'bookmark', active: boolean }` 幂等设置点赞/收藏，返回最新互动汇总 |
| POST | `/api/articles/:id/replies` | 公开 | `{ nick, title, content }`；校验昵称 ≤20、标题 ≤30（空则 `无标题`）、内容 ≤300；同步重算 `news.n_re` |
| GET | `/api/replies/latest?limit=5` | 公开 | 最新评论（含 `n_title`） |
| GET | `/api/categories?blogId=` | 公开 | `[{ c_id, c_name, BlogID, count }]` |
| GET | `/api/stats?blogId=` | 公开 | `{ articles, categories, replies, hits, messages, links, pictures, contacts, blogs, admins }` |

### 4.3 留言板、相册与公共信息

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/api/messages` | 公开 | `keyword / status=replied\|unreplied / page / pageSize`，`mdate` 倒序 |
| POST | `/api/messages` | 公开 | `{ nickname, title, homepage, content }`；标题空则 `无标题`；`hf` 初始 `''` |
| GET | `/api/links` | 公开 | 友链数组 |
| GET | `/api/pictures?blogId=` | 公开 | 图片数组 |

### 4.4 博主后台（`/api/admin/**`，需登录）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/admin/categories` | `{ c_name }`；非空 ≤20；同博客重名 `40900 该分类已存在` |
| PUT / DELETE | `/api/admin/categories/:c_id` | 改名（重名校验）；删除后该分类下文章 `c_id` 置 `0`（未分类） |
| GET | `/api/admin/replies` | `n_id / keyword / page / pageSize=8`；仅当前博客文章下的评论，附 `n_title` |
| DELETE | `/api/admin/replies/:r_id` | 删除并重算对应文章 `n_re` |
| POST | `/api/admin/replies/batch-delete` | `{ ids }` → `{ deleted }` |
| GET | `/api/admin/contacts` | `keyword / page / pageSize=8`（匹配 FriendName / Email / MobilePhone / Address / QQ） |
| POST / PUT / DELETE | `/api/admin/contacts`、`/api/admin/contacts/:MessageID` | 姓名非空 ≤20；QQ ≤20 / 手机 ≤20 / 地址 ≤60 |
| POST / PUT / DELETE | `/api/admin/links`、`/api/admin/links/:l_id` | 名称非空 ≤30；网址必须以 `http://` 或 `https://` 开头 |
| POST | `/api/upload` | `multipart/form-data`，字段 `file`；仅 `image/*`、≤5MB → `{ url: "/uploads/xxx.png" }` |
| POST / DELETE | `/api/admin/pictures`、`/api/admin/pictures/:PictureID` | `{ Subject, ImageUrl }`；Subject 空取文件名去扩展名；删除记录时同步清理 `/uploads/` 文件 |
| PUT / DELETE | `/api/messages/:id/reply`、`/api/messages/:id`、`POST /api/messages/batch-delete` | 回复（`hf` 去空白后截断 20 字符）/ 删除 / 批量删除 |
| POST / PUT / DELETE | `/api/articles`、`/api/articles/:id`、`/api/articles/batch-delete` | 新增（`author` 空回填博主 `UserName`，`cId` 空按 0）/ 修改（`n_hit / n_re / n_date / BlogID` 不变）/ 删除（级联删评论） |
| GET | `/api/admin/profile` | 当前作用域博主（不含密码） |
| GET | `/api/admin/dashboard` | `{ stats, recentArticles, recentReplies, recentMessages, charts: { articles, hits, replies } }`（charts 为 24 点累计序列，与前端 `resample` 一致） |
| POST | `/api/admin/reset` | 演示用：全部业务数据恢复种子（`NODE_ENV=production` 时返回 40300 禁用） |

### 4.5 系统管理（`/api/sys/**`，仅 `role = admin`）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/sys/blogs?keyword=` | 博客列表，附 `articleCount`、`hits`，不含密码 |
| DELETE | `/api/sys/blogs/:BlogID` | 级联删除该博客的 `news`、`replay`、`category`、`picture`、`tb_message`；**不删** `message`、`link`；至少保留一个博客 |
| GET | `/api/sys/admins` | 管理员列表（不含密码） |
| POST | `/api/sys/admins` | `{ userName, passWord, superAdmin }`；账号非空 ≤20 且唯一；密码 ≥4 位；`SuperAdmin` 存 `'1'/'0'` |
| DELETE | `/api/sys/admins/:ID` | 禁止删除当前登录账号 / 最后一个超级管理员；删除后其会话立即失效 |

## 五、关键业务规则（与文档第 4.3 节一致，已在冒烟测试中逐项验证）

- **新增 / 删除评论** → 重算 `news.n_re = COUNT(replay WHERE n_id=?)`。
- **阅读量** → `UPDATE news SET n_hit = n_hit + 1` 原子自增。
- **点赞 / 收藏** → 存入 `article_reaction` 表（`UNIQUE(n_id, visitor_id, kind)`，`CHECK kind IN ('like','bookmark')`），按匿名访客 `myblog_vid` 隔离；采用 `INSERT OR IGNORE` / 精确删除实现幂等，删除文章或删除博客时级联清理。
- **删除文章（单 / 批量）** → 同时删除其全部评论；博主只能操作自己博客的文章。
- **删除分类** → 该分类下文章 `c_id` 置 `0`，不删文章。
- **删除博客** → 级联删除文章、评论、分类、图片、联系人；保留留言与友链。
- **后台数据作用域**：博主登录后只能看到 / 操作自己的 `blogId`（忽略查询串里传入的 `blogId`）；系统管理员进入 `/api/admin/**` 时默认作用域为第一个博客，可用 `?blogId=` 指定其他博客。
- **权限**：`/api/sys/**` 仅管理员（博主访问返回 `40300`）；`/api/admin/**` 与 `/api/upload` 需登录；前台只读、发评论、留言、阅读量 +1 对游客开放。
- **字段长度**：文章标题 60 / 作者 20 / 关键词 120；分类名 20；评论昵称 20 / 标题 30 / 内容 300；留言昵称 20 / 标题 30 / 内容 500 / 回复 `hf` 20；友链名称 30；图片说明 30；联系人姓名 20 / QQ 20 / 手机 20 / 地址 60；管理员账号 20。
- **时间格式**：`YYYY-MM-DD HH:mm`（服务器本地时间，定长字符串便于排序）。
- **密码**：bcrypt（10 轮）哈希入库；登录失败恒定提示 `用户名或密码错误`，避免账号枚举。

### 与文档的几处取舍说明

1. **注册 / 改密密码规则**（文档第 11 节待确认项 2）：后端统一按 **≥6 位** 校验（注册页前端 8 位 + 数字 + 符号的组件约束保持不变）。
2. **留言回复 `hf` 超 20 字符**（待确认项 4）：与前端 `store.js` 一致，去除首尾空白后**截断为 20 字符**。
3. **分页**（文档 5.2 方式 A / B 兼容）：不传分页参数返回全量数组（方式 A，前端现有本地分页改动最小）；传 `page` 或 `pageSize` 时返回 `{ list, total, page, pageSize }`（方式 B）。
4. **管理员在 `/admin` 的作用域**（待确认项 1）：默认回落到第一个博客，并额外支持 `?blogId=` 指定。
5. **撤销 / 批量删除**（待确认项 3）：未实现软删除，前端接入后需去掉删除 Toast 的「撤销」入口。
6. **重置数据**（待确认项 6）：`POST /api/admin/reset` 仅在非生产环境开放（`NODE_ENV=production` 时禁用）。
7. **点赞 / 收藏 / 高亮**（6.6 可选增强）：本次未实现，前端继续保留本地 `localStorage` 实现即可。

## 六、与 myblog-vue 前端联调

前端仓库目前用 `localStorage` 模拟数据（`src/data/store.js`），按文档第 8 节改造后即可对接本服务：

1. 在 `myblog-vue/vite.config.js` 的 `server` 中增加代理（同源转发，Cookie 无需跨域处理）：

```js
// vite.config.js
export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': '/src' } },
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:3001', changeOrigin: true },
      '/uploads': { target: 'http://127.0.0.1:3001', changeOrigin: true }
    }
  }
})
```

2. 新建 `src/api/` 封装 `fetch('/api/...', { credentials: 'include' })`：统一判断 `code !== 0` 抛错并 Toast `message`；收到 HTTP 401 跳转 `/login?redirect=<当前完整路径>`。
3. 把 `store.js` 中同名函数（`loginBlog / loginAdmin / listArticles / addReply / …`）改为上述接口调用；认证改用 `GET /api/auth/me` 恢复会话、`POST /api/auth/logout` 退出。
4. 上传：`LxUpload` 选图后 `POST /api/upload`（`FormData`，字段 `file`）拿 `url`，再 `POST /api/admin/pictures` 落库；`/uploads/xxx` 由后端直接托管，`pictureSrc` 的 `/` 开头分支已兼容。

前端未改造前，可直接用 curl / Postman / 本仓库 `npm test` 验证全部接口。

## 七、测试

```bash
npm test
# 结果：通过 217 项，失败 0 项
```

`scripts/smoke-test.js` 使用独立的临时 SQLite 文件与随机端口启动服务，不会污染 `data/myblog.db`。覆盖：

- 文档第 6 节全部接口的正常路径与校验失败文案（第 7 节提示文案逐条核对）；
- 登录 / Cookie 会话 / `/api/auth/me` / 退出 / 注册自动登录；
- 权限：未登录 401、博主访问 `/api/sys/**` 403、跨博客越权 403、管理员可跨博客管理；
- 级联：删除分类文章归类未分类、删除 / 批量删除评论重算 `n_re`、删除 / 批量删除文章级联删评论与互动记录、删除博客级联清理且保留留言 / 友链；
- 点赞与收藏落库：幂等设置、多匿名访客隔离、参数校验、刷新后持久化与级联清理；服务端分页边界与组合筛选；
- 上传：图片成功、非图片 400、超 5MB 400、删除图片记录同步清理文件；
- 系统管理：新增 / 删除管理员（禁止删当前账号与最后一个超管）、至少保留一个博客；
- 统一错误响应（404 路由、非法 JSON、非法 ID、`{ code, message, data }` 结构）。