import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { useCallback, useEffect, useRef, useState } from 'react';
import { downloadSharedFile, getSharedVault, uploadToShare, type SharedVault } from './api';
import { ChecklistList, checklistSummary } from './Checklist';
import { plural } from './labels';

function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * What a client sees when the firm shares their vault: one page, no account.
 * Upload, what is still missing, and files the firm marked ready.
 */
export function SharePage({ token }: { token: string }) {
  const [vault, setVault] = useState<SharedVault | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<{ status: 'success' | 'error' | 'warning'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setVault(await getSharedVault(token));
      setGone(false);
    } catch {
      setGone(true);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    document.title = vault ? `${vault.clientName} · shared by ${vault.firmName}` : 'Shared vault · Clerkbox';
  }, [vault]);

  async function send(files: File[]) {
    if (!files.length || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await uploadToShare(token, files);
      const parts: string[] = [];
      if (result.added) parts.push(`Sent ${plural(result.added, 'file')}. Your preparer will see ${result.added === 1 ? 'it' : 'them'} next.`);
      if (result.alreadySent) parts.push(`${plural(result.alreadySent, 'file')} had already been sent.`);
      for (const bad of result.rejected) parts.push(`${bad.filename} was not sent: ${bad.reason}.`);
      setMessage({
        status: result.added ? (result.rejected.length ? 'warning' : 'success') : 'error',
        text: parts.join(' ') || 'Nothing was sent.',
      });
      await load();
    } catch (err) {
      setMessage({ status: 'error', text: err instanceof Error ? err.message : 'The files were not sent. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  if (gone) {
    return (
      <VStack as="main" gap={4} hAlign="center" className="mx-auto max-w-xl px-4 py-20 text-center">
        <img src="/mark.svg" alt="" width={48} height={48} className="size-12" />
        <Heading level={1}>This link isn't open</Heading>
        <Text color="secondary" display="block">
          The link may have been typed wrong, it may have expired, or your preparer turned it off. Ask them for a new one.
        </Text>
      </VStack>
    );
  }
  if (!vault) {
    return (
      <VStack as="main" hAlign="center" className="py-20">
        <Text color="secondary">Opening your vault…</Text>
      </VStack>
    );
  }

  return (
    <VStack minHeight="100dvh" className="bg-body">
      <header className="border-b border-border bg-surface">
        <HStack gap={3} vAlign="center" className="mx-auto max-w-3xl px-4 py-3">
          <img src="/mark.svg" alt="" width={32} height={32} className="size-8" />
          <VStack gap={0}>
            <Text weight="semibold" display="block">
              {vault.firmName}
            </Text>
            <Text type="supporting" color="secondary" display="block">
              Shared with you through Clerkbox
            </Text>
          </VStack>
        </HStack>
      </header>
      <VStack as="main" gap={8} className="mx-auto w-full max-w-3xl px-4 pt-8 pb-16">
        <VStack gap={1}>
          <Heading level={1}>{vault.clientName}</Heading>
          <Text color="secondary" display="block">
            Tax year {vault.taxYear} · {checklistSummary(vault.counts)}
          </Text>
        </VStack>

        <VStack as="section" gap={3} aria-labelledby="send-heading">
          <Heading level={2} id="send-heading">
            Send documents
          </Heading>
          <VStack
            gap={3}
            hAlign="center"
            className={`rounded-xl border-2 border-dashed px-6 py-10 text-center ${dragging ? 'border-accent bg-accent-muted/30' : 'border-border bg-surface'}`}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes('Files')) {
                event.preventDefault();
                setDragging(true);
              }
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              void send([...event.dataTransfer.files]);
            }}
          >
            <Text weight="semibold" size="lg" display="block">
              Drop files here
            </Text>
            <Text color="secondary" display="block">
              PDFs, photos of paper documents, spreadsheets. Up to 25 at a time, 12 MB each. They go straight to {vault.firmName}.
            </Text>
            <Button label="Choose files" icon={<Icon icon="upload" />} variant="primary" isLoading={busy} onClick={() => fileRef.current?.click()} />
            <input
              ref={fileRef}
              type="file"
              multiple
              className="hidden"
              aria-hidden="true"
              tabIndex={-1}
              onChange={(event) => {
                if (event.target.files) void send([...event.target.files]);
                event.target.value = '';
              }}
            />
          </VStack>
          {message && <Banner status={message.status} title={message.text} collapsible={false} />}
          {vault.sentCount > 0 && (
            <Text type="supporting" color="secondary" display="block">
              You have sent {plural(vault.sentCount, 'file')} through this vault.
            </Text>
          )}
        </VStack>

        <VStack as="section" gap={3} aria-labelledby="list-heading">
          <VStack gap={0.5}>
            <Heading level={2} id="list-heading">
              What your preparer needs
            </Heading>
            <Text color="secondary" display="block">
              Missing items are still to send. Needs review means it arrived and your preparer is checking it.
            </Text>
          </VStack>
          <ChecklistList label="What your preparer needs" items={vault.checklist.map((item, i) => ({ ...item, key: String(i) }))} />
        </VStack>

        <VStack as="section" gap={3} aria-labelledby="ready-heading">
          <Heading level={2} id="ready-heading">
            Ready for you
          </Heading>
          {vault.ready.length === 0 ? (
            <Text color="secondary" display="block">
              Nothing yet. Files your preparer finishes for you will appear here.
            </Text>
          ) : (
            <VStack as="ul" gap={0} className="divide-y divide-border rounded-lg border border-border bg-surface">
              {vault.ready.map((file) => (
                <HStack as="li" key={file.id} gap={3} wrap="wrap" vAlign="center" className="justify-between px-4 py-3">
                  <VStack gap={0} className="min-w-0">
                    <Text weight="medium" wordBreak="break-word">
                      {file.name}
                    </Text>
                    <Text type="supporting" color="secondary">
                      {sizeLabel(file.byteSize)}
                    </Text>
                  </VStack>
                  <Button
                    label="Download"
                    size="sm"
                    onClick={() =>
                      void downloadSharedFile(token, file.id, file.name).catch(() => {
                        setMessage({ status: 'error', text: `${file.name} did not download. If this keeps happening, ask your preparer for a new link.` });
                        void load();
                      })
                    }
                  />
                </HStack>
              ))}
            </VStack>
          )}
        </VStack>

        <Text type="supporting" color="secondary" display="block">
          This link was sent to you by {vault.firmName}. Don't forward the link itself; forward a downloaded file instead. Your
          preparer can turn the link off at any time.
        </Text>
      </VStack>
    </VStack>
  );
}
