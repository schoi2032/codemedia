BEGIN;

ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS repo_url TEXT;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS demo_url TEXT;
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS snippet TEXT;

CREATE TABLE IF NOT EXISTS public.post_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  uid TEXT NOT NULL REFERENCES public.users(id),
  body TEXT NOT NULL,
  created BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS post_comments_post ON public.post_comments(post_id, created, id);

CREATE TABLE IF NOT EXISTS public.post_solutions (
  post_id TEXT PRIMARY KEY REFERENCES public.posts(id) ON DELETE CASCADE,
  comment_id TEXT NOT NULL REFERENCES public.post_comments(id) ON DELETE CASCADE
);

ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_solutions ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.message_reads (
  uid TEXT NOT NULL REFERENCES public.users(id),
  peer TEXT NOT NULL REFERENCES public.users(id),
  created BIGINT NOT NULL,
  message_id TEXT NOT NULL REFERENCES public.messages(id),
  PRIMARY KEY (uid,peer)
);
ALTER TABLE public.message_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.post_comments, public.post_solutions, public.message_reads FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_comments, public.post_solutions, public.message_reads TO service_role;

COMMIT;
