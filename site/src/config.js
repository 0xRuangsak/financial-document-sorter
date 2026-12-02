// Site settings. This is the only file the owner needs to edit.

// Waitlist emails go to the owner's Google Form; responses land in that form's
// Responses tab (and its linked Sheet). The browser posts with mode 'no-cors',
// so the reply is opaque: a request that resolves counts as sent.
export const WAITLIST_ENDPOINT =
  'https://docs.google.com/forms/d/e/1FAIpQLSdZqIcOrbV-HHSfIRs7CnHSOSbcvIRlAsrhWpfNnyDGdvGXkQ/formResponse';

// The Google Form's field ids: the email, and the plan clicked (or 'waitlist').
export const WAITLIST_FIELDS = {
  email: 'entry.475114912',
  plan: 'entry.1042310679',
};

// Product analytics: PostHog US cloud. A project key is public by design (it
// can only send events). See src/analytics.js and docs/analytics.md.
export const POSTHOG_KEY = 'phc_zzCThAL94ZC9qB8uFCoAQAF5HCrDd9W53SaQ2tT9xZ55';
export const POSTHOG_HOST = 'https://us.i.posthog.com';
export const POSTHOG_UI_HOST = 'https://us.posthog.com';

// Backup counts. // Anonymous counters on the free Abacus API (https://abacus.jasoncameron.dev).
// Counts only; no personal data is sent.
export const COUNTER_BASE = 'https://abacus.jasoncameron.dev';
export const COUNTER_NAMESPACE = 'clerkbox-site';

export const COUNTER_KEYS = {
  checkout: {
    'season-pass': 'checkout-season-pass',
    solo: 'checkout-solo',
    practice: 'checkout-practice',
    firm: 'checkout-firm',
  },
  demoStart: 'demo-start',
  demoRuleAdded: 'demo-rule-added',
  demoShareOpen: 'demo-share-open',
  waitlistSignup: 'waitlist-signup',
};

// Every key, in the order the stats page lists them.
export const ALL_COUNTER_KEYS = [
  ...Object.values(COUNTER_KEYS.checkout),
  COUNTER_KEYS.demoStart,
  COUNTER_KEYS.demoRuleAdded,
  COUNTER_KEYS.demoShareOpen,
  COUNTER_KEYS.waitlistSignup,
];
