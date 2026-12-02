// Product analytics with PostHog (US cloud), loaded by the official async
// snippet: the page never waits for it, and if an ad blocker stops it the stub
// below just queues calls that go nowhere. Every call is wrapped so analytics
// can never break the site. The Abacus counters (counter.js) stay as a backup.
//
// Not loaded at all when the browser sends Do Not Track or Global Privacy
// Control, and not on localhost unless ?count is in the URL (like counter.js).
// Events and funnels: docs/analytics.md.

import { POSTHOG_HOST, POSTHOG_KEY, POSTHOG_UI_HOST } from './config.js';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const FORCE = new URLSearchParams(location.search).has('count');

/** True when the visitor asked not to be tracked. */
export function doNotTrack() {
  try {
    const dnt = navigator.doNotTrack ?? window.doNotTrack ?? navigator.msDoNotTrack;
    return dnt === '1' || dnt === 'yes' || navigator.globalPrivacyControl === true;
  } catch {
    return false;
  }
}

const ENABLED = Boolean(POSTHOG_KEY) && !doNotTrack() && (!LOCAL || FORCE);

/**
 * The official PostHog snippet, unminified: a stub `window.posthog` that
 * queues calls until /static/array.js loads and replays them.
 */
function loadSnippet() {
  if (window.posthog && window.posthog.__SV) return;
  const ph = window.posthog || [];
  window.posthog = ph;
  ph._i = [];
  ph.init = function init(token, config, name) {
    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.src = config.api_host.replace('.i.posthog.com', '-assets.i.posthog.com') + '/static/array.js';
    const first = document.getElementsByTagName('script')[0];
    (first?.parentNode || document.head).insertBefore(script, first || null);
    let target = ph;
    if (name !== undefined) target = ph[name] = [];
    else name = 'posthog';
    target.people = target.people || [];
    const methods = (
      'capture register register_once unregister identify alias set_config reset opt_out_capturing ' +
      'opt_in_capturing has_opted_out_capturing people.set people.set_once'
    ).split(' ');
    for (const method of methods) {
      let obj = target;
      let key = method;
      const parts = method.split('.');
      if (parts.length === 2) {
        obj = target[parts[0]];
        key = parts[1];
      }
      obj[key] = function queued(...args) {
        obj.push([key, ...args]);
      };
    }
    ph._i.push([token, config, name]);
  };
  ph.__SV = 1;
}

/** Where the visit came from: ?ref=, else utm_source, else a known referrer. */
export function sourceOf(search = location.search, referrer = document.referrer) {
  const params = new URLSearchParams(search);
  const raw = (params.get('ref') || params.get('utm_source') || '').trim().toLowerCase();
  const known = [
    [/^(reddit|r\/|old\.reddit|.*reddit\.com)/, 'reddit'],
    [/^(x|twitter|t\.co|x\.com|twitter\.com)$/, 'x'],
    [/^(hn|hackernews|hacker[ _-]?news|news\.ycombinator\.com|ycombinator)$/, 'hn'],
    [/^(ih|indiehackers|indie[ _-]?hackers|indiehackers\.com)$/, 'indiehackers'],
  ];
  if (raw) {
    for (const [pattern, name] of known) if (pattern.test(raw)) return name;
    return raw.slice(0, 64);
  }
  let host = '';
  try {
    host = referrer ? new URL(referrer).hostname.replace(/^www\./, '') : '';
  } catch {
    host = '';
  }
  if (!host || host === location.hostname) return null;
  if (/(^|\.)reddit\.com$/.test(host)) return 'reddit';
  if (host === 't.co' || /(^|\.)(x|twitter)\.com$/.test(host)) return 'x';
  if (host === 'news.ycombinator.com') return 'hn';
  if (/(^|\.)indiehackers\.com$/.test(host)) return 'indiehackers';
  return null;
}

if (ENABLED) {
  try {
    loadSnippet();
    window.posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      ui_host: POSTHOG_UI_HOST,
      autocapture: true,
      capture_pageview: true,
      capture_pageleave: true,
      persistence: 'localStorage+cookie',
      respect_dnt: true,
      person_profiles: 'identified_only',
      disable_session_recording: false,
      session_recording: { maskAllInputs: true },
    });
    const src = sourceOf();
    // The latest known source rides on every event; the first one is kept too.
    if (src) {
      window.posthog.register({ src });
      window.posthog.register_once({ first_src: src });
    }
    window.posthog.register({ site_page: pageName() });
  } catch {
    /* analytics must never break the page */
  }
}

/** "landing", "demo", "stats" or the file name. */
export function pageName() {
  const file = location.pathname.split('/').pop() || 'index.html';
  if (file === 'index.html' || file === '') return 'landing';
  return file.replace(/\.html$/, '');
}

/** Send one named event. Never throws, never blocks; a no-op when disabled or blocked. */
export function track(event, properties = {}) {
  if (!ENABLED) return;
  try {
    window.posthog?.capture?.(event, properties);
  } catch {
    /* ignore */
  }
}

const once = new Set();
/** `track`, at most once per page load for the same key. */
export function trackOnce(key, event, properties = {}) {
  if (once.has(key)) return;
  once.add(key);
  track(event, properties);
}

// ---------- page-level events ----------

/** A short place name for a click: the section's id, or header / footer / menu. */
function locationOf(el) {
  const named = el.closest('[data-cta-location]');
  if (named) return named.dataset.ctaLocation;
  if (el.closest('dialog')) return 'modal';
  if (el.closest('#mobile-menu')) return 'mobile-menu';
  if (el.closest('header')) return 'header';
  if (el.closest('footer')) return 'footer';
  const section = el.closest('section[id]');
  return section ? section.id : 'page';
}

function wireClicks() {
  document.addEventListener(
    'click',
    (e) => {
      try {
        const el = e.target.closest?.('a, button');
        if (!el) return;
        const href = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
        if (href && /^https?:\/\//i.test(href)) {
          const url = new URL(href, location.href);
          if (url.origin !== location.origin) track('outbound_click', { href: url.href, location: locationOf(el) });
        }
        // Calls to action: our button styles, or anything marked data-cta.
        // Checkout buttons have their own event (checkout_click).
        const isCta = el.matches('[data-cta], .btn-primary, .btn-secondary, .btn') && !el.matches('[data-checkout], [type="submit"]');
        if (isCta) {
          const label = (el.dataset.cta || el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
          track('cta_click', { location: locationOf(el), label, href: href || null });
        }
      } catch {
        /* ignore */
      }
    },
    { capture: true },
  );
}

/** section_view once per section (hero, how, pricing, faq …); pricing also sends pricing_view. */
function wireSections() {
  const sections = [...document.querySelectorAll('[data-track-section]')];
  if (!sections.length || !('IntersectionObserver' in window)) return;
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const name = entry.target.dataset.trackSection;
        seen.unobserve(entry.target);
        trackOnce(`section:${name}`, 'section_view', { section: name, page: pageName() });
        if (name === 'pricing') trackOnce('pricing_view', 'pricing_view', { page: pageName() });
      }
    },
    { threshold: 0.35 },
  );
  for (const el of sections) seen.observe(el);
}

/** scroll_depth at 25, 50, 75 and 100 percent of the page, once each. */
function wireScroll() {
  const marks = [25, 50, 75, 100];
  let ticking = false;
  const check = () => {
    ticking = false;
    try {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const pct = max <= 0 ? 100 : Math.round((window.scrollY / max) * 100);
      for (const m of marks) if (pct >= m) trackOnce(`scroll:${m}`, 'scroll_depth', { percent: m, page: pageName() });
    } catch {
      /* ignore */
    }
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(check);
      }
    },
    { passive: true },
  );
}

if (ENABLED) {
  try {
    wireClicks();
    wireSections();
    wireScroll();
    if (pageName() === 'landing') track('landing_view', { src: sourceOf(), referrer: document.referrer || null });
  } catch {
    /* ignore */
  }
}
