/**
 * 鉴权中间件与数据序列化：
 *   requireLogin  任意已登录角色（博主 / 管理员）
 *   requireAdmin  仅系统管理员
 *   scopeBlogId   后台数据作用域（文档 3.3）
 */

import { Errors } from '../utils/response.js'
import { toInt } from '../utils/http.js'
import { get } from '../db/index.js'

/** 任意已登录角色 */
export function requireLogin(req, res, next) {
  if (!req.session) return next(Errors.unauthorized())
  next()
}

/** 仅系统管理员访问 /api/sys/** */
export function requireAdmin(req, res, next) {
  if (!req.session) return next(Errors.unauthorized())
  if (req.session.role !== 'admin') return next(Errors.forbidden('无权限，仅系统管理员可访问'))
  next()
}

/**
 * 后台数据作用域（文档 3.3）：
 *   博主登录 → 只能是自己的 blogId（忽略查询串，防止越权）
 *   管理员   → 可用 ?blogId= 指定，否则回落到第一个博客
 */
export function scopeBlogId(req) {
  if (req.session?.role === 'blogger') return req.session.blogId
  const q = toInt(req.query.blogId, null)
  if (q) {
    const hit = get('SELECT BlogID FROM blog WHERE BlogID = ?', q)
    if (hit) return hit.BlogID
  }
  const first = get('SELECT BlogID FROM blog ORDER BY BlogID LIMIT 1')
  return first ? first.BlogID : null
}

/** 当前作用域博客（含密码字段，仅服务端内部使用） */
export function scopeBlog(req) {
  const id = scopeBlogId(req)
  return id ? get('SELECT * FROM blog WHERE BlogID = ?', id) : null
}

/** 对外会话结构（文档 2.2） */
export function publicSession(s) {
  return {
    userName: s.userName,
    role: s.role,
    blogId: s.blogId ?? null,
    superAdmin: s.superAdmin ?? null
  }
}

/** 去掉密码的博主记录 */
export function safeBlog(row) {
  if (!row) return null
  const { PassWord, ...rest } = row
  return rest
}

/** 去掉密码的管理员记录 */
export function safeAdmin(row) {
  if (!row) return null
  const { PassWord, ...rest } = row
  return rest
}

/** 当前登录管理员记录（含密码，内部用） */
export function currentAdmin(req) {
  if (req.session?.role !== 'admin') return null
  return get('SELECT * FROM admin WHERE UserName = ?', req.session.userName)
}

/** 客户端 IP（记录注册 IP） */
export function clientIp(req) {
  const ip = req.ip || req.socket?.remoteAddress || ''
  return ip.replace(/^::ffff:/, '') || '127.0.0.1'
}