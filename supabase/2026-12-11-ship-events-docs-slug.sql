-- ─────────────────────────────────────────────────────────────────────────
-- ship_events.docs_slug: the docs.xyra.dev page that explains a release.
-- xyra.dev/whats-new shows "more in the docs →" on a release that has one
-- (only while that page is published). Set by the keep-docs-current skill:
--   npm run docs -- link <ship id> <docs slug | none>
-- Run once on the WEBSITE project (same as ship_events). Safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────

ALTER TABLE ship_events ADD COLUMN IF NOT EXISTS docs_slug TEXT
  CHECK (docs_slug IS NULL OR docs_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$');
