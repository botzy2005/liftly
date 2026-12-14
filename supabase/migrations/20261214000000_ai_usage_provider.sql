-- Record which provider and model answered each AI request, so providers can be compared on real usage.
-- Existing rows keep null in both columns. Nothing is deleted or rewritten.
alter table public.liftly_ai_usage add column if not exists provider text;
alter table public.liftly_ai_usage add column if not exists model text;
