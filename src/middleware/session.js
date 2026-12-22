/**
 * Cookie 会话：HttpOnly + SameSite=Lax，服务端保存在 session 表
 * 前端启动/刷新时调用 GET /api/auth/me 恢复登录态
 */

import crypto from 'node:crypto'
import { SESSION_COOKIE, SESSION_TTL_MS } from '../config.js'
import { get, run } from '../db/index.js'

function parseCookies(header) {
  const out = {}
  if (!header) return out
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const k = part.slice(0, i).trim()
    const v = part.slice(i + 1).trim()
    if (k) {
      try {
        out[k] = decodeURIComponent(v)
      } catch {
        out[k] = v
      }
    }
  }
  return out
}

/** 中间件：解析 Cookie 并把会话挂到 req.session（未登录为 null） */
export function sessionMiddleware(req, res, next) {
  req.session = null
  const sid = parseCookies(req.headers.cookie)[SESSION_COOKIE]
  if (sid) {
    const row = get('SELECT * FROM session WHERE sid = ?', sid)
    if (row && row.expiresAt > Date.now()) {
      req.session = {
        sid: row.sid,
        userName: row.userName,
        role: row.role,
        blogId: row.blogId ?? null,
        superAdmin: row.superAdmin ?? null
      }
    } else if (row) {
      run('DELETE FROM session WHERE sid = ?', sid)
    }
  }
  next()
}

/** 建立会话并写入 Cookie，返回文档 2.2 约定的 session 结构 */
export function createSession(res, { userName, role, blogId = null, superAdmin = null }) {
  const sid = crypto.randomBytes(24).toString('hex')
  const expiresAt = Date.now() + SESSION_TTL_MS
  run('DELETE FROM session WHERE expiresAt <= ?', Date.now())
  run(
    'INSERT INTO session (sid, userName, role, blogId, superAdmin, expiresAt) VALUES (?, ?, ?, ?, ?, ?)',
    sid,
    userName,
    role,
    blogId,
    superAdmin,
    expiresAt
  )
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: SESSION_TTL_MS,
    path: '/'
  })
  return { userName, role, blogId, superAdmin }
}

/** 销毁会话与 Cookie */
export function destroySession(req, res) {
  if (req.session?.sid) run('DELETE FROM session WHERE sid = ?', req.session.sid)
  res.clearCookie(SESSION_COOKIE, { path: '/' })
}

/** 博主修改登录名后，同步更新其会话里的 userName */
export function updateSessionUserName(req, userName) {
  if (req.session?.sid && req.session.role === 'blogger') {
    run('UPDATE session SET userName = ? WHERE sid = ?', userName, req.session.sid)
  }
}