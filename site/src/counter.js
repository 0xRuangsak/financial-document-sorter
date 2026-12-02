import { COUNTER_BASE, COUNTER_NAMESPACE } from './config.js';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const FORCE = new URLSearchParams(location.search).has('count');

/** Add one to a public counter. Fire-and-forget: never throws, never blocks.
 *  Skipped on localhost (so local testing doesn't skew the numbers) unless ?count is in the URL. */
export function hit(key) {
  if (LOCAL && !FORCE) return;
  try {
    const url = `${COUNTER_BASE}/hit/${encodeURIComponent(COUNTER_NAMESPACE)}/${encodeURIComponent(key)}`;
    fetch(url, { keepalive: true, mode: 'cors', credentials: 'omit' }).catch(() => {});
  } catch {
    /* counting must never break the page */
  }
}

/** Read a counter. Resolves to a number, 0 for a key never hit, or null if the service can't be reached. */
export async function read(key) {
  const url = `${COUNTER_BASE}/get/${encodeURIComponent(COUNTER_NAMESPACE)}/${encodeURIComponent(key)}`;
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-store' });
    if (res.status === 404) return 0;
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.value === 'number' ? data.value : null;
  } catch {
    return null;
  }
}
