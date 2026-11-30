BEGIN;

ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS hashtags TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.bookmarks (
  uid TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  PRIMARY KEY (uid,post_id)
);
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bookmarks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.bookmarks TO service_role;

COMMIT;
