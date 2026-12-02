import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import type { ReactNode } from 'react';
import type { ChecklistCounts, ChecklistStatus } from './api';

const statusWords: Record<ChecklistStatus, { label: string; color: 'green' | 'yellow' | 'red'; mark: string }> = {
  received: { label: 'Received', color: 'green', mark: '✓' },
  needs_review: { label: 'Needs review', color: 'yellow', mark: '•' },
  missing: { label: 'Missing', color: 'red', mark: '○' },
};

/** Received, Needs review or Missing: always a word with the colour. */
export function StatusToken({ status }: { status: ChecklistStatus }) {
  const word = statusWords[status];
  return <Token size="sm" color={word.color} label={`${word.mark} ${word.label}`} />;
}

/** "7 of 9 received · 2 missing" */
export function checklistSummary(counts: ChecklistCounts): string {
  const total = counts.received + counts.needsReview + counts.missing;
  const parts = [`${counts.received} of ${total} received`];
  if (counts.needsReview) parts.push(`${counts.needsReview} to review`);
  if (counts.missing) parts.push(`${counts.missing} missing`);
  return parts.join(' · ');
}

/**
 * The request list as rows. The firm's view adds the matching files under
 * each item; the client's share shows labels and status only.
 */
export function ChecklistList({
  items,
  detail,
  label = 'Checklist',
}: {
  items: { label: string; status: ChecklistStatus; key: string }[];
  detail?: (key: string) => ReactNode;
  label?: string;
}) {
  return (
    <VStack as="ul" gap={0} aria-label={label} className="divide-y divide-border rounded-lg border border-border bg-surface">
      {items.map((item) => (
        <HStack as="li" key={item.key} gap={3} wrap="wrap" vAlign="center" className="justify-between px-4 py-3">
          <VStack gap={0.5} className="min-w-0 flex-1">
            <Text weight="medium" display="block">
              {item.label}
            </Text>
            {detail?.(item.key)}
          </VStack>
          <StatusToken status={item.status} />
        </HStack>
      ))}
    </VStack>
  );
}
