import { Heading } from '@astryxdesign/core/Heading';
import { VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { formatMoney, type DocumentRow, type Folder } from './api';
import { plural } from './labels';

interface Props {
  folders: Folder[];
  /** Filed documents, newest first. */
  docs: DocumentRow[];
  onOpenFolder: (slug: string) => void;
  onOpenDoc: (doc: DocumentRow) => void;
  /** The folder that just received a file, outlined while a sort plays. */
  active?: string | null;
  /** The file that just landed, so it can slide in. */
  latestId?: string | null;
  maxFiles?: number;
}

/** "Bluebottle Coffee, $14.25, to check": who, how much, and any mark. */
function fileDetails(doc: DocumentRow): string {
  const parts = [doc.vendor, formatMoney(doc.amountCents, doc.currency), doc.needsReview ? 'to check' : doc.classifier === 'rule' ? 'by rule' : null];
  return parts.filter(Boolean).join(', ') || 'No vendor or amount found';
}

function fileLabel(doc: DocumentRow): string {
  return `${doc.filename}, ${fileDetails(doc)}`;
}

/** The result as folders: what is in each one, at a glance, and one click to any file. */
export function FolderGrid({ folders, docs, onOpenFolder, onOpenDoc, active = null, latestId = null, maxFiles = 4 }: Props) {
  return (
    <ul aria-label="Folders" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {folders.map((folder) => {
        const inside = docs.filter((doc) => doc.folderSlug === folder.slug);
        const review = inside.filter((doc) => doc.needsReview).length;
        const empty = inside.length === 0;
        const isActive = active === folder.slug;
        return (
          <li key={folder.slug} className="flex min-w-0 flex-col">
            {/* The tab on top is what makes it read as a folder. */}
            <span aria-hidden="true" className={`ml-3 block h-2.5 w-14 rounded-t-md ${empty ? 'bg-muted' : 'bg-accent-muted'}`} />
            <VStack
              gap={1.5}
              className={`relative min-h-36 flex-1 rounded-lg p-4 transition-shadow hover:shadow-md motion-reduce:transition-none ${
                empty ? 'bg-muted/60' : 'bg-accent-muted/35'
              } ${isActive ? 'shadow-md outline-2 outline-accent' : ''}`}
            >
              <button
                type="button"
                onClick={() => onOpenFolder(folder.slug)}
                aria-label={`Open ${folder.name}`}
                className={`rounded-sm text-left outline-offset-2 after:absolute after:inset-0 after:rounded-lg hover:text-accent focus-visible:outline-2 focus-visible:outline-accent ${empty ? 'opacity-60' : ''}`}
              >
                <Heading level={3} maxLines={2}>
                  {folder.name}
                </Heading>
                <Text type="supporting" color="secondary" display="block">
                  {empty ? 'Empty' : plural(inside.length, 'file')}
                  {review > 0 && (
                    <Text type="supporting" weight="semibold" className="ml-2 rounded-full bg-warning-muted px-1.5 text-on-warning-muted">
                      {review} to check
                    </Text>
                  )}
                </Text>
                <Text type="supporting" color="secondary" display="block" maxLines={2} hasTruncateTooltip={false} className="mt-1">
                  {folder.description}
                </Text>
              </button>
              {!empty && (
                <VStack as="ul" gap={0.5} aria-label={`Files in ${folder.name}`}>
                  {inside.slice(0, maxFiles).map((doc) => (
                    <li key={doc.id} className={`min-w-0 ${doc.id === latestId ? 'motion-safe:animate-row-in' : ''}`}>
                      <button
                        type="button"
                        onClick={() => onOpenDoc(doc)}
                        aria-label={fileLabel(doc)}
                        className="relative z-10 block w-fit max-w-full min-w-0 rounded-sm py-0.5 text-left outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        {/* The file name, as everywhere else; who and how much under it. */}
                        <Text type="supporting" maxLines={1} hasTruncateTooltip={false} weight={doc.id === latestId ? 'semibold' : 'medium'}>
                          {doc.filename}
                        </Text>
                        <Text type="supporting" color="secondary" maxLines={1} hasTruncateTooltip={false} hasTabularNumbers>
                          {fileDetails(doc)}
                        </Text>
                      </button>
                    </li>
                  ))}
                  {inside.length > maxFiles && (
                    <li>
                      <button
                        type="button"
                        onClick={() => onOpenFolder(folder.slug)}
                        className="relative z-10 rounded-sm text-left outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <Text type="supporting" color="secondary">
                          and {inside.length - maxFiles} more
                        </Text>
                      </button>
                    </li>
                  )}
                </VStack>
              )}
            </VStack>
          </li>
        );
      })}
    </ul>
  );
}
