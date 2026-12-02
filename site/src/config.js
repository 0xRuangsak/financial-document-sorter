// Site settings. This is the only file the owner needs to edit.

// Formspree-compatible endpoint for the email waitlist, e.g.
// 'https://formspree.io/f/abcdwxyz'. Leave empty until the form exists:
// signups are then counted but no email is stored, and the page says so.
export const WAITLIST_ENDPOINT = '';

// Anonymous counters on the free Abacus API (https://abacus.jasoncameron.dev).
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
  waitlistSignup: 'waitlist-signup',
};

// Every key, in the order the stats page lists them.
export const ALL_COUNTER_KEYS = [
  ...Object.values(COUNTER_KEYS.checkout),
  COUNTER_KEYS.demoStart,
  COUNTER_KEYS.demoRuleAdded,
  COUNTER_KEYS.waitlistSignup,
];
