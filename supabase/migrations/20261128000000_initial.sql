-- Server-side schema for CODEMEDIA on Supabase PostgreSQL.
BEGIN;

CREATE TABLE IF NOT EXISTS public.users (id TEXT PRIMARY KEY, salt TEXT NOT NULL, password TEXT NOT NULL, name TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS public.sessions (token TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES public.users(id), expires BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_expiry ON public.sessions(expires);
CREATE TABLE IF NOT EXISTS public.follows (uid TEXT NOT NULL REFERENCES public.users(id), target TEXT NOT NULL REFERENCES public.users(id), PRIMARY KEY(uid,target));
CREATE TABLE IF NOT EXISTS public.posts (id TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES public.users(id), title TEXT NOT NULL, body TEXT NOT NULL, tag TEXT NOT NULL, mime TEXT, img BYTEA, created BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS posts_created ON public.posts(created DESC,id DESC);
CREATE TABLE IF NOT EXISTS public.messages (id TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES public.users(id), recipient TEXT NOT NULL REFERENCES public.users(id), body TEXT NOT NULL, created BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS messages_inbox ON public.messages(recipient,created);
CREATE INDEX IF NOT EXISTS messages_outbox ON public.messages(sender,created);
CREATE TABLE IF NOT EXISTS public.blocks (uid TEXT NOT NULL REFERENCES public.users(id), target TEXT NOT NULL REFERENCES public.users(id), PRIMARY KEY(uid,target));
CREATE TABLE IF NOT EXISTS public.attempts (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires BIGINT NOT NULL);

-- These tables are accessed by the backend. Browser roles have no direct access.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.users, public.sessions, public.follows, public.posts, public.messages, public.blocks, public.attempts
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users, public.sessions, public.follows, public.posts, public.messages, public.blocks, public.attempts
  TO service_role;

COMMIT;
