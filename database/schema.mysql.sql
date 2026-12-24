-- ============================================================
-- myblog-server MySQL 8 参考 DDL（取自《前后端对接文档》9.2，按需选用）
-- 本项目默认运行在 SQLite（database/schema.sql）；若改用 MySQL，
-- 把连接层替换为 mysql2 即可，表结构保持一致。另需新增会话表：
-- ============================================================

CREATE TABLE blog (
  BlogID      INT AUTO_INCREMENT PRIMARY KEY,
  UserName    VARCHAR(50)  NOT NULL UNIQUE,
  PassWord    VARCHAR(255) NOT NULL,
  ReallyName  VARCHAR(50)  NULL,
  Sex         VARCHAR(4)   NOT NULL DEFAULT '男',
  Birthday    DATE         NULL,
  Address     VARCHAR(100) NULL,
  PostCode    VARCHAR(20)  NULL,
  Subject     VARCHAR(100) NULL,
  Email       VARCHAR(100) NULL,
  HomePhone   VARCHAR(30)  NULL,
  MobilePhone VARCHAR(30)  NULL,
  QQ          VARCHAR(20)  NULL,
  ICQ         VARCHAR(20)  NULL,
  Question    VARCHAR(100) NULL,
  Answer      VARCHAR(100) NULL,
  RegTime     DATE         NOT NULL,
  IP          VARCHAR(45)  NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE admin (
  ID         INT AUTO_INCREMENT PRIMARY KEY,
  UserName   VARCHAR(20)  NOT NULL UNIQUE,
  PassWord   VARCHAR(255) NOT NULL,
  SuperAdmin CHAR(1)      NOT NULL DEFAULT '0',
  QQ         VARCHAR(20)  NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE category (
  c_id   INT AUTO_INCREMENT PRIMARY KEY,
  c_name VARCHAR(20) NOT NULL,
  BlogID INT NOT NULL,
  UNIQUE KEY uk_blog_name (BlogID, c_name),
  CONSTRAINT fk_cat_blog FOREIGN KEY (BlogID) REFERENCES blog(BlogID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE news (
  n_id      INT AUTO_INCREMENT PRIMARY KEY,
  n_title   VARCHAR(60)  NOT NULL,
  n_author  VARCHAR(20)  NULL,
  n_key     VARCHAR(120) NULL,
  n_content LONGTEXT     NOT NULL,
  n_hit     INT          NOT NULL DEFAULT 0,
  n_re      INT          NOT NULL DEFAULT 0,
  n_date    DATETIME     NOT NULL,
  n_iscmd   TINYINT      NOT NULL DEFAULT 0,
  c_id      INT          NOT NULL DEFAULT 0,
  BlogID    INT          NOT NULL,
  KEY idx_news_blog_date (BlogID, n_date),
  KEY idx_news_cat (c_id),
  KEY idx_news_cmd (n_iscmd, n_date),
  CONSTRAINT fk_news_blog FOREIGN KEY (BlogID) REFERENCES blog(BlogID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE replay (
  r_id      INT AUTO_INCREMENT PRIMARY KEY,
  r_nick    VARCHAR(20)  NOT NULL,
  r_title   VARCHAR(30)  NULL,
  r_content VARCHAR(300) NOT NULL,
  r_date    DATETIME     NOT NULL,
  n_id      INT          NOT NULL,
  KEY idx_replay_news_date (n_id, r_date),
  CONSTRAINT fk_replay_news FOREIGN KEY (n_id) REFERENCES news(n_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE message (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  nickname  VARCHAR(20)  NOT NULL,
  title     VARCHAR(30)  NULL,
  homepage  VARCHAR(255) NULL,
  content   VARCHAR(500) NOT NULL,
  mdate     DATETIME     NOT NULL,
  hf        VARCHAR(20)  NOT NULL DEFAULT '',
  KEY idx_message_mdate (mdate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE link (
  l_id   INT AUTO_INCREMENT PRIMARY KEY,
  l_name VARCHAR(30)  NOT NULL,
  l_url  VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE picture (
  PictureID INT AUTO_INCREMENT PRIMARY KEY,
  Subject   VARCHAR(30)   NOT NULL,
  ImageUrl  VARCHAR(1000) NOT NULL,
  BlogID    INT           NOT NULL,
  KEY idx_picture_blog (BlogID),
  CONSTRAINT fk_picture_blog FOREIGN KEY (BlogID) REFERENCES blog(BlogID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE tb_message (
  MessageID   INT AUTO_INCREMENT PRIMARY KEY,
  FriendName  VARCHAR(20)  NOT NULL,
  Sex         VARCHAR(4)   NOT NULL DEFAULT '男',
  Birthday    DATE         NULL,
  QQ          VARCHAR(20)  NULL,
  Email       VARCHAR(100) NULL,
  MobilePhone VARCHAR(30)  NULL,
  Address     VARCHAR(100) NULL,
  BlogID      INT NOT NULL,
  KEY idx_contact_blog (BlogID),
  CONSTRAINT fk_contact_blog FOREIGN KEY (BlogID) REFERENCES blog(BlogID) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 服务端会话表（SQLite 版见 database/schema.sql）
CREATE TABLE session (
  sid        VARCHAR(64) PRIMARY KEY,
  userName   VARCHAR(50) NOT NULL,
  role       VARCHAR(10) NOT NULL,
  blogId     INT         NULL,
  superAdmin VARCHAR(4)  NULL,
  expiresAt  BIGINT      NOT NULL,
  KEY idx_session_expire (expiresAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 文章点赞与收藏表（匿名访客标识区分用户）
CREATE TABLE article_reaction (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  n_id       INT         NOT NULL,
  visitor_id VARCHAR(64) NOT NULL,
  kind       VARCHAR(10) NOT NULL,
  created_at DATETIME    NOT NULL,
  UNIQUE KEY uk_reaction (n_id, visitor_id, kind),
  KEY idx_reaction_visitor (visitor_id, kind),
  CONSTRAINT fk_reaction_news FOREIGN KEY (n_id) REFERENCES news(n_id) ON DELETE CASCADE,
  CHECK (kind IN ('like', 'bookmark'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;