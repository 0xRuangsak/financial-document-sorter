# Site analytics

The public site (`site/`) sends product analytics to **PostHog US cloud** (`https://us.i.posthog.com`, project key in `site/src/config.js`; a project key is public by design and can only send events). The free **Abacus** counters stay as a backup (see the README's "Reading the counts").

Code: `site/src/analytics.js` (loader, `src`, page-level events), `site/src/main.js` (checkout and waitlist), `site/src/demo.js` (demo funnel).

## How it loads

- The official async PostHog snippet: a stub `window.posthog` queues calls until `array.js` arrives from `us-assets.i.posthog.com`. The page never waits for it.
- Config: `autocapture: true`, `capture_pageview: true` (`$pageview`), `capture_pageleave: true` (`$pageleave`), `persistence: 'localStorage+cookie'`, `respect_dnt: true`, `person_profiles: 'identified_only'`, session recording on with `maskAllInputs: true` (recording also has to be switched on in the PostHog project's settings).
- **Not loaded at all** when the browser sends Do Not Track (`navigator.doNotTrack`) or Global Privacy Control. The Abacus backup counts still tick; they are anonymous totals with no cookie or identifier.
- **Not loaded on localhost** unless the URL has `?count`, so local testing does not pollute the data (same switch as the Abacus counters).
- **Ad blockers:** if `array.js` or the ingestion host is blocked, the stub keeps queuing and nothing happens. Every call goes through `track()`, which never throws.
- No email address, file name a visitor types, or form value is sent as an event property. Inputs are masked in recordings.

## Super-properties (on every event)

| Property | Set from |
|---|---|
| `src` | `?ref=`, else `utm_source`, else a known referrer. Normalised: `reddit`, `x` (also `twitter`, `t.co`), `hn` (also `hackernews`, `news.ycombinator.com`), `indiehackers` (also `ih`). Anything else is kept as given (lowercase, up to 64 characters). Only set when known. |
| `first_src` | The first `src` this browser ever had (`register_once`). |
| `site_page` | `landing`, `demo` or `stats`. |

UTM parameters (`utm_source`, `utm_medium`, `utm_campaign`, …), `$referrer` and `$referring_domain` are captured by PostHog itself. Tag links like `https://0xruangsak.github.io/financial-document-sorter/?ref=reddit` or `?utm_source=hn&utm_campaign=launch`.

## Events

PostHog's own: `$pageview`, `$pageleave`, `$autocapture` (clicks, form submits), `$rageclick`, session recordings.

| Event | When | Properties |
|---|---|---|
| `landing_view` | The landing page loads | `src`, `referrer` |
| `section_view` | A tracked section is 35% on screen, once per page load | `section`: `hero`, `how-it-works`, `pricing`, `faq`; `page` |
| `pricing_view` | The pricing section is seen, once per page load | `page` |
| `scroll_depth` | The page is scrolled past 25, 50, 75, 100%, once each | `percent`, `page` |
| `cta_click` | A call-to-action button or link is clicked (our `.btn*` styles or `data-cta`; not checkout or form submit) | `location` (section id, `header`, `mobile-menu`, `footer`, `modal`, `page`), `label`, `href` |
| `page_not_found` | The branded 404 page is shown for a missing path | `path`, `referrer`, `page` (`404`) |
| `outbound_click` | A link to another site is clicked | `href`, `location` |
| `checkout_click` | A plan's "Get started" is clicked | `plan`: `season-pass`, `solo`, `practice`, `firm`; `price`; `location` |
| `checkout_not_ready_shown` | The "Checkout isn't live yet" modal opens | `plan` |
| `waitlist_submit` | An early-access email is sent to the Google Form | `plan` (the plan, or `waitlist` from the early-access section), `location` (`checkout-modal` or `landing-waitlist`) |
| `waitlist_error` | The address is invalid or the request fails | `plan`, `location`, `reason`: `invalid_email`, `network` |
| `demo_start` | "Sort the pile" is pressed for the first time on a page load | `files` (13) |
| `demo_step` | Each demo step, once per page load | `step` (below), `seconds_since_start`, plus the step's own |
| `demo_complete` | The pile is sorted **and** the client view is opened | `seconds_since_start`, `steps` (the steps done so far) |

`demo_step` steps:

| `step` | When | Extra properties |
|---|---|---|
| `drop_pile` | The pile is handed to Clerkbox (Sort pressed) | `files` |
| `sorted` | Every file has landed | `by_rule`, `needs_review`, `missing` |
| `record_open` | The Records view is opened | `via` |
| `checklist` | The sorted checklist is on screen | `received`, `needs_review`, `missing` |
| `share_link_create` | The share link is made (first open, or "Make a new link" after revoking, with `regenerated: true`) | `regenerated` |
| `share_open` | "Share with client" opens the client view | `link_active` |
| `client_upload` | A file is dropped in the client view's upload box (it goes nowhere) | `files` |
| `download` | The client view's "Ready for you" file is downloaded | `file` |

## Funnels

Create these as **Insights → Funnel** in PostHog, conversion window 1 day (use 14 days for the waitlist funnel), counted by unique users. Break down by `src` to compare Reddit, X, HN and Indie Hackers.

1. **Main funnel:** `landing_view` → `demo_start` → `demo_complete` → `checkout_click` → `waitlist_submit`.
2. **Demo depth:** `demo_start` → `demo_step` (`step` = `sorted`) → `demo_step` (`step` = `checklist`) → `demo_step` (`step` = `share_open`) → `demo_complete`.
3. **Pricing intent:** `pricing_view` → `checkout_click` → `checkout_not_ready_shown` → `waitlist_submit`. Break down by `plan` for demand per plan.
4. **Landing engagement:** `landing_view` → `section_view` (`how-it-works`) → `section_view` (`pricing`) → `section_view` (`faq`).

## Backup counts (Abacus)

Unchanged: `checkout-season-pass`, `checkout-solo`, `checkout-practice`, `checkout-firm`, `demo-start`, `demo-rule-added`, `demo-share-open`, `waitlist-signup`, readable at `site/stats.html`. Expect PostHog to show fewer events than Abacus, because PostHog skips Do Not Track visitors and is blocked by some ad blockers.
