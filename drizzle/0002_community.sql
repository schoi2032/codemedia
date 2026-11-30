ALTER TABLE posts ADD COLUMN repo_url TEXT;
ALTER TABLE posts ADD COLUMN demo_url TEXT;
ALTER TABLE posts ADD COLUMN snippet TEXT;

CREATE TABLE post_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX post_comments_post ON post_comments(post_id, created, id);

CREATE TABLE post_solutions (
  post_id TEXT PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
  comment_id TEXT NOT NULL REFERENCES post_comments(id) ON DELETE CASCADE
);

CREATE TABLE message_reads (
  uid TEXT NOT NULL REFERENCES users(id),
  peer TEXT NOT NULL REFERENCES users(id),
  created INTEGER NOT NULL,
  message_id TEXT NOT NULL REFERENCES messages(id),
  PRIMARY KEY (uid,peer)
);
