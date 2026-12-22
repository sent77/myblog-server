/**
 * 参数校验 / 分页 / SQL LIKE 辅助工具
 */

import { Errors, ok } from './response.js'
import { db } from '../db/index.js'

/** 任意值 → 去掉首尾空白的字符串（null / undefined → ''） */
export function str(v) {
  if (v === undefined || v === null) return ''
  return String(v).trim()
}

/** 任意值 → 数字；非法返回 def */
export function toInt(v, def = null) {
  if (v === undefined || v === null || v === '') return def
  const n = Number(v)
  return Number.isFinite(n) && Number.isInteger(n) ? n : def
}

/** 布尔样式参数（true / 1 / '1' / 'true'） */
export function toBool(v) {
  return v === true || v === 1 || v === '1' || v === 'true'
}

/** 邮箱格式（与前端一致：name@example.com） */
export function isEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
}

/** 断言不成立时抛出业务错误 */
export function ensure(cond, message, code = 40000) {
  if (cond) return
  if (code === 40900) throw Errors.conflict(message)
  if (code === 40400) throw Errors.notFound(message)
  if (code === 40300) throw Errors.forbidden(message)
  throw Errors.badRequest(message)
}

/** 校验字符串字段长度；空值默认放行（必填由调用方判断） */
export function ensureMaxLen(value, max, message) {
  if (value.length > max) throw Errors.badRequest(message || `内容不能超过 ${max} 个字符`)
}

/** 路径参数中的数字 ID */
export function idParam(req, name, label = '编号') {
  const n = toInt(req.params[name])
  if (n === null || n <= 0) throw Errors.badRequest(`${label}不合法`)
  return n
}

/** 查询串里是否带分页参数（带 page 或 pageSize 时返回 { list, total }） */
export function wantsPaging(query) {
  return query.page !== undefined || query.pageSize !== undefined
}

/** 解析分页参数：page 从 1 起，pageSize 1~100 */
export function pagingOf(query, defaultSize = 8) {
  let page = toInt(query.page, 1)
  let pageSize = toInt(query.pageSize, defaultSize)
  if (page === null || page < 1) page = 1
  if (pageSize === null || pageSize < 1) pageSize = defaultSize
  if (pageSize > 100) pageSize = 100
  return { page, pageSize, offset: (page - 1) * pageSize }
}

/** 关键字 LIKE 模式：转义 % _ \，配合 ESCAPE '\' 使用 */
export function likePattern(keyword) {
  return '%' + String(keyword).replace(/[\\%_]/g, '\\$&').toLowerCase() + '%'
}

/** 统一分页响应：分页请求返回 { list, total, page, pageSize }，否则返回完整数组 */
export function respondList(res, req, selectSql, params, orderSql, defaultSize = 8) {
  // 延迟载入，避免与 db 模块形成循环依赖
  const { all, get } = db()
  if (wantsPaging(req.query)) {
    const { page, pageSize, offset } = pagingOf(req.query, defaultSize)
    const total = get(`SELECT COUNT(*) AS c FROM (${selectSql}) t`, ...params).c
    const list = all(`${selectSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`, ...params, pageSize, offset)
    return ok(res, { list, total, page, pageSize })
  }
  return ok(res, all(`${selectSql} ORDER BY ${orderSql}`, ...params))
}