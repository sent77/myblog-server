import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** 项目根目录（myblog-server/） */
export const ROOT_DIR = path.resolve(__dirname, '..')

/** 监听端口与地址（前端 Vite 代理到 http://127.0.0.1:3001） */
export const HOST = process.env.HOST || '127.0.0.1'
export const PORT = Number(process.env.PORT || 3001)

/** SQLite 数据库文件 */
export const DB_FILE = process.env.DB_FILE || path.join(ROOT_DIR, 'data', 'myblog.db')

/** 上传图片保存目录（对外通过 /uploads/** 访问） */
export const UPLOAD_DIR = path.join(ROOT_DIR, 'public', 'uploads')
export const UPLOAD_URL_PREFIX = '/uploads'
export const MAX_UPLOAD_SIZE = 5 * 1024 * 1024 // 5 MB

/** 会话 Cookie */
export const SESSION_COOKIE = 'myblog_sid'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 天

/** 匿名访客标识（用于未登录用户的点赞 / 收藏持久化，Cookie 中只存随机访客 ID） */
export const VISITOR_COOKIE = 'myblog_vid'
export const VISITOR_TTL_MS = 365 * 24 * 60 * 60 * 1000 // 1 年

/** 演示用「重置为初始数据」开关：生产环境移除/关闭 */
export const ALLOW_RESET = process.env.NODE_ENV !== 'production'

/** bcrypt 加盐轮数 */
export const BCRYPT_ROUNDS = 10