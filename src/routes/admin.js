/**
 * 博主后台接口（文档 6.4，前缀 /api/admin，全部需登录）
 *   分类：POST/PUT/DELETE /api/admin/categories...
 *   评论：GET /api/admin/replies、DELETE /api/admin/replies/:r_id、POST /api/admin/replies/batch-delete
 *   联系人：GET/POST/PUT/DELETE /api/admin/contacts...
 *   友链：POST/PUT/DELETE /api/admin/links...
 *   图片：POST/DELETE /api/admin/pictures...
 *   资料与概览：GET /api/admin/profile、GET /api/admin/dashboard、POST /api/admin/reset
 *
 * 数据作用域（文档 3.3）：博主 → 本人 blogId；管理员 → 第一个博客（可用 ?blogId= 指定）
 */

import { Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { all, get, run, tx, resetBusinessData } from '../db/index.js'
import { ok, Errors } from '../utils/response.js'
import { str, toInt, toBool, idParam, ensureMaxLen, likePattern, respondList } from '../utils/http.js'
import { ALLOW_RESET, UPLOAD_DIR, UPLOAD_URL_PREFIX } from '../config.js'
import { requireLogin, scopeBlogId, scopeBlog, safeBlog } from '../middleware/auth.js'
import { computeStats } from './stats.js'

const router = Router()

// 本文件内全部接口都需要登录
router.use(requireLogin)

/* ============================================================
 * 分类管理（6.4.2）
 * ============================================================ */

function cleanCategoryName(v) {
  const name = str(v)
  if (!name) throw Errors.badRequest('分类名称不能为空')
  ensureMaxLen(name, 20, '分类名称不能超过 20 个字符')
  return name
}

function loadCategory(req) {
  const id = idParam(req, 'c_id', '分类编号')
  const row = get('SELECT * FROM category WHERE c_id = ?', id)
  if (!row) throw Errors.notFound('分类不存在')
  if (req.session.role === 'blogger' && row.BlogID !== req.session.blogId) {
    throw Errors.forbidden('无权限操作其他博客的分类')
  }
  return row
}

router.post('/categories', (req, res) => {
  const name = cleanCategoryName(req.body?.c_name)
  const blogId = scopeBlogId(req)
  if (!blogId) throw Errors.badRequest('当前账号没有可用的博客')
  const dup = get('SELECT c_id FROM category WHERE BlogID = ? AND c_name = ?', blogId, name)
  if (dup) throw Errors.conflict('该分类已存在')
  const info = run('INSERT INTO category (c_name, BlogID) VALUES (?, ?)', name, blogId)
  return ok(res, get('SELECT * FROM category WHERE c_id = ?', info.lastInsertRowid), 'ok', 201)
})

router.put('/categories/:c_id', (req, res) => {
  const cat = loadCategory(req)
  const name = cleanCategoryName(req.body?.c_name)
  const dup = get(
    'SELECT c_id FROM category WHERE BlogID = ? AND c_name = ? AND c_id <> ?',
    cat.BlogID,
    name,
    cat.c_id
  )
  if (dup) throw Errors.conflict('该分类已存在')
  run('UPDATE category SET c_name = ? WHERE c_id = ?', name, cat.c_id)
  return ok(res, get('SELECT * FROM category WHERE c_id = ?', cat.c_id))
})

router.delete('/categories/:c_id', (req, res) => {
  const cat = loadCategory(req)
  tx(() => {
    // 该分类下的文章归入「未分类」（c_id = 0），不删除文章
    run('UPDATE news SET c_id = 0 WHERE c_id = ?', cat.c_id)
    run('DELETE FROM category WHERE c_id = ?', cat.c_id)
  })
  return ok(res, null)
})

/* ============================================================
 * 评论管理（6.4.3）
 * ============================================================ */

router.get('/replies', (req, res) => {
  const blogId = scopeBlogId(req)
  if (!blogId) return ok(res, [])

  const where = ['n.BlogID = ?']
  const params = [blogId]

  const nId = toInt(req.query.n_id, null)
  if (req.query.n_id !== undefined && req.query.n_id !== '' && nId !== null) {
    where.push('r.n_id = ?')
    params.push(nId)
  }
  const keyword = str(req.query.keyword)
  if (keyword) {
    const like = likePattern(keyword)
    where.push("(LOWER(r.r_nick) LIKE ? ESCAPE '\\' OR LOWER(r.r_content) LIKE ? ESCAPE '\\')")
    params.push(like, like)
  }

  const selectSql = `SELECT r.*, n.n_title AS n_title
    FROM replay r JOIN news n ON n.n_id = r.n_id
    WHERE ${where.join(' AND ')}`
  return respondList(res, req, selectSql, params, 'r.r_date DESC, r.r_id DESC', 8)
})

function loadReply(req) {
  const id = idParam(req, 'r_id', '评论编号')
  const row = get(
    'SELECT r.*, n.BlogID AS articleBlogId FROM replay r JOIN news n ON n.n_id = r.n_id WHERE r.r_id = ?',
    id
  )
  if (!row) throw Errors.notFound('评论不存在')
  if (req.session.role === 'blogger' && row.articleBlogId !== req.session.blogId) {
    throw Errors.forbidden('无权限操作其他博客的评论')
  }
  return row
}

function recountReplies(nId) {
  run('UPDATE news SET n_re = (SELECT COUNT(*) FROM replay WHERE n_id = ?) WHERE n_id = ?', nId, nId)
}

router.delete('/replies/:r_id', (req, res) => {
  const reply = loadReply(req)
  tx(() => {
    run('DELETE FROM replay WHERE r_id = ?', reply.r_id)
    recountReplies(reply.n_id)
  })
  return ok(res, null)
})

router.post('/replies/batch-delete', (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map((v) => toInt(v, null)).filter((v) => v !== null)
    : []
  if (!ids.length) throw Errors.badRequest('请选择要删除的评论')
  let deleted = 0
  tx(() => {
    const touched = new Set()
    for (const id of ids) {
      const row = get(
        'SELECT r.r_id, r.n_id, n.BlogID AS articleBlogId FROM replay r JOIN news n ON n.n_id = r.n_id WHERE r.r_id = ?',
        id
      )
      if (!row) continue
      if (req.session.role === 'blogger' && row.articleBlogId !== req.session.blogId) continue
      deleted += run('DELETE FROM replay WHERE r_id = ?', id).changes
      touched.add(row.n_id)
    }
    for (const nId of touched) recountReplies(nId)
  })
  return ok(res, { deleted })
})

/* ============================================================
 * 联系人管理（6.4.5）
 * ============================================================ */

function cleanContactInput(body, existing = null) {
  const pick = (key, fallback) => (body && body[key] !== undefined ? str(body[key]) : fallback)
  const FriendName = pick('FriendName', existing ? existing.FriendName : '')
  if (!FriendName) throw Errors.badRequest('姓名不能为空')
  ensureMaxLen(FriendName, 20, '姓名不能超过 20 个字符')
  const SexRaw = pick('Sex', existing ? existing.Sex : '男')
  const out = {
    FriendName,
    Sex: SexRaw === '女' ? '女' : '男',
    Birthday: pick('Birthday', existing ? existing.Birthday : ''),
    QQ: pick('QQ', existing ? existing.QQ : ''),
    Email: pick('Email', existing ? existing.Email : ''),
    MobilePhone: pick('MobilePhone', existing ? existing.MobilePhone : ''),
    Address: pick('Address', existing ? existing.Address : '')
  }
  ensureMaxLen(out.QQ, 20, 'QQ 不能超过 20 个字符')
  ensureMaxLen(out.Email, 100, '邮箱不能超过 100 个字符')
  ensureMaxLen(out.MobilePhone, 20, '手机号码不能超过 20 个字符')
  ensureMaxLen(out.Address, 60, '地址不能超过 60 个字符')
  return out
}

function loadContact(req) {
  const id = idParam(req, 'MessageID', '联系人编号')
  const row = get('SELECT * FROM tb_message WHERE MessageID = ?', id)
  if (!row) throw Errors.notFound('联系人不存在')
  if (req.session.role === 'blogger' && row.BlogID !== req.session.blogId) {
    throw Errors.forbidden('无权限操作其他博客的联系人')
  }
  return row
}

router.get('/contacts', (req, res) => {
  const blogId = scopeBlogId(req)
  if (!blogId) return ok(res, [])

  const where = ['BlogID = ?']
  const params = [blogId]
  const keyword = str(req.query.keyword)
  if (keyword) {
    const like = likePattern(keyword)
    where.push(
      "(LOWER(FriendName) LIKE ? ESCAPE '\\' OR LOWER(Email) LIKE ? ESCAPE '\\' OR LOWER(MobilePhone) LIKE ? ESCAPE '\\' OR LOWER(Address) LIKE ? ESCAPE '\\' OR LOWER(QQ) LIKE ? ESCAPE '\\')"
    )
    params.push(like, like, like, like, like)
  }
  return respondList(
    res,
    req,
    `SELECT * FROM tb_message WHERE ${where.join(' AND ')}`,
    params,
    'MessageID ASC',
    8
  )
})

router.post('/contacts', (req, res) => {
  const blogId = scopeBlogId(req)
  if (!blogId) throw Errors.badRequest('当前账号没有可用的博客')
  const c = cleanContactInput(req.body)
  const info = run(
    `INSERT INTO tb_message (FriendName, Sex, Birthday, QQ, Email, MobilePhone, Address, BlogID)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    c.FriendName,
    c.Sex,
    c.Birthday,
    c.QQ,
    c.Email,
    c.MobilePhone,
    c.Address,
    blogId
  )
  return ok(res, get('SELECT * FROM tb_message WHERE MessageID = ?', info.lastInsertRowid), 'ok', 201)
})

router.put('/contacts/:MessageID', (req, res) => {
  const row = loadContact(req)
  const c = cleanContactInput(req.body, row)
  run(
    `UPDATE tb_message SET FriendName = ?, Sex = ?, Birthday = ?, QQ = ?, Email = ?, MobilePhone = ?, Address = ?
     WHERE MessageID = ?`,
    c.FriendName,
    c.Sex,
    c.Birthday,
    c.QQ,
    c.Email,
    c.MobilePhone,
    c.Address,
    row.MessageID
  )
  return ok(res, get('SELECT * FROM tb_message WHERE MessageID = ?', row.MessageID))
})

router.delete('/contacts/:MessageID', (req, res) => {
  const row = loadContact(req)
  run('DELETE FROM tb_message WHERE MessageID = ?', row.MessageID)
  return ok(res, null)
})

/* ============================================================
 * 友情链接（6.4.6，全站公共表）
 * ============================================================ */

function cleanLinkInput(body) {
  const l_name = str(body?.l_name)
  const l_url = str(body?.l_url)
  if (!l_name) throw Errors.badRequest('请填写网站名称')
  ensureMaxLen(l_name, 30, '网站名称不能超过 30 个字符')
  if (!/^https?:\/\//i.test(l_url)) throw Errors.badRequest('网址需以 http:// 或 https:// 开头')
  ensureMaxLen(l_url, 255, '网址不能超过 255 个字符')
  return { l_name, l_url }
}

router.post('/links', (req, res) => {
  const { l_name, l_url } = cleanLinkInput(req.body)
  const info = run('INSERT INTO link (l_name, l_url) VALUES (?, ?)', l_name, l_url)
  return ok(res, get('SELECT * FROM link WHERE l_id = ?', info.lastInsertRowid), 'ok', 201)
})

router.put('/links/:l_id', (req, res) => {
  const id = idParam(req, 'l_id', '链接编号')
  const link = get('SELECT * FROM link WHERE l_id = ?', id)
  if (!link) throw Errors.notFound('链接不存在')
  const { l_name, l_url } = cleanLinkInput(req.body)
  run('UPDATE link SET l_name = ?, l_url = ? WHERE l_id = ?', l_name, l_url, id)
  return ok(res, get('SELECT * FROM link WHERE l_id = ?', id))
})

router.delete('/links/:l_id', (req, res) => {
  const id = idParam(req, 'l_id', '链接编号')
  const link = get('SELECT * FROM link WHERE l_id = ?', id)
  if (!link) throw Errors.notFound('链接不存在')
  run('DELETE FROM link WHERE l_id = ?', id)
  return ok(res, null)
})

/* ============================================================
 * 图片管理（6.4.7，上传见 routes/upload.js）
 * ============================================================ */

router.post('/pictures', (req, res) => {
  const blogId = scopeBlogId(req)
  if (!blogId) throw Errors.badRequest('当前账号没有可用的博客')

  const imageUrl = str(req.body?.ImageUrl)
  if (!imageUrl) throw Errors.badRequest('图片地址不能为空')
  let subject = str(req.body?.Subject)
  if (!subject) {
    // 默认取文件名（去扩展名）
    const base = path.basename(imageUrl.split('?')[0])
    subject = base.replace(/\.[^.]+$/, '') || '未命名'
  }
  ensureMaxLen(subject, 30, '图片说明不能超过 30 个字符')
  ensureMaxLen(imageUrl, 1000, '图片地址过长')

  const info = run(
    'INSERT INTO picture (Subject, ImageUrl, BlogID) VALUES (?, ?, ?)',
    subject,
    imageUrl,
    blogId
  )
  return ok(res, get('SELECT * FROM picture WHERE PictureID = ?', info.lastInsertRowid), 'ok', 201)
})

router.delete('/pictures/:PictureID', (req, res) => {
  const id = idParam(req, 'PictureID', '图片编号')
  const pic = get('SELECT * FROM picture WHERE PictureID = ?', id)
  if (!pic) throw Errors.notFound('图片不存在')
  if (req.session.role === 'blogger' && pic.BlogID !== req.session.blogId) {
    throw Errors.forbidden('无权限操作其他博客的图片')
  }
  run('DELETE FROM picture WHERE PictureID = ?', id)
  // 若是本服务上传的文件，同时清理磁盘上的图片
  if (pic.ImageUrl.startsWith(`${UPLOAD_URL_PREFIX}/`)) {
    const file = path.join(UPLOAD_DIR, path.basename(pic.ImageUrl))
    try {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true })
    } catch {
      // 文件清理失败不影响删除记录
    }
  }
  return ok(res, null)
})

/* ============================================================
 * 个人资料与概览（6.4.8）
 * ============================================================ */

router.get('/profile', (req, res) => {
  const blog = scopeBlog(req)
  if (!blog) throw Errors.notFound('博客不存在')
  return ok(res, safeBlog(blog))
})

router.get('/dashboard', (req, res) => {
  const blogId = scopeBlogId(req)
  if (!blogId) throw Errors.notFound('博客不存在')

  const stats = computeStats(blogId)
  const recentArticles = all(
    'SELECT * FROM news WHERE BlogID = ? ORDER BY n_date DESC, n_id DESC LIMIT 5',
    blogId
  )
  const recentReplies = all(
    `SELECT r.*, n.n_title AS n_title FROM replay r JOIN news n ON n.n_id = r.n_id
     WHERE n.BlogID = ? ORDER BY r.r_date DESC, r.r_id DESC LIMIT 5`,
    blogId
  )
  const recentMessages = all('SELECT * FROM message ORDER BY mdate DESC, id DESC LIMIT 5')

  // 24 点累计序列（与前端 DashboardView 的构造方式一致）
  const arts = all('SELECT n_hit FROM news WHERE BlogID = ? ORDER BY n_date ASC, n_id ASC', blogId)
  const cumArticles = arts.map((_, i) => i + 1)
  let hitSum = 0
  const cumHits = arts.map((a) => {
    hitSum += Number(a.n_hit) || 0
    return hitSum
  })
  const reps = all(
    `SELECT r.r_id FROM replay r JOIN news n ON n.n_id = r.n_id
     WHERE n.BlogID = ? ORDER BY r.r_date ASC, r.r_id ASC`,
    blogId
  )
  const cumReplies = reps.map((_, i) => i + 1)

  const charts = {
    articles: resample(cumArticles, 24),
    hits: resample(cumHits, 24),
    replies: resample(cumReplies, 24)
  }

  return ok(res, { stats, recentArticles, recentReplies, recentMessages, charts })
})

router.post('/reset', (req, res) => {
  if (!ALLOW_RESET) throw Errors.forbidden('当前环境已禁用重置功能')
  resetBusinessData()
  return ok(res, null)
})

/* ---------- 工具：与前端 utils/format.js 的 resample 一致 ---------- */

function resample(cumulative, n = 24) {
  if (!cumulative.length) return Array(n).fill(0)
  const out = []
  for (let i = 0; i < n; i++) {
    const idx = Math.round((i / (n - 1)) * (cumulative.length - 1))
    out.push(cumulative[idx])
  }
  return out
}

export default router