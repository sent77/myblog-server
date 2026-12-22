/**
 * 认证与会话（文档 6.1）
 *   POST /api/auth/blogger/login   博主登录（Blog 表）
 *   POST /api/auth/admin/login     管理员登录（Admin 表）
 *   POST /api/auth/logout          退出登录
 *   GET  /api/auth/me              恢复登录态
 */

import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { get } from '../db/index.js'
import { ok, Errors } from '../utils/response.js'
import { str } from '../utils/http.js'
import { createSession, destroySession } from '../middleware/session.js'
import { requireLogin, publicSession, safeBlog, safeAdmin } from '../middleware/auth.js'

const router = Router()

router.post('/blogger/login', (req, res) => {
  const userName = str(req.body?.userName)
  const passWord = String(req.body?.passWord ?? '')
  if (!userName) throw Errors.badRequest('请输入用户名')
  if (!passWord) throw Errors.badRequest('请输入密码')

  const blog = get('SELECT * FROM blog WHERE UserName = ?', userName)
  // 恒定错误提示，避免账号枚举
  if (!blog || !bcrypt.compareSync(passWord, blog.PassWord)) {
    throw Errors.badRequest('用户名或密码错误')
  }

  const session = createSession(res, {
    userName: blog.UserName,
    role: 'blogger',
    blogId: blog.BlogID,
    superAdmin: null
  })
  return ok(res, { session, blog: safeBlog(blog) })
})

router.post('/admin/login', (req, res) => {
  const userName = str(req.body?.userName)
  const passWord = String(req.body?.passWord ?? '')
  if (!userName) throw Errors.badRequest('请输入用户名')
  if (!passWord) throw Errors.badRequest('请输入密码')

  const admin = get('SELECT * FROM admin WHERE UserName = ?', userName)
  if (!admin || !bcrypt.compareSync(passWord, admin.PassWord)) {
    throw Errors.badRequest('用户名或密码错误')
  }

  const session = createSession(res, {
    userName: admin.UserName,
    role: 'admin',
    blogId: null,
    superAdmin: String(admin.SuperAdmin) === '1' ? '1' : '0'
  })
  return ok(res, { session, admin: safeAdmin(admin) })
})

router.post('/logout', (req, res) => {
  destroySession(req, res)
  return ok(res, null)
})

router.get('/me', requireLogin, (req, res) => {
  const session = publicSession(req.session)
  if (req.session.role === 'blogger') {
    const blog = get('SELECT * FROM blog WHERE BlogID = ?', req.session.blogId)
    return ok(res, { session, blog: safeBlog(blog) })
  }
  return ok(res, { session })
})

export default router