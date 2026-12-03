-- Hidden items. "Delete" in the app copies an item and every row that belongs to it here,
-- one archive row per live row, then removes them from the live tables. All rows of one
-- hide share a hide_id; row_order 0 is the item itself, then its children in restore order.
-- Purged after HIDDEN_RETENTION_DAYS (default 30). No foreign keys: archive rows outlive
-- the rows they copy.
CREATE TABLE public.hidden_records (
  id text PRIMARY KEY,
  hide_id text NOT NULL,
  entity text NOT NULL,
  record_id text NOT NULL,
  table_name text NOT NULL,
  row_order bigint NOT NULL,
  school_id text NOT NULL,
  hidden_by text NOT NULL,
  hidden_at bigint NOT NULL,
  row_json text NOT NULL
);
CREATE INDEX idx_hidden_records_hidden_at ON public.hidden_records(hidden_at);
CREATE INDEX idx_hidden_records_hide ON public.hidden_records(hide_id, row_order);
CREATE INDEX idx_hidden_records_item ON public.hidden_records(entity, record_id, row_order);
CREATE INDEX idx_hidden_records_school ON public.hidden_records(school_id, row_order, hidden_at);
