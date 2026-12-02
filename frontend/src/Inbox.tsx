import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Text } from '@astryxdesign/core/Text';
import type { ReactNode } from 'react';
import type { DocumentRow, Folder } from './api';
import { formatMoney } from './api';
import { FolderGrid } from './FolderGrid';
import { Confidence } from './Confidence';
import { fileKind, plural, sortedBy } from './labels';

export interface SortRun {
  total: number;
  /** Filed so far, newest first. */
  filed: DocumentRow[];
  /** Papers playing their exit before they leave the pile. */
  leaving: string[];
  running: boolean;
}

interface Props {
  clientName: string;
  waiting: DocumentRow[];
  run: SortRun | null;
  hasSamplePile: boolean;
  aiOn: boolean | null;
  busy: boolean;
  folderName: (slug: string) => string;
  folders: Folder[];
  /** What is already in the folders, newest first. Fills in live during a sort. */
  filedDocs: DocumentRow[];
  /** The folder that just received a file, and that file. */
  active: string | null;
  latestId: string | null;
  /** Files already in folders, and how many of those are flagged. */
  filedCount: number;
  reviewCount: number;
  onOpen: (doc: DocumentRow) => void;
  onOpenFolder: (slug: string) => void;
  onSort: () => void;
  onAdd: () => void;
  onRestorePile: () => void;
  onReview: () => void;
  onAll: () => void;
}

// A pile is untidy on purpose; the folders it becomes are not.
const tilts = ['-rotate-2', 'rotate-1', '-rotate-1', 'rotate-2', 'rotate-0', '-rotate-3', 'rotate-3'];

export function Inbox(props: Props) {
  const { waiting, run, aiOn } = props;
  const sorting = run?.running ?? false;
  const finished = run != null && !run.running;
  // Live, so the summary keeps up as files are reviewed after the sort.
  const review = props.reviewCount;

  return (
    <VStack gap={5}>
      <HStack gap={4} wrap="wrap" vAlign="end" className="justify-between">
        <VStack gap={1} className="max-w-prose">
          <Heading level={2}>Inbox</Heading>
          <Text color="secondary" display="block">
            {sorting
              ? `Sorting ${props.clientName}'s files. Your rules go first, then ${aiOn ? 'the AI reads each file' : 'Clerkbox reads the words in each file'}.`
              : waiting.length > 0
                ? `${plural(waiting.length, 'file')} waiting. Nothing is filed until you sort.`
                : 'New files wait here until you sort them.'}
          </Text>
        </VStack>
        {waiting.length > 0 && !sorting && (
          <HStack gap={2}>
            <Button label="Add files" icon={<Icon icon="upload" />} onClick={props.onAdd} isDisabled={props.busy} />
            <Button
              label={`Sort ${plural(waiting.length, 'file')}`}
              variant="primary"
              size="lg"
              onClick={props.onSort}
              isDisabled={props.busy}
            />
          </HStack>
        )}
      </HStack>

      {run && sorting && (
        <VStack gap={2} className="rounded-xl border border-border bg-surface p-4">
          <ProgressBar
            label={`Filed ${run.filed.length} of ${run.total}`}
            value={run.filed.length}
            max={Math.max(run.total, 1)}
            hasValueLabel
            formatValueLabel={(value, max) => `${value} of ${max}`}
          />
          <VStack as="ol" gap={1} aria-live="polite" aria-label="Just filed">
            {run.filed.slice(0, 3).map((doc, index) => (
              <HStack
                as="li"
                key={doc.id}
                gap={2}
                wrap="wrap"
                vAlign="center"
                className={index === 0 ? 'motion-safe:animate-row-in' : 'opacity-70'}
              >
                <Text weight="medium" maxLines={1} className="min-w-0 max-w-64">
                  {doc.filename}
                </Text>
                <Text color="secondary" aria-hidden="true">→</Text>
                <Text weight="semibold">{props.folderName(doc.folderSlug)}</Text>
                <Text type="supporting" color="secondary">
                  {doc.classifier === 'rule' ? `rule: ${doc.ruleName ?? ''}` : `by ${sortedBy(doc).toLowerCase()}`}
                </Text>
                <Confidence doc={doc} />
              </HStack>
            ))}
          </VStack>
        </VStack>
      )}

      {waiting.length > 0 && <Pile docs={waiting} leaving={run?.leaving ?? []} onOpen={props.onOpen} />}

      {waiting.length === 0 && finished && (
        <SortSummary
          byRule={run.filed.filter((doc) => doc.classifier === 'rule').length}
          count={run.filed.length}
          review={review}
          onReview={props.onReview}
          onAll={props.onAll}
          onAdd={props.onAdd}
        />
      )}

      {waiting.length === 0 && !run && props.filedCount === 0 && (
        <DropZone onAdd={props.onAdd} busy={props.busy} clientName={props.clientName}>
          {props.hasSamplePile && (
            <Button label="Load the demo pile" variant="ghost" onClick={props.onRestorePile} isDisabled={props.busy} />
          )}
        </DropZone>
      )}

      {waiting.length === 0 && !run && props.filedCount > 0 && (
        <HStack gap={4} wrap="wrap" vAlign="center" className="justify-between rounded-xl bg-muted/60 px-5 py-4" role="status">
          <Text weight="semibold" display="block">
            {props.reviewCount === 0
              ? 'All caught up. Every file is in a folder and checked.'
              : 'Nothing is waiting in the inbox.'}
          </Text>
          <Button label="Add files" icon={<Icon icon="upload" />} onClick={props.onAdd} isDisabled={props.busy} />
        </HStack>
      )}

      {props.folders.length > 0 && (props.filedCount > 0 || waiting.length > 0 || run) && (
        <VStack gap={3} as="section" aria-labelledby="desk-folders">
          <HStack gap={2} vAlign="center">
            <Icon icon="arrowDown" color="accent" />
            <Heading level={3} id="desk-folders">
              {sorting ? 'Filing into folders' : waiting.length > 0 ? 'Sort puts each file into one of these folders' : 'Folders'}
            </Heading>
          </HStack>
          <FolderGrid
            folders={props.folders}
            docs={props.filedDocs}
            active={sorting ? props.active : null}
            latestId={sorting ? props.latestId : null}
            onOpenFolder={props.onOpenFolder}
            onOpenDoc={props.onOpen}
          />
          {props.hasSamplePile && waiting.length === 0 && !sorting && (
            <HStack>
              <Button label="Reset the demo pile" variant="ghost" size="sm" onClick={props.onRestorePile} isDisabled={props.busy} />
            </HStack>
          )}
        </VStack>
      )}
    </VStack>
  );
}

function Pile({ docs, leaving, onOpen }: { docs: DocumentRow[]; leaving: string[]; onOpen: (doc: DocumentRow) => void }) {
  return (
    <ul
      aria-label="Files waiting to be sorted"
      className="flex flex-wrap justify-center gap-x-3 gap-y-4 rounded-xl bg-accent-muted/30 p-4 sm:justify-start sm:p-6"
    >
      {docs.map((doc, index) => {
        const amount = formatMoney(doc.amountCents, doc.currency);
        const out = leaving.includes(doc.id);
        return (
          <li key={doc.id} className={out ? 'motion-safe:animate-paper-out' : ''}>
            <button
              type="button"
              onClick={() => onOpen(doc)}
              className={`flex h-40 w-32 flex-col gap-2 rounded-md bg-card p-3 sm:h-44 sm:w-40 text-left shadow-md outline-offset-2 transition-transform hover:-translate-y-1 hover:rotate-0 focus-visible:rotate-0 focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none ${tilts[index % tilts.length]}`}
            >
              <Text type="supporting" weight="bold" color="accent">
                {fileKind(doc)}
              </Text>
              <Text weight="medium" size="sm" wordBreak="break-word" maxLines={3} hasTruncateTooltip={false}>
                {doc.filename}
              </Text>
              <Lines />
              <Text type="supporting" color="secondary" hasTabularNumbers>
                {amount ?? doc.vendor ?? ''}
              </Text>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Ruled lines so a card reads as paper at a glance. Decorative. */
function Lines() {
  return (
    <VStack gap={1.5} aria-hidden="true" className="mt-auto mb-1">
      <hr className="h-1 w-full rounded-full border-0 bg-muted" />
      <hr className="h-1 w-5/6 rounded-full border-0 bg-muted" />
      <hr className="h-1 w-2/3 rounded-full border-0 bg-muted" />
    </VStack>
  );
}

/**
 * The first screen for a client with nothing yet: one big target for the
 * pile, which is also a button for people who do not drag.
 */
function DropZone({ onAdd, busy, clientName, children }: { onAdd: () => void; busy: boolean; clientName: string; children?: ReactNode }) {
  return (
    <VStack gap={4} hAlign="center" className="rounded-2xl border-2 border-dashed border-border bg-surface px-6 py-12 text-center">
      <img src="/mark.svg" alt="" width={56} height={56} className="size-14" />
      <VStack gap={1} hAlign="center" className="max-w-prose">
        <Heading level={2}>Drop {clientName}'s pile here</Heading>
        <Text color="secondary" display="block">
          PDFs, phone photos of receipts, spreadsheets and text files. Up to 25 at a time, 12 MB each. Nothing is filed until
          you press Sort, and every file is searchable the moment it lands.
        </Text>
      </VStack>
      <HStack gap={2} wrap="wrap" className="justify-center">
        <Button label="Choose files" icon={<Icon icon="upload" />} variant="primary" size="lg" onClick={onAdd} isDisabled={busy} />
        {children}
      </HStack>
      <Text type="supporting" color="secondary" display="block">
        Your rules run first. The AI files what no rule covers. Anything it is unsure about waits for you in To check.
      </Text>
    </VStack>
  );
}

function SortSummary({
  byRule,
  count,
  review,
  onReview,
  onAll,
  onAdd,
}: {
  byRule: number;
  count: number;
  review: number;
  onReview: () => void;
  onAll: () => void;
  onAdd: () => void;
}) {
  return (
    <HStack
      gap={4}
      wrap="wrap"
      vAlign="center"
      className="justify-between rounded-xl bg-success-muted/40 px-5 py-4"
      role="status"
    >
      <VStack gap={0.5}>
        <Text weight="semibold" size="lg" display="block">
          {count === 0 ? 'Nothing was waiting.' : `Sorted ${plural(count, 'file')}.`}
        </Text>
        {count > 0 && (
          <Text color="secondary" display="block">
            {byRule === 0 ? 'No rule matched; ' : `${byRule} by your rules, `}
            {count - byRule} by {byRule === 0 ? 'reading each file' : 'reading the rest'}.
          </Text>
        )}
        <Text color="secondary" display="block">
          {review === 0
            ? 'All caught up: every file is in a folder and checked.'
            : `${plural(review, 'file')} to check before you rely on ${review === 1 ? 'it' : 'them'}.`}
        </Text>
      </VStack>
      <HStack gap={2} wrap="wrap">
        {review > 0 && <Button label={`Check ${plural(review, 'file')}`} variant="primary" onClick={onReview} />}
        <Button label="See every file" onClick={onAll} variant={review > 0 ? 'secondary' : 'primary'} />
        <Button label="Add files" icon={<Icon icon="upload" />} variant="ghost" onClick={onAdd} />
      </HStack>
    </HStack>
  );
}
