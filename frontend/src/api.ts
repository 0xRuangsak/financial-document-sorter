export interface Client {
  id: string;
  code: string;
  name: string;
  preparer: string;
  taxYear: number;
  /** US, UK, CA or AU: sets the currency and how dates read. */
  country: Country;
  inboxCount: number;
  filedCount: number;
  reviewCount: number;
  /** The fictional year-end pile can be put back in this client's inbox. */
  hasSamplePile: boolean;
  /** When a file of this client was last sorted or changed. */
  lastWorked: string | null;
}

export type Country = 'US' | 'UK' | 'CA' | 'AU';
export type Currency = 'USD' | 'GBP' | 'CAD' | 'AUD';

export interface Folder {
  slug: string;
  name: string;
  /** One plain line for people. */
  description: string;
  /** What the classifier is told; not for display. */
  criteria: string;
}

/** What Clerkbox decided before a preparer moved the file. */
export interface PreviousDecision {
  folderSlug: string;
  classifier: string;
  confidence: number;
  needsReview: boolean;
  ruleId: string | null;
  ruleName: string | null;
  detail: string | null;
  model: string | null;
  belongsNoul: number | null;
  probabilities: Record<string, number> | null;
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
  /** From a marker in the text (£, C$, A$ …), else the client's currency. */
  currency: Currency;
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
  previous: PreviousDecision | null;
  /** The name the firm chose to keep; null shows the original name. */
  displayName: string | null;
  /** Shown to the client under "Ready for you" on a share. */
  readyForClient: boolean;
  /** The document as a structured record. */
  record: DocRecord;
}

export interface DocRecord {
  /** "W-2", "1099-NEC", "Bank statement", "Receipt" … or null when unsure. */
  docType: string | null;
  /** "2025", "2024-25", "2025-12" or "2025-11-02". */
  period: string | null;
  accountLast4: string | null;
  /** Vendor, employer, payer, bank or payroll provider. */
  payer: string | null;
  /** `2025_W2_LakeviewCreativeAgency.pdf` */
  suggestedName: string;
}

export type ChecklistStatus = 'received' | 'needs_review' | 'missing';

export interface ChecklistItem {
  id: string;
  label: string;
  docType: string;
  status: ChecklistStatus;
  files: { id: string; filename: string; needsReview: boolean; filed: boolean }[];
}

export interface ChecklistCounts {
  received: number;
  needsReview: number;
  missing: number;
}

export interface Share {
  id: string;
  createdAt: string;
  revokedAt: string | null;
  lastOpenedAt: string | null;
  /** Null: lasts until turned off. */
  expiresAt: string | null;
  expired: boolean;
  active: boolean;
  /** Only in the answer that made the link. */
  token?: string;
  path?: string;
}

export interface SharedVault {
  clientName: string;
  firmName: string;
  taxYear: number;
  checklist: { label: string; status: ChecklistStatus }[];
  counts: ChecklistCounts;
  ready: { id: string; name: string; byteSize: number }[];
  sentCount: number;
}

/** Where unsorted files wait. Not one of the work folders. */
export const INBOX = 'inbox';

export interface DocumentList {
  documents: DocumentRow[];
  counts: Record<string, number>;
  reviewCount: number;
  /** Files a preparer moved or checked by hand. */
  changedCount: number;
  /** No file matched every word exactly, so these forgive a typo. */
  closeMatches: boolean;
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

/** Fired when the firm's session is gone, so the app shows the sign-in screen. */
export const SIGNED_OUT_EVENT = 'clerkbox:signed-out';

/** Thrown for any failed call; `status` lets callers tell 401 and 404 apart. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    // A firm call without a live session: back to the sign-in screen.
    if (response.status === 401 && !path.startsWith('/api/share') && path !== '/api/auth/login') {
      window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
    }
    throw new ApiError(await readError(response), response.status);
  }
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
  params: { q?: string; folder?: string; rule?: string; review?: boolean; changed?: boolean },
) {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.folder) search.set('folder', params.folder);
  if (params.rule) search.set('rule', params.rule);
  if (params.review) search.set('review', 'true');
  if (params.changed) search.set('changed', 'true');
  const qs = search.toString();
  return api<DocumentList>(`/api/clients/${clientId}/documents${qs ? `?${qs}` : ''}`);
}

export interface UploadResult {
  added: DocumentRow[];
  /** Files the client had already sent; not added again. */
  duplicates: { filename: string; existingId?: string; existingFilename: string; folderSlug: string | null }[];
  rejected: { filename: string; reason: string }[];
  /** Added, but the same file is already in another client. */
  alsoIn: { id: string; filename: string; clientName: string; theirFilename: string }[];
}

export function uploadFiles(clientId: string, files: File[]) {
  const body = new FormData();
  for (const file of files) body.append('files', file);
  return api<UploadResult>(`/api/clients/${clientId}/documents`, { method: 'POST', body });
}

/** Search every client's files. */
export function searchFirm(q: string) {
  return api<{ documents: DocumentRow[]; closeMatches: boolean }>(`/api/search?q=${encodeURIComponent(q)}`);
}

export function moveDocument(id: string, folderSlug: string) {
  return api<DocumentRow>(`/api/documents/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ folderSlug }),
  });
}

/** Undo a move: put the document back exactly as it was filed. */
export function restoreDocument(doc: DocumentRow) {
  return restoreDecision(doc.id, {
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
  });
}

/** Put a document back to a recorded decision, such as Clerkbox's own before a hand move. */
export function restoreDecision(id: string, decision: PreviousDecision) {
  return api<DocumentRow>(`/api/documents/${id}/decision`, {
    method: 'PUT',
    body: JSON.stringify(decision),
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

export function updateRule(id: string, input: Parameters<typeof createRule>[0]) {
  return api<Rule>(`/api/rules/${id}`, { method: 'PUT', body: JSON.stringify(input) });
}

export function deleteRule(id: string) {
  return api<void>(`/api/rules/${id}`, { method: 'DELETE' });
}

export function applyRules(clientId: string) {
  return api<{
    updated: number;
    documents: DocumentRow[];
    /** Files a rule now matches that a preparer moved by hand; they stay put. */
    movedByHand: { id: string; filename: string; folderSlug: string; ruleFolder: string }[];
  }>(`/api/clients/${clientId}/apply-rules`, {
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

/** The words Clerkbox read from a file, as plain text. */
export function textUrl(id: string) {
  return `/api/documents/${id}/text`;
}

const money: Record<Currency, Intl.NumberFormat> = {
  USD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }),
  GBP: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }),
  CAD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'CAD' }),
  AUD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'AUD' }),
};

/** $86.40, £1,284.60, CA$212.40 or A$189.00: the document's own currency. */
export function formatMoney(cents: number | null, currency: Currency = 'USD'): string | null {
  return cents == null ? null : (money[currency] ?? money.USD).format(cents / 100);
}

export interface RulePreview {
  matched: number;
  wouldMove: number;
  keptByHand: number;
  waiting: number;
  error?: string;
  documents: (DocumentRow & { effect: 'waiting' | 'already' | 'kept' | 'move' })[];
}

/** What a rule would match and move, before it is saved. */
export function previewRule(
  input: { clientId: string | null; field: string; operator: string; pattern: string; folderSlug: string },
  signal?: AbortSignal,
) {
  return api<RulePreview>('/api/rules/preview', { method: 'POST', body: JSON.stringify(input), signal });
}

export function getChecklist(clientId: string) {
  return api<{ items: ChecklistItem[]; counts: ChecklistCounts }>(`/api/clients/${clientId}/checklist`);
}

/** Keep a name for the file (null goes back to the original). */
export function renameDocument(id: string, displayName: string | null) {
  return api<DocumentRow>(`/api/documents/${id}/name`, { method: 'PATCH', body: JSON.stringify({ displayName }) });
}

export function setReadyForClient(id: string, ready: boolean) {
  return api<DocumentRow>(`/api/documents/${id}/ready`, { method: 'PATCH', body: JSON.stringify({ ready }) });
}

export function listShares(clientId: string) {
  return api<{ shares: Share[] }>(`/api/clients/${clientId}/shares`);
}

/** `days` is 7, 30 or 90, or 0 for "until turned off". */
export function createShare(clientId: string, days: number) {
  return api<Share>(`/api/clients/${clientId}/shares`, { method: 'POST', body: JSON.stringify({ days }) });
}

export function revokeShare(id: string) {
  return api<Share>(`/api/shares/${id}`, { method: 'DELETE' });
}

/** The share token travels in this header, never in a request path. */
const shareHeaders = (token: string) => ({ 'x-share-token': token });

/** The client's view of a share. Throws for a wrong, expired or turned-off link. */
export function getSharedVault(token: string) {
  return api<SharedVault>('/api/share', { headers: shareHeaders(token) });
}

/** Download a ready file: fetched with the token header, then saved. */
export async function downloadSharedFile(token: string, id: string, name: string): Promise<void> {
  const response = await fetch(`/api/share/files/${id}`, { headers: shareHeaders(token), credentials: 'omit' });
  if (!response.ok) throw new ApiError(await readError(response), response.status);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function uploadToShare(token: string, files: File[]) {
  const body = new FormData();
  for (const file of files) body.append('files', file);
  return api<{ added: number; alreadySent: number; rejected: { filename: string; reason: string }[] }>('/api/share/upload', {
    method: 'POST',
    body,
    headers: shareHeaders(token),
  });
}

export function signIn(email: string, password: string) {
  return api<{ email: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
}

export function signOut() {
  return api<void>('/api/auth/logout', { method: 'POST' });
}

/** Who is signed in; throws ApiError 401 when nobody is. */
export function whoAmI() {
  return api<{ email: string }>('/api/auth/me');
}

/** The address a client opens: this app's origin plus the share's path. */
export function shareLink(share: Pick<Share, 'path'>): string {
  return share.path ? `${window.location.origin}${share.path}` : '';
}
