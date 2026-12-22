/**
 * 统一响应包与业务错误
 *   { code: 0, message: 'ok', data: ... }
 *   code: 0 成功 | 40000 参数校验失败 | 40100 未登录 | 40300 无权限 |
 *         40400 资源不存在 | 40900 唯一性冲突 | 50000 服务器错误
 */

export const CODE = {
  OK: 0,
  BAD_REQUEST: 40000,
  UNAUTHORIZED: 40100,
  FORBIDDEN: 40300,
  NOT_FOUND: 40400,
  CONFLICT: 40900,
  INTERNAL: 50000
}

export class AppError extends Error {
  /**
   * @param {string} message 可直接展示给用户的中文提示
   * @param {number} code    业务错误码
   * @param {number} httpStatus HTTP 状态码
   */
  constructor(message, code = CODE.BAD_REQUEST, httpStatus = 400) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.httpStatus = httpStatus
  }
}

export const Errors = {
  badRequest: (message = '参数校验失败') => new AppError(message, CODE.BAD_REQUEST, 400),
  unauthorized: (message = '未登录或会话已过期') => new AppError(message, CODE.UNAUTHORIZED, 401),
  forbidden: (message = '无权限访问') => new AppError(message, CODE.FORBIDDEN, 403),
  notFound: (message = '资源不存在') => new AppError(message, CODE.NOT_FOUND, 404),
  conflict: (message = '记录已存在') => new AppError(message, CODE.CONFLICT, 409)
}

/** 成功响应 */
export function ok(res, data = null, message = 'ok', httpStatus = 200) {
  return res.status(httpStatus).json({ code: CODE.OK, message, data })
}