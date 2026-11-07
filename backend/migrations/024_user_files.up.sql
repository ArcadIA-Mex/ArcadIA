-- Private chat uploads. Only the extracted text is kept, never the original bytes.
CREATE TABLE public.user_files (
  id text PRIMARY KEY,
  client_upload_id text NOT NULL,
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  owner_role text NOT NULL CHECK(owner_role IN ('estudiante','docente','admin')),
  filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'processing' CHECK(status IN ('processing','ready','failed')),
  error_code text,
  text_content text,
  char_count bigint NOT NULL DEFAULT 0,
  expires_at bigint,
  heartbeat_at bigint,
  created_at bigint NOT NULL DEFAULT (floor(extract(epoch FROM statement_timestamp()))::bigint),
  UNIQUE (user_id, client_upload_id),
  UNIQUE (user_id, sha256)
);
