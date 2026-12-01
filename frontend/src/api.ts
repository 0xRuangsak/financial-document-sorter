export interface Client {
  id: string;
  code: string;
  name: string;
  preparer: string;
  taxYear: number;
  inboxCount: number;
  filedCount: number;
  reviewCount: number;
  /** The fictional year-end pile can be put back in this client's inbox. */
  hasSamplePile: boolean;
}

export interface Folder {
  slug: string;
  name: string;
  criteria: string;
}

export interface DocumentRow {
  id: string;
  clientId: string;
  folderSlug: string;
  filename: string;
  mime: string;
  byteSize: number;
  vendor: string | null;
  amountCents: number | null;
  docDate: string | null;
  confidence: number;
  classifier: string;
  ruleId: string | null;
  ruleName: string | null;
  detail: string;
  needsReview: boolean;
  belongsNoul: number | null;
  model: string | null;
  probabilities: Record<string, number> | null;
  origin: string;
  excerpt: string;
  createdAt: string;
  sortedAt: string | null;
}

/** Where unsorted files wait. Not one of the work folders. */
export const INBOX = 'inbox';

export interface DocumentList {
  documents: DocumentRow[];
  counts: Record<string, number>;
  reviewCount: number;
}

export interface Rule {
  id: string;
  clientId: string | null;
  name: string;
  field: string;
  operator: string;
  pattern: string;
  folderSlug: string;
  priority: number;
  savedSearch: boolean;
}

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error || `Request failed (${response.status})`;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      ...init?.headers,
    },
  });
  if (!response.ok) throw new Error(await readError(response));
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function getHealth() {
  return api<{ ok: boolean; jevConfigured: boolean }>('/api/health');
}

export function getTaxonomy() {
  return api<{ folders: Folder[]; reviewThreshold: number }>('/api/taxonomy');
}

export function getClients() {
  return api<Client[]>('/api/clients');
}

export function getRules() {
  return api<Rule[]>('/api/rules');
}

export function getDocuments(
  clientId: string,
  params: { q?: string; folder?: string; rule?: string; review?: boolean },
) {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.folder) search.set('folder', params.folder);
  if (params.rule) search.set('rule', params.rule);
  if (params.review) search.set('review', 'true');
  const qs = search.toString();
  return api<DocumentList>(`/api/clients/${clientId}/documents${qs ? `?${qs}` : ''}`);
}

export function uploadFiles(clientId: string, files: File[]) {
  const body = new FormData();
  for (const file of files) body.append('files', file);
  return api<DocumentRow[]>(`/api/clients/${clientId}/documents`, { method: 'POST', body });
}

export function moveDocument(id: string, folderSlug: string) {
  return api<DocumentRow>(`/api/documents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ folderSlug }),
  });
}

/** Undo a move: put the document back exactly as it was filed. */
export function restoreDocument(doc: DocumentRow) {
  return api<DocumentRow>(`/api/documents/${doc.id}/decision`, {
    method: 'PUT',
    body: JSON.stringify({
      folderSlug: doc.folderSlug,
      classifier: doc.classifier,
      confidence: doc.confidence,
      needsReview: doc.needsReview,
      ruleId: doc.ruleId,
      ruleName: doc.ruleName,
      detail: doc.detail,
      model: doc.model,
      belongsNoul: doc.belongsNoul,
      probabilities: doc.probabilities,
    }),
  });
}

export function deleteDocument(id: string) {
  return api<void>(`/api/documents/${id}`, { method: 'DELETE' });
}

export function createRule(input: {
  name: string;
  clientId: string | null;
  field: string;
  operator: string;
  pattern: string;
  folderSlug: string;
  priority: number;
  savedSearch: boolean;
}) {
  return api<Rule>('/api/rules', { method: 'POST', body: JSON.stringify(input) });
}

export function deleteRule(id: string) {
  return api<void>(`/api/rules/${id}`, { method: 'DELETE' });
}

export function applyRules(clientId: string) {
  return api<{ updated: number; documents: DocumentRow[] }>(`/api/clients/${clientId}/apply-rules`, {
    method: 'POST',
  });
}

export function restoreSamplePile(clientId: string) {
  return api<{ added: number }>(`/api/clients/${clientId}/sample-pile`, { method: 'POST' });
}

/** Sort everything in a client's inbox. Each filed document arrives as an event. */
export async function sortInbox(
  clientId: string,
  onEvent: (event: string, data: string) => void,
): Promise<void> {
  const response = await fetch(`/api/clients/${clientId}/sort`, { method: 'POST' });
  if (!response.ok || !response.body) throw new Error(await readError(response));
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';
    for (const chunk of chunks) {
      if (!chunk.trim() || chunk.startsWith(':')) continue;
      let event = 'message';
      const data: string[] = [];
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).trim());
      }
      if (data.length) onEvent(event, data.join('\n'));
    }
  }
}

export function fileUrl(id: string) {
  return `/api/documents/${id}/file`;
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatMoney(cents: number | null): string | null {
  return cents == null ? null : money.format(cents / 100);
}
