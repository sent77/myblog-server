/**
 * 文章点赞与收藏（公开接口，按匿名访客标识隔离状态）
 *   GET /api/articles/:id/reactions  查询该文章点赞/收藏总数及当前访客是否已操作
 *   PUT /api/articles/:id/reactions  幂等设置当前访客对某文章的点赞/收藏状态
 *
 * 请求体：{ kind: 'like' | 'bookmark', active: boolean }
 * 响应 data：{ liked, bookmarked, likeCount, bookmarkCount }
 */

import { Router } from 'express'
import { all, get, run, tx } from '../db/index.js'
import { ok, Errors } from '../utils/response.js'
import { str, idParam } from '../utils/http.js'
import { nowDateTime } from '../utils/time.js'

const router = Router()
const VALID_KINDS = new Set(['like', 'bookmark'])

function getSummary(nId, visitorId) {
  const rows = all(
    'SELECT kind, COUNT(*) AS c FROM article_reaction WHERE n_id = ? GROUP BY kind',
    nId
  )
  const counts = { like: 0, bookmark: 0 }
  for (const r of rows) {
    if (r.kind in counts) counts[r.kind] = Number(r.c)
  }
  const mine = all(
    'SELECT kind FROM article_reaction WHERE n_id = ? AND visitor_id = ?',
    nId,
    visitorId
  )
  const mineSet = new Set(mine.map((r) => r.kind))
  return {
    liked: mineSet.has('like'),
    bookmarked: mineSet.has('bookmark'),
    likeCount: counts.like,
    bookmarkCount: counts.bookmark
  }
}

router.get('/:id/reactions', (req, res) => {
  const id = idParam(req, 'id', '文章编号')
  const article = get('SELECT n_id FROM news WHERE n_id = ?', id)
  if (!article) throw Errors.notFound('文章不存在')
  return ok(res, getSummary(id, req.visitorId))
})

router.put('/:id/reactions', (req, res) => {
  const id = idParam(req, 'id', '文章编号')
  const article = get('SELECT n_id FROM news WHERE n_id = ?', id)
  if (!article) throw Errors.notFound('文章不存在')

  const b = req.body || {}
  const kind = str(b.kind)
  if (!VALID_KINDS.has(kind)) {
    throw Errors.badRequest('互动类型只能是 like 或 bookmark')
  }
  if (typeof b.active !== 'boolean') {
    throw Errors.badRequest('active 必须为布尔值')
  }
  const active = b.active
  const visitorId = req.visitorId

  tx(() => {
    if (active) {
      // UNIQUE(n_id, visitor_id, kind) + INSERT OR IGNORE：重复点赞不会产生重复行
      run(
        'INSERT OR IGNORE INTO article_reaction (n_id, visitor_id, kind, created_at) VALUES (?, ?, ?, ?)',
        id,
        visitorId,
        kind,
        nowDateTime()
      )
    } else {
      run(
        'DELETE FROM article_reaction WHERE n_id = ? AND visitor_id = ? AND kind = ?',
        id,
        visitorId,
        kind
      )
    }
  })

  return ok(res, getSummary(id, visitorId))
})

export default router
