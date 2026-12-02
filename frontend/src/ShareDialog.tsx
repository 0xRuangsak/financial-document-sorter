import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Dialog } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useEffect, useState } from 'react';
import { createShare, listShares, revokeShare, shareLink, type Client, type Share } from './api';
import { timeAgo } from './labels';

/**
 * Share a client's vault: one link the client opens without an account to
 * upload, see what is missing and download what is ready. Links can be
 * turned off. A link is shown in full only right after it is made.
 */
export function ShareDialog({
  client,
  isOpen,
  onClose,
  readyCount,
}: {
  client: Client;
  isOpen: boolean;
  onClose: () => void;
  readyCount: number;
}) {
  const [shares, setShares] = useState<Share[] | null>(null);
  const [fresh, setFresh] = useState<Share | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 7, 30 or 90 days, or 0 for "until turned off". */
  const [days, setDays] = useState('30');

  useEffect(() => {
    if (!isOpen) return;
    setFresh(null);
    setCopied(false);
    setError(null);
    listShares(client.id)
      .then((result) => setShares(result.shares))
      .catch(() => setShares([]));
  }, [isOpen, client.id]);

  async function make() {
    setBusy(true);
    setError(null);
    try {
      const share = await createShare(client.id, Number(days));
      setFresh(share);
      setCopied(false);
      setShares((current) => [share, ...(current ?? [])]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The link was not made.');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(share: Share) {
    try {
      const done = await revokeShare(share.id);
      setShares((current) => (current ?? []).map((item) => (item.id === done.id ? done : item)));
      if (fresh?.id === share.id) setFresh(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The link is still on. Try again.');
    }
  }

  const link = fresh ? shareLink(fresh) : '';
  const active = (shares ?? []).filter((share) => share.active);

  return (
    <Dialog isOpen={isOpen} onOpenChange={(open) => !open && onClose()} width={560} padding={6} purpose="form">
      <VStack gap={5}>
        <HStack gap={3} vAlign="start" className="justify-between">
          <VStack gap={1}>
            <Heading level={2}>Share {client.name}'s vault</Heading>
            <Text color="secondary" display="block">
              One link, no account. Your client can send files, see what's still missing, and download{' '}
              {readyCount === 0 ? 'files you mark ready' : `the ${readyCount === 1 ? 'file' : `${readyCount} files`} you marked ready`}. They never
              see your folders or other clients.
            </Text>
          </VStack>
          <Button label="Close" icon={<Icon icon="close" />} isIconOnly variant="ghost" onClick={onClose} />
        </HStack>

        {fresh ? (
          <VStack gap={2} className="rounded-lg bg-accent-muted/40 p-4">
            <TextInput label="Link for your client" value={link} onChange={() => undefined} isReadOnly width="100%" />
            <HStack gap={2} wrap="wrap">
              <Button
                label={copied ? 'Copied' : 'Copy link'}
                icon={<Icon icon="copy" />}
                variant="primary"
                onClick={() => {
                  void navigator.clipboard?.writeText(link).then(() => setCopied(true), () => setCopied(false));
                }}
              />
              <Button label="Open as your client" icon={<Icon icon="externalLink" />} href={link} target="_blank" rel="noreferrer" />
            </HStack>
            <Text type="supporting" color="secondary" display="block">
              Copy it now: for safety Clerkbox keeps only a fingerprint of the link and cannot show it again. Send it the way you
              normally reach this client.
            </Text>
          </VStack>
        ) : (
          <VStack gap={3}>
            <VStack gap={1.5}>
              <Text weight="medium" display="block">
                Link works for
              </Text>
              <SegmentedControl label="Link works for" value={days} onChange={setDays}>
                <SegmentedControlItem value="7" label="7 days" />
                <SegmentedControlItem value="30" label="30 days" />
                <SegmentedControlItem value="90" label="90 days" />
                <SegmentedControlItem value="0" label="Until turned off" />
              </SegmentedControl>
            </VStack>
            <HStack>
              <Button label={active.length ? 'Make a new link' : 'Make a link'} variant="primary" isLoading={busy} onClick={() => void make()} />
            </HStack>
          </VStack>
        )}

        {error && <Banner status="error" title={error} collapsible={false} />}

        {shares && shares.length > 0 && (
          <VStack gap={2}>
            <Text weight="semibold" display="block">
              Links for this client
            </Text>
            <VStack as="ul" gap={0} className="divide-y divide-border rounded-lg border border-border">
              {shares.map((share) => (
                <HStack as="li" key={share.id} gap={3} wrap="wrap" vAlign="center" className="justify-between px-3 py-2">
                  <Text type="supporting" color={share.active ? undefined : 'secondary'}>
                    Made {timeAgo(share.createdAt)}
                    {share.lastOpenedAt ? ` · opened ${timeAgo(share.lastOpenedAt)}` : ' · not opened yet'}
                    {share.revokedAt ? ' · turned off' : share.expired ? ' · expired' : ` · ${lifetime(share.expiresAt)}`}
                  </Text>
                  {share.active && <Button label="Turn off" size="sm" variant="ghost" onClick={() => void revoke(share)} />}
                </HStack>
              ))}
            </VStack>
          </VStack>
        )}

        <Text type="supporting" color="secondary" display="block">
          Anyone who has the link can use it until it expires or you turn it off, so send it only to your client. Your client never
          needs a password; you sign in to Clerkbox, they don't.
        </Text>
      </VStack>
    </Dialog>
  );
}

/** "works until Jan 3, 2027" or "works until turned off". */
function lifetime(expiresAt: string | null): string {
  if (!expiresAt) return 'works until turned off';
  const date = new Date(expiresAt);
  return `works until ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}
