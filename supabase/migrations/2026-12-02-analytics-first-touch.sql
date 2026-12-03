-- NOT APPLIED YET. Run by hand in the xyra.dev (site) Supabase SQL editor.
--
-- /admin/analytics: each visitor's first-ever touch, without reading the whole
-- analytics_events table. The page reads the selected window + the previous
-- period, then asks this function for the first event of every visitor it saw
-- (src/app/admin/analytics/data.ts → firstTouches()). Until this exists the
-- page falls back to reading those visitors' earlier events by visitor_id
-- (same numbers, a little slower).
--
-- One row per visitor: their earliest event in [after_ts, before_ts) that isn't
-- an /admin page (the team's own visits), with the columns source attribution
-- needs (utm_*, referrer, landing path, ad click-id names, in-app browser).
-- Service role only. Read-only. Safe to run any time, safe to re-run.

CREATE OR REPLACE FUNCTION public.admin_visitor_first_touch(
  visitor_ids uuid[],
  after_ts timestamptz DEFAULT NULL,
  before_ts timestamptz DEFAULT NULL
)
RETURNS TABLE (
  visitor_id   uuid,
  session_id   uuid,
  created_at   timestamptz,
  path         text,
  referrer     text,
  utm_source   text,
  utm_medium   text,
  utm_campaign text,
  utm_content  text,
  clid         text,
  inapp        text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT DISTINCT ON (e.visitor_id)
    e.visitor_id, e.session_id, e.created_at, e.path, e.referrer,
    e.utm_source, e.utm_medium, e.utm_campaign, e.utm_content,
    e.metadata->>'clid', e.metadata->>'inapp'
  FROM analytics_events e
  WHERE e.visitor_id = ANY(visitor_ids)
    AND (after_ts IS NULL OR e.created_at >= after_ts)
    AND (before_ts IS NULL OR e.created_at < before_ts)
    AND COALESCE(e.path, '') NOT LIKE '/admin%'
  ORDER BY e.visitor_id, e.created_at, e.id
$$;

-- Only the server (service role) may call it; the anon/public keys can't.
REVOKE ALL ON FUNCTION public.admin_visitor_first_touch(uuid[], timestamptz, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_visitor_first_touch(uuid[], timestamptz, timestamptz) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_visitor_first_touch(uuid[], timestamptz, timestamptz) TO service_role;

-- Serves both this function (per visitor, oldest first) and the fallback's
-- `visitor_id IN (…) ORDER BY created_at, id` reads.
CREATE INDEX IF NOT EXISTS idx_analytics_visitor_created ON analytics_events (visitor_id, created_at, id);
