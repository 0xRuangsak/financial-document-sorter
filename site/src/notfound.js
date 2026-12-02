// The 404 page: say which missing path was asked for (no query string).
import { track } from './analytics.js';

track('page_not_found', { page: '404', path: location.pathname, referrer: document.referrer || null });
