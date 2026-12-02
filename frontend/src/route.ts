import { useCallback, useEffect, useState } from 'react';

/**
 * The page lives in the URL hash so the back button, a reload, and a pasted
 * link all land on the same client and folder.
 *
 *   #/rules
 *   #/ortiz/inbox     #/ortiz/all     #/ortiz/review     #/ortiz/changed
 *   #/ortiz/folder/receipts             #/ortiz/saved/<rule id>
 */
export type View =
  | { kind: 'inbox' }
  | { kind: 'all' }
  | { kind: 'review' }
  | { kind: 'changed' }
  | { kind: 'checklist' }
  | { kind: 'folder'; slug: string }
  | { kind: 'saved'; ruleId: string };

export interface Route {
  tab: 'documents' | 'rules' | 'share';
  client: string | null;
  view: View | null;
  /** The share token, on a client's share page (#/share/<token>). */
  token?: string;
}

/** A hand-typed or cut-off link must not stop the page from loading. */
function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decode);
  if (parts[0] === 'rules') return { tab: 'rules', client: parts[1] ?? null, view: null };
  if (parts[0] === 'share') return { tab: 'share', client: null, view: null, token: parts[1] ?? '' };
  const [client = null, kind, arg] = parts;
  let view: View | null = null;
  if (kind === 'inbox' || kind === 'all' || kind === 'review' || kind === 'changed' || kind === 'checklist') view = { kind };
  else if (kind === 'folder' && arg) view = { kind: 'folder', slug: arg };
  else if (kind === 'saved' && arg) view = { kind: 'saved', ruleId: arg };
  return { tab: 'documents', client, view };
}

export function formatRoute(route: Route): string {
  if (route.tab === 'rules') return route.client ? `#/rules/${route.client}` : '#/rules';
  if (route.tab === 'share') return `#/share/${encodeURIComponent(route.token ?? '')}`;
  if (!route.client) return '#/';
  const view = route.view;
  const tail =
    view == null
      ? ''
      : view.kind === 'folder'
        ? `/folder/${encodeURIComponent(view.slug)}`
        : view.kind === 'saved'
          ? `/saved/${encodeURIComponent(view.ruleId)}`
          : `/${view.kind}`;
  return `#/${encodeURIComponent(route.client)}${tail}`;
}

export function sameView(a: View | null, b: View | null): boolean {
  return formatRoute({ tab: 'documents', client: 'x', view: a }) === formatRoute({ tab: 'documents', client: 'x', view: b });
}

export function useRoute(): [Route, (next: Route, options?: { replace?: boolean }) => void] {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    // Closing the file panel steps back in history without changing the
    // page; keep the same route object so nothing reloads.
    const onPop = () =>
      setRoute((prev) => {
        const next = parseRoute(window.location.hash);
        return formatRoute(next) === formatRoute(prev) ? prev : next;
      });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const navigate = useCallback((next: Route, options?: { replace?: boolean }) => {
    const hash = formatRoute(next);
    if (hash !== window.location.hash) {
      if (options?.replace) window.history.replaceState(null, '', hash);
      else window.history.pushState(null, '', hash);
    }
    setRoute(next);
  }, []);
  return [route, navigate];
}
