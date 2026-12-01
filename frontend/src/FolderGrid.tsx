import { Heading } from '@astryxdesign/core/Heading';
import { VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { DocumentRow, Folder } from './api';
import { plural } from './labels';

interface Props {
  folders: Folder[];
  docs: DocumentRow[];
  onOpen: (slug: string) => void;
}

/** The sorted result as folders: what is in each one, at a glance. */
export function FolderGrid({ folders, docs, onOpen }: Props) {
  return (
    <ul aria-label="Folders" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {folders.map((folder) => {
        const inside = docs.filter((doc) => doc.folderSlug === folder.slug);
        const review = inside.filter((doc) => doc.needsReview).length;
        const empty = inside.length === 0;
        return (
          <li key={folder.slug} className="min-w-0">
            <button
              type="button"
              onClick={() => onOpen(folder.slug)}
              className={`group flex h-full w-full flex-col text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent ${empty ? 'opacity-60' : ''}`}
            >
              {/* The tab on top is what makes it read as a folder. */}
              <span aria-hidden="true" className={`ml-3 block h-2.5 w-14 rounded-t-md ${empty ? 'bg-muted' : 'bg-accent-muted'}`} />
              <VStack
                gap={1.5}
                className={`min-h-36 flex-1 rounded-lg p-4 transition-shadow group-hover:shadow-md motion-reduce:transition-none ${empty ? 'bg-muted/60' : 'bg-accent-muted/35'}`}
              >
                <Heading level={3} maxLines={1}>
                  {folder.name}
                </Heading>
                <Text type="supporting" color="secondary" display="block">
                  {empty ? 'Empty' : plural(inside.length, 'file')}
                  {review > 0 && (
                    <Text type="supporting" weight="semibold" className="ml-2 rounded-full bg-warning-muted px-1.5 text-on-warning-muted">
                      {review} to review
                    </Text>
                  )}
                </Text>
                <VStack as="ul" gap={0.5} className="mt-1">
                  {inside.slice(0, 3).map((doc) => (
                    <li key={doc.id} className="min-w-0">
                      <Text type="supporting" maxLines={1} hasTruncateTooltip={false}>
                        {doc.filename}
                      </Text>
                    </li>
                  ))}
                  {inside.length > 3 && (
                    <li>
                      <Text type="supporting" color="secondary">
                        and {inside.length - 3} more
                      </Text>
                    </li>
                  )}
                </VStack>
              </VStack>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
