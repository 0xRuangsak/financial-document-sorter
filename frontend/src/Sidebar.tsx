import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Layout';
import type { ReactNode } from 'react';
import { INBOX, type Client, type Folder, type Rule } from './api';
import { plural } from './labels';
import { formatRoute, parseRoute, sameView, type View } from './route';

interface Props {
  clients: Client[];
  client: Client;
  folders: Folder[];
  /** Rules shown as saved searches for this client. */
  saved: Rule[];
  /** Null while a search is showing: no folder is "here". */
  view: View | null;
  counts: Record<string, number>;
  reviewCount: number;
  /** Files the preparer moved or checked by hand. */
  changedCount: number;
  /** Checklist items nothing has arrived for yet. */
  missingCount: number;
  /** Folder slug whose count just went up, for a brief bump. */
  bumped: string | null;
  onClient: (code: string) => void;
  onView: (view: View) => void;
}

/** One line under a client's name that says where its work stands. */
export function clientStatus(client: Pick<Client, 'inboxCount' | 'reviewCount' | 'filedCount'>): string {
  const parts: string[] = [];
  if (client.inboxCount > 0) parts.push(`${plural(client.inboxCount, 'file')} to sort`);
  if (client.reviewCount > 0) parts.push(`${client.inboxCount > 0 ? client.reviewCount : plural(client.reviewCount, 'file')} to check`);
  if (parts.length) return parts.join(', ');
  if (client.filedCount > 0) return `${plural(client.filedCount, 'file')} filed`;
  return 'No files yet';
}

export function Sidebar(props: Props) {
  const { clients, client, folders, saved, view, counts, reviewCount, changedCount, bumped, onClient, onView } = props;
  const filed = Object.entries(counts).reduce((sum, [slug, n]) => (slug === INBOX ? sum : sum + n), 0);
  const inbox = counts[INBOX] ?? 0;

  return (
    <VStack as="nav" aria-label="Clients and folders" gap={6} className="hidden lg:flex">
      <VStack gap={1}>
        <Text type="supporting" color="secondary" weight="medium" display="block" className="px-3">
          Clients
        </Text>
        <VStack as="ul" gap={0.5}>
          {clients.map((listed) => {
            const active = listed.id === client.id;
            // The client on screen counts live, so a sort shows here as it happens.
            const live = active && Object.keys(counts).length > 0;
            const item = live ? { ...listed, inboxCount: inbox, reviewCount, filedCount: filed } : listed;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onClient(item.code)}
                  className={`w-full rounded-lg px-3 py-2 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent ${
                    active ? 'bg-accent-muted/45' : 'hover:bg-muted'
                  }`}
                >
                  <Text weight="semibold" display="block">
                    {item.name}
                  </Text>
                  <Text
                    type="supporting"
                    display="block"
                    color={item.inboxCount > 0 ? 'accent' : 'secondary'}
                    weight={item.inboxCount > 0 ? 'medium' : undefined}
                  >
                    {item.inboxCount === 0 && item.reviewCount > 0 ? (
                      <Text type="supporting" weight="semibold" className="rounded-full bg-warning-muted px-1.5 text-on-warning-muted">
                        {clientStatus(item)}
                      </Text>
                    ) : (
                      clientStatus(item)
                    )}
                  </Text>
                </button>
              </li>
            );
          })}
        </VStack>
      </VStack>

      <VStack gap={1}>
        <Text type="supporting" color="secondary" weight="medium" display="block" className="px-3">
          {client.name}
        </Text>
        <VStack as="ul" gap={0.5}>
          <NavItem
            label="Inbox"
            count={inbox}
            emphasis={inbox > 0 ? 'accent' : undefined}
            active={sameView(view, { kind: 'inbox' })}
            onClick={() => onView({ kind: 'inbox' })}
          />
          <NavItem
            label="All folders"
            count={filed}
            active={sameView(view, { kind: 'all' })}
            onClick={() => onView({ kind: 'all' })}
          />
          <NavItem
            label="To check"
            count={reviewCount}
            emphasis={reviewCount > 0 ? 'warning' : undefined}
            active={sameView(view, { kind: 'review' })}
            onClick={() => onView({ kind: 'review' })}
          />
          <NavItem
            label="Checklist"
            count={props.missingCount}
            emphasis={props.missingCount > 0 ? 'warning' : undefined}
            active={sameView(view, { kind: 'checklist' })}
            onClick={() => onView({ kind: 'checklist' })}
          />
          <NavItem
            label="History"
            count={changedCount}
            active={sameView(view, { kind: 'changed' })}
            onClick={() => onView({ kind: 'changed' })}
          />
        </VStack>
      </VStack>

      <VStack gap={1}>
        <Text type="supporting" color="secondary" weight="medium" display="block" className="px-3">
          Folders
        </Text>
        <VStack as="ul" gap={0.5}>
          {folders.map((folder) => (
            <NavItem
              key={folder.slug}
              label={folder.name}
              count={counts[folder.slug] ?? 0}
              bump={bumped === folder.slug}
              active={sameView(view, { kind: 'folder', slug: folder.slug })}
              onClick={() => onView({ kind: 'folder', slug: folder.slug })}
            />
          ))}
        </VStack>
      </VStack>

      {saved.length > 0 && (
        <VStack gap={1}>
          <Text type="supporting" color="secondary" weight="medium" display="block" className="px-3">
            Files by rule
          </Text>
          <VStack as="ul" gap={0.5}>
            {saved.map((rule) => (
              <NavItem
                key={rule.id}
                label={rule.name}
                active={sameView(view, { kind: 'saved', ruleId: rule.id })}
                onClick={() => onView({ kind: 'saved', ruleId: rule.id })}
              />
            ))}
          </VStack>
        </VStack>
      )}
    </VStack>
  );
}

function NavItem({
  label,
  count,
  active,
  emphasis,
  bump,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  emphasis?: 'accent' | 'warning';
  bump?: boolean;
  onClick: () => void;
}) {
  const countTone =
    emphasis === 'accent'
      ? 'bg-accent-bg text-on-accent'
      : emphasis === 'warning'
        ? 'bg-warning-muted text-on-warning-muted'
        : !count
          ? 'text-disabled'
          : 'text-secondary';
  return (
    <li>
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={onClick}
        className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent ${
          active ? 'bg-accent-muted/45 font-semibold' : 'hover:bg-muted'
        }`}
      >
        <Text weight={active ? 'semibold' : undefined}>{label}</Text>
        {count != null && (
        <Text
          type="supporting"
          hasTabularNumbers
          weight={emphasis ? 'semibold' : undefined}
          className={`min-w-6 rounded-full px-1.5 text-center ${countTone} ${bump ? 'motion-safe:animate-count-bump' : ''}`}
        >
          {count}
        </Text>
        )}
      </button>
    </li>
  );
}

/** Below the large breakpoint the sidebar becomes two pickers. */
export function CompactNav(props: Props) {
  const { clients, client, folders, saved, view, counts, reviewCount, changedCount, onClient, onView } = props;
  const inbox = counts[INBOX] ?? 0;
  const current = view ? formatRoute({ tab: 'documents', client: client.code, view }) : '';
  const viewOptions = [
    { value: formatRoute({ tab: 'documents', client: client.code, view: { kind: 'inbox' } }), label: `Inbox (${inbox})` },
    { value: formatRoute({ tab: 'documents', client: client.code, view: { kind: 'all' } }), label: 'All folders' },
    {
      value: formatRoute({ tab: 'documents', client: client.code, view: { kind: 'review' } }),
      label: `To check (${reviewCount})`,
    },
    {
      value: formatRoute({ tab: 'documents', client: client.code, view: { kind: 'checklist' } }),
      label: `Checklist (${props.missingCount} missing)`,
    },
    {
      value: formatRoute({ tab: 'documents', client: client.code, view: { kind: 'changed' } }),
      label: `History (${changedCount})`,
    },
    { type: 'divider' as const },
    ...folders.map((folder) => ({
      value: formatRoute({ tab: 'documents', client: client.code, view: { kind: 'folder', slug: folder.slug } }),
      label: `${folder.name} (${counts[folder.slug] ?? 0})`,
    })),
    ...(saved.length ? [{ type: 'divider' as const }] : []),
    ...saved.map((rule) => ({
      value: formatRoute({ tab: 'documents', client: client.code, view: { kind: 'saved', ruleId: rule.id } }),
      label: `Files by rule: ${rule.name}`,
    })),
  ];
  return (
    <Wrap>
      <Selector
        label="Client"
        value={client.code}
        options={clients.map((item) => ({ value: item.code, label: item.name, description: clientStatus(item) }))}
        onChange={(code) => code && onClient(code)}
        width="100%"
      />
      <Selector
        label="Show"
        value={viewOptions.some((o) => 'value' in o && o.value === current) ? current : undefined}
        placeholder="Search results"
        options={viewOptions}
        onChange={(value) => {
          const next = value ? parseRoute(value).view : null;
          if (next) onView(next);
        }}
        width="100%"
      />
    </Wrap>
  );
}

function Wrap({ children }: { children: ReactNode }) {
  return <nav aria-label="Clients and folders" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:hidden">{children}</nav>;
}
