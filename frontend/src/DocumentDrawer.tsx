import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Drawer } from '@astryxdesign/core/Drawer';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { useEffect, useState, type ReactNode } from 'react';
import { INBOX, fileUrl, formatMoney, textUrl, type DocumentRow, type Folder } from './api';
import { formatDate, howChosen, isWaiting, percent, reason, sureness } from './labels';

/** "Always file this vendor here?" offered after a hand move. */
export interface RuleOffer {
  docId: string;
  vendor: string;
  folderSlug: string;
  state: 'offer' | 'saving' | 'saved';
  /** Whether the saved rule covers every client or only this one. */
  scope?: 'firm' | 'client';
}

interface Props {
  doc: DocumentRow | null;
  folders: Folder[];
  folderName: (slug: string) => string;
  /** Files still flagged, when the drawer is walking through To check. */
  reviewLeft: number | null;
  offer: RuleOffer | null;
  onClose: () => void;
  onMove: (doc: DocumentRow, slug: string) => void;
  onConfirm: (doc: DocumentRow) => void;
  onDelete: (doc: DocumentRow) => void;
  onMakeRule: (scope: 'firm' | 'client') => void;
  /** Take back the rule just made from this offer. */
  onUndoRule: () => void;
  onDismissOffer: () => void;
  /** Move a hand-moved file back to where Faem had filed it. */
  onPutBack: (doc: DocumentRow) => void;
  clientName: string;
  aiOn: boolean | null;
  /** Go to the next flagged file; set while a walkthrough has more to show. */
  onNext: (() => void) | null;
  /** Leave this flagged file for later; set during a pass through To check. */
  onSkip: (() => void) | null;
  /** What the last keep or move did, said here so no toast covers the panel. */
  notice: { body: string } | null;
  onUndoNotice: (() => void) | null;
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
  const { doc, folders, folderName, onMove, onDelete, onClose, onConfirm, reviewLeft, onNext, aiOn, notice } = props;
  const offer = props.offer?.docId === doc.id ? props.offer : null;
  const waiting = isWaiting(doc);
  const folder = waiting ? 'the inbox' : folderName(doc.folderSlug);
  /** Receipts or Expenses is the firm's habit, so both answers get equal weight. */
  const receipt = doc.needsReview && doc.folderSlug === 'receipts';
  const money = formatMoney(doc.amountCents, doc.currency);
  const date = formatDate(doc.docDate);
  const guesses = Object.entries(doc.probabilities ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  return (
    <VStack gap={5} className="pb-24 md:pb-0">
      {notice && (
        <HStack gap={3} wrap="wrap" vAlign="center" className="justify-between rounded-lg bg-success-muted/40 px-3 py-2" role="status">
          <Text type="supporting" className="min-w-0 flex-1">
            {notice.body}
          </Text>
          {props.onUndoNotice && <Button label="Undo" size="sm" variant="ghost" onClick={props.onUndoNotice} />}
        </HStack>
      )}
      <HStack gap={3} vAlign="start" className="justify-between">
        <VStack gap={2} className="min-w-0">
          {reviewLeft != null && reviewLeft > 0 && (
            <Text type="supporting" color="secondary" display="block">
              Checking: {reviewLeft === 1 ? 'last file' : `${reviewLeft} files left`}
            </Text>
          )}
          <Heading level={2} wordBreak="break-all">
            {doc.filename}
          </Heading>
          {(waiting || doc.needsReview) && (
            <HStack gap={2}>
              {waiting && <Token label="Not sorted yet" color="blue" size="sm" />}
              {doc.needsReview && <Token label="To check" color="yellow" size="sm" />}
            </HStack>
          )}
        </VStack>
        <Button label="Close" icon={<Icon icon="close" />} isIconOnly variant="ghost" onClick={onClose} />
      </HStack>

      {doc.needsReview && !waiting && (
        <VStack gap={3} className="rounded-lg bg-warning-muted/50 p-4" role="group" aria-label="Review this file">
          <VStack gap={0.5}>
            <Text weight="semibold" size="lg" display="block">
              {receipt ? 'Receipts or Expenses?' : `Does it belong in ${folder}?`}
            </Text>
            <Text color="secondary" display="block">
              {receipt
                ? `${reason(doc, folder)} Pick the one your firm uses.`
                : `${reason(doc, folder)} If that is right, keep it. If not, pick the right folder below.`}
            </Text>
          </VStack>
          <HStack gap={2} wrap="wrap">
            {receipt ? (
              <>
                <Button label="Keep in Receipts" onClick={() => onConfirm(doc)} />
                <Button label="Move to Expenses" onClick={() => onMove(doc, 'expenses')} />
              </>
            ) : (
              <Button label={`Yes, keep it in ${folder}`} variant="primary" onClick={() => onConfirm(doc)} />
            )}
            {props.onSkip && <Button label="Skip for now" variant="ghost" onClick={props.onSkip} />}
          </HStack>
        </VStack>
      )}

      <VStack gap={2}>
        <Selector
          label={waiting ? 'File it in' : doc.needsReview ? 'Or move it to' : 'Folder'}
          description={waiting ? 'Pick a folder to file this one by hand.' : 'Changing it moves the file right away.'}
          value={waiting ? undefined : doc.folderSlug}
          placeholder="Choose a folder"
          options={folders.map((item) => ({ value: item.slug, label: item.name }))}
          onChange={(slug) => {
            if (slug && slug !== doc.folderSlug) onMove(doc, slug);
          }}
          placement="below"
          presentation="adaptive"
          width="100%"
        />
        {!doc.needsReview && (
          <Text color="secondary" display="block">
            {reason(doc, folder)}
          </Text>
        )}
        {doc.previous && doc.previous.folderSlug !== doc.folderSlug && (
          <HStack gap={3} wrap="wrap" vAlign="center" className="justify-between rounded-lg border border-border px-3 py-2">
            <Text type="supporting" color="secondary">
              Faem had filed it in {folderName(doc.previous.folderSlug)}, {howChosen(doc.previous.classifier)}.
            </Text>
            <Button label={`Put it back in ${folderName(doc.previous.folderSlug)}`} size="sm" variant="ghost" onClick={() => props.onPutBack(doc)} />
          </HStack>
        )}
      </VStack>

      {offer && (
        <VStack gap={3} className="rounded-lg bg-accent-muted/40 p-4" role="group" aria-label="Make a rule">
          {offer.state === 'saved' ? (
            <HStack gap={3} wrap="wrap" vAlign="center" className="justify-between">
              <Text display="block" className="min-w-0 flex-1">
                <Text weight="semibold">Rule saved.</Text> New {offer.vendor} documents
                {offer.scope === 'client' ? ` for ${props.clientName}` : ''} go to {folderName(offer.folderSlug)} by themselves.
              </Text>
              <Button label="Undo" size="sm" variant="ghost" onClick={props.onUndoRule} />
            </HStack>
          ) : (
            <>
              <VStack gap={0.5}>
                <Text weight="semibold" display="block">
                  Always file {offer.vendor} in {folderName(offer.folderSlug)}?
                </Text>
                <Text color="secondary" display="block">
                  Faem will file new {offer.vendor} documents there by itself{aiOn ? ', before the AI looks' : ''}. Pick “every client” only if
                  your firm files {offer.vendor} this way for everyone. You can change it later under Rules.
                </Text>
              </VStack>
              <HStack gap={2} wrap="wrap">
                <Button label={`Yes, for ${props.clientName}`} variant="primary" isLoading={offer.state === 'saving'} onClick={() => props.onMakeRule('client')} />
                <Button label="Yes, for every client" isDisabled={offer.state === 'saving'} onClick={() => props.onMakeRule('firm')} />
                <Button label="No" variant="ghost" onClick={props.onDismissOffer} />
              </HStack>
            </>
          )}
        </VStack>
      )}

      {onNext && (
        <HStack>
          <Button label="Next file to check" variant={offer ? 'secondary' : 'primary'} onClick={onNext} />
        </HStack>
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg bg-muted/60 p-4">
        <Fact term="Vendor">{doc.vendor ?? 'Not found'}</Fact>
        <Fact term="Amount">
          <Text hasTabularNumbers>{money ?? 'Not found'}</Text>
        </Fact>
        <Fact term="Date">{date ?? 'Not found'}</Fact>
        <Fact term="Confidence">
          {waiting
            ? 'Not sorted yet'
            : doc.classifier === 'manual'
              ? 'Set by you'
              : `${sureness(doc.confidence)}, ${percent(doc.confidence)}${doc.needsReview && doc.confidence >= 0.72 ? ' (asked anyway, see above)' : ''}`}
        </Fact>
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
    return <TextPreview doc={doc} className={`${frame} max-h-80 overflow-auto whitespace-pre-wrap p-4`} />;
  }
  return <ReadText doc={doc} frame={frame} />;
}

/** For a file the browser cannot show (a spreadsheet): the words Faem read from it. */
function ReadText({ doc, frame }: { doc: DocumentRow; frame: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(textUrl(doc.id))
      .then((response) => (response.ok ? response.text() : ''))
      .then((body) => {
        if (!cancelled) setText(body.trim());
      })
      .catch(() => {
        if (!cancelled) setText('');
      });
    return () => {
      cancelled = true;
    };
  }, [doc.id]);
  if (text) {
    return (
      <VStack gap={1}>
        <Text type="supporting" color="secondary">
          What Faem read from this file (the browser cannot show it):
        </Text>
        <Text as="p" display="block" className={`${frame} max-h-80 overflow-auto whitespace-pre-wrap p-4 font-mono text-sm`}>
          {text}
        </Text>
      </VStack>
    );
  }
  return (
    <Text as="p" color="secondary" display="block" className={`${frame} p-4`}>
      {text == null
        ? 'Loading…'
        : 'The browser cannot show this kind of file and Faem found no words in it. Open the original to look before you decide.'}
    </Text>
  );
}

/** The whole text file, not the short excerpt the list shows. */
function TextPreview({ doc, className }: { doc: DocumentRow; className: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(fileUrl(doc.id))
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(String(response.status)))))
      .then((body) => {
        if (!cancelled) setText(body);
      })
      .catch(() => {
        if (!cancelled) setText(doc.excerpt);
      });
    return () => {
      cancelled = true;
    };
  }, [doc.id, doc.excerpt]);
  return (
    <Text as="p" display="block" className={className}>
      {text == null ? 'Loading the file…' : text.trim() || 'This file is empty.'}
    </Text>
  );
}
