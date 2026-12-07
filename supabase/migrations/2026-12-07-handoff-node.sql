-- NOT APPLIED YET. Run by hand in the xyra.dev (site) Supabase SQL editor.
--
-- Shared nodes (2026-12-07): a phone that opens a node's invite
-- (app.xyra.dev/join/<token>) gets "email me the link" instead of sign-up.
-- The node's invite token rides on the request, so the emailed link (and both
-- reminders) open sign-up with &node=<token> and the new account lands in the node.
-- Until this column exists, /api/handoff logs one line and the link opens a
-- plain sign-up (the inviter's code still rides along).
-- Additive and nullable: safe to run any time, safe to re-run.

ALTER TABLE handoff_requests ADD COLUMN IF NOT EXISTS node_token TEXT;
