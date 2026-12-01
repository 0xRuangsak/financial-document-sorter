import { Button } from '@astryxdesign/core/Button';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { VStack } from '@astryxdesign/core/Layout';
import { Table, pixel, proportional, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import type { ReactNode } from 'react';
import { formatMoney, type DocumentRow } from './api';
import { sortedBy, timeAgo } from './labels';

interface Props {
  docs: DocumentRow[];
  showFolder: boolean;
  folderName: (slug: string) => string;
  onOpen: (doc: DocumentRow) => void;
  /** Set in Needs review: a one-click Keep on each flagged row. */
  onKeep?: (doc: DocumentRow) => void;
  /** Set in Your changes: each row says what changed and can be put back. */
  onPutBack?: (doc: DocumentRow) => void;
  empty: ReactNode;
}

type Row = DocumentRow & Record<string, unknown>;

export function DocumentTable({ docs, showFolder, folderName, onOpen, onKeep, onPutBack, empty }: Props) {
  const wide = useMediaQuery('(min-width: 768px)');
  const columns: TableColumn<Row>[] = [
    {
      key: 'filename',
      header: 'File',
      width: proportional(3, { minWidth: 180 }),
      renderCell: (doc) => (
        <VStack gap={2} hAlign="start" className="min-w-0">
        <button
          type="button"
          onClick={() => onOpen(doc)}
          className="block w-full min-w-0 rounded-sm text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <VStack gap={0.5} hAlign="start">
            <Text weight="semibold" maxLines={1} className="hover:text-accent">
              {doc.filename}
            </Text>
            <Text type="supporting" color="secondary" maxLines={1} hasTruncateTooltip={false}>
              {doc.vendor || doc.excerpt || 'No text found in this file'}
            </Text>
            {doc.needsReview && (
              <Token label="Needs review" size="sm" color="yellow" />
            )}
            {!wide && showFolder && (
              <Text type="supporting" color="secondary">
                {folderName(doc.folderSlug)}
              </Text>
            )}
          </VStack>
        </button>
        {onKeep && doc.needsReview && (
          <Button label={`Keep in ${folderName(doc.folderSlug)}`} size="sm" onClick={() => onKeep(doc)} />
        )}
        {onPutBack && (
          <Text type="supporting" color="secondary" display="block">
            {doc.previous && doc.previous.folderSlug !== doc.folderSlug
              ? `Moved from ${folderName(doc.previous.folderSlug)} to ${folderName(doc.folderSlug)}`
              : `Checked and kept in ${folderName(doc.folderSlug)}`}
            {doc.sortedAt ? `, ${timeAgo(doc.sortedAt)}` : ''}
          </Text>
        )}
        {onPutBack && doc.previous && doc.previous.folderSlug !== doc.folderSlug && (
          <Button label={`Put back in ${folderName(doc.previous.folderSlug)}`} size="sm" onClick={() => onPutBack(doc)} />
        )}
        </VStack>
      ),
    },
  ];
  if (wide && showFolder) {
    columns.push({
      key: 'folderSlug',
      header: 'Folder',
      width: pixel(150),
      renderCell: (doc) => <Text>{folderName(doc.folderSlug)}</Text>,
    });
  }
  columns.push({
    key: 'amountCents',
    header: 'Amount',
    align: 'end',
    width: pixel(wide ? 130 : 110),
    renderCell: (doc) => {
      const money = formatMoney(doc.amountCents);
      if (!money) return <Text color="disabled">None found</Text>;
      return (
        <Text hasTabularNumbers weight="medium" className={doc.folderSlug === 'income' ? 'text-success' : ''}>
          {doc.folderSlug === 'income' ? `+${money}` : money}
        </Text>
      );
    },
  });
  if (wide) {
    columns.push({
      key: 'classifier',
      header: 'Sorted by',
      width: proportional(1.4, { minWidth: 150 }),
      renderCell: (doc) => (
        <VStack gap={0}>
          <Text>{sortedBy(doc)}</Text>
          {doc.ruleName && (
            <Text type="supporting" color="secondary" maxLines={1}>
              {doc.ruleName}
            </Text>
          )}
        </VStack>
      ),
    });
  }

  return (
    <Table<Row>
      data={docs as Row[]}
      columns={columns}
      idKey="id"
      hasHover
      verticalAlign="top"
      emptyState={empty}
    />
  );
}
