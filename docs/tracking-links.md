# Tracking links for Instagram and X

Short links that redirect (307) to the home page with UTM tags, so every
organic visit, and every account made from it, shows up under the right
post in /admin/analytics and /admin/funnel.

The scheme is `xyra.dev/go/<network>/<content>`:

| Short link | Lands on |
|---|---|
| `xyra.dev/go/ig` | `/?utm_source=instagram&utm_medium=social&utm_campaign=organic&utm_content=bio` |
| `xyra.dev/go/ig/<content>` | same, with `utm_content=<content>` |
| `xyra.dev/go/x` | `/?utm_source=x&utm_medium=social&utm_campaign=organic&utm_content=profile` |
| `xyra.dev/go/x/<content>` | same, with `utm_content=<content>` |

Why `/go/…` and not `/ig` and `/x/…`: `/x` is already the X ad landing page,
and `src/middleware.ts` rewrites `/?utm_source=x…` to it. Using `/go/` for both
networks keeps one scheme. Organic X links carry `utm_campaign=organic`, which
the middleware leaves on the normal home page (ads still get `/x`).

Rules for `<content>`: lower case, letters, digits, `-`, `_`, `.`; up to 64
characters. Anything else falls back to the default (`bio` / `profile`).
Extra query params on the short link are passed through, and an explicit
`utm_*` on it wins: `xyra.dev/go/ig/bio?utm_campaign=launch`. (On an X link,
changing `utm_campaign` away from `organic` sends the visitor to the X ad
landing page instead of the home page.)

## For the app side

The sign-up link contract (`ft_source ft_medium ft_campaign ft_content ft_ref
ft_landing ft_at ft_vid lt_ref`, next to `src` and `utm_*`) is documented in
`src/lib/classifySource.ts`. `ft_landing` is a path, so it contains `/`, and
`ft_at` is an ISO timestamp: the app's sanitizer must accept both.

## Recipes

| Where | Link | utm_content |
|---|---|---|
| Instagram bio | `xyra.dev/go/ig` | `bio` |
| Instagram story link sticker | `xyra.dev/go/ig/story-20261202` (date of the story; add `-2` for a second one that day) | `story-20261202` |
| Instagram post / reel (caption or "link in bio" landing) | `xyra.dev/go/ig/p-20261202-<slug>` e.g. `p-20261202-brain-demo` | `p-20261202-brain-demo` |
| Instagram pinned comment | `xyra.dev/go/ig/pin-<slug>` (slug of the post it's pinned under) | `pin-<slug>` |
| Instagram DM / auto-DM reply | `xyra.dev/go/ig/dm-<slug>` | `dm-<slug>` |
| X profile (bio / website field) | `xyra.dev/go/x` | `profile` |
| X post | `xyra.dev/go/x/p-20261202-<slug>` | `p-20261202-<slug>` |
| X reply / pinned reply under a post | `xyra.dev/go/x/pin-<slug>` | `pin-<slug>` |

Use the same `<slug>` for a post and its pinned comment so the two rows sit
next to each other in the tables.

## What happens after the click

1. The home page records the visit with these tags (first touch is kept in
   the browser).
2. "start your brain" sends the visitor to app sign-up with `utm_*` (last
   touch) and `ft_*` (first touch), plus `ft_vid`, the anonymous visitor id
   that lets the admin join the account back to these visits.
3. A phone visitor who emails themselves the link gets the same params on the
   laptop link (`/l/<token>`).

Untagged traffic is still classified (Google, Bing, ChatGPT, Gmail, Hacker
News…) by `src/lib/classifySource.ts`; tagging only makes it per-post.

## Paid ads

Paid links are unchanged: tag them `utm_source=x` (or `instagram`) with
`utm_medium=paid` (or `cpc`) and a `utm_content` per ad. A paid medium or an
ad click id (`gclid`, `twclid`, `ttclid`, `msclkid`) marks the visit as paid.
`fbclid` is not treated as paid: Meta adds it to organic link taps too.
