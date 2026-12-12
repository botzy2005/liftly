-- Allow the "meal" request type (natural-language food logging) in the AI usage log.
alter table public.liftly_ai_usage drop constraint if exists liftly_ai_usage_kind_check;
alter table public.liftly_ai_usage add constraint liftly_ai_usage_kind_check check (kind in ('coach', 'food', 'photo', 'meal'));
