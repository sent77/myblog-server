/**
 * 404 与统一错误处理：所有异常都包装成 { code, message, data: null }
 */

import { AppError, CODE } from '../utils/response.js'

export function notFoundHandler(req, res, next) {
  next(new AppError(`接口不存在：${req.method} ${req.originalUrl}`, CODE.NOT_FOUND, 404))
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.httpStatus).json({ code: err.code, message: err.message, data: null })
  }
  // express.json() 解析失败
  if (err && (err.type === 'entity.parse.failed' || err.status === 400)) {
    return res.status(400).json({ code: CODE.BAD_REQUEST, message: '请求参数格式不正确', data: null })
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(400).json({ code: CODE.BAD_REQUEST, message: '请求体过大', data: null })
  }
  console.error('[error]', err)
  return res.status(500).json({ code: CODE.INTERNAL, message: '服务器内部错误', data: null })
}