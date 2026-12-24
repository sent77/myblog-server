/**
 * 数据库表结构（SQLite 方言），字段名与《前后端对接文档》第 4 节完全一致
 * 关系：
 *   blog 1 ──< category / news / picture / tb_message （ON DELETE CASCADE）
 *   news 1 ──< replay （ON DELETE CASCADE）
 *   news.c_id → category.c_id 由应用层维护：删除分类时把文章 c_id 置 0（未分类）
 */

export const TABLES = [
  'session',
  'article_reaction',
  'replay',
  'news',
  'category',
  'picture',
  'tb_message',
  'message',
  'link',
  'admin',
  'blog'
]

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS blog (
  BlogID      INTEGER PRIMARY KEY AUTOINCREMENT,
  UserName    TEXT    NOT NULL UNIQUE,
  PassWord    TEXT    NOT NULL,
  ReallyName  TEXT    DEFAULT '',
  Sex         TEXT    NOT NULL DEFAULT '男',
  Birthday    TEXT    DEFAULT '',
  Address     TEXT    DEFAULT '',
  PostCode    TEXT    DEFAULT '',
  Subject     TEXT    DEFAULT '',
  Email       TEXT    DEFAULT '',
  HomePhone   TEXT    DEFAULT '',
  MobilePhone TEXT    DEFAULT '',
  QQ          TEXT    DEFAULT '',
  ICQ         TEXT    DEFAULT '',
  Question    TEXT    DEFAULT '',
  Answer      TEXT    DEFAULT '',
  RegTime     TEXT    NOT NULL,
  IP          TEXT    DEFAULT ''
);

CREATE TABLE IF NOT EXISTS admin (
  ID         INTEGER PRIMARY KEY AUTOINCREMENT,
  UserName   TEXT    NOT NULL UNIQUE,
  PassWord   TEXT    NOT NULL,
  SuperAdmin TEXT    NOT NULL DEFAULT '0',
  QQ         TEXT    DEFAULT ''
);

CREATE TABLE IF NOT EXISTS category (
  c_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  c_name TEXT    NOT NULL,
  BlogID INTEGER NOT NULL REFERENCES blog(BlogID) ON DELETE CASCADE,
  UNIQUE (BlogID, c_name)
);

CREATE TABLE IF NOT EXISTS news (
  n_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  n_title   TEXT    NOT NULL,
  n_author  TEXT    DEFAULT '',
  n_key     TEXT    DEFAULT '',
  n_content TEXT    NOT NULL,
  n_hit     INTEGER NOT NULL DEFAULT 0,
  n_re      INTEGER NOT NULL DEFAULT 0,
  n_date    TEXT    NOT NULL,
  n_iscmd   INTEGER NOT NULL DEFAULT 0,
  c_id      INTEGER NOT NULL DEFAULT 0,
  BlogID    INTEGER NOT NULL REFERENCES blog(BlogID) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS replay (
  r_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  r_nick    TEXT    NOT NULL,
  r_title   TEXT    DEFAULT '',
  r_content TEXT    NOT NULL,
  r_date    TEXT    NOT NULL,
  n_id      INTEGER NOT NULL REFERENCES news(n_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS message (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  nickname TEXT    NOT NULL,
  title    TEXT    DEFAULT '',
  homepage TEXT    DEFAULT '',
  content  TEXT    NOT NULL,
  mdate    TEXT    NOT NULL,
  hf       TEXT    NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS link (
  l_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  l_name TEXT    NOT NULL,
  l_url  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS picture (
  PictureID INTEGER PRIMARY KEY AUTOINCREMENT,
  Subject   TEXT    NOT NULL,
  ImageUrl  TEXT    NOT NULL,
  BlogID    INTEGER NOT NULL REFERENCES blog(BlogID) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tb_message (
  MessageID   INTEGER PRIMARY KEY AUTOINCREMENT,
  FriendName  TEXT    NOT NULL,
  Sex         TEXT    NOT NULL DEFAULT '男',
  Birthday    TEXT    DEFAULT '',
  QQ          TEXT    DEFAULT '',
  Email       TEXT    DEFAULT '',
  MobilePhone TEXT    DEFAULT '',
  Address     TEXT    DEFAULT '',
  BlogID      INTEGER NOT NULL REFERENCES blog(BlogID) ON DELETE CASCADE
);

-- 文章点赞与收藏表（按匿名访客标识区分用户，n_id + visitor_id + kind 唯一）
CREATE TABLE IF NOT EXISTS article_reaction (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  n_id       INTEGER NOT NULL REFERENCES news(n_id) ON DELETE CASCADE,
  visitor_id TEXT    NOT NULL,
  kind       TEXT    NOT NULL CHECK (kind IN ('like', 'bookmark')),
  created_at TEXT    NOT NULL,
  UNIQUE (n_id, visitor_id, kind)
);

-- 服务端会话表（Cookie 里只放随机 sid）
CREATE TABLE IF NOT EXISTS session (
  sid        TEXT    PRIMARY KEY,
  userName   TEXT    NOT NULL,
  role       TEXT    NOT NULL,
  blogId     INTEGER,
  superAdmin TEXT,
  expiresAt  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_news_blog_date ON news(BlogID, n_date);
CREATE INDEX IF NOT EXISTS idx_news_cat       ON news(c_id);
CREATE INDEX IF NOT EXISTS idx_news_cmd       ON news(n_iscmd, n_date);
CREATE INDEX IF NOT EXISTS idx_news_hit       ON news(n_hit);
CREATE INDEX IF NOT EXISTS idx_news_re        ON news(n_re);
CREATE INDEX IF NOT EXISTS idx_replay_news    ON replay(n_id, r_date);
CREATE INDEX IF NOT EXISTS idx_replay_date    ON replay(r_date);
CREATE INDEX IF NOT EXISTS idx_message_mdate  ON message(mdate);
CREATE INDEX IF NOT EXISTS idx_picture_blog   ON picture(BlogID);
CREATE INDEX IF NOT EXISTS idx_contact_blog   ON tb_message(BlogID);
CREATE INDEX IF NOT EXISTS idx_session_expire ON session(expiresAt);
CREATE INDEX IF NOT EXISTS idx_reaction_news_kind ON article_reaction(n_id, kind);
CREATE INDEX IF NOT EXISTS idx_reaction_visitor   ON article_reaction(visitor_id, kind);
`