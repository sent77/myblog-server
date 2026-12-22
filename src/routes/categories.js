/**
 * 分类公共接口（文档 6.2 / 6.4.2）
 *   GET /api/categories?blogId=   分类数组，附每个分类的文章数 count
 */

import { Router } from 'express'
import { all } from '../db/index.js'
import { ok } from '../utils/response.js'
import { toInt } from '../utils/http.js'

const router = Router()

router.get('/', (req, res) => {
  const blogId = toInt(req.query.blogId, null)
  const params = []
  let where = ''
  if (req.query.blogId !== undefined && req.query.blogId !== '' && blogId !== null) {
    where = 'WHERE c.BlogID = ?'
    params.push(blogId)
  }
  const rows = all(
    `SELECT c.c_id, c.c_name, c.BlogID,
            (SELECT COUNT(*) FROM news n WHERE n.c_id = c.c_id) AS count
     FROM category c ${where}
     ORDER BY c.c_id`,
    ...params
  )
  return ok(res, rows)
})

export default router