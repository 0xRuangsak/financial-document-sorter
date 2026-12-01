import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Drawer } from '@astryxdesign/core/Drawer';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import type { ReactNode } from 'react';
import { INBOX, fileUrl, formatMoney, type DocumentRow, type Folder } from './api';
import { formatDate, isWaiting, percent, reason, sureness } from './labels';

/** "Always file this vendor here?" offered after a hand move. */
export interface RuleOffer {
  docId: string;
  vendor: string;
  folderSlug: string;
  state: 'offer' | 'saving' | 'saved';
}

interface Props {
  doc: DocumentRow | null;
  folders: Folder[];
  folderName: (slug: string) => string;
  /** Files still flagged, when the drawer is walking through Needs review. */
  reviewLeft: number | null;
  offer: RuleOffer | null;
  onClose: () => void;
  onMove: (doc: DocumentRow, slug: string) => void;
  onConfirm: (doc: DocumentRow) => void;
  onDelete: (doc: DocumentRow) => void;
  onMakeRule: () => void;
  onDismissOffer: () => void;
  /** Go to the next flagged file; set while a walkthrough has more to show. */
  onNext: (() => void) | null;
}

export function DocumentDrawer(props: Props) {
  const { doc, onClose } = props;
  return (
    <Drawer
      isOpen={doc != null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      label={doc ? doc.filename : 'Document'}
      width={520}
      padding={5}
      experimental={{ isFullWidthOnMobile: true }}
    >
      {doc && <Body {...props} doc={doc} />}
    </Drawer>
  );
}

function Body(props: Props & { doc: DocumentRow }) {
  const { doc, folders, folderName, onMove, onDelete, onClose, onConfirm, reviewLeft, onNext } = props;
  const offer = props.offer?.docId === doc.id ? props.offer : null;
  const waiting = isWaiting(doc);
  const folder = waiting ? 'the inbox' : folderName(doc.folderSlug);
  const money = formatMoney(doc.amountCents);
  const date = formatDate(doc.docDate);
  const guesses = Object.entries(doc.probabilities ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  return (
    <VStack gap={5}>
      <HStack gap={3} vAlign="start" className="justify-between">
        <VStack gap={2} className="min-w-0">
          {reviewLeft != null && reviewLeft > 0 && (
            <Text type="supporting" color="secondary" display="block">
              Reviewing: {reviewLeft === 1 ? 'last file' : `${reviewLeft} files left`}
            </Text>
          )}
          <Heading level={2} wordBreak="break-all">
            {doc.filename}
          </Heading>
          {(waiting || doc.needsReview) && (
            <HStack gap={2}>
              {waiting && <Token label="Not sorted yet" color="blue" size="sm" />}
              {doc.needsReview && <Token label="Needs review" color="yellow" size="sm" />}
            </HStack>
          )}
        </VStack>
        <Button label="Close" icon={<Icon icon="close" />} isIconOnly variant="ghost" onClick={onClose} />
      </HStack>

      {doc.needsReview && !waiting && (
        <VStack gap={3} className="rounded-lg bg-warning-muted/50 p-4" role="group" aria-label="Review this file">
          <VStack gap={0.5}>
            <Text weight="semibold" size="lg" display="block">
              Does it belong in {folder}?
            </Text>
            <Text color="secondary" display="block">
              {reason(doc, folder)} If that is right, keep it. If not, pick the right folder below.
            </Text>
          </VStack>
          <HStack>
            <Button label={`Yes, keep it in ${folder}`} variant="primary" onClick={() => onConfirm(doc)} />
          </HStack>
        </VStack>
      )}

      <VStack gap={2}>
        <Selector
          label={waiting ? 'File it in' : doc.needsReview ? 'Or move it to' : 'Folder'}
          description={waiting ? 'Pick a folder to file this one by hand.' : 'Changing it moves the file right away.'}
          value={waiting ? undefined : doc.folderSlug}
          placeholder="Choose a folder"
          options={folders.map((item) => ({ value: item.slug, label: item.name, description: item.criteria }))}
          onChange={(slug) => {
            if (slug && slug !== doc.folderSlug) onMove(doc, slug);
          }}
          width="100%"
        />
        {!doc.needsReview && (
          <Text color="secondary" display="block">
            {reason(doc, folder)}
          </Text>
        )}
      </VStack>

      {offer && (
        <VStack gap={3} className="rounded-lg bg-accent-muted/40 p-4" role="group" aria-label="Make a rule">
          {offer.state === 'saved' ? (
            <Text display="block">
              <Text weight="semibold">Rule saved.</Text> New files from {offer.vendor} go to {folderName(offer.folderSlug)} without asking.
              You can change it under Rules.
            </Text>
          ) : (
            <>
              <VStack gap={0.5}>
                <Text weight="semibold" display="block">
                  Always file {offer.vendor} in {folderName(offer.folderSlug)}?
                </Text>
                <Text color="secondary" display="block">
                  Vault will do it for every client from now on, before the AI looks.
                </Text>
              </VStack>
              <HStack gap={2} wrap="wrap">
                <Button label="Make it a rule" variant="primary" isLoading={offer.state === 'saving'} onClick={props.onMakeRule} />
                <Button label="Not now" variant="ghost" onClick={props.onDismissOffer} />
              </HStack>
            </>
          )}
        </VStack>
      )}

      {onNext && (
        <HStack>
          <Button label="Next file to review" variant={offer ? 'secondary' : 'primary'} onClick={onNext} />
        </HStack>
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg bg-muted/60 p-4">
        <Fact term="Vendor">{doc.vendor ?? 'Not found'}</Fact>
        <Fact term="Amount">
          <Text hasTabularNumbers className={doc.folderSlug === 'income' && money ? 'text-success' : ''}>
            {money ?? 'Not found'}
          </Text>
        </Fact>
        <Fact term="Date">{date ?? 'Not found'}</Fact>
        <Fact term="Confidence">{waiting ? 'Not sorted yet' : `${sureness(doc.confidence)}, ${percent(doc.confidence)}`}</Fact>
      </dl>

      {guesses.length > 0 && (
        <VStack gap={1}>
          <Text weight="semibold" display="block">
            What the AI weighed
          </Text>
          <VStack as="ul" gap={1}>
            {guesses.map(([slug, value]) => (
              <HStack as="li" key={slug} gap={3} vAlign="center">
                <Text type="supporting" className="w-32 shrink-0">
                  {folderName(slug)}
                </Text>
                <meter min={0} max={1} value={value} className="h-2 min-w-0 flex-1" aria-label={`${folderName(slug)} ${percent(value)}`} />
                <Text type="supporting" hasTabularNumbers className="w-10 shrink-0 text-right">
                  {percent(value)}
                </Text>
              </HStack>
            ))}
          </VStack>
        </VStack>
      )}

      <Preview doc={doc} />

      <HStack gap={2} wrap="wrap">
        <Button label="Open original" icon={<Icon icon="externalLink" />} href={fileUrl(doc.id)} target="_blank" rel="noreferrer" />
        {!waiting && <Button label="Send back to inbox" variant="ghost" onClick={() => onMove(doc, INBOX)} />}
        <Button label="Delete" variant="destructive" onClick={() => onDelete(doc)} />
      </HStack>
    </VStack>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <VStack gap={0}>
      <dt className="text-sm text-secondary">{term}</dt>
      <dd className="m-0 font-medium text-primary">{children}</dd>
    </VStack>
  );
}

function Preview({ doc }: { doc: DocumentRow }) {
  const frame = 'w-full rounded-lg border border-border bg-muted';
  if (doc.mime.startsWith('image/')) {
    return <img src={fileUrl(doc.id)} alt={`Preview of ${doc.filename}`} className={`${frame} max-h-112 object-contain`} />;
  }
  if (doc.mime === 'application/pdf') {
    return <iframe title={`Preview of ${doc.filename}`} src={fileUrl(doc.id)} className={`${frame} h-112`} />;
  }
  if (doc.mime.startsWith('text/')) {
    return (
      <Text as="p" display="block" className={`${frame} max-h-80 overflow-auto whitespace-pre-wrap p-4`}>
        {doc.excerpt || 'This file is empty.'}
      </Text>
    );
  }
  return (
    <Text as="p" color="secondary" display="block" className={`${frame} p-4`}>
      There is no preview for this kind of file. It is stored, searchable by name, and opens with “Open original”.
    </Text>
  );
}
