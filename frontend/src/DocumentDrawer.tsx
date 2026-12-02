import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Drawer } from '@astryxdesign/core/Drawer';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { Kbd } from '@astryxdesign/core/Kbd';
import { Switch } from '@astryxdesign/core/Switch';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { useEffect, useState, type ReactNode } from 'react';
import { INBOX, fileUrl, formatMoney, textUrl, type Country, type DocumentRow, type Folder } from './api';
import { Confidence } from './Confidence';
import { formatDate, howChosen, isWaiting, percent, reason, sortedBy } from './labels';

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
  /** Move a hand-moved file back to where Clerkbox had filed it. */
  onPutBack: (doc: DocumentRow) => void;
  clientName: string;
  country: Country;
  /** Keep a name for the file in the vault; null goes back to the original. */
  onRename: (doc: DocumentRow, name: string | null) => void;
  /** Offer the file to the client under "Ready for you", or stop. */
  onReady: (doc: DocumentRow, ready: boolean) => void;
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
  const date = formatDate(doc.docDate, props.country);
  const flagged = doc.needsReview && !waiting;

  // Triage from the keyboard while a file is flagged: E or Enter keeps it,
  // 1-8 moves it to that folder, S skips it, N goes to the next one.
  useEffect(() => {
    if (!flagged) return;
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="listbox"], [role="menu"]')) return;
      // Enter on a focused button or link presses that control instead.
      if (event.key === 'Enter' && target?.closest('button, a')) return;
      const key = event.key.toLowerCase();
      if (key === 'e' || key === 'enter') {
        event.preventDefault();
        onConfirm(doc);
      } else if (key === 's' && props.onSkip) {
        event.preventDefault();
        props.onSkip();
      } else if (key === 'n' && onNext) {
        event.preventDefault();
        onNext();
      } else if (/^[1-8]$/.test(key)) {
        const target = folders[Number(key) - 1];
        if (!target) return;
        event.preventDefault();
        if (target.slug === doc.folderSlug) onConfirm(doc);
        else onMove(doc, target.slug);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flagged, doc, folders, onConfirm, onMove, onNext, props]);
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
          <Text type="supporting" color="secondary" display="block" className="hidden md:block">
            Keyboard: <Kbd keys="E" /> keep · <Kbd keys="1" />–<Kbd keys="8" /> move to a folder (in list order)
            {props.onSkip ? (
              <>
                {' '}
                · <Kbd keys="S" /> skip
              </>
            ) : null}
          </Text>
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
              Clerkbox had filed it in {folderName(doc.previous.folderSlug)}, {howChosen(doc.previous.classifier)}.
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
                  Clerkbox will file new {offer.vendor} documents there by itself{aiOn ? ', before the AI looks' : ''}. Pick “every client” only if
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

      <VStack gap={2} as="section" aria-labelledby="record-heading">
        <Text weight="semibold" display="block" id="record-heading">
          Record
        </Text>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg bg-muted/60 p-4">
          <Fact term="Type">{doc.record.docType ?? 'Not sure yet'}</Fact>
          <Fact term="Period">{doc.record.period ?? 'Not found'}</Fact>
          <Fact term="Payer or issuer">{doc.record.payer ?? doc.vendor ?? 'Not found'}</Fact>
          <Fact term="Amount">
            <Text hasTabularNumbers>{money ?? 'Not found'}</Text>
          </Fact>
          <Fact term="Date">{date ?? 'Not found'}</Fact>
          <Fact term="Account">{doc.record.accountLast4 ? `ending ${doc.record.accountLast4}` : 'None shown'}</Fact>
          <Fact term="Confidence">
            <Confidence doc={doc} />
          </Fact>
          <Fact term="Filed by">
            {sortedBy(doc)}
            {doc.ruleName ? `: ${doc.ruleName}` : ''}
          </Fact>
        </dl>
      </VStack>

      <NameBlock doc={doc} onRename={props.onRename} />

      {!waiting && (
        <VStack gap={1} className="rounded-lg border border-border px-4 py-3">
          <Switch
            label={`Ready for ${props.clientName}`}
            value={doc.readyForClient}
            onChange={(checked) => props.onReady(doc, checked)}
          />
          <Text type="supporting" color="secondary" display="block">
            {doc.readyForClient
              ? 'Your client can download it under “Ready for you” on their share link.'
              : 'Turn on to let your client download it from their share link.'}
          </Text>
        </VStack>
      )}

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

/** For a file the browser cannot show (a spreadsheet): the words Clerkbox read from it. */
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
          What Clerkbox read from this file (the browser cannot show it):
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
        : 'The browser cannot show this kind of file and Clerkbox found no words in it. Open the original to look before you decide.'}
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

/** The client's own file name, the one Clerkbox suggests, and the one kept. */
function NameBlock({ doc, onRename }: { doc: DocumentRow; onRename: (doc: DocumentRow, name: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const kept = doc.displayName;
  const suggested = doc.record.suggestedName;
  const [draft, setDraft] = useState(kept ?? suggested);
  useEffect(() => {
    setEditing(false);
    setDraft(doc.displayName ?? doc.record.suggestedName);
  }, [doc.id, doc.displayName, doc.record.suggestedName]);
  const canSuggest = !kept && suggested !== doc.filename;

  return (
    <VStack gap={2} as="section" aria-label="File name">
      <dl className="grid grid-cols-1 gap-y-2 rounded-lg border border-border px-4 py-3 sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-x-4">
        <dt className="text-sm text-secondary">Client's name</dt>
        <dd className="m-0 font-mono text-sm break-all">{doc.filename}</dd>
        <dt className="text-sm text-secondary">{kept ? 'Name in the vault' : 'Suggested name'}</dt>
        <dd className="m-0 font-mono text-sm break-all">{kept ?? suggested}</dd>
      </dl>
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const name = draft.trim();
            onRename(doc, name || null);
            setEditing(false);
          }}
        >
          <HStack gap={2} wrap="wrap" vAlign="end">
            <TextInput label="Name in the vault" value={draft} onChange={setDraft} containerClassName="min-w-0 flex-1" width="100%" />
            <Button label="Save name" type="submit" variant="primary" size="sm" />
            <Button label="Cancel" variant="ghost" size="sm" onClick={() => setEditing(false)} />
          </HStack>
        </form>
      ) : (
        <HStack gap={2} wrap="wrap">
          {canSuggest && <Button label="Use suggested name" size="sm" onClick={() => onRename(doc, suggested)} />}
          <Button label="Edit name" size="sm" variant="ghost" onClick={() => setEditing(true)} />
          {kept && <Button label="Go back to the client's name" size="sm" variant="ghost" onClick={() => onRename(doc, null)} />}
        </HStack>
      )}
    </VStack>
  );
}
