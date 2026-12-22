/**
 * 时间工具：全站统一输出「服务器本地时间」
 *   日期时间：YYYY-MM-DD HH:mm（定长，便于字符串排序）
 *   日期：    YYYY-MM-DD
 */

const p = (n) => String(n).padStart(2, '0')

/** 当前日期时间：YYYY-MM-DD HH:mm */
export function nowDateTime(d = new Date()) {
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/** 当前日期：YYYY-MM-DD */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}