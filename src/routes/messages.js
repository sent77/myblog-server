/**
 * 留言板（文档 6.2 / 6.4.4）
 *   GET    /api/messages                 公开：留言列表（keyword / status / 分页）
 *   POST   /api/messages                 公开：发表留言
 *   PUT    /api/messages/:id/reply       需登录：回复留言（hf 限 20 字）
 *   DELETE /api/messages/:id             需登录：删除留言
 *   POST   /api/messages/batch-delete    需登录：批量删除
 */

import { Router } from 'express'
import { get, run, tx } from '../db/index.js'
import { ok, Errors } from '../utils/response.js'
import { str, toInt, idParam, ensureMaxLen, likePattern, respondList } from '../utils/http.js'
import { nowDateTime } from '../utils/time.js'
import { requireLogin } from '../middleware/auth.js'

const router = Router()

router.get('/', (req, res) => {
  const where = []
  const params = []

  const keyword = str(req.query.keyword)
  if (keyword) {
    const like = likePattern(keyword)
    where.push(
      "(LOWER(nickname) LIKE ? ESCAPE '\\' OR LOWER(content) LIKE ? ESCAPE '\\' OR LOWER(title) LIKE ? ESCAPE '\\')"
    )
    params.push(like, like, like)
  }
  const status = str(req.query.status).toLowerCase()
  if (status === 'replied') where.push("TRIM(hf) <> ''")
  else if (status === 'unreplied') where.push("TRIM(hf) = ''")

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  return respondList(
    res,
    req,
    `SELECT * FROM message ${whereSql}`,
    params,
    'mdate DESC, id DESC',
    8
  )
})

router.post('/', (req, res) => {
  const b = req.body || {}
  const nickname = str(b.nickname)
  let title = str(b.title)
  const homepage = str(b.homepage)
  const content = str(b.content)

  if (!nickname) throw Errors.badRequest('请先填写昵称')
  ensureMaxLen(nickname, 20, '昵称不能超过 20 个字符')
  if (!title) title = '无标题'
  ensureMaxLen(title, 30, '标题不能超过 30 个字符')
  ensureMaxLen(homepage, 255, '个人主页不能超过 255 个字符')
  if (!content) throw Errors.badRequest('留言内容不能为空')
  ensureMaxLen(content, 500, '留言内容不能超过 500 个字符')

  const info = run(
    'INSERT INTO message (nickname, title, homepage, content, mdate, hf) VALUES (?, ?, ?, ?, ?, ?)',
    nickname,
    title,
    homepage,
    content,
    nowDateTime(),
    ''
  )
  return ok(res, get('SELECT * FROM message WHERE id = ?', info.lastInsertRowid), 'ok', 201)
})

router.put('/:id/reply', requireLogin, (req, res) => {
  const id = idParam(req, 'id', '留言编号')
  const msg = get('SELECT * FROM message WHERE id = ?', id)
  if (!msg) throw Errors.notFound('留言不存在')
  // 与前端一致：去除首尾空白后截断到 20 个字符
  const hf = str(req.body?.hf).slice(0, 20)
  run('UPDATE message SET hf = ? WHERE id = ?', hf, id)
  return ok(res, get('SELECT * FROM message WHERE id = ?', id))
})

router.delete('/:id', requireLogin, (req, res) => {
  const id = idParam(req, 'id', '留言编号')
  const msg = get('SELECT * FROM message WHERE id = ?', id)
  if (!msg) throw Errors.notFound('留言不存在')
  run('DELETE FROM message WHERE id = ?', id)
  return ok(res, null)
})

router.post('/batch-delete', requireLogin, (req, res) => {
  const ids = Array.isArray(req.body?.ids)
    ? req.body.ids.map((v) => toInt(v, null)).filter((v) => v !== null)
    : []
  if (!ids.length) throw Errors.badRequest('请选择要删除的留言')
  let deleted = 0
  tx(() => {
    for (const id of ids) deleted += run('DELETE FROM message WHERE id = ?', id).changes
  })
  return ok(res, { deleted })
})

export default router