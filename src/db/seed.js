/**
 * 种子数据：由前端仓库 src/data/seed.js 导出为 seed-data.json（与原 db_Blog 示例数据一致）
 * 写入时对演示密码做 bcrypt 哈希，接口永不返回密码。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { BCRYPT_ROUNDS } from '../config.js'
import { TABLES } from './schema.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export function loadSeedData() {
  const file = path.join(__dirname, 'seed-data.json')
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

/**
 * 清空全部业务表并写入种子数据（在调用方事务内执行）
 * @param {{ exec: Function, run: Function }} conn 数据库连接
 */
export function seedDatabase(conn) {
  const seed = loadSeedData()

  // 外键约束下按「子表 → 父表」顺序清空
  for (const t of TABLES) {
    if (t === 'session') continue
    conn.exec(`DELETE FROM ${t}`)
  }
  // 重置自增序列，使新数据 ID 从种子最大值继续递增
  conn.exec("DELETE FROM sqlite_sequence WHERE name IN ('blog','admin','category','news','replay','message','link','picture','tb_message','article_reaction')")

  const ins = (sql, rows) => {
    const stmt = conn.prepare(sql)
    for (const r of rows) stmt.run(...r)
  }

  ins(
    `INSERT INTO blog (BlogID, UserName, PassWord, ReallyName, Sex, Birthday, Address, PostCode, Subject,
       Email, HomePhone, MobilePhone, QQ, ICQ, Question, Answer, RegTime, IP)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    seed.blogs.map((b) => [
      b.BlogID,
      b.UserName,
      bcrypt.hashSync(String(b.PassWord), BCRYPT_ROUNDS),
      b.ReallyName || '',
      b.Sex || '男',
      b.Birthday || '',
      b.Address || '',
      b.PostCode || '',
      b.Subject || '',
      b.Email || '',
      b.HomePhone || '',
      b.MobilePhone || '',
      b.QQ || '',
      b.ICQ || '',
      b.Question || '',
      b.Answer || '',
      b.RegTime || '',
      b.IP || ''
    ])
  )

  ins(
    'INSERT INTO admin (ID, UserName, PassWord, SuperAdmin, QQ) VALUES (?, ?, ?, ?, ?)',
    seed.admins.map((a) => [
      a.ID,
      a.UserName,
      bcrypt.hashSync(String(a.PassWord), BCRYPT_ROUNDS),
      String(a.SuperAdmin) === '1' ? '1' : '0',
      a.QQ || ''
    ])
  )

  ins('INSERT INTO category (c_id, c_name, BlogID) VALUES (?, ?, ?)', seed.categories.map((c) => [c.c_id, c.c_name, c.BlogID]))

  ins(
    `INSERT INTO news (n_id, n_title, n_author, n_key, n_content, n_hit, n_re, n_date, n_iscmd, c_id, BlogID)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    seed.articles.map((a) => [
      a.n_id,
      a.n_title,
      a.n_author || '',
      a.n_key || '',
      a.n_content,
      a.n_hit || 0,
      a.n_re || 0,
      a.n_date,
      a.n_iscmd ? 1 : 0,
      a.c_id || 0,
      a.BlogID
    ])
  )

  ins(
    'INSERT INTO replay (r_id, r_nick, r_title, r_content, r_date, n_id) VALUES (?, ?, ?, ?, ?, ?)',
    seed.replies.map((r) => [r.r_id, r.r_nick, r.r_title || '', r.r_content, r.r_date, r.n_id])
  )

  ins(
    'INSERT INTO message (id, nickname, title, homepage, content, mdate, hf) VALUES (?, ?, ?, ?, ?, ?, ?)',
    seed.messages.map((m) => [m.id, m.nickname, m.title || '', m.homepage || '', m.content, m.mdate, m.hf || ''])
  )

  ins('INSERT INTO link (l_id, l_name, l_url) VALUES (?, ?, ?)', seed.links.map((l) => [l.l_id, l.l_name, l.l_url]))

  ins(
    'INSERT INTO picture (PictureID, Subject, ImageUrl, BlogID) VALUES (?, ?, ?, ?)',
    seed.pictures.map((p) => [p.PictureID, p.Subject, p.ImageUrl, p.BlogID])
  )

  ins(
    `INSERT INTO tb_message (MessageID, FriendName, Sex, Birthday, QQ, Email, MobilePhone, Address, BlogID)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    seed.contacts.map((c) => [
      c.MessageID,
      c.FriendName,
      c.Sex || '男',
      c.Birthday || '',
      c.QQ || '',
      c.Email || '',
      c.MobilePhone || '',
      c.Address || '',
      c.BlogID
    ])
  )
}