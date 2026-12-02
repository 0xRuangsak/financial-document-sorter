// Shared page behaviour: mobile menu, checkout modal, waitlist forms.
import { COUNTER_KEYS, WAITLIST_ENDPOINT, WAITLIST_FIELDS } from './config.js';
import { hit } from './counter.js';
import { track } from './analytics.js';

export const TIERS = {
  'season-pass': { name: 'Season Pass', price: '$79 one-time' },
  solo: { name: 'Solo', price: '$19/mo' },
  practice: { name: 'Practice', price: '$49/mo' },
  firm: { name: 'Firm', price: '$129/mo' },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ---------- Mobile menu ----------
const menuBtn = document.querySelector('[data-menu-toggle]');
const menu = document.getElementById('mobile-menu');
if (menuBtn && menu) {
  menuBtn.addEventListener('click', () => {
    const open = menuBtn.getAttribute('aria-expanded') === 'true';
    menuBtn.setAttribute('aria-expanded', String(!open));
    menu.hidden = open;
  });
  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
  });
}

// ---------- Waitlist forms ----------
function setStatus(el, kind, text) {
  el.hidden = false;
  el.textContent = text;
  el.className = 'mt-3 rounded-lg px-3 py-2 text-sm ' + ({
    ok: 'bg-teal-50 text-teal-700',
    info: 'bg-manila-50 text-ink',
    error: 'bg-check/10 text-check',
  })[kind];
}

export function wireWaitlistForm(form) {
  const status = form.querySelector('[data-status]');
  const input = form.querySelector('input[type="email"]');
  const button = form.querySelector('button[type="submit"]');
  input.addEventListener('input', () => input.removeAttribute('aria-invalid'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = input.value.trim();
    const tier = form.elements.tier?.value || '';
    // Which plan, or where they signed up; the address itself is never sent to analytics.
    const plan = tier || 'waitlist';
    const where = form.dataset.source || 'site';

    if (!EMAIL_RE.test(email)) {
      track('waitlist_error', { plan, location: where, reason: 'invalid_email' });
      input.setAttribute('aria-invalid', 'true');
      setStatus(status, 'error', 'Please enter a full email address, like name@yourpractice.com.');
      input.focus();
      return;
    }
    // Honeypot: real people never see or fill this field.
    if (form.elements._gotcha?.value) {
      setStatus(status, 'ok', 'Thanks.');
      return;
    }

    hit(COUNTER_KEYS.waitlistSignup);

    button.disabled = true;
    const label = button.textContent;
    button.textContent = 'Sending…';
    try {
      // Google Forms sends no CORS headers, so the response is opaque: if the
      // request resolves, the form received it.
      await fetch(WAITLIST_ENDPOINT, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          [WAITLIST_FIELDS.email]: email,
          [WAITLIST_FIELDS.plan]: tier || 'waitlist',
        }).toString(),
      });
      setStatus(status, 'ok', "You're on the list. We'll email you when checkout opens.");
      button.textContent = 'Saved';
      track('waitlist_submit', { plan, location: where });
    } catch {
      track('waitlist_error', { plan, location: where, reason: 'network' });
      setStatus(status, 'error', "That didn't go through. Please check your connection and try again.");
      button.disabled = false;
      button.textContent = label;
    }
  });
}

document.querySelectorAll('form[data-waitlist]').forEach(wireWaitlistForm);

// ---------- Checkout modal ----------
function buildModal() {
  const d = document.createElement('dialog');
  d.className = 'modal';
  d.setAttribute('aria-labelledby', 'checkout-title');
  d.setAttribute('aria-describedby', 'checkout-desc');
  d.innerHTML = `
    <div class="p-6 sm:p-7">
      <div class="flex items-start justify-between gap-4">
        <p class="eyebrow" data-tier-label></p>
        <button type="button" class="-mr-2 -mt-2 rounded-lg p-2 text-slate hover:bg-paper hover:text-ink" data-close aria-label="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <h2 id="checkout-title" class="mt-1 text-xl font-bold">Checkout isn't live yet</h2>
      <p id="checkout-desc" class="mt-2 text-sm leading-relaxed text-slate">We're opening soon. Leave your email to get early access. No card needed, and nothing is charged.</p>
      <form class="mt-5" data-source="checkout-modal" novalidate>
        <input type="hidden" name="tier" value="">
        <div class="absolute -left-[9999px]" aria-hidden="true">
          <label>Leave this empty <input type="text" name="_gotcha" tabindex="-1" autocomplete="off"></label>
        </div>
        <label for="checkout-email" class="block text-sm font-medium">Work email</label>
        <div class="mt-1.5 flex flex-col gap-2 sm:flex-row">
          <input id="checkout-email" name="email" type="email" autocomplete="email" required class="field" placeholder="you@yourpractice.com">
          <button type="submit" class="btn-primary shrink-0">Get early access</button>
        </div>
        <p class="mt-2 text-xs text-slate">We'll only use this to tell you when Clerkbox opens.</p>
        <p data-status role="status" aria-live="polite" hidden></p>
      </form>
    </div>`;
  document.body.appendChild(d);
  d.querySelector('[data-close]').addEventListener('click', () => d.close());
  // Click on the backdrop closes it.
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  // Keep Tab inside the dialog (showModal already makes the page inert; this covers older browsers).
  d.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const f = [...d.querySelectorAll('button, input:not([type=hidden]):not([tabindex="-1"]), a[href]')].filter((el) => !el.disabled && el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  wireWaitlistForm(d.querySelector('form'));
  return d;
}

let modal;
let opener;
export function openCheckout(tierId, trigger) {
  const tier = TIERS[tierId];
  if (!tier) return;
  hit(COUNTER_KEYS.checkout[tierId]);
  track('checkout_click', { plan: tierId, price: tier.price, location: trigger?.closest?.('section[id]')?.id || 'page' });
  modal ||= buildModal();
  opener = trigger || document.activeElement;
  const form = modal.querySelector('form');
  form.reset();
  form.elements.tier.value = tierId;
  form.querySelector('[data-status]').hidden = true;
  form.querySelector('button[type=submit]').disabled = false;
  form.querySelector('button[type=submit]').textContent = 'Get early access';
  modal.querySelector('[data-tier-label]').textContent = `${tier.name} · ${tier.price}`;
  modal.showModal();
  track('checkout_not_ready_shown', { plan: tierId });
  modal.querySelector('input[type=email]').focus();
  modal.addEventListener('close', () => opener?.focus?.(), { once: true });
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-checkout]');
  if (!btn) return;
  e.preventDefault();
  openCheckout(btn.dataset.checkout, btn);
});

// A link to an FAQ answer (e.g. the footer's "How we handle data") opens it.
function openLinkedAnswer() {
  try {
    const target = location.hash && document.getElementById(location.hash.slice(1));
    const details = target?.closest?.('details');
    if (details) details.open = true;
  } catch {
    /* ignore */
  }
}
window.addEventListener('hashchange', openLinkedAnswer);
openLinkedAnswer();
