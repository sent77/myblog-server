/**
 * 重建数据库：删除 data/myblog.db 并重新建表 + 写入种子数据
 * 用法：npm run seed
 */

import { resetDatabase, closeDatabase } from '../src/db/index.js'
import { DB_FILE } from '../src/config.js'

resetDatabase()
closeDatabase()
console.log(`[seed] 数据库已重建并写入种子数据：${DB_FILE}`)