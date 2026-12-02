import { useImperativeAlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useToast } from '@astryxdesign/core/Toast';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  INBOX,
  applyRules,
  createRule,
  deleteDocument,
  deleteRule,
  formatMoney,
  getClients,
  getDocuments,
  getHealth,
  getRules,
  getTaxonomy,
  SIGNED_OUT_EVENT,
  signOut,
  whoAmI,
  getChecklist,
  renameDocument,
  setReadyForClient,
  type ChecklistCounts,
  type ChecklistItem,
  moveDocument,
  restoreDecision,
  restoreDocument,
  searchFirm,
  restoreSamplePile,
  sortInbox,
  updateRule,
  uploadFiles,
  type Client,
  type DocumentList,
  type DocumentRow,
  type Folder,
  type Rule,
} from './api';
import { DocumentDrawer, type RuleOffer } from './DocumentDrawer';
import { DocumentTable } from './DocumentTable';
import { FolderGrid } from './FolderGrid';
import { Inbox, type SortRun } from './Inbox';
import { countryName, plural, sortedBy, taxYearLabel } from './labels';
import { Token } from '@astryxdesign/core/Token';
import { formatRoute, parseRoute, useRoute, type View } from './route';
import { RulesPage, type NewRule } from './RulesPage';
import { CompactNav, Sidebar } from './Sidebar';
import { SharePage } from './SharePage';
import { SignIn } from './SignIn';
import { ShareDialog } from './ShareDialog';
import { ChecklistList, checklistSummary } from './Checklist';

function message(err: unknown, fallback: string) {
  return err instanceof Error && err.message ? err.message : fallback;
}

function defaultView(client: Client): View {
  return client.inboxCount > 0 || client.filedCount === 0 ? { kind: 'inbox' } : { kind: 'all' };
}

const LAST_PAGE = 'clerkbox:last-page';

function rememberPage(hash: string) {
  try {
    window.localStorage.setItem(LAST_PAGE, hash);
  } catch {
    // Private windows can refuse storage; the next visit just picks a client.
  }
}

function lastPage(): string | null {
  try {
    return window.localStorage.getItem(LAST_PAGE);
  } catch {
    return null;
  }
}

/**
 * Where a visit without a link starts: the page used last on this device;
 * else a client with files waiting; else the client worked on most recently,
 * which also covers a new device.
 */
function landingRoute(clients: Client[]): { client: Client; view: View } {
  const last = lastPage();
  if (last) {
    const route = parseRoute(last);
    const known = clients.find((item) => item.code === route.client);
    if (known && route.tab === 'documents') return { client: known, view: route.view ?? defaultView(known) };
  }
  const recent = [...clients].sort((a, b) => (b.lastWorked ?? '').localeCompare(a.lastWorked ?? ''))[0];
  const pick = clients.find((item) => item.inboxCount > 0) ?? recent ?? clients[0];
  return { client: pick, view: defaultView(pick) };
}

export function App() {
  const [route] = useRoute();
  // A client's share link opens their page only: no firm data is loaded.
  if (route.tab === 'share') return <SharePage token={route.token ?? ''} />;
  return <AuthGate />;
}

/** The firm app only after sign-in; any 401 later brings the sign-in back. */
function AuthGate() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    whoAmI()
      .then((me) => setUser(me.email))
      .catch(() => setUser(null));
    const signedOut = () => setUser(null);
    window.addEventListener(SIGNED_OUT_EVENT, signedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, signedOut);
  }, []);
  if (user === undefined) {
    return (
      <VStack minHeight="100dvh" hAlign="center" vAlign="center" className="bg-body">
        <Text color="secondary">Opening Clerkbox…</Text>
      </VStack>
    );
  }
  if (user === null) return <SignIn onSignedIn={setUser} />;
  return (
    <FirmApp
      email={user}
      onSignOut={() => {
        void signOut()
          .catch(() => undefined)
          .finally(() => setUser(null));
      }}
    />
  );
}

function FirmApp({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [route, navigate] = useRoute();
  const [clients, setClients] = useState<Client[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [aiOn, setAiOn] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** The search box, kept when the preparer switches client. */
  const [query, setQuery] = useState('');
  const toast = useToast();
  const confirm = useImperativeAlertDialog();

  const load = useCallback(async () => {
    try {
      const [health, taxonomy, loadedClients, loadedRules] = await Promise.all([
        getHealth(),
        getTaxonomy(),
        getClients(),
        getRules(),
      ]);
      setAiOn(health.jevConfigured);
      setFolders(taxonomy.folders);
      setClients(loadedClients);
      setRules(loadedRules);
      setLoadError(null);
    } catch (err) {
      setLoadError(message(err, 'No answer from the API.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refreshClients = useCallback(async () => {
    try {
      setClients(await getClients());
    } catch {
      // The page keeps the last counts; the next action refreshes them.
    }
  }, []);

  const names = useMemo(() => new Map(folders.map((item) => [item.slug, item.name])), [folders]);
  const folderName = useCallback((slug: string) => (slug === INBOX ? 'Inbox' : names.get(slug) ?? slug), [names]);

  const client = clients.find((item) => item.code === route.client) ?? null;
  /** A file picked from another client's search results, opened on arrival. */
  const [arriving, setArriving] = useState<DocumentRow | null>(null);

  useEffect(() => {
    if (client && route.tab === 'documents' && route.view) rememberPage(formatRoute(route));
  }, [client, route]);

  // Land on a real client and view. A client with files waiting opens on its inbox.
  useEffect(() => {
    if (!clients.length) return;
    if (!client) {
      const landing = landingRoute(clients);
      navigate(
        { tab: route.tab, client: landing.client.code, view: route.tab === 'documents' ? landing.view : null },
        { replace: true },
      );
    } else if (route.tab === 'documents' && !route.view) {
      navigate({ ...route, view: defaultView(client) }, { replace: true });
    }
  }, [clients, client, route, navigate]);

  const goClient = (code: string) => {
    const next = clients.find((item) => item.code === code);
    if (!next) return;
    navigate({ tab: route.tab, client: code, view: route.tab === 'documents' ? defaultView(next) : null });
  };

  async function onCreateRule(input: NewRule) {
    try {
      await createRule(input);
      setRules(await getRules());
      toast({ body: `Saved “${input.name}”. It sorts every new file from now on.` });
      return true;
    } catch (err) {
      toast({ body: message(err, 'The rule was not saved.'), type: 'error' });
      return false;
    }
  }

  async function onUpdateRule(id: string, input: NewRule) {
    try {
      await updateRule(id, input);
      setRules(await getRules());
      toast({ body: `Saved “${input.name}”.` });
      return true;
    } catch (err) {
      toast({ body: message(err, 'The rule was not saved.'), type: 'error' });
      return false;
    }
  }

  function onDeleteRule(rule: Rule) {
    confirm.show({
      title: `Delete “${rule.name}”?`,
      description: 'Files it already sorted stay where they are. New files will no longer follow it.',
      actionLabel: 'Delete rule',
      onAction: async () => {
        try {
          await deleteRule(rule.id);
          setRules(await getRules());
          toast({ body: `Deleted “${rule.name}”.` });
        } catch (err) {
          toast({ body: message(err, 'The rule was not deleted.'), type: 'error' });
        } finally {
          confirm.hide();
        }
      },
    });
  }

  async function onRerun() {
    if (!client) return;
    try {
      const result = await applyRules(client.id);
      await refreshClients();
      const moved = result.updated === 0 ? `No file for ${client.name} needed to move.` : `Rules moved ${plural(result.updated, 'file')} for ${client.name}.`;
      const left = result.movedByHand;
      toast({
        body:
          left.length === 0
            ? moved
            : left.length === 1
              ? `${moved} ${left[0].filename} matches a rule for ${folderName(left[0].ruleFolder)}, but you moved it to ${folderName(left[0].folderSlug)} by hand, so it stays. Move it from its file panel if the rule is right.`
              : `${moved} ${plural(left.length, 'file')} you moved by hand ${left.length === 1 ? 'matches' : 'match'} a rule and stayed where you put them. History lists them.`,
        autoHideDuration: left.length === 0 ? 5000 : 15000,
      });
    } catch (err) {
      toast({ body: message(err, 'Rules did not run.'), type: 'error' });
    }
  }

  return (
    <VStack minHeight="100dvh" className="bg-body">
      <Header
        tab={route.tab}
        aiOn={aiOn}
        email={email}
        onSignOut={onSignOut}
        onTab={(tab) =>
          navigate({
            tab,
            client: route.client,
            view: tab === 'documents' && client ? defaultView(client) : null,
          })
        }
      />
      {confirm.element}
      <VStack as="main" gap={6} className="mx-auto w-full max-w-screen-2xl flex-1 px-4 pt-6 pb-28 md:px-8 lg:py-8">
        {loadError && (
          <Banner
            status="error"
            title="Clerkbox cannot reach its API"
            description={`${loadError} Check that the api container is running, then try again.`}
            endContent={<Button label="Try again" size="sm" onClick={() => void load()} />}
            collapsible={false}
          />
        )}
        {route.tab === 'rules' ? (
          <RulesPage
            rules={rules}
            folders={folders}
            clients={clients}
            client={client}
            folderName={folderName}
            onClient={goClient}
            onCreate={onCreateRule}
            onUpdate={onUpdateRule}
            aiOn={aiOn}
            onDelete={onDeleteRule}
            onRerun={onRerun}
          />
        ) : (
          client &&
          route.view && (
            <DocumentsPage
              key={client.id}
              client={client}
              clients={clients}
              folders={folders}
              rules={rules}
              view={route.view}
              aiOn={aiOn}
              folderName={folderName}
              onClient={goClient}
              arriving={arriving?.clientId === client.id ? arriving : null}
              onArrived={() => setArriving(null)}
              onOpenElsewhere={(doc) => {
                const owner = clients.find((item) => item.id === doc.clientId);
                if (!owner) return;
                setArriving(doc);
                navigate({ tab: 'documents', client: owner.code, view: defaultView(owner) });
              }}
              onView={(view) => navigate({ tab: 'documents', client: client.code, view })}
              refreshClients={refreshClients}
              query={query}
              setQuery={setQuery}
              onRulesChanged={async () => setRules(await getRules())}
              confirmAction={(options) =>
                confirm.show({
                  ...options,
                  onAction: async () => {
                    await options.onAction();
                    confirm.hide();
                  },
                })
              }
              confirmDelete={(doc, run, note) =>
                confirm.show({
                  title: `Delete ${client.name}'s copy of ${doc.filename}?`,
                  description: note ?? 'The file is removed from Clerkbox for good. The client still has their own copy.',
                  actionLabel: 'Delete file',
                  onAction: async () => {
                    await run();
                    confirm.hide();
                  },
                })
              }
            />
          )
        )}
      </VStack>
    </VStack>
  );
}

function Header({
  tab,
  aiOn,
  onTab,
  email,
  onSignOut,
}: {
  tab: 'documents' | 'rules' | 'share';
  email: string;
  onSignOut: () => void;
  aiOn: boolean | null;
  onTab: (tab: 'documents' | 'rules') => void;
}) {
  return (
    <header className="border-b border-border bg-surface">
      <HStack gap={6} vAlign="center" wrap="wrap" className="mx-auto max-w-screen-2xl px-4 py-3 md:px-8">
        <a href="#/" className="shrink-0 rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-accent" aria-label="Clerkbox home">
          <img src="/wordmark.svg" alt="Clerkbox" width={140} height={40} className="h-8 w-auto" />
        </a>
        <TabList value={tab} onChange={(value) => onTab(value as 'documents' | 'rules')}>
          <Tab value="documents" label="Clients" />
          <Tab value="rules" label="Rules" />
        </TabList>
        {aiOn != null && (
          <HStack gap={3} vAlign="center" className="ml-auto" id="ai-status">
            <Text type="supporting" color="secondary" className="hidden sm:inline">
              Fernhill Tax &amp; Bookkeeping
            </Text>
            <Token
              size="sm"
              color={aiOn ? 'teal' : 'gray'}
              label={aiOn ? 'Rules + AI' : 'Rules + keywords'}
              description={aiOn ? 'Your rules run first; the AI files what no rule covers.' : 'AI is off. Your rules run first; keywords file the rest.'}
            />
          </HStack>
        )}
        <HStack gap={2} vAlign="center" className={aiOn == null ? 'ml-auto' : ''}>
          <Text type="supporting" color="secondary" className="hidden md:inline">
            {email}
          </Text>
          <Button label="Sign out" size="sm" variant="ghost" onClick={onSignOut} />
        </HStack>
      </HStack>
    </header>
  );
}

interface PageProps {
  client: Client;
  clients: Client[];
  folders: Folder[];
  rules: Rule[];
  view: View;
  aiOn: boolean | null;
  folderName: (slug: string) => string;
  onClient: (code: string) => void;
  /** A search hit in another client: go there and open it. */
  onOpenElsewhere: (doc: DocumentRow) => void;
  /** The file to open once this client's page is up. */
  arriving: DocumentRow | null;
  onArrived: () => void;
  onView: (view: View) => void;
  refreshClients: () => Promise<void>;
  onRulesChanged: () => Promise<void>;
  query: string;
  setQuery: (query: string) => void;
  confirmAction: (options: { title: string; description: string; actionLabel: string; onAction: () => Promise<void> }) => void;
  confirmDelete: (doc: DocumentRow, run: () => Promise<void>, note?: string) => void;
}

const STAGGER_MS = 260;

/** A sort in progress: the pile and counts as they were when it started. */
type Run = SortRun & {
  snapshot: DocumentRow[];
  /** What was already in the folders when the sort began, newest first. */
  baseFiled: DocumentRow[];
  baseCounts: Record<string, number>;
  baseReview: number;
};

type Loaded = DocumentList & { key: string };

/** Which query a loaded list answers, so a stale one is never mistaken for it. */
function listKey(params: Record<string, unknown>): string {
  return JSON.stringify(params);
}

/** What the API is asked for on each screen. */
function viewParams(view: View): { folder?: string; review?: boolean; changed?: boolean; rule?: string } {
  switch (view.kind) {
    case 'folder':
      return { folder: view.slug };
    case 'review':
      return { review: true };
    case 'changed':
      return { changed: true };
    case 'saved':
      return { rule: view.ruleId };
    default:
      return {};
  }
}

/** Folder counts as of the files the run has shown so far. */
function tally(run: Run): Record<string, number> {
  const counts = { ...run.baseCounts };
  counts[INBOX] = Math.max(0, (counts[INBOX] ?? 0) - run.filed.length);
  for (const doc of run.filed) counts[doc.folderSlug] = (counts[doc.folderSlug] ?? 0) + 1;
  return counts;
}

function DocumentsPage(props: PageProps) {
  const { client, folders, rules, view, aiOn, folderName, onView, refreshClients } = props;
  const showToast = useToast();
  /** Dismiss functions for this page's messages: they close when the preparer leaves the page. */
  const clientToasts = useRef<(() => void)[]>([]);
  const toast = useCallback(
    (options: Parameters<typeof showToast>[0]) => {
      const dismiss = showToast(options);
      clientToasts.current.push(dismiss);
      return dismiss;
    },
    [showToast],
  );
  const { query, setQuery } = props;
  /** Matches for the search in other clients' files. */
  const [elsewhere, setElsewhere] = useState<DocumentRow[]>([]);
  const [elsewhereClose, setElsewhereClose] = useState(false);
  /** The file as it was before the last keep or move, for Undo and Ctrl+Z. */
  const lastChange = useRef<DocumentRow | null>(null);
  const [debounced, setDebounced] = useState('');
  const [list, setList] = useState<Loaded | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<DocumentRow | null>(() => props.arriving);
  /** What the last keep or move did, shown inside the open file panel. */
  const [notice, setNotice] = useState<{ body: string; before?: DocumentRow } | null>(null);
  useEffect(
    () => () => {
      for (const dismiss of clientToasts.current) dismiss();
    },
    [],
  );
  /** The panel added a history entry, so Back closes it. */
  const drawerEntry = useRef(false);
  /** History is mentioned once, the first time something changes. */
  const historyHinted = useRef(false);

  // Opening the file panel adds a step to the browser history, so Back (or a
  // phone's back gesture) closes the panel instead of leaving the page.
  useEffect(() => {
    if (selected && !drawerEntry.current) {
      window.history.pushState({ clerkboxFile: true }, '', window.location.href);
      drawerEntry.current = true;
    } else if (!selected && drawerEntry.current) {
      drawerEntry.current = false;
      if (window.history.state?.clerkboxFile) window.history.back();
    }
    // A note about a change belongs to the panel it was shown in.
    if (!selected) setNotice(null);
  }, [selected]);
  useEffect(() => {
    const onPop = () => {
      if (drawerEntry.current && !window.history.state?.clerkboxFile) {
        drawerEntry.current = false;
        closePanelRef.current();
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /** Close the file panel. A change it was reporting keeps its Undo, as a toast. */
  function closePanel() {
    if (notice?.before) {
      const before = notice.before;
      toast({
        body: notice.body,
        endContent: <Button label="Undo" size="sm" variant="ghost" onClick={() => void onUndo(before)} />,
        uniqueID: 'file-action',
        autoHideDuration: 10000,
      });
    }
    setNotice(null);
    setSelected(null);
  }
  const closePanelRef = useRef(closePanel);
  closePanelRef.current = closePanel;

  /** Open a file the preparer picked: any note about another file goes. */
  function openFile(doc: DocumentRow) {
    setNotice(null);
    setSelected(doc);
  }
  /** Rule offers the preparer turned down, and ones being saved or saved. */
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [ruleStates, setRuleStates] = useState<
    Record<string, { state: 'saving' | 'saved'; ruleId?: string; scope: 'firm' | 'client' }>
  >({});
  /** Files handled in this pass through Needs review. */
  const handled = useRef(new Set<string>());
  /**
   * The order of the files in this pass. A kept or moved file drops out of
   * the To check list, so "next" is found from here, not from the list.
   */
  const reviewOrder = useRef<string[]>([]);
  const openFirstReview = useRef(false);
  const [run, setRun] = useState<Run | null>(null);
  const [checklist, setChecklist] = useState<{ items: ChecklistItem[]; counts: ChecklistCounts } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [bumped, setBumped] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sortingRef = useRef(false);
  const queueRef = useRef<{ event: string; data: string }[]>([]);
  const timerRef = useRef<number | null>(null);
  const dragDepth = useRef(0);

  const saved = rules.filter((rule) => rule.savedSearch && (!rule.clientId || rule.clientId === client.id));
  const searching = debounced.trim().length > 0;
  const reload = () => setVersion((v) => v + 1);

  const params = useMemo(() => (searching ? { q: debounced.trim() } : viewParams(view)), [view, debounced, searching]);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(query), 200);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    getDocuments(client.id, params)
      .then((result) => {
        if (cancelled) return;
        setList({ ...result, key: listKey(params) });
        setListError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setListError(message(err, 'The files did not load.'));
      });
    return () => {
      cancelled = true;
    };
  }, [client.id, params, version]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    },
    [],
  );

  // The checklist follows the files: it reloads whenever the list does.
  useEffect(() => {
    let cancelled = false;
    getChecklist(client.id)
      .then((result) => {
        if (!cancelled) setChecklist(result);
      })
      .catch(() => {
        if (!cancelled) setChecklist(null);
      });
    return () => {
      cancelled = true;
    };
  }, [client.id, list]);

  const { arriving, onArrived } = props;
  useEffect(() => {
    if (arriving) onArrived();
  }, [arriving, onArrived]);

  // "/" jumps to the search box from anywhere on the page.
  useEffect(() => {
    function onSlash(event: KeyboardEvent) {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const box = document.querySelector<HTMLInputElement>('input[type="search"]');
      if (!box) return;
      event.preventDefault();
      box.focus();
    }
    window.addEventListener('keydown', onSlash);
    return () => window.removeEventListener('keydown', onSlash);
  }, []);

  // Ctrl+Z (or Cmd+Z) undoes the last keep or move, as long as no text box has focus.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const before = lastChange.current;
      if (!before) return;
      event.preventDefault();
      void onUndo(before);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // While a sort plays, the pile and the counts come from the run itself, so
  // they move one file at a time whatever the server has already finished.
  const running = run?.running ?? false;
  const counts = run && running ? tally(run) : list?.counts ?? {};
  const reviewCount =
    run && running ? run.baseReview + run.filed.filter((doc) => doc.needsReview).length : list?.reviewCount ?? client.reviewCount;
  const inboxCount = counts[INBOX] ?? client.inboxCount;
  const docs = list?.documents ?? [];
  const waiting =
    view.kind !== 'inbox' || searching
      ? []
      : run && running
        ? run.snapshot.filter((doc) => !run.filed.some((item) => item.id === doc.id))
        : docs.filter((doc) => doc.folderSlug === INBOX);
  const [filterFolder, setFilterFolder] = useState<string | null>(null);
  const [filterMethod, setFilterMethod] = useState<string | null>(null);
  const [filterCheck, setFilterCheck] = useState(false);
  useEffect(() => {
    setFilterFolder(null);
    setFilterMethod(null);
    setFilterCheck(false);
  }, [debounced]);
  const resultsAll = searching ? docs : [];
  const tallyBy = (key: (doc: DocumentRow) => string) =>
    [...resultsAll.reduce((map, doc) => map.set(key(doc), (map.get(key(doc)) ?? 0) + 1), new Map<string, number>())].sort(
      (a, b) => b[1] - a[1],
    );
  const resultFolders = tallyBy((doc) => doc.folderSlug);
  const resultMethods = tallyBy((doc) => sortedBy(doc));
  const filedDocs =
    view.kind === 'all' && !searching
      ? docs.filter((doc) => doc.folderSlug !== INBOX)
      : searching
        ? docs.filter(
            (doc) =>
              (!filterFolder || doc.folderSlug === filterFolder) &&
              (!filterMethod || sortedBy(doc) === filterMethod) &&
              (!filterCheck || doc.needsReview),
          )
        : docs;
  // On the inbox screen the folders sit under the pile and fill as the sort plays.
  const deskDocs =
    run && running ? [...run.filed, ...run.baseFiled] : view.kind === 'inbox' ? docs.filter((doc) => doc.folderSlug !== INBOX) : [];

  const filedCount = Object.entries(counts).reduce((sum, [slug, n]) => (slug === INBOX ? sum : sum + n), 0);
  const reviewing = view.kind === 'review' && !searching;
  const flagged = reviewing ? docs.filter((doc) => doc.needsReview && !handled.current.has(doc.id)) : [];
  const reviewLeft = reviewing && selected?.needsReview ? flagged.length : null;
  const nextAfterSelected = reviewing && selected ? flagged.find((doc) => doc.id !== selected.id) ?? null : null;

  useEffect(() => {
    if (list?.key !== listKey({ review: true })) return;
    const known = new Set(reviewOrder.current);
    const added = list.documents.filter((doc) => doc.needsReview && !known.has(doc.id)).map((doc) => doc.id);
    if (added.length) reviewOrder.current = [...reviewOrder.current, ...added];
  }, [list]);

  // "Review N files" opens the first flagged file as soon as that list arrives.
  useEffect(() => {
    if (!openFirstReview.current || view.kind !== 'review' || list?.key !== listKey({ review: true })) return;
    openFirstReview.current = false;
    const first = list.documents.find((doc) => doc.needsReview);
    if (first) setSelected(first);
  }, [list, view]);

  // Matches elsewhere in the firm, so a search in the wrong client is not a dead end.
  useEffect(() => {
    const q = debounced.trim();
    if (!q) {
      setElsewhere([]);
      return;
    }
    let cancelled = false;
    searchFirm(q)
      .then((result) => {
        if (cancelled) return;
        setElsewhere(result.documents.filter((doc) => doc.clientId !== client.id));
        setElsewhereClose(result.closeMatches);
      })
      .catch(() => {
        if (!cancelled) setElsewhere([]);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, client.id]);

  /**
   * Offer to remember a hand correction as a rule: the preparer moved this file
   * away from Clerkbox's choice, its vendor is known, and no rule covers it yet.
   */
  function offerFor(doc: DocumentRow | null): RuleOffer | null {
    if (!doc || doc.classifier !== 'manual' || doc.folderSlug === INBOX) return null;
    const vendor = doc.vendor?.trim();
    if (!vendor || dismissed.has(doc.id)) return null;
    const made = ruleStates[doc.id];
    const state = made?.state;
    const covered = rules.some(
      (rule) =>
        (!rule.clientId || rule.clientId === client.id) &&
        rule.field === 'vendor' &&
        rule.operator === 'contains' &&
        rule.folderSlug === doc.folderSlug &&
        vendor.toLowerCase().includes(rule.pattern.toLowerCase()),
    );
    if (covered && state !== 'saved') return null;
    return { docId: doc.id, vendor, folderSlug: doc.folderSlug, state: state ?? 'offer', scope: made?.scope };
  }
  const offer = offerFor(selected);

  function startReview() {
    handled.current = new Set();
    reviewOrder.current = [];
    setQuery('');
    openFirstReview.current = true;
    if (view.kind === 'review' && list?.key === listKey({ review: true })) {
      openFirstReview.current = false;
      const first = list.documents.find((doc) => doc.needsReview);
      if (first) setSelected(first);
    } else {
      onView({ kind: 'review' });
    }
  }

  /** Move on to the next flagged file. True when that was the last one. */
  function advance(doneId: string): boolean {
    handled.current.add(doneId);
    // The next file after this one in the pass, wrapping round to the top.
    const order = reviewOrder.current;
    const at = order.indexOf(doneId);
    const rotated = at >= 0 ? [...order.slice(at + 1), ...order.slice(0, at)] : order;
    const waiting = new Map(flagged.filter((doc) => !handled.current.has(doc.id)).map((doc) => [doc.id, doc]));
    const nextId = rotated.find((id) => waiting.has(id));
    const next = (nextId ? waiting.get(nextId) : undefined) ?? waiting.values().next().value ?? null;
    setSelected(next);
    return next == null;
  }

  /**
   * Say what a keep or move did, with Undo: inside the file panel when it
   * stays open (so nothing covers its buttons), else as a toast.
   */
  function reportChange(body: string, before: DocumentRow, panelOpen: boolean) {
    lastChange.current = before;
    const text = historyHinted.current ? body : `${body} You can also undo it later from History.`;
    historyHinted.current = true;
    if (panelOpen) {
      setNotice({ body: text, before });
      return;
    }
    setNotice(null);
    toast({
      body: text,
      endContent: <Button label="Undo" size="sm" variant="ghost" onClick={() => void onUndo(before)} />,
      uniqueID: 'file-action',
      autoHideDuration: 10000,
    });
  }

  /** Leave a flagged file for later and go on to the next one. */
  function onSkip(doc: DocumentRow) {
    setNotice(null);
    const last = advance(doc.id);
    if (last) toast({ body: `${doc.filename} is still to check. Find it under To check.`, uniqueID: 'file-action' });
  }

  function bump(slug: string) {
    setBumped(null);
    window.requestAnimationFrame(() => setBumped(slug));
  }

  async function finishSort(error?: string) {
    try {
      // Load the real state before the run lets go of the pile, so nothing flickers back.
      setList({ ...(await getDocuments(client.id, paramsRef.current)), key: listKey(paramsRef.current) });
    } catch {
      reload();
    }
    sortingRef.current = false;
    setRun((current) => (current ? { ...current, running: false } : current));
    setBusy(false);
    setBumped(null);
    void refreshClients();
    if (error) toast({ body: error, type: 'error' });
  }

  function applyEvent(event: string, data: string) {
    if (event === 'filed') {
      const doc = JSON.parse(data) as DocumentRow;
      setRun((current) => (current ? { ...current, leaving: [...current.leaving, doc.id] } : current));
      window.setTimeout(() => {
        setRun((current) =>
          current
            ? { ...current, leaving: current.leaving.filter((id) => id !== doc.id), filed: [doc, ...current.filed] }
            : current,
        );
        bump(doc.folderSlug);
      }, 300);
    } else if (event === 'done') {
      window.setTimeout(() => void finishSort(), 320);
    } else if (event === 'error') {
      window.setTimeout(() => void finishSort(data), 320);
    }
  }

  function drain() {
    const next = queueRef.current.shift();
    if (next) applyEvent(next.event, next.data);
    if (!queueRef.current.length && !sortingRef.current && timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  async function onSort() {
    if (busy) return;
    setBusy(true);
    setQuery('');
    let all: DocumentList;
    try {
      all = await getDocuments(client.id, {});
    } catch (err) {
      setBusy(false);
      toast({ body: message(err, 'The inbox did not load, so nothing was sorted.'), type: 'error' });
      return;
    }
    // Show the pile first, then file it, so the room sees each paper leave.
    sortingRef.current = true;
    const pile = all.documents.filter((doc) => doc.folderSlug === INBOX);
    setRun({
      total: pile.length,
      snapshot: pile,
      baseFiled: all.documents.filter((doc) => doc.folderSlug !== INBOX),
      baseCounts: all.counts,
      baseReview: all.reviewCount,
      filed: [],
      leaving: [],
      running: true,
    });
    if (view.kind !== 'inbox') onView({ kind: 'inbox' });
    queueRef.current = [];
    if (!timerRef.current) timerRef.current = window.setInterval(drain, STAGGER_MS);
    let ended = false;
    const stopped = 'The sort stopped before it finished. Files not sorted yet are still in the inbox.';
    try {
      await sortInbox(client.id, (event, data) => {
        if (event === 'start') return;
        if (event === 'done' || event === 'error') ended = true;
        queueRef.current.push({ event, data });
      });
      if (!ended) queueRef.current.push({ event: 'error', data: stopped });
    } catch (err) {
      if (!ended) queueRef.current.push({ event: 'error', data: message(err, stopped) });
    }
  }

  async function onUpload(files: File[]) {
    if (!files.length || busy) return;
    setBusy(true);
    try {
      const result = await uploadFiles(client.id, files);
      setRun(null);
      setQuery('');
      if (result.added.length > 0) onView({ kind: 'inbox' });
      reload();
      void refreshClients();
      const lines: string[] = [];
      if (result.added.length) lines.push(`Added ${plural(result.added.length, 'file')}.`);
      for (const dup of result.duplicates) {
        lines.push(`${dup.filename} is already in ${client.name}'s files${dup.folderSlug ? `, in ${folderName(dup.folderSlug)}` : ''}.`);
      }
      for (const bad of result.rejected) lines.push(`${bad.filename} was not added: ${bad.reason}.`);
      for (const copy of result.alsoIn) {
        lines.push(
          result.alsoIn.length === 1
            ? `${copy.filename} is also in ${copy.clientName}${copy.theirFilename !== copy.filename ? `, as ${copy.theirFilename}` : ''}. If it belongs there, remove the copy just added to ${client.name}.`
            : `${copy.filename} is also in ${copy.clientName}${copy.theirFilename !== copy.filename ? `, as ${copy.theirFilename}` : ''}.`,
        );
      }
      const problems = result.duplicates.length + result.rejected.length + result.alsoIn.length;
      const wrongClient = result.alsoIn.length === 1 ? result.added.find((doc) => doc.id === result.alsoIn[0].id) : undefined;
      const existing = result.duplicates.length === 1 ? result.duplicates[0].existingId : undefined;
      // A message about this client's files closes when the preparer moves to another client.
      toast({
        body:
          lines.length === 1 ? (
            lines[0]
          ) : (
            <VStack as="ul" gap={1}>
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </VStack>
          ),
        type: result.added.length === 0 && result.rejected.length > 0 ? 'error' : 'info',
        isAutoHide: problems === 0,
        uniqueID: 'upload',
        endContent: wrongClient ? (
          <Button label="Remove" size="sm" variant="ghost" onClick={() => onDelete(wrongClient, `${result.alsoIn[0].clientName}'s copy stays where it is.`)} />
        ) : existing ? (
          <Button label="Open it" size="sm" variant="ghost" onClick={() => void openById(existing)} />
        ) : undefined,
      });
    } catch (err) {
      toast({ body: message(err, 'The files were not added.'), type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  /** Open a file this list may not hold, such as the copy an upload matched. */
  async function openById(id: string) {
    try {
      const all = await getDocuments(client.id, {});
      const doc = all.documents.find((item) => item.id === id);
      if (doc) openFile(doc);
    } catch (err) {
      toast({ body: message(err, 'The file did not open.'), type: 'error' });
    }
  }

  function onRestorePile() {
    props.confirmAction({
      title: 'Reset the demo pile?',
      description:
        'The sample files go back into the inbox, unsorted. Anything you did with them is lost: moves, checks, and reviews. Files you added yourself stay.',
      actionLabel: 'Reset the pile',
      onAction: restorePile,
    });
  }

  async function restorePile() {
    setBusy(true);
    try {
      const result = await restoreSamplePile(client.id);
      setRun(null);
      setSelected(null);
      onView({ kind: 'inbox' });
      reload();
      void refreshClients();
      toast({ body: `The demo pile is back: ${plural(result.added, 'file')} in the inbox.`, uniqueID: 'file-action' });
    } catch (err) {
      toast({ body: message(err, 'The sample pile was not restored.'), type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  /** Keep the "Just sorted" list in step with a file that moved. */
  function track(doc: DocumentRow) {
    setRun((current) =>
      current
        ? {
            ...current,
            filed:
              doc.folderSlug === INBOX
                ? current.filed.filter((item) => item.id !== doc.id)
                : current.filed.map((item) => (item.id === doc.id ? doc : item)),
          }
        : current,
    );
  }

  async function onUndo(previous: DocumentRow) {
    try {
      const back = await restoreDocument(previous);
      lastChange.current = null;
      handled.current.delete(back.id);
      setSelected(back);
      track(back);
      reload();
      void refreshClients();
      setNotice({
        body: back.folderSlug === INBOX ? `${back.filename} is back in the inbox.` : `${back.filename} is back in ${folderName(back.folderSlug)}.`,
      });
    } catch (err) {
      toast({ body: message(err, 'Undo did not work. The file stays where you moved it.'), type: 'error' });
    }
  }

  /** Keep a flagged file where it is: the flag clears and the pass moves on. */
  async function onConfirm(doc: DocumentRow) {
    try {
      const kept = await moveDocument(doc.id, doc.folderSlug);
      track(kept);
      reload();
      void refreshClients();
      // From the drawer, a review pass moves on to the next file; a Keep
      // button in the list leaves the drawer closed.
      const inDrawer = selected?.id === doc.id;
      // A kept file with a known vendor stays open on the rule offer, as a moved one does.
      const offering = inDrawer && offerFor(kept) != null;
      const finished = reviewing && inDrawer && !offering ? advance(doc.id) : reviewing && !inDrawer && reviewCount <= 1;
      if (inDrawer && (!reviewing || offering)) setSelected(kept);
      const what = `Kept ${doc.filename} in ${folderName(doc.folderSlug)}.`;
      reportChange(finished ? `${what} That was the last file to check.` : what, doc, inDrawer && (offering || !finished));
    } catch (err) {
      toast({ body: message(err, 'The file was not updated.'), type: 'error' });
    }
  }

  async function onMove(doc: DocumentRow, slug: string) {
    try {
      const moved = await moveDocument(doc.id, slug);
      track(moved);
      reload();
      void refreshClients();
      // A correction worth remembering keeps the drawer open on its offer.
      const offering = offerFor(moved) != null;
      const inDrawer = selected?.id === doc.id;
      const finished = reviewing && doc.needsReview && !offering ? advance(doc.id) : false;
      if (!(reviewing && doc.needsReview && !offering) && inDrawer) setSelected(moved);
      const what = slug === INBOX ? `Sent ${doc.filename} back to the inbox.` : `Moved ${doc.filename} to ${folderName(slug)}.`;
      reportChange(finished ? `${what} That was the last file to check.` : what, doc, inDrawer && !finished);
    } catch (err) {
      toast({ body: message(err, 'The file did not move.'), type: 'error' });
    }
  }

  /** Put a hand-moved file back where Clerkbox had filed it. */
  async function onPutBack(doc: DocumentRow) {
    if (!doc.previous) return;
    try {
      const back = await restoreDecision(doc.id, doc.previous);
      const inDrawer = selected?.id === doc.id;
      if (inDrawer) setSelected(back);
      track(back);
      reload();
      void refreshClients();
      const body = `${back.filename} is back in ${folderName(back.folderSlug)}.`;
      if (inDrawer) setNotice({ body });
      else toast({ body, uniqueID: 'file-action' });
    } catch (err) {
      toast({ body: message(err, 'The file was not moved back.'), type: 'error' });
    }
  }

  /** Keep a name for the file, or go back to the original (null). */
  async function onRename(doc: DocumentRow, name: string | null) {
    try {
      const renamed = await renameDocument(doc.id, name);
      if (selected?.id === doc.id) setSelected(renamed);
      track(renamed);
      reload();
      setNotice({ body: name ? `The vault now calls it ${renamed.displayName}.` : `Back to the client's name, ${doc.filename}.` });
    } catch (err) {
      toast({ body: message(err, 'The name was not saved.'), type: 'error' });
    }
  }

  async function onReady(doc: DocumentRow, ready: boolean) {
    try {
      const changed = await setReadyForClient(doc.id, ready);
      if (selected?.id === doc.id) setSelected(changed);
      track(changed);
      reload();
      setNotice({
        body: ready
          ? `${doc.filename} is now under “Ready for you” on ${client.name}'s share.`
          : `${doc.filename} is no longer offered to ${client.name}.`,
      });
    } catch (err) {
      toast({ body: message(err, 'The file was not updated.'), type: 'error' });
    }
  }

  async function onMakeRule(scope: 'firm' | 'client') {
    if (!offer) return;
    const { vendor, folderSlug, docId } = offer;
    setRuleStates((current) => ({ ...current, [docId]: { state: 'saving', scope } }));
    try {
      const rule = await createRule({
        name: `${vendor.slice(0, 50)} goes to ${folderName(folderSlug)}`,
        clientId: scope === 'client' ? client.id : null,
        field: 'vendor',
        operator: 'contains',
        pattern: vendor.slice(0, 200),
        folderSlug,
        priority: 200,
        savedSearch: false,
      });
      await props.onRulesChanged();
      setRuleStates((current) => ({ ...current, [docId]: { state: 'saved', ruleId: rule.id, scope } }));
    } catch (err) {
      setRuleStates((current) => {
        const next = { ...current };
        delete next[docId];
        return next;
      });
      toast({ body: message(err, 'The rule was not saved.'), type: 'error' });
    }
  }

  async function onUndoRule() {
    const made = offer ? ruleStates[offer.docId] : undefined;
    if (!offer || !made?.ruleId) return;
    try {
      await deleteRule(made.ruleId);
      await props.onRulesChanged();
      setRuleStates((current) => {
        const next = { ...current };
        delete next[offer.docId];
        return next;
      });
      toast({ body: 'The rule is gone. Nothing it filed has moved.', uniqueID: 'file-action' });
    } catch (err) {
      toast({ body: message(err, 'The rule was not removed.'), type: 'error' });
    }
  }

  function onDelete(doc: DocumentRow, note?: string) {
    props.confirmDelete(doc, async () => {
      try {
        await deleteDocument(doc.id);
        if (lastChange.current?.id === doc.id) lastChange.current = null;
        setNotice(null);
        setSelected(null);
        setRun((current) => (current ? { ...current, filed: current.filed.filter((item) => item.id !== doc.id) } : current));
        reload();
        void refreshClients();
        toast({ body: `Deleted ${doc.filename}.`, uniqueID: 'file-action' });
      } catch (err) {
        toast({ body: message(err, 'The file was not deleted.'), type: 'error' });
      }
    }, note);
  }

  const savedRule = view.kind === 'saved' ? rules.find((rule) => rule.id === view.ruleId) : undefined;
  const q = debounced.trim();
  const titles: Record<View['kind'], string> = {
    inbox: 'Inbox',
    all: 'All folders',
    review: 'To check',
    changed: 'History',
    checklist: 'Checklist',
    folder: view.kind === 'folder' ? `${taxYearLabel(client)} › ${folderName(view.slug)}` : '',
    saved: savedRule?.name ?? 'Files by rule',
  };
  const descriptions: Record<View['kind'], string | undefined> = {
    inbox: undefined,
    all: 'Every sorted file, by folder. Open a folder, or scan the full list below.',
    review: 'Clerkbox was not sure where these go. Keep each one where it is, or open it to move it.',
    changed: 'Every file you moved or checked, newest first. Open one to move it back.',
    checklist: `What you asked ${client.name} for, against what has arrived. Your client sees the same list, without your file names, when you share the vault.`,
    folder: view.kind === 'folder' ? folders.find((item) => item.slug === view.slug)?.description : undefined,
    saved: 'Every file this rule matches, wherever it is filed.',
  };
  const title = searching ? `Results for “${q}”` : titles[view.kind];
  const description = searching
    ? list?.closeMatches
      ? `No file has exactly “${q}”, so these are the closest matches. Check the spelling if they are not what you want.`
      : 'Every word is matched against file names, vendors, folders, and the text inside each file.'
    : descriptions[view.kind];

  // One next step per screen: sort what is waiting, then review what is unsure.
  let nextStep: ReactNode = null;
  if (!searching && !running) {
    if (inboxCount > 0 && view.kind !== 'inbox') {
      nextStep = (
        <Banner
          status="info"
          title={`Next: sort the ${plural(inboxCount, 'file')} waiting in the inbox`}
          description="They are not in any folder yet."
          collapsible={false}
          endContent={
            <HStack gap={2}>
              <Button label="Open inbox" size="sm" variant="ghost" onClick={() => onView({ kind: 'inbox' })} />
              <Button label={`Sort ${plural(inboxCount, 'file')}`} size="sm" variant="primary" onClick={() => void onSort()} />
            </HStack>
          }
        />
      );
    } else if (inboxCount === 0 && reviewCount > 0 && view.kind !== 'review' && !(view.kind === 'inbox' && run)) {
      nextStep = (
        <Banner
          status="warning"
          title={`Next: ${plural(reviewCount, 'file')} to check`}
          description="Clerkbox was not sure where these go. Keep each one, or move it. One click each."
          collapsible={false}
          endContent={<Button label={`Check ${plural(reviewCount, 'file')}`} size="sm" variant="primary" onClick={startReview} />}
        />
      );
    }
  }

  const navProps = {
    clients: props.clients,
    client,
    folders,
    saved,
    view: searching ? null : view,
    counts,
    reviewCount,
    changedCount: list?.changedCount ?? 0,
    missingCount: checklist?.counts.missing ?? 0,
    bumped,
    onClient: props.onClient,
    onView: (next: View) => {
      setQuery('');
      onView(next);
    },
  };

  return (
    <section
      aria-label={`${client.name} documents`}
      className="relative grid flex-1 grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[15rem_minmax(0,1fr)]"
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        void onUpload([...event.dataTransfer.files]);
      }}
    >
      <Sidebar {...navProps} />

      <VStack gap={6} className="min-w-0">
        <HStack gap={4} wrap="wrap" vAlign="end" className="justify-between">
          <VStack gap={0.5}>
            <Heading level={1}>{client.name}</Heading>
            <Text color="secondary" display="block">
              {countryName[client.country] ?? client.country} · Tax year {taxYearLabel(client)} · Prepared by {client.preparer}
            </Text>
            {checklist && checklist.items.length > 0 && (
              <button
                type="button"
                onClick={() => navProps.onView({ kind: 'checklist' })}
                className="w-fit rounded-sm text-left text-sm text-secondary outline-offset-2 hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
              >
                Checklist: {checklistSummary(checklist.counts)}
              </button>
            )}
          </VStack>
          <TextInput
            label="Search this client's files"
            isLabelHidden
            type="search"
            startIcon="search"
            placeholder="Search this client's files (press /)"
            value={query}
            onChange={setQuery}
            hasClear
            width="100%"
            containerClassName="w-full md:w-80"
          />
          <Button label="Share with client" variant="primary" onClick={() => setSharing(true)} />
        </HStack>
        <ShareDialog
          client={client}
          isOpen={sharing}
          onClose={() => setSharing(false)}
          readyCount={docs.filter((doc) => doc.readyForClient).length}
        />

        <CompactNav {...navProps} />

        {searching && resultsAll.length > 0 && (
          <HStack gap={2} wrap="wrap" vAlign="center" role="group" aria-label="Filter results">
            <Text type="supporting" color="secondary" weight="medium">
              Filter:
            </Text>
            <Token
              size="sm"
              label={`All ${resultsAll.length}`}
              color={!filterFolder && !filterMethod && !filterCheck ? 'teal' : 'default'}
              onClick={() => {
                setFilterFolder(null);
                setFilterMethod(null);
                setFilterCheck(false);
              }}
            />
            {resultFolders.map(([slug, n]) => (
              <Token
                key={slug}
                size="sm"
                label={`${folderName(slug)} ${n}`}
                color={filterFolder === slug ? 'teal' : 'default'}
                onClick={() => setFilterFolder(filterFolder === slug ? null : slug)}
              />
            ))}
            {resultMethods.length > 1 &&
              resultMethods.map(([method, n]) => (
                <Token
                  key={method}
                  size="sm"
                  label={`By ${method.toLowerCase()} ${n}`}
                  color={filterMethod === method ? 'teal' : 'default'}
                  onClick={() => setFilterMethod(filterMethod === method ? null : method)}
                />
              ))}
            {resultsAll.some((doc) => doc.needsReview) && (
              <Token
                size="sm"
                label={`To check ${resultsAll.filter((doc) => doc.needsReview).length}`}
                color={filterCheck ? 'teal' : 'default'}
                onClick={() => setFilterCheck(!filterCheck)}
              />
            )}
          </HStack>
        )}

        {listError && (
          <Banner
            status="error"
            title="The files did not load"
            description={listError}
            endContent={<Button label="Try again" size="sm" onClick={reload} />}
            collapsible={false}
          />
        )}

        {nextStep}

        {view.kind === 'inbox' && !searching ? (
          <Inbox
            clientName={client.name}
            waiting={waiting}
            run={run}
            hasSamplePile={client.hasSamplePile}
            aiOn={aiOn}
            busy={busy}
            folderName={folderName}
            onOpen={openFile}
            onSort={() => void onSort()}
            onAdd={() => fileRef.current?.click()}
            onRestorePile={() => void onRestorePile()}
            folders={folders}
            filedDocs={deskDocs}
            active={bumped}
            latestId={run?.filed[0]?.id ?? null}
            onOpenFolder={(slug) => navProps.onView({ kind: 'folder', slug })}
            filedCount={filedCount}
            reviewCount={reviewCount}
            onReview={startReview}
            onAll={() => navProps.onView({ kind: 'all' })}
          />
        ) : (
          <VStack gap={4}>
            <HStack gap={3} wrap="wrap" vAlign="end" className="justify-between">
              <VStack gap={1} className="max-w-prose">
                <Heading level={2}>
                  {title}
                  <Text color="secondary" weight="normal" className="ml-2">
                    {list ? filedDocs.length : ''}
                  </Text>
                </Heading>
                {description && (
                  <Text color="secondary" display="block">
                    {description}
                  </Text>
                )}
              </VStack>
              {reviewing && flagged.length > 0 ? (
                <Button label="Check one by one" variant="primary" onClick={startReview} />
              ) : (
                <Button label="Add files" icon={<Icon icon="upload" />} onClick={() => fileRef.current?.click()} isDisabled={busy} />
              )}
            </HStack>
            {view.kind === 'checklist' && !searching ? (
              checklist && checklist.items.length > 0 ? (
                <ChecklistList
                  items={checklist.items.map((item) => ({ key: item.id, label: item.label, status: item.status }))}
                  detail={(key) => {
                    const item = checklist.items.find((entry) => entry.id === key);
                    if (!item) return null;
                    return item.files.length === 0 ? (
                      <Text type="supporting" color="secondary">
                        Nothing yet. Looks for a {item.docType}.
                      </Text>
                    ) : (
                      <HStack gap={2} wrap="wrap">
                        {item.files.map((file) => (
                          <button
                            key={file.id}
                            type="button"
                            onClick={() => void openById(file.id)}
                            className="rounded-sm text-left text-sm text-accent underline-offset-2 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                          >
                            {file.filename}
                            {!file.filed ? ' (in the inbox)' : file.needsReview ? ' (to check)' : ''}
                          </button>
                        ))}
                      </HStack>
                    );
                  }}
                />
              ) : (
                <EmptyState isCompact title="No checklist for this client" description="Checklists come from the client's request-list template." />
              )
            ) : null}
            {view.kind === 'all' && !searching && filedDocs.length > 0 && (
              <>
                <FolderGrid
                  folders={folders}
                  docs={filedDocs}
                  onOpenFolder={(slug) => navProps.onView({ kind: 'folder', slug })}
                  onOpenDoc={openFile}
                />
                <Heading level={3}>Every file</Heading>
              </>
            )}
            {(view.kind !== 'checklist' || searching) && (
            <DocumentTable
              docs={filedDocs}
              showFolder={view.kind !== 'folder' || searching}
              country={client.country}
              folderName={folderName}
              onOpen={openFile}
              onKeep={reviewing ? (doc) => void onConfirm(doc) : undefined}
              onPutBack={view.kind === 'changed' && !searching ? (doc) => void onPutBack(doc) : undefined}
              empty={
                <EmptyState
                  isCompact
                  title={
                    searching
                      ? `No match in ${client.name}`
                      : view.kind === 'review'
                        ? 'Nothing to check'
                        : view.kind === 'changed'
                          ? 'Nothing changed yet'
                          : 'No files here yet'
                  }
                  description={
                    searching
                      ? elsewhere.length > 0
                        ? 'Other clients have matches, listed below.'
                        : `Nothing in ${client.name}'s files has all of these words. Check the spelling, or try fewer words.`
                      : view.kind === 'review'
                        ? 'Every file is either sorted with confidence or checked by you.'
                        : view.kind === 'changed'
                          ? 'Files you move or check show up here, so you can find them and move them back later.'
                          : inboxCount > 0
                            ? 'Sort the inbox to fill the folders.'
                            : 'Drop files on this page to add them to the inbox.'
                  }
                  actions={
                    !searching && (view.kind === 'review' || view.kind === 'changed') ? (
                      <Button label="See all folders" onClick={() => navProps.onView({ kind: 'all' })} />
                    ) : undefined
                  }
                />
              }
            />
            )}
            {searching && elsewhere.length > 0 && (
              <VStack gap={2} as="section" aria-labelledby="elsewhere-heading">
                <Heading level={3} id="elsewhere-heading">
                  {elsewhereClose ? 'Close matches in other clients' : 'Also found in other clients'}
                </Heading>
                <VStack as="ul" gap={0} className="divide-y divide-border rounded-lg border border-border">
                  {elsewhere.slice(0, 8).map((doc) => {
                    const owner = props.clients.find((item) => item.id === doc.clientId);
                    const money = formatMoney(doc.amountCents, doc.currency);
                    return (
                      <li key={doc.id}>
                        <button
                          type="button"
                          onClick={() => props.onOpenElsewhere(doc)}
                          className="flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 text-left -outline-offset-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <VStack gap={0} className="min-w-0">
                            <Text weight="medium">{doc.filename}</Text>
                            <Text type="supporting" color="secondary">
                              {owner ? `${owner.name}, in ${folderName(doc.folderSlug)}` : folderName(doc.folderSlug)}
                            </Text>
                          </VStack>
                          {money && (
                            <Text hasTabularNumbers weight="medium">
                              {money}
                            </Text>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </VStack>
              </VStack>
            )}
          </VStack>
        )}
      </VStack>

      {dragging && (
        <VStack
          hAlign="center"
          vAlign="center"
          gap={1}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-xl border-2 border-dashed border-accent bg-surface/90"
        >
          <Text weight="semibold" size="xl">
            Drop to add to {client.name}'s inbox
          </Text>
          <Text color="secondary">PDFs, photos, spreadsheets, and text files. Up to 25 at once.</Text>
        </VStack>
      )}

      <input
        ref={fileRef}
        type="file"
        multiple
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          if (event.target.files) void onUpload([...event.target.files]);
          event.target.value = '';
        }}
      />

      <DocumentDrawer
        doc={selected}
        folders={folders}
        folderName={folderName}
        onClose={closePanel}
        notice={notice}
        onUndoNotice={notice?.before ? () => void onUndo(notice.before as DocumentRow) : null}
        onSkip={reviewLeft != null && selected ? () => onSkip(selected) : null}
        onMove={(doc, slug) => void onMove(doc, slug)}
        onConfirm={(doc) => void onConfirm(doc)}
        onDelete={(doc) => onDelete(doc)}
        reviewLeft={reviewLeft}
        offer={offer}
        onMakeRule={(scope) => void onMakeRule(scope)}
        onUndoRule={() => void onUndoRule()}
        onDismissOffer={() => selected && setDismissed((current) => new Set(current).add(selected.id))}
        onPutBack={(doc) => void onPutBack(doc)}
        clientName={client.name}
        country={client.country}
        onRename={(doc, name) => void onRename(doc, name)}
        onReady={(doc, ready) => void onReady(doc, ready)}
        aiOn={aiOn}
        onNext={selected && !selected.needsReview && nextAfterSelected ? () => advance(selected.id) : null}
      />
    </section>
  );
}
