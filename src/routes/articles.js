/**
 * 文章与评论（文档 6.2 / 6.4.1）
 * 公开：
 *   GET  /api/articles                  列表（cId / blogId / keyword / sort / date / 分页）
 *   GET  /api/articles/recommended      推荐文章（n_iscmd = 1）
 *   GET  /api/articles/:id              文章详情
 *   GET  /api/articles/:id/neighbors    上一篇 / 下一篇
 *   POST /api/articles/:id/hit          阅读量 +1（原子自增）
 *   GET  /api/articles/:id/replies      评论列表
 *   POST /api/articles/:id/replies      发表评论（同步重算 n_re）
 * 需登录（博主本人 / 管理员）：
 *   POST   /api/articles                新增文章
 *   PUT    /api/articles/:id            修改文章
 *   DELETE /api/articles/:id            删除文章（级联删除评论）
 *   POST   /api/articles/batch-delete   批量删除
 */

import { Router } from 'express'
import { all, get, run, tx } from '../db/index.js'
import { ok, Errors } from '../utils/response.js'
import {
  str,
  toInt,
  toBool,
  idParam,
  ensureMaxLen,
  likePattern,
  respondList
} from '../utils/http.js'
import { nowDateTime } from '../utils/time.js'
import { requireLogin, scopeBlogId } from '../middleware/auth.js'

const router = Router()

/* ---------- 工具 ---------- */

function findArticle(id) {
  return get('SELECT * FROM news WHERE n_id = ?', id)
}

/** 取文章并做写权限校验：博主只能动自己的文章，管理员不限 */
function loadWritableArticle(req) {
  const id = idParam(req, 'id', '文章编号')
  const article = findArticle(id)
  if (!article) throw Errors.notFound('文章不存在')
  if (req.session.role === 'blogger' && article.BlogID !== req.session.blogId) {
    throw Errors.forbidden('无权限操作其他博客的文章')
  }
  return article
}

function normalizeArticleInput(req, { forCreate }) {
  const b = req.body || {}
  const title = b.title !== undefined ? str(b.title) : undefined
  const content = b.content !== undefined ? str(b.content) : undefined
  const author = b.author !== undefined ? str(b.author) : undefined
  const key = b.key !== undefined ? str(b.key) : undefined

  if (forCreate || title !== undefined) {
    if (!title) throw Errors.badRequest('标题不能为空')
    ensureMaxLen(title, 60, '标题不能超过 60 个字符')
  }
  if (forCreate || content !== undefined) {
    if (!content) throw Errors.badRequest('正文不能为空')
  }
  if (author !== undefined) ensureMaxLen(author, 20, '作者不能超过 20 个字符')
  if (key !== undefined) ensureMaxLen(key, 120, '关键词不能超过 120 个字符')

  const out = {}
  if (title !== undefined) out.n_title = title
  if (content !== undefined) out.n_content = content
  if (author !== undefined) out.n_author = author
  if (key !== undefined) out.n_key = key
  if (b.isCmd !== undefined) out.n_iscmd = toBool(b.isCmd) ? 1 : 0
  if (b.cId !== undefined) out.c_id = toInt(b.cId, 0) ?? 0
  return out
}

/* ---------- 公开读取 ---------- */

router.get('/recommended', (req, res) => {
  let limit = toInt(req.query.limit, 6)
  if (limit === null || limit < 1) limit = 6
  if (limit > 50) limit = 50
  const rows = all(
    'SELECT * FROM news WHERE n_iscmd = 1 ORDER BY n_date DESC, n_id DESC LIMIT ?',
    limit
  )
  return ok(res, rows)
})

router.get('/', (req, res) => {
  const where = []
  const params = []

  const cId = toInt(req.query.cId, null)
  if (req.query.cId !== undefined && req.query.cId !== '' && cId !== null) {
    where.push('c_id = ?')
    params.push(cId)
  }
  const blogId = toInt(req.query.blogId, null)
  if (req.query.blogId !== undefined && req.query.blogId !== '' && blogId !== null) {
    where.push('BlogID = ?')
    params.push(blogId)
  }
  const keyword = str(req.query.keyword)
  if (keyword) {
    const like = likePattern(keyword)
    where.push(
      "(LOWER(n_title) LIKE ? ESCAPE '\\' OR LOWER(n_key) LIKE ? ESCAPE '\\' OR LOWER(n_content) LIKE ? ESCAPE '\\' OR LOWER(n_author) LIKE ? ESCAPE '\\')"
    )
    params.push(like, like, like, like)
  }
  const date = str(req.query.date)
  if (date) {
    where.push('substr(n_date, 1, 10) = ?')
    params.push(date)
  }

  const sort = str(req.query.sort)
  let order = 'n_date DESC, n_id DESC'
  if (sort === 'hit') order = 'n_hit DESC, n_id DESC'
  else if (sort === 're') order = 'n_re DESC, n_id DESC'

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  return respondList(res, req, `SELECT * FROM news ${whereSql}`, params, order, 6)
})

router.get('/:id', (req, res) => {
  const id = idParam(req, 'id', '文章编号')
  const article = findArticle(id)
  if (!article) throw Errors.notFound('文章不存在')
  return ok(res, article)
})

router.get('/:id/neighbors', (req, res) => {
  const id = idParam(req, 'id', '文章编号')
  const cur = findArticle(id)
  if (!cur) throw Errors.notFound('文章不存在')
  const prev = get(
    `SELECT * FROM news
     WHERE n_date < ? OR (n_date = ? AND n_id < ?)
     ORDER BY n_date DESC, n_id DESC LIMIT 1`,
    cur.n_date,
    cur.n_date,
    cur.n_id
  )
  const next = get(
    `SELECT * FROM news
     WHERE n_date > ? OR (n_date = ? AND n_id > ?)
     ORDER BY n_date ASC, n_id ASC LIMIT 1`,
    cur.n_date,
    cur.n_date,
    cur.n_id
  )
  return ok(res, { prev: prev || null, next: next || null })
})

router.post('/:id/hit', (req, res) => {
  const id = idParam(req, 'id', '文章编号')
  const article = findArticle(id)
  if (!article) throw Errors.notFound('文章不存在')
  run('UPDATE news SET n_hit = n_hit + 1 WHERE n_id = ?', id)
  const fresh = get('SELECT n_hit FROM news WHERE n_id = ?', id)
  return ok(res, { n_hit: fresh.n_hit })
})

router.get('/:id/replies', (req, res) => {
  const id = idParam(req, 'id', '文章编号')
  if (!findArticle(id)) throw Errors.notFound('文章不存在')
  const rows = all('SELECT * FROM replay WHERE n_id = ? ORDER BY r_date DESC, r_id DESC', id)
  return ok(res, rows)
})

router.post('/:id/replies', (req, res) => {
  const id = idParam(req, 'id', '文章编号')
  const article = findArticle(id)
  if (!article) throw Errors.notFound('文章不存在')

  const b = req.body || {}
  const nick = str(b.nick)
  let title = str(b.title)
  const content = str(b.content)
  if (!nick) throw Errors.badRequest('请先填写昵称')
  ensureMaxLen(nick, 20, '昵称不能超过 20 个字符')
  if (!title) title = '无标题'
  ensureMaxLen(title, 30, '标题不能超过 30 个字符')
  if (!content) throw Errors.badRequest('评论内容不能为空')
  ensureMaxLen(content, 300, '评论内容不能超过 300 个字符')

  const row = tx(() => {
    const info = run(
      'INSERT INTO replay (r_nick, r_title, r_content, r_date, n_id) VALUES (?, ?, ?, ?, ?)',
      nick,
      title,
      content,
      nowDateTime(),
      id
    )
    run('UPDATE news SET n_re = (SELECT COUNT(*) FROM replay WHERE n_id = ?) WHERE n_id = ?', id, id)
    return get('SELECT * FROM replay WHERE r_id = ?', info.lastInsertRowid)
  })
  return ok(res, row, 'ok', 201)
})

/* ---------- 后台写入（需登录） ---------- */

router.post('/batch-delete', requireLogin, (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((v) => toInt(v, null)).filter((v) => v !== null) : []
  if (!ids.length) throw Errors.badRequest('请选择要删除的文章')
  let deleted = 0
  tx(() => {
    for (const rawId of ids) {
      const a = findArticle(rawId)
      if (!a) continue
      if (req.session.role === 'blogger' && a.BlogID !== req.session.blogId) continue
      run('DELETE FROM replay WHERE n_id = ?', rawId)
      run('DELETE FROM article_reaction WHERE n_id = ?', rawId)
      deleted += run('DELETE FROM news WHERE n_id = ?', rawId).changes
    }
  })
  return ok(res, { deleted })
})

router.post('/', requireLogin, (req, res) => {
  const data = normalizeArticleInput(req, { forCreate: true })
  const blogId = scopeBlogId(req)
  const blog = blogId ? get('SELECT * FROM blog WHERE BlogID = ?', blogId) : null
  if (!blog) throw Errors.badRequest('当前账号没有可用的博客')

  // author 留空时回填当前博主 UserName
  if (!data.n_author) data.n_author = blog.UserName
  if (data.c_id === undefined) data.c_id = 0

  const info = run(
    `INSERT INTO news (n_title, n_author, n_key, n_content, n_hit, n_re, n_date, n_iscmd, c_id, BlogID)
     VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`,
    data.n_title,
    data.n_author,
    data.n_key || '',
    data.n_content,
    nowDateTime(),
    data.n_iscmd ?? 0,
    data.c_id,
    blog.BlogID
  )
  return ok(res, findArticle(info.lastInsertRowid), 'ok', 201)
})

router.put('/:id', requireLogin, (req, res) => {
  const article = loadWritableArticle(req)
  const data = normalizeArticleInput(req, { forCreate: false })

  const sets = []
  const params = []
  for (const key of ['n_title', 'n_author', 'n_key', 'n_content', 'n_iscmd', 'c_id']) {
    if (data[key] !== undefined) {
      sets.push(`${key} = ?`)
      params.push(data[key])
    }
  }
  if (sets.length) {
    run(`UPDATE news SET ${sets.join(', ')} WHERE n_id = ?`, ...params, article.n_id)
  }
  return ok(res, findArticle(article.n_id))
})

router.delete('/:id', requireLogin, (req, res) => {
  const article = loadWritableArticle(req)
  tx(() => {
    run('DELETE FROM replay WHERE n_id = ?', article.n_id)
    run('DELETE FROM article_reaction WHERE n_id = ?', article.n_id)
    run('DELETE FROM news WHERE n_id = ?', article.n_id)
  })
  return ok(res, null)
})

export default router