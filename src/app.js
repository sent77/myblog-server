/**
 * Express 应用装配：中间件、静态资源、路由、统一错误处理
 */

import express from 'express'
import { UPLOAD_DIR, UPLOAD_URL_PREFIX } from './config.js'
import { sessionMiddleware } from './middleware/session.js'
import { visitorMiddleware } from './middleware/visitor.js'
import { notFoundHandler, errorHandler } from './middleware/error.js'
import authRoutes from './routes/auth.js'
import blogRoutes from './routes/blogs.js'
import reactionRoutes from './routes/reactions.js'
import articleRoutes from './routes/articles.js'
import replyRoutes from './routes/replies.js'
import categoryRoutes from './routes/categories.js'
import messageRoutes from './routes/messages.js'
import linkRoutes from './routes/links.js'
import pictureRoutes from './routes/pictures.js'
import statsRoutes from './routes/stats.js'
import uploadRoutes from './routes/upload.js'
import adminRoutes from './routes/admin.js'
import sysRoutes from './routes/sys.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')

  app.use(express.json({ limit: '2mb' }))
  app.use(express.urlencoded({ extended: false }))

  // 本地开发跨域支持：Vite 代理是同源不需要；直连 5173 → 3001 时也可携带 Cookie
  app.use((req, res, next) => {
    const origin = req.headers.origin
    if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS')
      res.setHeader('Vary', 'Origin')
      if (req.method === 'OPTIONS') return res.sendStatus(204)
    }
    next()
  })

  // 解析 Cookie 会话 → req.session；解析或签发匿名访客标识 → req.visitorId
  app.use(sessionMiddleware)
  app.use(visitorMiddleware)

  // 上传图片静态托管：/uploads/xxx.png
  app.use(UPLOAD_URL_PREFIX, express.static(UPLOAD_DIR, { fallthrough: true, maxAge: '7d' }))

  // 健康检查
  app.get('/api/health', (req, res) => {
    res.json({ code: 0, message: 'ok', data: { status: 'up', service: 'myblog-server', time: new Date().toISOString() } })
  })

  // 业务路由（全部挂在 /api 下）
  app.use('/api/auth', authRoutes)
  app.use('/api/blogs', blogRoutes)
  app.use('/api/articles', reactionRoutes)
  app.use('/api/articles', articleRoutes)
  app.use('/api/replies', replyRoutes)
  app.use('/api/categories', categoryRoutes)
  app.use('/api/messages', messageRoutes)
  app.use('/api/links', linkRoutes)
  app.use('/api/pictures', pictureRoutes)
  app.use('/api/stats', statsRoutes)
  app.use('/api/upload', uploadRoutes)
  app.use('/api/admin', adminRoutes)
  app.use('/api/sys', sysRoutes)

  // 404 与统一错误响应
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}