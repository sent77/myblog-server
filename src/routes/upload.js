/**
 * 图片上传（文档 6.4.7 / 6.5）
 *   POST /api/upload    multipart/form-data，字段名 file；仅 image/*、≤5MB
 *   返回 { url: '/uploads/xxx.png' }，该地址可直接作为图片 src 使用
 */

import { Router } from 'express'
import multer from 'multer'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { MAX_UPLOAD_SIZE, UPLOAD_DIR } from '../config.js'
import { ok, Errors, AppError } from '../utils/response.js'
import { requireLogin } from '../middleware/auth.js'

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
  'image/avif': '.avif'
}
const ALLOWED_EXT = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg', '.avif']

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_SIZE, files: 1 },
  fileFilter(req, file, cb) {
    if (!file.mimetype || !file.mimetype.startsWith('image/')) {
      return cb(new AppError('只能上传图片文件', 40000, 400))
    }
    cb(null, true)
  }
})

const router = Router()

router.post('/', requireLogin, (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err instanceof AppError) return next(err)
      if (err.code === 'LIMIT_FILE_SIZE') return next(Errors.badRequest('图片大小不能超过 5MB'))
      if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        return next(Errors.badRequest('上传字段名应为 file，且一次只能上传一张图片'))
      }
      return next(err)
    }
    if (!req.file) return next(Errors.badRequest('请选择要上传的图片'))

    const extFromName = path.extname(req.file.originalname || '').toLowerCase()
    const ext = MIME_EXT[req.file.mimetype] || (ALLOWED_EXT.includes(extFromName) ? extFromName : '.png')
    const filename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`

    fs.mkdirSync(UPLOAD_DIR, { recursive: true })
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), req.file.buffer)
    return ok(res, { url: `/uploads/${filename}` }, 'ok', 201)
  })
})

export default router