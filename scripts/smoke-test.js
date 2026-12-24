/**
 * 接口冒烟测试（独立临时数据库，不影响 data/myblog.db）
 * 用法：npm test
 * 覆盖：文档第 6 节全部接口 + 第 10 节验收要点（级联、作用域、权限、校验、上传）
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDb = path.join(os.tmpdir(), `myblog-smoke-${Date.now()}.db`)
process.env.DB_FILE = tmpDb

const { initDatabase, closeDatabase, get } = await import('../src/db/index.js')
const { createApp } = await import('../src/app.js')

initDatabase()
const app = createApp()
const server = await new Promise((resolve) => {
  const s = app.listen(0, '127.0.0.1', () => resolve(s))
})
const base = `http://127.0.0.1:${server.address().port}`

/* ---------------- 测试基础设施 ---------------- */

let pass = 0
const failures = []

function check(name, cond, extra = '') {
  if (cond) {
    pass++
    console.log(`  ✓ ${name}`)
  } else {
    failures.push(name + (extra ? ` → ${extra}` : ''))
    console.log(`  ✗ ${name}${extra ? ` → ${extra}` : ''}`)
  }
}

function section(title) {
  console.log(`\n■ ${title}`)
}

class Client {
  constructor() {
    this.cookies = {}
  }
  get cookie() {
    const keys = Object.keys(this.cookies).sort((a) => (a === 'myblog_sid' ? -1 : 0))
    return keys.map((k) => `${k}=${this.cookies[k]}`).join('; ')
  }
  async req(method, url, { body, rawBody, headers } = {}) {
    const h = { ...(headers || {}) }
    if (this.cookie) h.Cookie = this.cookie
    let payload
    if (rawBody !== undefined) {
      payload = rawBody
    } else if (body instanceof FormData) {
      payload = body
    } else if (body !== undefined) {
      h['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }
    const res = await fetch(base + url, { method, headers: h, body: payload })
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
    for (const c of setCookies) {
      const pair = c.split(';')[0]
      const idx = pair.indexOf('=')
      const k = pair.slice(0, idx).trim()
      const v = pair.slice(idx + 1).trim()
      if (k) {
        if (v) this.cookies[k] = v
        else delete this.cookies[k]
      }
    }
    let json = null
    try {
      json = await res.json()
    } catch {
      // 非 JSON 响应
    }
    return { status: res.status, body: json, json }
  }
  get(url) {
    return this.req('GET', url)
  }
  post(url, body) {
    return this.req('POST', url, { body })
  }
  put(url, body) {
    return this.req('PUT', url, { body })
  }
  del(url) {
    return this.req('DELETE', url)
  }
}

const guest = new Client()
const blogger = new Client() // mingrifdw
const wjn = new Client()
const admin = new Client()
const sysadmin2 = new Client()
const tester = new Client()

const okData = (r) => r.body && r.body.code === 0
const dataOf = (r) => (r.body ? r.body.data : undefined)
const msgOf = (r) => (r.body ? r.body.message : '')

/* ============================================================
 * 1. 公共只读接口
 * ============================================================ */
section('公共只读：文章 / 分类 / 评论 / 统计')
{
  let r = await guest.get('/api/health')
  check('GET /api/health 返回 code=0', okData(r) && dataOf(r).status === 'up')

  r = await guest.get('/api/articles')
  let arr = dataOf(r)
  check('GET /api/articles 返回 15 篇文章数组', okData(r) && Array.isArray(arr) && arr.length === 15, JSON.stringify(arr && arr.length))
  check('文章默认按 n_date 倒序（首篇 n_id=1）', arr[0].n_id === 1 && arr[14].n_id === 15)

  r = await guest.get('/api/articles?page=1&pageSize=6')
  check('分页参数返回 { list, total, page, pageSize }', okData(r) && dataOf(r).list.length === 6 && dataOf(r).total === 15 && dataOf(r).page === 1)

  r = await guest.get('/api/articles?cId=1')
  check('cId=1 只返回该分类文章（4 篇）', okData(r) && dataOf(r).length === 4 && dataOf(r).every((a) => a.c_id === 1))

  r = await guest.get('/api/articles?keyword=' + encodeURIComponent('极夜'))
  check('keyword 匹配标题/关键词/正文/作者', okData(r) && dataOf(r).some((a) => a.n_id === 2))

  r = await guest.get('/api/articles?sort=hit')
  check('sort=hit 按阅读量倒序（n_id=3 最高 214）', okData(r) && dataOf(r)[0].n_id === 3)

  r = await guest.get('/api/articles?sort=re')
  check('sort=re 按评论数倒序（n_id=3 最高 4）', okData(r) && dataOf(r)[0].n_id === 3)

  r = await guest.get('/api/articles?date=2010-02-18')
  check('date=2010-02-18 只返回当天 1 篇', okData(r) && dataOf(r).length === 1 && dataOf(r)[0].n_id === 1)

  r = await guest.get('/api/articles?blogId=2')
  check('blogId=2 返回该博客 2 篇', okData(r) && dataOf(r).length === 2 && dataOf(r).every((a) => a.BlogID === 2))

  r = await guest.get('/api/articles/recommended?limit=6')
  check('推荐文章 6 篇且全部 n_iscmd=1', okData(r) && dataOf(r).length === 6 && dataOf(r).every((a) => a.n_iscmd === 1))
  check('推荐文章按日期倒序', dataOf(r)[0].n_id === 1)

  r = await guest.get('/api/articles/1')
  check('GET /api/articles/1 返回文章详情', okData(r) && dataOf(r).n_title === '态度决定一切')

  r = await guest.get('/api/articles/9999')
  check('不存在的文章返回 404 / code 40400', r.status === 404 && r.body.code === 40400, `status=${r.status} code=${r.body && r.body.code}`)

  r = await guest.get('/api/articles/1/neighbors')
  check('neighbors：prev=2，next=null（第 1 篇最新）', okData(r) && dataOf(r).prev && dataOf(r).prev.n_id === 2 && dataOf(r).next === null)

  r = await guest.get('/api/articles/1/replies')
  check('文章 1 的评论 3 条，按时间倒序', okData(r) && dataOf(r).length === 3 && dataOf(r)[0].r_date >= dataOf(r)[1].r_date)

  r = await guest.get('/api/replies/latest?limit=5')
  check('最新评论 5 条', okData(r) && dataOf(r).length === 5)

  r = await guest.get('/api/categories')
  const cats = dataOf(r)
  check('分类 8 个', okData(r) && cats.length === 8)
  check('分类 count 正确（c_id=1 → 4 篇）', cats.find((c) => c.c_id === 1).count === 4)
  r = await guest.get('/api/categories?blogId=1')
  check('分类按 blogId 过滤（博客 1 有 5 个）', okData(r) && dataOf(r).length === 5)

  r = await guest.get('/api/stats')
  const st = dataOf(r)
  check('GET /api/stats 全站统计', okData(r) && st.articles === 15 && st.categories === 8 && st.replies === 24 && st.hits === 1622 && st.messages === 10 && st.links === 5 && st.pictures === 4 && st.contacts === 5 && st.blogs === 4 && st.admins === 2, JSON.stringify(st))

  r = await guest.get('/api/stats?blogId=1')
  const st1 = dataOf(r)
  check('GET /api/stats?blogId=1 按博客统计', okData(r) && st1.articles === 10 && st1.categories === 5 && st1.replies === 17 && st1.pictures === 2 && st1.contacts === 2, JSON.stringify(st1))
}

section('公共只读：留言 / 友链 / 图片 / 博主')
{
  let r = await guest.get('/api/messages')
  check('留言 10 条，按 mdate 倒序', okData(r) && dataOf(r).length === 10 && dataOf(r)[0].mdate >= dataOf(r)[9].mdate)
  r = await guest.get('/api/messages?status=replied')
  check('status=replied 6 条且 hf 非空', okData(r) && dataOf(r).length === 6 && dataOf(r).every((m) => m.hf.trim() !== ''))
  r = await guest.get('/api/messages?status=unreplied')
  check('status=unreplied 4 条且 hf 为空', okData(r) && dataOf(r).length === 4 && dataOf(r).every((m) => m.hf.trim() === ''))
  r = await guest.get('/api/messages?page=1&pageSize=8')
  check('留言分页 { list 8, total 10 }', okData(r) && dataOf(r).list.length === 8 && dataOf(r).total === 10)

  r = await guest.get('/api/links')
  check('友链 5 条', okData(r) && dataOf(r).length === 5)

  r = await guest.get('/api/pictures')
  check('图片 4 张（全部）', okData(r) && dataOf(r).length === 4)
  r = await guest.get('/api/pictures?blogId=1')
  check('图片 blogId=1 有 2 张', okData(r) && dataOf(r).length === 2 && dataOf(r).every((p) => p.BlogID === 1))

  r = await guest.get('/api/blogs')
  check('GET /api/blogs 返回 4 位博主且不含 PassWord', okData(r) && dataOf(r).length === 4 && dataOf(r).every((b) => !('PassWord' in b)))

  r = await guest.get('/api/blogs/1')
  check('GET /api/blogs/1 返回 mingrifdw 且不含密码', okData(r) && dataOf(r).UserName === 'mingrifdw' && !('PassWord' in dataOf(r)))
  r = await guest.get('/api/blogs/999')
  check('不存在的博客 40400', r.status === 404 && r.body.code === 40400)

  r = await guest.get('/api/blogs/check-username?userName=wjn')
  check('check-username：wjn 已占用', okData(r) && dataOf(r).taken === true)
  r = await guest.get('/api/blogs/check-username?userName=brandnew')
  check('check-username：brandnew 可用', okData(r) && dataOf(r).taken === false)

  r = await guest.get('/api/auth/me')
  check('未登录 GET /api/auth/me → 401 / 40100', r.status === 401 && r.body.code === 40100)
}

/* ============================================================
 * 2. 前台写入（游客）
 * ============================================================ */
section('前台写入：阅读量 / 评论 / 留言')
let addedReplyId = 0
let addedMessageId = 0
{
  let r = await guest.post('/api/articles/1/hit')
  check('POST /api/articles/1/hit → n_hit 129', okData(r) && dataOf(r).n_hit === 129)
  r = await guest.get('/api/articles/1')
  check('阅读量已持久化 +1', dataOf(r).n_hit === 129)

  r = await guest.post('/api/articles/1/replies', { nick: '游客甲', title: '', content: '冒烟测试评论' })
  addedReplyId = dataOf(r) && dataOf(r).r_id
  check('发表评论成功，空标题自动填「无标题」', okData(r) && dataOf(r).r_title === '无标题' && dataOf(r).r_id > 24 && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(dataOf(r).r_date))
  r = await guest.get('/api/articles/1')
  check('发表评论后 n_re 重算为 4', dataOf(r).n_re === 4)
  r = await guest.get('/api/articles/1/replies')
  check('评论列表包含新评论（4 条）', okData(r) && dataOf(r).length === 4)

  r = await guest.post('/api/articles/1/replies', { nick: '', content: 'x' })
  check('评论昵称为空 → 40000「请先填写昵称」', r.status === 400 && msgOf(r) === '请先填写昵称', msgOf(r))
  r = await guest.post('/api/articles/1/replies', { nick: '甲', content: '' })
  check('评论内容为空 → 40000「评论内容不能为空」', r.status === 400 && msgOf(r) === '评论内容不能为空')
  r = await guest.post('/api/articles/1/replies', { nick: '甲', content: 'x'.repeat(301) })
  check('评论内容超 300 字 → 400', r.status === 400)
  r = await guest.post('/api/articles/1/replies', { nick: '甲'.repeat(21), content: 'x' })
  check('昵称超 20 字 → 400', r.status === 400)
  r = await guest.post('/api/articles/9999/replies', { nick: '甲', content: 'x' })
  check('给不存在文章评论 → 404', r.status === 404 && r.body.code === 40400)

  r = await guest.post('/api/messages', { nickname: '游客乙', title: '', homepage: 'http://example.com', content: '冒烟测试留言' })
  addedMessageId = dataOf(r) && dataOf(r).id
  check('发表留言成功，hf 为空串、标题默认「无标题」', okData(r) && dataOf(r).hf === '' && dataOf(r).title === '无标题' && addedMessageId > 10)
  r = await guest.post('/api/messages', { nickname: '', content: 'x' })
  check('留言昵称为空 → 40000「请先填写昵称」', r.status === 400 && msgOf(r) === '请先填写昵称')
  r = await guest.post('/api/messages', { nickname: '乙', content: '' })
  check('留言内容为空 → 40000「留言内容不能为空」', r.status === 400 && msgOf(r) === '留言内容不能为空')
  r = await guest.post('/api/messages', { nickname: '乙', content: 'x'.repeat(501) })
  check('留言超 500 字 → 400', r.status === 400)
  r = await guest.get('/api/messages?keyword=' + encodeURIComponent('游客乙'))
  check('留言按关键词可检索到新留言', okData(r) && dataOf(r).length === 1)

  r = await guest.post('/api/articles', { title: 't', content: 'c' })
  check('未登录新增文章 → 401 / 40100', r.status === 401 && r.body.code === 40100)
  r = await guest.post('/api/admin/categories', { c_name: 'x' })
  check('未登录访问 /api/admin/** → 401', r.status === 401 && r.body.code === 40100)
  r = await guest.get('/api/sys/blogs')
  check('未登录访问 /api/sys/** → 401', r.status === 401 && r.body.code === 40100)
  r = await guest.req('POST', '/api/upload', { body: new FormData() })
  check('未登录上传图片 → 401', r.status === 401 && r.body.code === 40100)
}

/* ============================================================
 * 3. 认证与会话
 * ============================================================ */
section('文章点赞与收藏落库 / 匿名访客隔离 / 服务端分页组合')
{
  const guest2 = new Client()
  let r = await guest.get('/api/articles/1/reactions')
  check('GET 互动状态返回初始零值且签发 myblog_vid Cookie', okData(r) && guest.cookie.includes('myblog_vid=') && dataOf(r).likeCount === 0 && dataOf(r).bookmarkCount === 0 && dataOf(r).liked === false, guest.cookie)

  r = await guest.put('/api/articles/1/reactions', { kind: 'like', active: true })
  check('点赞落库成功：liked=true 且 likeCount=1', okData(r) && dataOf(r).liked === true && dataOf(r).likeCount === 1)
  r = await guest.put('/api/articles/1/reactions', { kind: 'like', active: true })
  check('重复点赞幂等：再次 active=true 不会重复累加（仍为 1）', okData(r) && dataOf(r).likeCount === 1)

  r = await guest.put('/api/articles/1/reactions', { kind: 'bookmark', active: true })
  check('收藏落库成功：bookmarked=true 且 bookmarkCount=1', okData(r) && dataOf(r).bookmarked === true && dataOf(r).bookmarkCount === 1)
  r = await guest.get('/api/articles/1/reactions')
  check('刷新重新查询后点赞与收藏状态仍在（持久化）', dataOf(r).liked === true && dataOf(r).bookmarked === true)

  r = await guest2.get('/api/articles/1/reactions')
  check('不同匿名访客看到全局总数但个人状态独立（guest2 liked=false, likeCount=1）', okData(r) && dataOf(r).liked === false && dataOf(r).likeCount === 1)
  r = await guest2.put('/api/articles/1/reactions', { kind: 'like', active: true })
  check('第二位访客点赞后 likeCount 累加到 2', dataOf(r).likeCount === 2 && dataOf(r).liked === true)

  r = await guest.put('/api/articles/1/reactions', { kind: 'like', active: false })
  check('取消点赞：guest 取消后 likeCount 回到 1（guest2 不受影响）', okData(r) && dataOf(r).liked === false && dataOf(r).likeCount === 1)
  r = await guest.put('/api/articles/1/reactions', { kind: 'like', active: false })
  check('重复取消点赞幂等：likeCount 仍为 1', okData(r) && dataOf(r).likeCount === 1)

  r = await guest.put('/api/articles/1/reactions', { kind: 'star', active: true })
  check('非法互动类型 kind → 400 / 40000', r.status === 400 && r.body.code === 40000, `${r.status}/${msgOf(r)}`)
  r = await guest.put('/api/articles/1/reactions', { kind: 'like', active: 'yes' })
  check('非布尔 active → 400 / 40000', r.status === 400 && r.body.code === 40000)
  r = await guest.get('/api/articles/99999/reactions')
  check('查询不存在文章互动 → 40400', r.status === 404 && r.body.code === 40400)
  r = await guest.put('/api/articles/99999/reactions', { kind: 'like', active: true })
  check('对不存在文章点赞 → 40400', r.status === 404 && r.body.code === 40400)

  const headerClient = new Client()
  r = await headerClient.req('PUT', '/api/articles/1/reactions', { body: { kind: 'like', active: true }, headers: { 'X-Visitor-Id': 'visitor-header-test-01' } })
  check('支持 X-Visitor-Id 请求头写入互动（累计为 2）', okData(r) && dataOf(r).likeCount === 2, JSON.stringify(dataOf(r)))
  await headerClient.req('PUT', '/api/articles/1/reactions', { body: { kind: 'like', active: false }, headers: { 'X-Visitor-Id': 'visitor-header-test-01' } })

  const p1 = dataOf(await guest.get('/api/articles?page=1&pageSize=6'))
  const p2 = dataOf(await guest.get('/api/articles?page=2&pageSize=6'))
  const p3 = dataOf(await guest.get('/api/articles?page=3&pageSize=6'))
  const p1Ids = new Set(p1.list.map((a) => a.n_id))
  check('第 1/2/3 页分页正确且页间无重复（6 + 6 + 3 = 15）', p1.list.length === 6 && p2.list.length === 6 && p3.list.length === 3 && p2.list.every((a) => !p1Ids.has(a.n_id)))
  r = await guest.get('/api/articles?page=1&pageSize=3&sort=hit')
  check('sort=hit 与服务端分页组合：首篇为阅读量最高的 n_id=3', okData(r) && dataOf(r).list[0].n_id === 3 && dataOf(r).list.length === 3 && dataOf(r).total === 15)
  r = await guest.get('/api/articles?page=1&pageSize=2&cId=1&sort=hit')
  check('cId 与 sort 及 pageSize 组合筛选生效', okData(r) && dataOf(r).list.every((a) => a.c_id === 1) && dataOf(r).total === 4 && dataOf(r).pageSize === 2)
  r = await guest.get('/api/articles?page=0&pageSize=500')
  check('非法分页参数自动归一化（page≥1，pageSize≤100）', okData(r) && dataOf(r).page === 1 && dataOf(r).pageSize === 100)
}

section('认证：登录 / 会话 / 退出')
{
  let r = await blogger.post('/api/auth/blogger/login', { userName: 'mingrifdw', passWord: 'wrong' })
  check('博主密码错误 → 40000「用户名或密码错误」', r.status === 400 && msgOf(r) === '用户名或密码错误')
  r = await blogger.post('/api/auth/blogger/login', { userName: '', passWord: 'x' })
  check('登录用户名为空 → 40000「请输入用户名」', r.status === 400 && msgOf(r) === '请输入用户名')
  r = await blogger.post('/api/auth/blogger/login', { userName: 'mingrifdw', passWord: '' })
  check('登录密码为空 → 40000「请输入密码」', r.status === 400 && msgOf(r) === '请输入密码')

  r = await blogger.post('/api/auth/blogger/login', { userName: 'mingrifdw', passWord: '123456' })
  const bd = dataOf(r)
  check('博主登录成功：session 结构符合文档', okData(r) && bd.session.userName === 'mingrifdw' && bd.session.role === 'blogger' && bd.session.blogId === 1 && bd.session.superAdmin === null)
  check('登录响应 blog 不含 PassWord', bd.blog && !('PassWord' in bd.blog) && bd.blog.ReallyName === '方大伟')
  check('登录后写入 HttpOnly Cookie', blogger.cookie.startsWith('myblog_sid='))

  r = await blogger.get('/api/auth/me')
  check('GET /api/auth/me 恢复博主会话', okData(r) && dataOf(r).session.role === 'blogger' && dataOf(r).blog.BlogID === 1 && !('PassWord' in dataOf(r).blog))

  r = await admin.post('/api/auth/admin/login', { userName: 'admin', passWord: 'admin' })
  check('管理员登录成功：role=admin、superAdmin=1', okData(r) && dataOf(r).session.role === 'admin' && dataOf(r).session.superAdmin === '1' && dataOf(r).session.blogId === null)
  check('管理员响应不含 PassWord', dataOf(r).admin && !('PassWord' in dataOf(r).admin))
  r = await admin.get('/api/auth/me')
  check('管理员 /api/auth/me 返回 session（无 blog）', okData(r) && dataOf(r).session.role === 'admin')

  r = await wjn.post('/api/auth/blogger/login', { userName: 'wjn', passWord: '123456' })
  check('博主 wjn 登录成功（blogId=2）', okData(r) && dataOf(r).session.blogId === 2)

  // 退出
  const temp = new Client()
  await temp.post('/api/auth/blogger/login', { userName: 'wjn', passWord: '123456' })
  r = await temp.post('/api/auth/logout')
  check('POST /api/auth/logout 返回 code=0', okData(r) && dataOf(r) === null)
  r = await temp.get('/api/auth/me')
  check('退出后 /api/auth/me → 401（服务端会话已删除）', r.status === 401 && r.body.code === 40100, `status=${r.status}`)
}

/* ============================================================
 * 4. 博主后台（/api/admin/**）
 * ============================================================ */
section('博主后台：个人资料 / 概览 / 分类')
let newCategoryId = 0
{
  let r = await blogger.get('/api/admin/profile')
  check('GET /api/admin/profile 返回本人博客（不含密码）', okData(r) && dataOf(r).BlogID === 1 && !('PassWord' in dataOf(r)))

  r = await blogger.get('/api/admin/dashboard')
  const d = dataOf(r)
  check('GET /api/admin/dashboard 聚合数据', okData(r) && d.stats.articles === 10 && d.recentArticles.length === 5 && d.recentReplies.length === 5 && d.recentMessages.length === 5)
  check('dashboard.charts 为 24 点累计序列', d.charts.articles.length === 24 && d.charts.hits.length === 24 && d.charts.replies.length === 24 && d.charts.articles[0] === 1 && d.charts.articles[23] === 10)

  r = await blogger.post('/api/admin/categories', { c_name: '  ' })
  check('分类名为空 → 40000「分类名称不能为空」', r.status === 400 && msgOf(r) === '分类名称不能为空')
  r = await blogger.post('/api/admin/categories', { c_name: 'x'.repeat(21) })
  check('分类名超 20 字 → 400', r.status === 400)
  r = await blogger.post('/api/admin/categories', { c_name: '心情' })
  check('同名分类 → 409 / 40900「该分类已存在」', r.status === 409 && r.body.code === 40900 && msgOf(r) === '该分类已存在', `${r.status}/${msgOf(r)}`)

  r = await blogger.post('/api/admin/categories', { c_name: '冒烟分类' })
  newCategoryId = dataOf(r) && dataOf(r).c_id
  check('新增分类成功（c_id=9, BlogID=1）', okData(r) && newCategoryId === 9 && dataOf(r).BlogID === 1, JSON.stringify(dataOf(r)))

  r = await blogger.put(`/api/admin/categories/${newCategoryId}`, { c_name: '冒烟分类改' })
  check('修改分类名称成功', okData(r) && dataOf(r).c_name === '冒烟分类改')
  r = await blogger.put(`/api/admin/categories/${newCategoryId}`, { c_name: '日志' })
  check('改名为已存在分类 → 40900「该分类已存在」', r.status === 409 && msgOf(r) === '该分类已存在')
  r = await blogger.put('/api/admin/categories/9999', { c_name: 'x' })
  check('修改不存在分类 → 40400', r.status === 404 && r.body.code === 40400)

  // 不同博客允许同名分类
  r = await wjn.post('/api/admin/categories', { c_name: '心情' })
  check('不同博客允许同名分类（wjn 新增「心情」成功）', okData(r) && dataOf(r).BlogID === 2, `${r.status}/${msgOf(r)}`)
  if (okData(r)) await wjn.del(`/api/admin/categories/${dataOf(r).c_id}`)
}

section('博主后台：文章 CRUD')
let newArticleId = 0
{
  let r = await blogger.post('/api/articles', { title: '', content: 'c' })
  check('文章标题为空 → 40000「标题不能为空」', r.status === 400 && msgOf(r) === '标题不能为空')
  r = await blogger.post('/api/articles', { title: 't', content: '  ' })
  check('文章正文为空 → 40000「正文不能为空」', r.status === 400 && msgOf(r) === '正文不能为空')
  r = await blogger.post('/api/articles', { title: 'x'.repeat(61), content: 'c' })
  check('文章标题超 60 字 → 400', r.status === 400)

  r = await blogger.post('/api/articles', { title: '冒烟测试文章', author: '', cId: newCategoryId, key: '测试关键词', content: '第一段\n\n第二段', isCmd: 1 })
  newArticleId = dataOf(r) && dataOf(r).n_id
  const a = dataOf(r)
  check('新增文章成功（n_id=16, BlogID=1）', okData(r) && newArticleId === 16 && a.BlogID === 1, JSON.stringify(a))
  check('author 留空回填当前博主 UserName', a.n_author === 'mingrifdw')
  check('新文章 n_hit=0 / n_re=0 / n_iscmd=1 / c_id 正确', a.n_hit === 0 && a.n_re === 0 && a.n_iscmd === 1 && a.c_id === newCategoryId)
  check('n_date 由服务端生成 YYYY-MM-DD HH:mm', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(a.n_date))

  r = await blogger.put(`/api/articles/${newArticleId}`, { title: '冒烟测试文章（改）', content: '更新的正文', cId: 0, isCmd: 0 })
  const upd = dataOf(r)
  check('修改文章成功且 n_date / BlogID / n_hit / n_re 不变', okData(r) && upd.n_title === '冒烟测试文章（改）' && upd.n_content === '更新的正文' && upd.c_id === 0 && upd.n_iscmd === 0 && upd.n_date === a.n_date && upd.BlogID === 1)

  // 越权：wjn 不能改 / 删 mingrifdw 的文章
  r = await wjn.put('/api/articles/1', { title: 'hack' })
  check('博主修改他人文章 → 403 / 40300', r.status === 403 && r.body.code === 40300, `status=${r.status}`)
  r = await wjn.del('/api/articles/1')
  check('博主删除他人文章 → 403 / 40300', r.status === 403 && r.body.code === 40300)

  // 文章数变化：全站应 16 篇
  r = await guest.get('/api/stats')
  check('新增文章后 stats.articles = 16', dataOf(r).articles === 16)
}

section('博主后台：评论管理')
{
  let r = await blogger.get('/api/admin/replies?page=1&pageSize=8')
  check('GET /api/admin/replies 默认分页 8 条（博客 1 共 18 条：17+新增1）', okData(r) && dataOf(r).list.length === 8 && dataOf(r).total === 18, JSON.stringify({ l: dataOf(r)?.list?.length, t: dataOf(r)?.total }))
  check('后台评论带文章标题 n_title', dataOf(r).list[0].n_title)

  r = await blogger.get('/api/admin/replies')
  check('不传分页参数返回完整数组（18 条）', okData(r) && Array.isArray(dataOf(r)) && dataOf(r).length === 18)

  r = await blogger.get('/api/admin/replies?n_id=1')
  check('后台评论按文章筛选（n_id=1 共 4 条）', okData(r) && dataOf(r).length === 4)
  r = await blogger.get('/api/admin/replies?keyword=' + encodeURIComponent('游客甲'))
  check('后台评论关键词筛选（匹配 r_nick）', okData(r) && dataOf(r).length === 1 && dataOf(r)[0].r_nick === '游客甲')

  r = await wjn.get('/api/admin/replies?n_id=1')
  check('评论作用域隔离：wjn 看不到博客 1 的评论', okData(r) && dataOf(r).length === 0)

  r = await wjn.del(`/api/admin/replies/${addedReplyId}`)
  check('wjn 删除他人文章下的评论 → 403', r.status === 403 && r.body.code === 40300)

  r = await blogger.del(`/api/admin/replies/${addedReplyId}`)
  check('删除评论成功', okData(r) && dataOf(r) === null)
  r = await guest.get('/api/articles/1')
  check('删除评论后 n_re 重算为 3', dataOf(r).n_re === 3)

  // 批量删除：给文章 2 新增 2 条评论再批量删
  const c1 = dataOf(await guest.post('/api/articles/2/replies', { nick: '批删1', title: 't1', content: '批量删除测试1' }))
  const c2 = dataOf(await guest.post('/api/articles/2/replies', { nick: '批删2', title: 't2', content: '批量删除测试2' }))
  r = await blogger.post('/api/admin/replies/batch-delete', { ids: [c1.r_id, c2.r_id, 999999] })
  check('批量删除评论返回 { deleted: 2 }（忽略不存在 ID）', okData(r) && dataOf(r).deleted === 2, JSON.stringify(dataOf(r)))
  r = await guest.get('/api/articles/2')
  check('批量删除评论后文章 2 的 n_re 回到 2', dataOf(r).n_re === 2)
  r = await blogger.post('/api/admin/replies/batch-delete', { ids: [] })
  check('批量删除空 ids → 400', r.status === 400)
}

section('博主后台：联系人 / 友链')
let newContactId = 0
let newLinkId = 0
{
  let r = await blogger.get('/api/admin/contacts')
  check('GET /api/admin/contacts 返回本人 2 个联系人', okData(r) && dataOf(r).length === 2 && dataOf(r).every((c) => c.BlogID === 1))

  r = await blogger.get('/api/admin/contacts?keyword=' + encodeURIComponent('李红'))
  check('联系人关键词搜索', okData(r) && dataOf(r).length === 1 && dataOf(r)[0].FriendName === '李红')

  r = await wjn.get('/api/admin/contacts?blogId=1')
  check('联系人作用域：wjn 传 blogId=1 仍只能看自己的（1 条）', okData(r) && dataOf(r).length === 1 && dataOf(r)[0].BlogID === 2)

  r = await blogger.post('/api/admin/contacts', { FriendName: '', Sex: '男' })
  check('联系人姓名为空 → 40000「姓名不能为空」', r.status === 400 && msgOf(r) === '姓名不能为空')
  r = await blogger.post('/api/admin/contacts', { FriendName: '冒烟联系人', Sex: '女', Birthday: '2000-01-02', QQ: '123456', Email: 'smoke@example.com', MobilePhone: '13800001111', Address: '测试地址' })
  newContactId = dataOf(r) && dataOf(r).MessageID
  check('新增联系人成功（MessageID=6, BlogID=1）', okData(r) && newContactId === 6 && dataOf(r).BlogID === 1 && dataOf(r).Sex === '女')
  r = await blogger.put(`/api/admin/contacts/${newContactId}`, { FriendName: '冒烟联系人改', QQ: '654321' })
  check('修改联系人成功（保留未传字段）', okData(r) && dataOf(r).FriendName === '冒烟联系人改' && dataOf(r).QQ === '654321' && dataOf(r).Email === 'smoke@example.com')
  r = await wjn.put(`/api/admin/contacts/${newContactId}`, { FriendName: 'hack' })
  check('博主修改他人联系人 → 403', r.status === 403 && r.body.code === 40300)
  r = await blogger.del(`/api/admin/contacts/${newContactId}`)
  check('删除联系人成功', okData(r) && dataOf(r) === null)

  // 友链（全站公共）
  r = await blogger.post('/api/admin/links', { l_name: '', l_url: 'http://a.com' })
  check('友链名称为空 → 40000「请填写网站名称」', r.status === 400 && msgOf(r) === '请填写网站名称')
  r = await blogger.post('/api/admin/links', { l_name: '冒烟链接', l_url: 'ftp://a.com' })
  check('友链网址非 http(s) → 40000「网址需以 http:// 或 https:// 开头」', r.status === 400 && msgOf(r) === '网址需以 http:// 或 https:// 开头')
  r = await blogger.post('/api/admin/links', { l_name: '冒烟链接', l_url: 'https://smoke.example.com' })
  newLinkId = dataOf(r) && dataOf(r).l_id
  check('新增友链成功（l_id=6）', okData(r) && newLinkId === 6, JSON.stringify(dataOf(r)))
  r = await wjn.get('/api/links')
  check('友链全站共享：wjn 能看到新增的 6 条', okData(r) && dataOf(r).length === 6)
  r = await wjn.put(`/api/admin/links/${newLinkId}`, { l_name: '冒烟链接改', l_url: 'http://smoke2.example.com' })
  check('修改友链成功（其他博客管理员也可改）', okData(r) && dataOf(r).l_name === '冒烟链接改')
  r = await blogger.del(`/api/admin/links/${newLinkId}`)
  check('删除友链成功', okData(r) && dataOf(r) === null)
}

section('留言管理（后台）')
{
  let r = await guest.post('/api/messages', { nickname: '待删留言', title: '标题', homepage: '', content: '用于批量删除测试' })
  const mid = dataOf(r).id
  r = await guest.post('/api/messages', { nickname: '待删留言2', title: '标题', homepage: '', content: '用于批量删除测试2' })
  const mid2 = dataOf(r).id

  let r2 = await blogger.put(`/api/messages/${addedMessageId}/reply`, { hf: '  这是一条超过二十个字符的回复内容用于验证截断逻辑  ' })
  check('回复留言：hf 截断为 20 字符', okData(r2) && dataOf(r2).hf.length === 20, JSON.stringify(dataOf(r2)?.hf))
  r2 = await guest.put(`/api/messages/${addedMessageId}/reply`, { hf: 'x' })
  check('游客回复留言 → 401', r2.status === 401 && r2.body.code === 40100)
  r2 = await blogger.put('/api/messages/99999/reply', { hf: 'x' })
  check('回复不存在留言 → 40400', r2.status === 404 && r2.body.code === 40400)

  r = await wjn.post('/api/messages/batch-delete', { ids: [mid, mid2] })
  check('批量删除留言返回 { deleted: 2 }', okData(r) && dataOf(r).deleted === 2)
  r = await guest.get('/api/messages?keyword=' + encodeURIComponent('待删留言'))
  check('批量删除后查不到对应留言', okData(r) && dataOf(r).length === 0)
  r = await wjn.del('/api/messages/99999')
  check('删除不存在留言 → 40400', r.status === 404 && r.body.code === 40400)
}

section('图片上传与图片管理')
let uploadedUrl = ''
{
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  let fd = new FormData()
  fd.append('file', new Blob([png], { type: 'image/png' }), 'dot.png')
  let r = await blogger.req('POST', '/api/upload', { body: fd })
  uploadedUrl = dataOf(r) && dataOf(r).url
  check('POST /api/upload 上传 PNG 成功并返回 url', okData(r) && /^\/uploads\/.+\.png$/.test(uploadedUrl), JSON.stringify(dataOf(r)))
  let raw = await fetch(base + uploadedUrl)
  check('上传后的图片可通过 url 访问（200）', raw.status === 200)

  fd = new FormData()
  fd.append('file', new Blob(['not an image'], { type: 'text/plain' }), 'a.txt')
  r = await blogger.req('POST', '/api/upload', { body: fd })
  check('非图片文件 → 40000「只能上传图片文件」', r.status === 400 && msgOf(r) === '只能上传图片文件', `${r.status}/${msgOf(r)}`)

  fd = new FormData()
  fd.append('file', new Blob([Buffer.alloc(5 * 1024 * 1024 + 10)], { type: 'image/png' }), 'big.png')
  r = await blogger.req('POST', '/api/upload', { body: fd })
  check('超过 5MB → 40000「图片大小不能超过 5MB」', r.status === 400 && msgOf(r) === '图片大小不能超过 5MB', `${r.status}/${msgOf(r)}`)

  r = await guest.post('/api/admin/pictures', { ImageUrl: uploadedUrl })
  check('未登录新增图片 → 401', r.status === 401)

  r = await blogger.post('/api/admin/pictures', { Subject: '', ImageUrl: uploadedUrl })
  const pic = dataOf(r)
  check('新增图片记录：Subject 默认取文件名去扩展名', okData(r) && pic.PictureID === 5 && pic.BlogID === 1 && pic.Subject.length > 0, JSON.stringify(pic))
  r = await guest.get('/api/pictures?blogId=1')
  check('博客 1 图片数量变为 3', okData(r) && dataOf(r).length === 3)

  r = await wjn.del(`/api/admin/pictures/${pic.PictureID}`)
  check('wjn 删除他人图片 → 403', r.status === 403 && r.body.code === 40300)
  r = await blogger.del(`/api/admin/pictures/${pic.PictureID}`)
  check('删除图片记录成功', okData(r) && dataOf(r) === null)
  raw = await fetch(base + uploadedUrl)
  check('删除记录时同步清理上传的文件（404）', raw.status === 404, `status=${raw.status}`)
}

section('分类删除级联：文章归入未分类（c_id=0）')
{
  await blogger.put(`/api/articles/${newArticleId}`, { cId: newCategoryId })
  let r = await guest.get(`/api/articles/${newArticleId}`)
  check('删除分类前文章 16 属于新分类', okData(r) && dataOf(r).c_id === newCategoryId)

  r = await wjn.del(`/api/admin/categories/${newCategoryId}`)
  check('wjn 删除他人分类 → 403', r.status === 403 && r.body.code === 40300)

  r = await blogger.del(`/api/admin/categories/${newCategoryId}`)
  check('删除分类成功', okData(r) && dataOf(r) === null)
  r = await guest.get(`/api/articles/${newArticleId}`)
  check('分类删除后文章仍在，c_id 置 0', okData(r) && dataOf(r).c_id === 0)
  r = await guest.get(`/api/categories?blogId=1`)
  check('分类数量回到 5', okData(r) && dataOf(r).length === 5)
}

section('文章删除与批量删除（级联删除评论）')
{
  let r = await guest.post(`/api/articles/${newArticleId}/replies`, { nick: '级联测试', title: 'x', content: '随文章一起删除' })
  const rid = dataOf(r).r_id
  await guest.put(`/api/articles/${newArticleId}/reactions`, { kind: 'like', active: true })
  await guest.put(`/api/articles/${newArticleId}/reactions`, { kind: 'bookmark', active: true })
  r = await blogger.del(`/api/articles/${newArticleId}`)
  check('删除文章成功', okData(r) && dataOf(r) === null)
  r = await guest.get(`/api/articles/${newArticleId}`)
  check('被删文章返回 40400', r.status === 404 && r.body.code === 40400)
  r = await guest.get(`/api/articles/${newArticleId}/replies`)
  check('被删文章的评论接口返回 40400', r.status === 404)
  r = await blogger.get('/api/admin/replies?keyword=' + encodeURIComponent('级联测试'))
  check('文章删除后其评论一并级联删除', okData(r) && dataOf(r).length === 0, `rid=${rid}`)
  check('文章删除后其点赞与收藏记录一并级联删除', get('SELECT COUNT(*) AS c FROM article_reaction WHERE n_id = ?', newArticleId).c === 0)

  // 批量删除
  const a1 = dataOf(await blogger.post('/api/articles', { title: '批删文章1', content: 'c1' }))
  const a2 = dataOf(await blogger.post('/api/articles', { title: '批删文章2', content: 'c2' }))
  await guest.post(`/api/articles/${a1.n_id}/replies`, { nick: 'x', title: 'x', content: 'x' })
  await guest.put(`/api/articles/${a1.n_id}/reactions`, { kind: 'like', active: true })
  await guest.put(`/api/articles/${a2.n_id}/reactions`, { kind: 'bookmark', active: true })
  r = await blogger.post('/api/articles/batch-delete', { ids: [a1.n_id, a2.n_id, 999999] })
  check('批量删除文章返回 { deleted: 2 }', okData(r) && dataOf(r).deleted === 2, JSON.stringify(dataOf(r)))
  check('批量删除文章后其互动记录一并清理', get('SELECT COUNT(*) AS c FROM article_reaction WHERE n_id IN (?, ?)', a1.n_id, a2.n_id).c === 0)
  r = await guest.get('/api/stats')
  check('批量删除后文章总数回到 15', dataOf(r).articles === 15 && dataOf(r).replies === 24, JSON.stringify({ a: dataOf(r).articles, r: dataOf(r).replies }))
  r = await blogger.post('/api/articles/batch-delete', { ids: [] })
  check('批量删除文章空 ids → 400', r.status === 400)

  // wjn 的批量删除不影响 mingrifdw 的文章
  const before = (await guest.get('/api/stats')).body.data.articles
  r = await wjn.post('/api/articles/batch-delete', { ids: [1, 2] })
  check('wjn 批量删除他人文章：deleted=0，文章不受影响', okData(r) && dataOf(r).deleted === 0 && (await guest.get('/api/stats')).body.data.articles === before)
}

/* ============================================================
 * 5. 账号：注册 / 资料 / 改密 / 重置
 * ============================================================ */
section('博主注册 / 资料 / 改密 / 重置')
{
  let r = await guest.post('/api/blogs/register', { userName: '', passWord: '123456' })
  check('注册用户名为空 → 40000「用户名不能为空」', r.status === 400 && msgOf(r) === '用户名不能为空')
  r = await guest.post('/api/blogs/register', { userName: 'wjn', passWord: '123456' })
  check('注册已存在用户名 → 409 / 40900「该用户名已被注册」', r.status === 409 && r.body.code === 40900 && msgOf(r) === '该用户名已被注册')
  r = await guest.post('/api/blogs/register', { userName: 'tester', passWord: '123456', email: 'bad-email' })
  check('注册邮箱格式错误 → 400「邮箱格式不正确，例如 name@example.com」', r.status === 400 && msgOf(r) === '邮箱格式不正确，例如 name@example.com')
  r = await guest.post('/api/blogs/register', { userName: 'tester', passWord: '123' })
  check('注册密码过短 → 400「密码至少 6 位」', r.status === 400 && msgOf(r) === '密码至少 6 位')

  r = await tester.post('/api/blogs/register', { userName: 'tester', passWord: '123456', reallyName: '测试员', email: 'tester@example.com', sex: '女', subject: '测试博客' })
  const nb = dataOf(r)
  check('注册成功返回新 Blog（BlogID=5，不含 PassWord，RegTime 为今天）', okData(r) && nb.BlogID === 5 && !('PassWord' in nb) && /^\d{4}-\d{2}-\d{2}$/.test(nb.RegTime) && nb.ReallyName === '测试员', JSON.stringify(nb))
  r = await tester.get('/api/auth/me')
  check('注册后自动建立会话（role=blogger, blogId=5）', okData(r) && dataOf(r).session.role === 'blogger' && dataOf(r).session.blogId === 5)

  r = await guest.get('/api/blogs/check-username?userName=tester')
  check('新用户名查重：taken=true', okData(r) && dataOf(r).taken === true)

  // 新博主后台默认值
  r = await tester.get('/api/admin/dashboard')
  check('新博主后台 stats 全为 0', okData(r) && dataOf(r).stats.articles === 0 && dataOf(r).stats.categories === 0)
  r = await tester.post('/api/admin/categories', { c_name: '测试' })
  check('新博主可新增分类', okData(r) && dataOf(r).blogID !== 0 && dataOf(r).BlogID === 5)

  // 资料修改
  r = await tester.put('/api/blogs/5', { UserName: '', ReallyName: 'x' })
  check('修改资料用户名为空 → 400「用户名不能为空」', r.status === 400 && msgOf(r) === '用户名不能为空')
  r = await tester.put('/api/blogs/5', { UserName: 'tester2', Email: 'bad' })
  check('修改资料邮箱格式错 → 400「邮箱格式不正确」', r.status === 400 && msgOf(r) === '邮箱格式不正确')
  r = await tester.put('/api/blogs/5', { UserName: 'tester2', ReallyName: '测试员二号', Email: 't2@example.com', Subject: '新主题' })
  check('修改资料成功且会话 userName 同步更新', okData(r) && dataOf(r).UserName === 'tester2' && dataOf(r).ReallyName === '测试员二号')
  r = await tester.get('/api/auth/me')
  check('/api/auth/me 反映新用户名 tester2', okData(r) && dataOf(r).session.userName === 'tester2')
  r = await tester.put('/api/blogs/5', { UserName: 'mingrifdw' })
  check('改成已被占用的用户名 → 409「该用户名已被注册」', r.status === 409 && msgOf(r) === '该用户名已被注册')
  r = await tester.put('/api/blogs/1', { ReallyName: 'hack' })
  check('修改他人资料 → 403', r.status === 403 && r.body.code === 40300)

  // 改密
  r = await tester.put('/api/blogs/5/password', { oldPassword: 'wrong', newPassword: 'abcdef' })
  check('原密码错误 → 400「当前密码不正确」', r.status === 400 && msgOf(r) === '当前密码不正确')
  r = await tester.put('/api/blogs/5/password', { oldPassword: '123456', newPassword: '123' })
  check('新密码不足 6 位 → 400「新密码至少 6 位」', r.status === 400 && msgOf(r) === '新密码至少 6 位')
  r = await tester.put('/api/blogs/5/password', { oldPassword: '123456', newPassword: 'newpass1' })
  check('修改密码成功', okData(r) && dataOf(r) === null)
  const t2 = new Client()
  r = await t2.post('/api/auth/blogger/login', { userName: 'tester2', passWord: 'newpass1' })
  check('新密码可登录、旧密码失效', okData(r), msgOf(r))
  r = await t2.post('/api/auth/blogger/login', { userName: 'tester2', passWord: '123456' })
  check('旧密码登录失败', r.status === 400 && msgOf(r) === '用户名或密码错误')

  // 重置演示数据
  r = await tester.post('/api/admin/reset')
  check('POST /api/admin/reset 恢复为种子数据', okData(r))
  r = await guest.get('/api/stats')
  check('重置后：博客 4、文章 15、分类 8、留言 10、评论 24', dataOf(r).blogs === 4 && dataOf(r).articles === 15 && dataOf(r).categories === 8 && dataOf(r).messages === 10 && dataOf(r).replies === 24, JSON.stringify(dataOf(r)))
  r = await guest.get('/api/blogs/check-username?userName=tester2')
  check('重置后注册的 tester2 已不存在', okData(r) && dataOf(r).taken === false)

  // 重置也复原了文章 1 阅读量
  r = await guest.get('/api/articles/1')
  check('重置后文章 1 阅读量恢复 128', dataOf(r).n_hit === 128)
}

/* ============================================================
 * 6. 系统管理（/api/sys/**）
 * ============================================================ */
section('系统管理：权限 / 博客 / 管理员')
{
  let r = await blogger.get('/api/sys/blogs')
  check('博主访问 /api/sys/blogs → 403 / 40300', r.status === 403 && r.body.code === 40300)
  r = await wjn.post('/api/sys/admins', { userName: 'x', passWord: '1234' })
  check('博主新增管理员 → 403', r.status === 403 && r.body.code === 40300)

  r = await admin.get('/api/sys/blogs')
  let blogs = dataOf(r)
  check('管理员 GET /api/sys/blogs 返回 4 个博客（含 articleCount / hits，无密码）', okData(r) && blogs.length === 4 && blogs.every((b) => !('PassWord' in b) && typeof b.articleCount === 'number' && typeof b.hits === 'number'))
  check('博客 1 的 articleCount=10', blogs.find((b) => b.BlogID === 1).articleCount === 10)
  r = await admin.get('/api/sys/blogs?keyword=' + encodeURIComponent('mingrifdw'))
  check('sys/blogs 关键词过滤', okData(r) && dataOf(r).length === 1)

  r = await admin.get('/api/sys/admins')
  check('GET /api/sys/admins 返回 2 位管理员且不含密码', okData(r) && dataOf(r).length === 2 && dataOf(r).every((a) => !('PassWord' in a)))

  r = await admin.post('/api/sys/admins', { userName: '', passWord: '1234' })
  check('新增管理员账号为空 → 400「账号不能为空」', r.status === 400 && msgOf(r) === '账号不能为空')
  r = await admin.post('/api/sys/admins', { userName: 'admin', passWord: '1234' })
  check('新增管理员账号重复 → 409「该账号已存在」', r.status === 409 && msgOf(r) === '该账号已存在')
  r = await admin.post('/api/sys/admins', { userName: 'sysadmin2', passWord: '12' })
  check('新增管理员密码过短 → 400「密码至少 4 位」', r.status === 400 && msgOf(r) === '密码至少 4 位')
  r = await admin.post('/api/sys/admins', { userName: 'sysadmin2', passWord: '1234', superAdmin: '0' })
  const na = dataOf(r)
  check('新增管理员成功（SuperAdmin=0，不含密码）', okData(r) && na.ID === 3 && na.SuperAdmin === '0' && !('PassWord' in na))

  r = await sysadmin2.post('/api/auth/admin/login', { userName: 'sysadmin2', passWord: '1234' })
  check('新管理员可登录（superAdmin=0）', okData(r) && dataOf(r).session.superAdmin === '0')

  r = await sysadmin2.del(`/api/sys/admins/${na.ID}`)
  check('不能删除当前登录账号', r.status === 400 && msgOf(r) === '不能删除当前登录账号', msgOf(r))
  r = await sysadmin2.del('/api/sys/admins/1')
  check('不能删除最后一个超级管理员', r.status === 400 && msgOf(r) === '不能删除最后一个超级管理员', msgOf(r))
  r = await admin.del(`/api/sys/admins/${na.ID}`)
  check('超级管理员删除普通管理员成功', okData(r) && dataOf(r) === null)
  r = await sysadmin2.get('/api/auth/me')
  check('被删管理员会话失效（401）', r.status === 401 && r.body.code === 40100, `status=${r.status}`)

  // 删除博客级联
  r = await admin.del('/api/sys/blogs/4') // hsm 的博客：1 篇文章（n_id=10，2 条评论）、1 个分类、1 张图、1 个联系人
  check('删除博客 4 成功', okData(r) && dataOf(r) === null)
  r = await guest.get('/api/stats')
  const s = dataOf(r)
  check('删除博客后：blogs=3，文章/评论/分类/图片/联系人均级联减少', s.blogs === 3 && s.articles === 14 && s.replies === 22, JSON.stringify(s))
  check('留言、友链不受删除博客影响', s.messages === 10 && s.links === 5)
  r = await guest.get('/api/articles/10')
  check('博客 4 的文章已删除（404）', r.status === 404)
  r = await guest.get('/api/pictures?blogId=4')
  check('博客 4 的图片已删除', okData(r) && dataOf(r).length === 0)
  r = await guest.get('/api/stats')
  check('博客 4 的联系人已级联删除（全站联系人 5→4）', dataOf(r).contacts === 4 && dataOf(r).links === 5, JSON.stringify({ contacts: dataOf(r).contacts, links: dataOf(r).links }))
  r = await guest.get('/api/categories?blogId=4')
  check('博客 4 的分类已级联删除', okData(r) && dataOf(r).length === 0)

  r = await admin.del('/api/sys/blogs/999')
  check('删除不存在博客 → 40400', r.status === 404 && r.body.code === 40400)

  // 至少保留一个博客
  await admin.del('/api/sys/blogs/3')
  await admin.del('/api/sys/blogs/2')
  r = await admin.del('/api/sys/blogs/1')
  check('只剩一个博客时禁止删除 → 400「至少保留一个博客，无法删除」', r.status === 400 && msgOf(r) === '至少保留一个博客，无法删除', `${r.status}/${msgOf(r)}`)
  r = await guest.get('/api/stats')
  check('此时全站仅剩 1 个博客', dataOf(r).blogs === 1)
}

/* ============================================================
 * 7. 错误处理
 * ============================================================ */
section('错误处理与统一响应包')
{
  let r = await guest.get('/api/not-exist')
  check('未知接口 → 404 / 40400', r.status === 404 && r.body.code === 40400 && r.body.data === null)

  r = await guest.req('POST', '/api/auth/blogger/login', { rawBody: '{bad json', headers: { 'Content-Type': 'application/json' } })
  check('非法 JSON 请求体 → 400 / 40000', r.status === 400 && r.body.code === 40000)

  r = await guest.get('/api/articles/abc')
  check('非法路径 ID → 400 / 40000', r.status === 400 && r.body.code === 40000)

  r = await guest.get('/api/articles')
  check('成功响应统一为 { code: 0, message: "ok", data }', r.body.code === 0 && r.body.message === 'ok' && Array.isArray(r.body.data))
}

/* ---------------- 收尾 ---------------- */

await new Promise((resolve) => server.close(resolve))
closeDatabase()
for (const f of [tmpDb, tmpDb + '-wal', tmpDb + '-shm', tmpDb + '-journal']) {
  try {
    if (fs.existsSync(f)) fs.rmSync(f, { force: true })
  } catch {
    // 忽略
  }
}

console.log('\n==============================================')
console.log(`  冒烟测试完成：通过 ${pass} 项，失败 ${failures.length} 项`)
if (failures.length) {
  console.log('  失败项：')
  for (const f of failures) console.log('   - ' + f)
}
console.log('==============================================')
process.exit(failures.length ? 1 : 0)