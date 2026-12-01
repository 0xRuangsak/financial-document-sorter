import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Text } from '@astryxdesign/core/Text';
import type { DocumentRow, Folder } from './api';
import { formatMoney } from './api';
import { FolderGrid } from './FolderGrid';
import { fileKind, plural } from './labels';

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
              ? `Sorting ${props.clientName}'s files. Rules go first${aiOn ? ', then the AI' : ''}, then keywords.`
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
        <ProgressBar
          label={`Filed ${run.filed.length} of ${run.total}`}
          value={run.filed.length}
          max={Math.max(run.total, 1)}
          hasValueLabel
          formatValueLabel={(value, max) => `${value} of ${max}`}
        />
      )}

      {waiting.length > 0 && <Pile docs={waiting} leaving={run?.leaving ?? []} onOpen={props.onOpen} />}

      {waiting.length === 0 && finished && (
        <SortSummary
          count={run.filed.length}
          review={review}
          onReview={props.onReview}
          onAll={props.onAll}
        />
      )}

      {waiting.length === 0 && !run && props.filedCount === 0 && (
        <EmptyState
          title="The inbox is empty"
          description="Drop PDFs, photos, or spreadsheets anywhere on this page, or add them from your computer. They wait here until you sort them."
          actions={
            <HStack gap={2} wrap="wrap" className="justify-center">
              <Button label="Add files" icon={<Icon icon="upload" />} variant="primary" onClick={props.onAdd} />
              {props.hasSamplePile && (
                <Button label="Put the sample pile back" onClick={props.onRestorePile} isDisabled={props.busy} />
              )}
            </HStack>
          }
        />
      )}

      {waiting.length === 0 && !run && props.filedCount > 0 && (
        <HStack gap={4} wrap="wrap" vAlign="center" className="justify-between rounded-xl bg-muted/60 px-5 py-4" role="status">
          <Text weight="semibold" display="block">
            {props.reviewCount === 0
              ? 'All caught up. Every file is in a folder and checked.'
              : 'Nothing is waiting in the inbox.'}
          </Text>
          <HStack gap={2} wrap="wrap">
            <Button label="Add files" icon={<Icon icon="upload" />} onClick={props.onAdd} isDisabled={props.busy} />
            {props.hasSamplePile && (
              <Button label="Put the sample pile back" variant="ghost" onClick={props.onRestorePile} isDisabled={props.busy} />
            )}
          </HStack>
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
          {finished && props.hasSamplePile && waiting.length === 0 && (
            <HStack>
              <Button label="Put the sample pile back" variant="ghost" size="sm" onClick={props.onRestorePile} isDisabled={props.busy} />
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
        const amount = formatMoney(doc.amountCents);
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
              <Text weight="medium" size="sm" wordBreak="break-all" maxLines={3} hasTruncateTooltip={false}>
                {doc.filename}
              </Text>
              <Lines />
              <Text type="supporting" color="secondary" hasTabularNumbers>
                {amount ?? (doc.excerpt ? 'Has text' : 'No text found')}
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

function SortSummary({
  count,
  review,
  onReview,
  onAll,
}: {
  count: number;
  review: number;
  onReview: () => void;
  onAll: () => void;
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
        <Text color="secondary" display="block">
          {review === 0
            ? 'All caught up: every file is in a folder and checked.'
            : `${plural(review, 'file')} ${review === 1 ? 'needs' : 'need'} a second look before you rely on ${review === 1 ? 'it' : 'them'}.`}
        </Text>
      </VStack>
      <HStack gap={2}>
        {review > 0 && <Button label={`Review ${plural(review, 'file')}`} variant="primary" onClick={onReview} />}
        <Button label="See every file" onClick={onAll} variant={review > 0 ? 'secondary' : 'primary'} />
      </HStack>
    </HStack>
  );
}
