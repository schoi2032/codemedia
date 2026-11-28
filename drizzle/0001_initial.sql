CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, salt TEXT NOT NULL, password TEXT NOT NULL, name TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS follows (uid TEXT NOT NULL REFERENCES users(id), target TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(uid,target));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, body TEXT NOT NULL, tag TEXT NOT NULL, mime TEXT, img BLOB, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS posts_created ON posts(created DESC,id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES users(id), recipient TEXT NOT NULL REFERENCES users(id), body TEXT NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_inbox ON messages(recipient,created);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_outbox ON messages(sender,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS blocks (uid TEXT NOT NULL REFERENCES users(id), target TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(uid,target));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS attempts (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
