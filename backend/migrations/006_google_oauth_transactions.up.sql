CREATE TABLE public.google_oauth_transactions (
  nonce text PRIMARY KEY,
  return_to text NOT NULL,
  expires_at bigint NOT NULL,
  consumed_at bigint
);
CREATE INDEX google_oauth_transactions_expiry_idx
  ON public.google_oauth_transactions (expires_at);
