-- NOT APPLIED YET. Run by hand in the xyra.dev (site) Supabase SQL editor.
--
-- "send it to my laptop": the sign-up link params the phone would have used
-- (ft_source .. ft_at, ft_vid, lt_ref; contract in src/lib/classifySource.ts),
-- saved with the request so /l/<token> can put them on the laptop's link.
-- Until this column exists, /api/handoff logs one line per request and
-- /l/<token> rebuilds the first touch from the phone visitor's earliest
-- analytics_events row instead (works, minus lt_ref).
-- Additive and nullable: safe to run any time, safe to re-run.

ALTER TABLE handoff_requests ADD COLUMN IF NOT EXISTS attribution JSONB;
