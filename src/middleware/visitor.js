/**
 * 匿名访客标识中间件：
 *   点赞与收藏属于面向游客开放的互动，游客没有账号体系，
 *   因此用 HttpOnly Cookie（myblog_vid）给每个浏览器分配稳定的匿名 visitorId，
 *   后端按 (n_id, visitor_id, kind) 唯一约束记录互动，既隔离不同访客的状态，
 *   又避免刷新页面或重复点击导致重复计数。
 */

import crypto from 'node:crypto'
import { VISITOR_COOKIE, VISITOR_TTL_MS } from '../config.js'

/** 合法访客 ID：8~64 位字母、数字或连字符（默认 crypto.randomUUID() 符合此规则） */
const VALID_VISITOR_RE = /^[A-Za-z0-9-]{8,64}$/

function readCookie(header, name) {
  if (!header) return ''
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    const k = part.slice(0, i).trim()
    if (k !== name) continue
    const raw = part.slice(i + 1).trim()
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }
  return ''
}

/** 解析或签发匿名访客 ID，挂到 req.visitorId（测试与直连接口也支持 X-Visitor-Id 头） */
export function visitorMiddleware(req, res, next) {
  const fromCookie = readCookie(req.headers.cookie, VISITOR_COOKIE)
  const fromHeader = String(req.headers['x-visitor-id'] || '').trim()
  let vid = ''

  if (VALID_VISITOR_RE.test(fromCookie)) {
    vid = fromCookie
  } else if (VALID_VISITOR_RE.test(fromHeader)) {
    vid = fromHeader
  }

  if (!vid) {
    vid = crypto.randomUUID()
  }

  if (vid !== fromCookie) {
    res.cookie(VISITOR_COOKIE, vid, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: VISITOR_TTL_MS,
      path: '/'
    })
  }

  req.visitorId = vid
  next()
}
