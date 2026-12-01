import { INBOX, type DocumentRow, type Rule } from './api';

/** Plain words for what the API calls a classifier. */
export function sortedBy(doc: DocumentRow): string {
  switch (doc.classifier) {
    case 'rule':
      return 'Rule';
    case 'jev':
      return 'AI';
    case 'keyword':
      return 'Words in the file';
    case 'manual':
      return 'You';
    case 'pending':
    case 'sorting':
      return 'Not sorted yet';
    default:
      return doc.classifier;
  }
}

/** "going by the words in the file": how Vault made a choice, for a sentence. */
export function howChosen(classifier: string): string {
  switch (classifier) {
    case 'rule':
      return 'because of your rule';
    case 'jev':
      return 'on the AI’s reading';
    case 'keyword':
      return 'going by the words in the file';
    default:
      return 'by hand';
  }
}

/** One sentence a preparer can read to see why a file is where it is. */
export function reason(doc: DocumentRow, folder: string): string {
  switch (doc.classifier) {
    case 'rule':
      return `Your rule “${doc.ruleName ?? 'unnamed'}” sent it to ${folder}.`;
    case 'jev': {
      const source = doc.detail.includes('image') ? 'the photo' : 'the text';
      return `The AI read ${source} and chose ${folder}.`;
    }
    case 'keyword':
      return doc.detail || `The words in the file point to ${folder}.`;
    case 'manual':
      return doc.detail.startsWith('Confirmed') ? `You checked it and kept it in ${folder}.` : `You moved it to ${folder}.`;
    default:
      return 'Waiting in the inbox. Sort the inbox to file it.';
  }
}

export function sureness(confidence: number): string {
  if (confidence >= 0.9) return 'Sure';
  if (confidence >= 0.72) return 'Fairly sure';
  return 'Unsure';
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function isWaiting(doc: DocumentRow): boolean {
  return doc.folderSlug === INBOX;
}

const fieldWords: Record<string, string> = {
  vendor: 'the vendor',
  filename: 'the file name',
  text: 'the text',
};

/** "If the vendor contains “Staples”, file it in Expenses." */
export function ruleSentence(rule: Pick<Rule, 'field' | 'operator' | 'pattern'>, folder: string): string {
  const field = fieldWords[rule.field] ?? rule.field;
  if (rule.operator === 'matches') return `If ${field} matches a pattern, file it in ${folder}.`;
  return `If ${field} contains “${rule.pattern}”, file it in ${folder}.`;
}

/** Short file-type label for the paper in the pile. */
export function fileKind(doc: Pick<DocumentRow, 'filename' | 'mime'>): string {
  const ext = doc.filename.split('.').pop()?.toUpperCase();
  if (ext && ext.length <= 4 && ext !== doc.filename.toUpperCase()) return ext;
  if (doc.mime.startsWith('image/')) return 'IMG';
  return 'FILE';
}

/** "just now", "4 min ago", "2 h ago", or the date. */
export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (Number.isNaN(seconds)) return '';
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
