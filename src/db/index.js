/**
 * 数据库访问层：Node.js 内置 node:sqlite（无需安装数据库服务）
 * 首次打开自动建表；blog 表为空时自动写入种子数据。
 */

import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { DB_FILE, UPLOAD_DIR } from '../config.js'
import { SCHEMA_SQL } from './schema.js'
import { seedDatabase } from './seed.js'

let conn = null
const stmts = new Map()

function stmt(sql) {
  let s = stmts.get(sql)
  if (!s) {
    s = conn.prepare(sql)
    stmts.set(sql, s)
  }
  return s
}

function open() {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true })
  fs.mkdirSync(UPLOAD_DIR, { recursive: true })
  conn = new DatabaseSync(DB_FILE)
  conn.exec('PRAGMA foreign_keys = ON;')
  conn.exec('PRAGMA busy_timeout = 5000;')
  conn.exec(SCHEMA_SQL)
  const row = conn.prepare('SELECT COUNT(*) AS c FROM blog').get()
  if (!row || Number(row.c) === 0) {
    conn.exec('BEGIN IMMEDIATE')
    try {
      seedDatabase(conn)
      conn.exec('COMMIT')
    } catch (e) {
      conn.exec('ROLLBACK')
      throw e
    }
  }
  console.log(`[db] SQLite 已就绪：${DB_FILE}`)
}

function ensureOpen() {
  if (!conn) open()
}

/** 显式初始化（服务启动时调用：建表 + 无数据时写入种子） */
export function initDatabase() {
  ensureOpen()
}

/** 查询多行，返回普通对象数组 */
export function all(sql, ...params) {
  ensureOpen()
  const rows = stmt(sql).all(...params)
  return rows.map((r) => ({ ...r }))
}

/** 查询单行，未命中返回 null */
export function get(sql, ...params) {
  ensureOpen()
  const row = stmt(sql).get(...params)
  return row ? { ...row } : null
}

/** 执行写语句，返回 { changes, lastInsertRowid } */
export function run(sql, ...params) {
  ensureOpen()
  const info = stmt(sql).run(...params)
  return { changes: Number(info.changes), lastInsertRowid: Number(info.lastInsertRowid) }
}

/** 执行多条 SQL（DDL 等） */
export function exec(sql) {
  ensureOpen()
  conn.exec(sql)
}

/** 事务包装：回调抛错自动回滚（不要嵌套调用） */
export function tx(fn) {
  ensureOpen()
  conn.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    conn.exec('COMMIT')
    return result
  } catch (e) {
    try {
      conn.exec('ROLLBACK')
    } catch {
      // 忽略回滚失败
    }
    throw e
  }
}

/** 取得 db 帮助函数集合（供 utils/http.js 的 respondList 使用） */
export function db() {
  return { all, get, run, exec, tx }
}

/** 清空数据库文件并重新建表 + 写入种子数据 */
export function resetDatabase() {
  closeDatabase()
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const f = DB_FILE + suffix
    if (fs.existsSync(f)) fs.rmSync(f, { force: true })
  }
  stmts.clear()
  ensureOpen()
}

/** 在已有连接内把全部业务数据恢复为种子数据（保留会话表） */
export function resetBusinessData() {
  return tx(() => {
    seedDatabase({
      exec: (sql) => conn.exec(sql),
      prepare: (sql) => conn.prepare(sql)
    })
    stmts.clear()
  })
}

export function closeDatabase() {
  if (conn) {
    try {
      conn.close()
    } catch {
      // 忽略
    }
  }
  conn = null
  stmts.clear()
}