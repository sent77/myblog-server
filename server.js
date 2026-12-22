/**
 * myblog-server 启动入口
 *   npm start    → http://127.0.0.1:3001
 */

import { createApp } from './src/app.js'
import { initDatabase, closeDatabase } from './src/db/index.js'
import { HOST, PORT, DB_FILE } from './src/config.js'

// 首次启动自动建表 + 写入种子数据（演示账号见 README）
initDatabase()

const app = createApp()
const server = app.listen(PORT, HOST, () => {
  console.log('==============================================')
  console.log(`  myblog-server 已启动：http://${HOST}:${PORT}`)
  console.log(`  健康检查：http://${HOST}:${PORT}/api/health`)
  console.log(`  数据库文件：${DB_FILE}`)
  console.log('==============================================')
})

function shutdown() {
  server.close(() => {
    closeDatabase()
    process.exit(0)
  })
  // 兜底：2 秒后强制退出
  setTimeout(() => process.exit(0), 2000).unref()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)