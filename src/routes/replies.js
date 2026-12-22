/**
 * 评论公共接口（文档 6.2 / 6.4.3）
 *   GET /api/replies/latest?limit=5    最新评论（侧栏、后台概览用）
 */

import { Router } from 'express'
import { all } from '../db/index.js'
import { ok } from '../utils/response.js'
import { toInt } from '../utils/http.js'

const router = Router()

router.get('/latest', (req, res) => {
  let limit = toInt(req.query.limit, 5)
  if (limit === null || limit < 1) limit = 5
  if (limit > 100) limit = 100
  const rows = all(
    `SELECT r.*, n.n_title AS n_title
     FROM replay r LEFT JOIN news n ON n.n_id = r.n_id
     ORDER BY r.r_date DESC, r.r_id DESC LIMIT ?`,
    limit
  )
  return ok(res, rows)
})

export default router