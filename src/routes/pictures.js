/**
 * 图片公共读取（上传与后台增删见 routes/upload.js、routes/admin.js）
 *   GET /api/pictures?blogId=   图片数组；前台相册不传 blogId 取全部
 */

import { Router } from 'express'
import { all } from '../db/index.js'
import { ok } from '../utils/response.js'
import { toInt } from '../utils/http.js'

const router = Router()

router.get('/', (req, res) => {
  const blogId = toInt(req.query.blogId, null)
  if (req.query.blogId !== undefined && req.query.blogId !== '' && blogId !== null) {
    return ok(res, all('SELECT * FROM picture WHERE BlogID = ? ORDER BY PictureID', blogId))
  }
  return ok(res, all('SELECT * FROM picture ORDER BY PictureID'))
})

export default router