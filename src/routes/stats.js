/**
 * 统计（文档 6.2）
 *   GET /api/stats?blogId=   全站或单个博客的统计数字，字段与前端 getStats() 完全一致
 */

import { Router } from 'express'
import { get } from '../db/index.js'
import { ok } from '../utils/response.js'
import { toInt } from '../utils/http.js'

const router = Router()

export function computeStats(blogId = null) {
  const scoped = blogId !== null && blogId !== undefined && blogId !== ''
  const id = scoped ? Number(blogId) : null

  const articles = scoped
    ? get('SELECT COUNT(*) AS c, COALESCE(SUM(n_hit), 0) AS h FROM news WHERE BlogID = ?', id)
    : get('SELECT COUNT(*) AS c, COALESCE(SUM(n_hit), 0) AS h FROM news')
  const categories = scoped
    ? get('SELECT COUNT(*) AS c FROM category WHERE BlogID = ?', id).c
    : get('SELECT COUNT(*) AS c FROM category').c
  const replies = scoped
    ? get(
        'SELECT COUNT(*) AS c FROM replay r JOIN news n ON n.n_id = r.n_id WHERE n.BlogID = ?',
        id
      ).c
    : get('SELECT COUNT(*) AS c FROM replay').c
  const pictures = scoped
    ? get('SELECT COUNT(*) AS c FROM picture WHERE BlogID = ?', id).c
    : get('SELECT COUNT(*) AS c FROM picture').c
  const contacts = scoped
    ? get('SELECT COUNT(*) AS c FROM tb_message WHERE BlogID = ?', id).c
    : get('SELECT COUNT(*) AS c FROM tb_message').c

  return {
    articles: Number(articles.c),
    categories: Number(categories),
    replies: Number(replies),
    hits: Number(articles.h),
    messages: get('SELECT COUNT(*) AS c FROM message').c,
    links: get('SELECT COUNT(*) AS c FROM link').c,
    pictures: Number(pictures),
    contacts: Number(contacts),
    blogs: get('SELECT COUNT(*) AS c FROM blog').c,
    admins: get('SELECT COUNT(*) AS c FROM admin').c
  }
}

router.get('/', (req, res) => {
  const blogId = toInt(req.query.blogId, null)
  return ok(res, computeStats(blogId))
})

export default router