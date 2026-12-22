/**
 * 博主账号（文档 6.1）
 *   GET  /api/blogs/check-username  注册页实时查重
 *   POST /api/blogs/register        注册博主并自动建立会话
 *   GET  /api/blogs                 博主列表（不含密码）
 *   GET  /api/blogs/:id             博主信息（不含密码）
 *   PUT  /api/blogs/:id             修改资料（博主本人 / 管理员）
 *   PUT  /api/blogs/:id/password    修改密码（博主本人 / 管理员）
 */

import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { all, get, run, tx } from '../db/index.js'
import { ok, Errors } from '../utils/response.js'
import { str, idParam, isEmail, ensureMaxLen } from '../utils/http.js'
import { today } from '../utils/time.js'
import { BCRYPT_ROUNDS } from '../config.js'
import { requireLogin, safeBlog, clientIp } from '../middleware/auth.js'
import { createSession, updateSessionUserName } from '../middleware/session.js'

const router = Router()

/* ---------- 注册与查重 ---------- */

router.get('/check-username', (req, res) => {
  const userName = str(req.query.userName)
  if (!userName) return ok(res, { taken: false })
  const hit = get('SELECT BlogID FROM blog WHERE UserName = ?', userName)
  return ok(res, { taken: !!hit })
})

router.post('/register', (req, res) => {
  const b = req.body || {}
  const userName = str(b.userName)
  const passWord = String(b.passWord ?? '')

  if (!userName) throw Errors.badRequest('用户名不能为空')
  ensureMaxLen(userName, 50, '用户名不能超过 50 个字符')
  if (passWord.length < 6) throw Errors.badRequest('密码至少 6 位')
  assertEmail(b.email, '邮箱格式不正确，例如 name@example.com')

  const exists = get('SELECT BlogID FROM blog WHERE UserName = ?', userName)
  if (exists) throw Errors.conflict('该用户名已被注册')

  const row = {
    UserName: userName,
    ReallyName: str(b.reallyName),
    Sex: str(b.sex) === '女' ? '女' : '男',
    Birthday: str(b.birthday),
    Address: str(b.address),
    PostCode: str(b.postCode),
    Subject: str(b.subject),
    Email: str(b.email),
    HomePhone: str(b.homePhone),
    MobilePhone: str(b.mobilePhone),
    QQ: str(b.qq),
    Question: str(b.question),
    Answer: str(b.answer)
  }

  const blog = tx(() => {
    const info = run(
      `INSERT INTO blog (UserName, PassWord, ReallyName, Sex, Birthday, Address, PostCode, Subject,
         Email, HomePhone, MobilePhone, QQ, ICQ, Question, Answer, RegTime, IP)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`,
      row.UserName,
      bcrypt.hashSync(passWord, BCRYPT_ROUNDS),
      row.ReallyName,
      row.Sex,
      row.Birthday,
      row.Address,
      row.PostCode,
      row.Subject,
      row.Email,
      row.HomePhone,
      row.MobilePhone,
      row.QQ,
      row.Question,
      row.Answer,
      today(),
      clientIp(req)
    )
    return get('SELECT * FROM blog WHERE BlogID = ?', info.lastInsertRowid)
  })

  // 文档：注册成功后可直接建立会话（前端随后调用登录接口也兼容）
  createSession(res, {
    userName: blog.UserName,
    role: 'blogger',
    blogId: blog.BlogID,
    superAdmin: null
  })
  return ok(res, safeBlog(blog), 'ok', 201)
})

/* ---------- 查询 ---------- */

router.get('/', (req, res) => {
  const rows = all('SELECT * FROM blog ORDER BY BlogID').map(safeBlog)
  return ok(res, rows)
})

router.get('/:id', (req, res) => {
  const id = idParam(req, 'id', '博客编号')
  const blog = get('SELECT * FROM blog WHERE BlogID = ?', id)
  if (!blog) throw Errors.notFound('博客不存在')
  return ok(res, safeBlog(blog))
})

/* ---------- 修改资料 ---------- */

router.put('/:id', requireLogin, (req, res) => {
  const id = idParam(req, 'id', '博客编号')
  if (req.session.role === 'blogger' && req.session.blogId !== id) {
    throw Errors.forbidden('无权限操作其他博客')
  }
  const blog = get('SELECT * FROM blog WHERE BlogID = ?', id)
  if (!blog) throw Errors.notFound('博客不存在')

  const b = req.body || {}
  const userName = b.UserName !== undefined ? str(b.UserName) : blog.UserName
  if (!userName) throw Errors.badRequest('用户名不能为空')
  ensureMaxLen(userName, 50, '用户名不能超过 50 个字符')
  const dup = get('SELECT BlogID FROM blog WHERE UserName = ? AND BlogID <> ?', userName, id)
  if (dup) throw Errors.conflict('该用户名已被注册')

  const next = {
    UserName: userName,
    ReallyName: b.ReallyName !== undefined ? str(b.ReallyName) : blog.ReallyName,
    Subject: b.Subject !== undefined ? str(b.Subject) : blog.Subject,
    Sex: b.Sex !== undefined ? (str(b.Sex) === '女' ? '女' : '男') : blog.Sex,
    Birthday: b.Birthday !== undefined ? str(b.Birthday) : blog.Birthday,
    Email: b.Email !== undefined ? str(b.Email) : blog.Email,
    Address: b.Address !== undefined ? str(b.Address) : blog.Address,
    PostCode: b.PostCode !== undefined ? str(b.PostCode) : blog.PostCode,
    HomePhone: b.HomePhone !== undefined ? str(b.HomePhone) : blog.HomePhone,
    MobilePhone: b.MobilePhone !== undefined ? str(b.MobilePhone) : blog.MobilePhone,
    QQ: b.QQ !== undefined ? str(b.QQ) : blog.QQ,
    Question: b.Question !== undefined ? str(b.Question) : blog.Question,
    Answer: b.Answer !== undefined ? str(b.Answer) : blog.Answer
  }
  assertEmail(next.Email, '邮箱格式不正确')
  ensureMaxLen(next.ReallyName, 50, '真实姓名不能超过 50 个字符')
  ensureMaxLen(next.Subject, 100, '博客主题不能超过 100 个字符')
  ensureMaxLen(next.Address, 100, '地址不能超过 100 个字符')
  ensureMaxLen(next.PostCode, 20, '邮编不能超过 20 个字符')
  ensureMaxLen(next.HomePhone, 30, '固定电话不能超过 30 个字符')
  ensureMaxLen(next.MobilePhone, 30, '手机不能超过 30 个字符')
  ensureMaxLen(next.QQ, 20, 'QQ 不能超过 20 个字符')
  ensureMaxLen(next.Question, 100, '密码提示问题不能超过 100 个字符')
  ensureMaxLen(next.Answer, 100, '提示问题答案不能超过 100 个字符')

  tx(() => {
    run(
      `UPDATE blog SET UserName = ?, ReallyName = ?, Subject = ?, Sex = ?, Birthday = ?, Email = ?,
         Address = ?, PostCode = ?, HomePhone = ?, MobilePhone = ?, QQ = ?, Question = ?, Answer = ?
       WHERE BlogID = ?`,
      next.UserName,
      next.ReallyName,
      next.Subject,
      next.Sex,
      next.Birthday,
      next.Email,
      next.Address,
      next.PostCode,
      next.HomePhone,
      next.MobilePhone,
      next.QQ,
      next.Question,
      next.Answer,
      id
    )
    if (req.session.role === 'blogger' && req.session.blogId === id && blog.UserName !== next.UserName) {
      updateSessionUserName(req, next.UserName)
    }
  })

  return ok(res, safeBlog(get('SELECT * FROM blog WHERE BlogID = ?', id)))
})

/* ---------- 修改密码 ---------- */

router.put('/:id/password', requireLogin, (req, res) => {
  const id = idParam(req, 'id', '博客编号')
  if (req.session.role === 'blogger' && req.session.blogId !== id) {
    throw Errors.forbidden('无权限操作其他博客')
  }
  const blog = get('SELECT * FROM blog WHERE BlogID = ?', id)
  if (!blog) throw Errors.notFound('博客不存在')

  const oldPassword = String(req.body?.oldPassword ?? '')
  const newPassword = String(req.body?.newPassword ?? '')
  if (!oldPassword || !bcrypt.compareSync(oldPassword, blog.PassWord)) {
    throw Errors.badRequest('当前密码不正确')
  }
  if (newPassword.length < 6) throw Errors.badRequest('新密码至少 6 位')
  ensureMaxLen(newPassword, 100, '新密码不能超过 100 个字符')

  run('UPDATE blog SET PassWord = ? WHERE BlogID = ?', bcrypt.hashSync(newPassword, BCRYPT_ROUNDS), id)
  return ok(res, null)
})

/* ---------- 内部工具 ---------- */

function assertEmail(email, message = '邮箱格式不正确') {
  if (email && !isEmail(email)) throw Errors.badRequest(message)
}

export default router