import { Token } from '@astryxdesign/core/Token';
import type { DocumentRow } from './api';
import { band, percent, sureness } from './labels';

const colors = { sure: 'green', likely: 'yellow', check: 'red' } as const;

/**
 * How sure Clerkbox is about a file's folder: Sure, Likely or Check, always
 * with the number, so the band never rests on colour alone.
 */
export function Confidence({ doc, size = 'sm' }: { doc: Pick<DocumentRow, 'confidence' | 'needsReview' | 'classifier' | 'folderSlug'>; size?: 'sm' | 'md' }) {
  if (doc.folderSlug === 'inbox' || doc.classifier === 'pending' || doc.classifier === 'sorting') {
    return <Token size={size} color="gray" label="Not sorted" />;
  }
  if (doc.classifier === 'manual') return <Token size={size} color="teal" label="Set by you" />;
  const level = band(doc.confidence, doc.needsReview);
  return (
    <Token
      size={size}
      color={colors[level]}
      label={`${sureness(doc.confidence, doc.needsReview)} · ${percent(doc.confidence)}`}
      description={`Confidence ${percent(doc.confidence)}${doc.needsReview ? ', flagged to check' : ''}`}
    />
  );
}
