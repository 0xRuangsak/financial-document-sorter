// Owner dashboard: reads every counter with the /get endpoint (never increments).
import { ALL_COUNTER_KEYS, COUNTER_NAMESPACE } from './config.js';
import { read } from './counter.js';
import './analytics.js';

const LABELS = {
  'checkout-season-pass': 'Get started: Season Pass',
  'checkout-solo': 'Get started: Solo',
  'checkout-practice': 'Get started: Practice',
  'checkout-firm': 'Get started: Firm',
  'demo-start': 'Demo started (Sort the pile)',
  'demo-rule-added': 'Rule added in the demo',
  'demo-share-open': 'Share panel opened in the demo',
  'waitlist-signup': 'Waitlist sign-ups',
};

document.getElementById('ns').textContent = COUNTER_NAMESPACE;
const tbody = document.getElementById('rows');
const updated = document.getElementById('updated');

async function load() {
  updated.textContent = 'Loading…';
  tbody.innerHTML = ALL_COUNTER_KEYS.map((k) => `<tr><td class="px-4 py-3">${LABELS[k] || k}</td><td class="px-4 py-3 font-mono text-xs text-slate">${k}</td><td class="tnum px-4 py-3 text-right font-semibold" data-key="${k}">…</td></tr>`).join('');
  const values = await Promise.all(ALL_COUNTER_KEYS.map(read));
  let failed = 0;
  values.forEach((v, i) => {
    const cell = tbody.querySelector(`[data-key="${ALL_COUNTER_KEYS[i]}"]`);
    if (v == null) failed++;
    cell.textContent = v == null ? 'n/a' : v.toLocaleString('en-US');
  });
  updated.textContent = failed
    ? `Couldn't reach the counter service for ${failed} key${failed === 1 ? '' : 's'}. Try again in a minute.`
    : `Updated ${new Date().toLocaleTimeString()}`;
}

document.getElementById('refresh').addEventListener('click', load);
load();
