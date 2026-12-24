/**
 * 系统管理接口（文档 6.5，前缀 /api/sys，仅 role = admin）
 *   GET    /api/sys/blogs             博主列表（附文章数 articleCount / 总阅读量 hits）
 *   DELETE /api/sys/blogs/:BlogID     删除博客（级联清理文章、评论、分类、图片、联系人）
 *   GET    /api/sys/admins            管理员列表（不含密码）
 *   POST   /api/sys/admins            新增管理员
 *   DELETE /api/sys/admins/:ID        删除管理员
 */

import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { all, get, run, tx } from '../db/index.js'
import { ok, Errors } from '../utils/response.js'
import { str, idParam, ensureMaxLen, likePattern } from '../utils/http.js'
import { BCRYPT_ROUNDS } from '../config.js'
import { requireAdmin, safeBlog, safeAdmin, currentAdmin } from '../middleware/auth.js'

const router = Router()

router.use(requireAdmin)

/* ---------- 博客管理 ---------- */

router.get('/blogs', (req, res) => {
  const where = []
  const params = []
  const keyword = str(req.query.keyword)
  if (keyword) {
    const like = likePattern(keyword)
    where.push(
      "(LOWER(b.UserName) LIKE ? ESCAPE '\\' OR LOWER(b.ReallyName) LIKE ? ESCAPE '\\' OR LOWER(b.Subject) LIKE ? ESCAPE '\\')"
    )
    params.push(like, like, like)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const rows = all(
    `SELECT b.*,
            (SELECT COUNT(*) FROM news n WHERE n.BlogID = b.BlogID) AS articleCount,
            (SELECT COALESCE(SUM(n.n_hit), 0) FROM news n WHERE n.BlogID = b.BlogID) AS hits
     FROM blog b ${whereSql}
     ORDER BY b.BlogID`,
    ...params
  ).map(safeBlog)
  return ok(res, rows)
})

router.delete('/blogs/:BlogID', (req, res) => {
  const id = idParam(req, 'BlogID', '博客编号')
  const blog = get('SELECT * FROM blog WHERE BlogID = ?', id)
  if (!blog) throw Errors.notFound('博客不存在')

  const total = get('SELECT COUNT(*) AS c FROM blog').c
  if (Number(total) <= 1) throw Errors.badRequest('至少保留一个博客，无法删除')

  tx(() => {
    // 文档 4.3：级联删除 news、replay、categories、pictures、contacts；不删除留言 message 与友链 link
    run('DELETE FROM article_reaction WHERE n_id IN (SELECT n_id FROM news WHERE BlogID = ?)', id)
    run('DELETE FROM replay WHERE n_id IN (SELECT n_id FROM news WHERE BlogID = ?)', id)
    run('DELETE FROM news WHERE BlogID = ?', id)
    run('DELETE FROM category WHERE BlogID = ?', id)
    run('DELETE FROM picture WHERE BlogID = ?', id)
    run('DELETE FROM tb_message WHERE BlogID = ?', id)
    run('DELETE FROM blog WHERE BlogID = ?', id)
  })
  return ok(res, null)
})

/* ---------- 管理员管理 ---------- */

router.get('/admins', (req, res) => {
  const rows = all('SELECT * FROM admin ORDER BY ID').map(safeAdmin)
  return ok(res, rows)
})

router.post('/admins', (req, res) => {
  const userName = str(req.body?.userName)
  const passWord = String(req.body?.passWord ?? '')
  if (!userName) throw Errors.badRequest('账号不能为空')
  ensureMaxLen(userName, 20, '账号不能超过 20 个字符')
  const dup = get('SELECT ID FROM admin WHERE UserName = ?', userName)
  if (dup) throw Errors.conflict('该账号已存在')
  if (passWord.length < 4) throw Errors.badRequest('密码至少 4 位')
  ensureMaxLen(passWord, 100, '密码不能超过 100 个字符')

  const flag = req.body?.superAdmin
  const superAdmin = flag === true || flag === 1 || flag === '1' || flag === 'true' ? '1' : '0'
  const info = run(
    'INSERT INTO admin (UserName, PassWord, SuperAdmin, QQ) VALUES (?, ?, ?, ?)',
    userName,
    bcrypt.hashSync(passWord, BCRYPT_ROUNDS),
    superAdmin,
    ''
  )
  return ok(res, safeAdmin(get('SELECT * FROM admin WHERE ID = ?', info.lastInsertRowid)), 'ok', 201)
})

router.delete('/admins/:ID', (req, res) => {
  const id = idParam(req, 'ID', '管理员编号')
  const admin = get('SELECT * FROM admin WHERE ID = ?', id)
  if (!admin) throw Errors.notFound('管理员不存在')

  const me = currentAdmin(req)
  if (me && me.ID === id) throw Errors.badRequest('不能删除当前登录账号')

  if (String(admin.SuperAdmin) === '1') {
    const supers = get("SELECT COUNT(*) AS c FROM admin WHERE SuperAdmin = '1'").c
    if (Number(supers) <= 1) throw Errors.badRequest('不能删除最后一个超级管理员')
  }

  run('DELETE FROM admin WHERE ID = ?', id)
  // 同步销毁该管理员的登录会话
  run("DELETE FROM session WHERE role = 'admin' AND userName = ?", admin.UserName)
  return ok(res, null)
})

export default router