/**
 * 友情链接公共读取（后台增删改见 routes/admin.js）
 *   GET /api/links    友链数组
 */

import { Router } from 'express'
import { all } from '../db/index.js'
import { ok } from '../utils/response.js'

const router = Router()

router.get('/', (req, res) => {
  return ok(res, all('SELECT * FROM link ORDER BY l_id'))
})

export default router