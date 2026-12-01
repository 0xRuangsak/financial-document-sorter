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
  getClients,
  getDocuments,
  getHealth,
  getRules,
  getTaxonomy,
  moveDocument,
  restoreDocument,
  restoreSamplePile,
  sortInbox,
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
import { plural } from './labels';
import { useRoute, type View } from './route';
import { RulesPage, type NewRule } from './RulesPage';
import { CompactNav, Sidebar } from './Sidebar';

function message(err: unknown, fallback: string) {
  return err instanceof Error && err.message ? err.message : fallback;
}

function defaultView(client: Client): View {
  return client.inboxCount > 0 || client.filedCount === 0 ? { kind: 'inbox' } : { kind: 'all' };
}

export function App() {
  const [route, navigate] = useRoute();
  const [clients, setClients] = useState<Client[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [aiOn, setAiOn] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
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

  // Land on a real client and view. A client with files waiting opens on its inbox.
  useEffect(() => {
    if (!clients.length) return;
    if (!client) {
      const pick = clients.find((item) => item.inboxCount > 0) ?? clients[0];
      navigate(
        { tab: route.tab, client: pick.code, view: route.tab === 'documents' ? defaultView(pick) : null },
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
      toast({
        body:
          result.updated === 0
            ? `No filed document for ${client.name} needed to move.`
            : `Rules moved ${plural(result.updated, 'file')} for ${client.name}.`,
      });
    } catch (err) {
      toast({ body: message(err, 'Rules did not run.'), type: 'error' });
    }
  }

  return (
    <VStack minHeight="100dvh" className="bg-surface">
      <Header
        tab={route.tab}
        aiOn={aiOn}
        onTab={(tab) =>
          navigate({
            tab,
            client: route.client,
            view: tab === 'documents' && client ? defaultView(client) : null,
          })
        }
      />
      {confirm.element}
      <VStack as="main" gap={6} className="mx-auto w-full max-w-screen-2xl flex-1 px-4 py-6 md:px-8 lg:py-8">
        {loadError && (
          <Banner
            status="error"
            title="Vault cannot reach its API"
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
              onView={(view) => navigate({ tab: 'documents', client: client.code, view })}
              refreshClients={refreshClients}
              onRulesChanged={async () => setRules(await getRules())}
              confirmDelete={(doc, run) =>
                confirm.show({
                  title: `Delete ${doc.filename}?`,
                  description: 'The file is removed from Vault for good. The client still has their copy.',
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
}: {
  tab: 'documents' | 'rules';
  aiOn: boolean | null;
  onTab: (tab: 'documents' | 'rules') => void;
}) {
  return (
    <header className="border-b border-border bg-surface">
      <HStack gap={6} vAlign="center" wrap="wrap" className="mx-auto max-w-screen-2xl px-4 py-3 md:px-8">
        <HStack gap={3} vAlign="center">
          <img src="/paypers-lockup.png" alt="Paypers" className="h-7 w-auto" />
          <VStack gap={0} className="border-l border-border pl-3">
            <Text weight="semibold" display="block">
              Vault
            </Text>
            <Text type="supporting" color="secondary" display="block">
              Northline Ledger
            </Text>
          </VStack>
        </HStack>
        <TabList value={tab} onChange={(value) => onTab(value as 'documents' | 'rules')}>
          <Tab value="documents" label="Documents" />
          <Tab value="rules" label="Rules" />
        </TabList>
        {aiOn != null && (
          <Text
            type="supporting"
            color="secondary"
            className="ml-auto"
            id="ai-status"
          >
            {aiOn ? 'AI sorting is on' : 'AI is off, so rules and keywords sort'}
          </Text>
        )}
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
  onView: (view: View) => void;
  refreshClients: () => Promise<void>;
  onRulesChanged: () => Promise<void>;
  confirmDelete: (doc: DocumentRow, run: () => Promise<void>) => void;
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

/** Folder counts as of the files the run has shown so far. */
function tally(run: Run): Record<string, number> {
  const counts = { ...run.baseCounts };
  counts[INBOX] = Math.max(0, (counts[INBOX] ?? 0) - run.filed.length);
  for (const doc of run.filed) counts[doc.folderSlug] = (counts[doc.folderSlug] ?? 0) + 1;
  return counts;
}

function DocumentsPage(props: PageProps) {
  const { client, folders, rules, view, aiOn, folderName, onView, refreshClients } = props;
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [list, setList] = useState<Loaded | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<DocumentRow | null>(null);
  const [offer, setOffer] = useState<RuleOffer | null>(null);
  /** Files handled in this pass through Needs review. */
  const handled = useRef(new Set<string>());
  const openFirstReview = useRef(false);
  const [run, setRun] = useState<Run | null>(null);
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

  const params = useMemo(
    () =>
      searching
        ? { q: debounced.trim() }
        : view.kind === 'inbox'
          ? {}
          : view.kind === 'folder'
            ? { folder: view.slug }
            : view.kind === 'review'
              ? { review: true }
              : view.kind === 'saved'
                ? { rule: view.ruleId }
                : {},
    [view, debounced, searching],
  );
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
  const filedDocs = view.kind === 'all' && !searching ? docs.filter((doc) => doc.folderSlug !== INBOX) : docs;
  // On the inbox screen the folders sit under the pile and fill as the sort plays.
  const deskDocs =
    run && running ? [...run.filed, ...run.baseFiled] : view.kind === 'inbox' ? docs.filter((doc) => doc.folderSlug !== INBOX) : [];

  const filedCount = Object.entries(counts).reduce((sum, [slug, n]) => (slug === INBOX ? sum : sum + n), 0);
  const reviewing = view.kind === 'review' && !searching;
  const flagged = reviewing ? docs.filter((doc) => doc.needsReview && !handled.current.has(doc.id)) : [];
  const reviewLeft = reviewing && selected?.needsReview ? flagged.length : null;
  const nextAfterSelected = reviewing && selected ? flagged.find((doc) => doc.id !== selected.id) ?? null : null;

  // "Review N files" opens the first flagged file as soon as that list arrives.
  useEffect(() => {
    if (!openFirstReview.current || view.kind !== 'review' || list?.key !== listKey({ review: true })) return;
    openFirstReview.current = false;
    const first = list.documents.find((doc) => doc.needsReview);
    if (first) setSelected(first);
  }, [list, view]);

  // A rule offer belongs to the file it was made for.
  useEffect(() => {
    if (offer && selected?.id !== offer.docId) setOffer(null);
  }, [selected, offer]);

  function startReview() {
    handled.current = new Set();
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

  /** Move on to the next flagged file, or finish the pass. */
  function advance(doneId: string) {
    handled.current.add(doneId);
    const next = flagged.find((doc) => !handled.current.has(doc.id));
    if (next) {
      setSelected(next);
    } else {
      setSelected(null);
      toast({ body: 'All flagged files are reviewed.' });
    }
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
      const added = await uploadFiles(client.id, files);
      setRun(null);
      setQuery('');
      onView({ kind: 'inbox' });
      reload();
      void refreshClients();
      toast({ body: `Added ${plural(added.length, 'file')} to ${client.name}'s inbox.` });
    } catch (err) {
      toast({ body: message(err, 'The files were not added.'), type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function onRestorePile() {
    setBusy(true);
    try {
      const result = await restoreSamplePile(client.id);
      setRun(null);
      setSelected(null);
      onView({ kind: 'inbox' });
      reload();
      void refreshClients();
      toast({ body: `The sample pile is back: ${plural(result.added, 'file')} in the inbox.` });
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
      setSelected((current) => (current?.id === back.id ? back : current));
      track(back);
      reload();
      void refreshClients();
      toast({ body: back.folderSlug === INBOX ? `${back.filename} is back in the inbox.` : `${back.filename} is back in ${folderName(back.folderSlug)}.` });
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
      toast({
        body: `Kept in ${folderName(doc.folderSlug)}.`,
        endContent: <Button label="Undo" size="sm" variant="ghost" onClick={() => void onUndo(doc)} />,
      });
      if (reviewing) advance(doc.id);
      else setSelected(kept);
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
      toast({
        body: slug === INBOX ? `Sent ${doc.filename} back to the inbox.` : `Moved to ${folderName(slug)}.`,
        endContent: <Button label="Undo" size="sm" variant="ghost" onClick={() => void onUndo(doc)} />,
      });
      // A correction with a known vendor is worth learning from, unless a rule already covers it.
      const vendor = moved.vendor?.trim();
      const covered =
        !vendor ||
        rules.some(
          (rule) =>
            rule.field === 'vendor' &&
            rule.operator === 'contains' &&
            rule.folderSlug === slug &&
            vendor.toLowerCase().includes(rule.pattern.toLowerCase()),
        );
      const offering = slug !== INBOX && !covered;
      setOffer(offering && vendor ? { docId: moved.id, vendor, folderSlug: slug, state: 'offer' } : null);
      if (reviewing && doc.needsReview && !offering) advance(doc.id);
      else setSelected(moved);
    } catch (err) {
      toast({ body: message(err, 'The file did not move.'), type: 'error' });
    }
  }

  async function onMakeRule() {
    if (!offer) return;
    const { vendor, folderSlug } = offer;
    setOffer({ ...offer, state: 'saving' });
    try {
      await createRule({
        name: `${vendor.slice(0, 50)} goes to ${folderName(folderSlug)}`,
        clientId: null,
        field: 'vendor',
        operator: 'contains',
        pattern: vendor.slice(0, 200),
        folderSlug,
        priority: 200,
        savedSearch: false,
      });
      await props.onRulesChanged();
      setOffer((current) => (current ? { ...current, state: 'saved' } : current));
    } catch (err) {
      setOffer((current) => (current ? { ...current, state: 'offer' } : current));
      toast({ body: message(err, 'The rule was not saved.'), type: 'error' });
    }
  }

  function onDelete(doc: DocumentRow) {
    props.confirmDelete(doc, async () => {
      try {
        await deleteDocument(doc.id);
        setSelected(null);
        setRun((current) => (current ? { ...current, filed: current.filed.filter((item) => item.id !== doc.id) } : current));
        reload();
        void refreshClients();
        toast({ body: `Deleted ${doc.filename}.` });
      } catch (err) {
        toast({ body: message(err, 'The file was not deleted.'), type: 'error' });
      }
    });
  }

  const savedRule = view.kind === 'saved' ? rules.find((rule) => rule.id === view.ruleId) : undefined;
  const title = searching
    ? `Results for “${debounced.trim()}”`
    : view.kind === 'inbox'
      ? 'Inbox'
      : view.kind === 'all'
        ? 'All folders'
        : view.kind === 'review'
          ? 'Needs review'
          : view.kind === 'folder'
            ? folderName(view.slug)
            : savedRule?.name ?? 'Saved search';
  const description = searching
    ? 'File names, vendors, and the text inside every file, including the inbox.'
    : view.kind === 'review'
      ? 'Low confidence, or the AI was not sure one folder fits. Open each one and confirm or move it.'
      : view.kind === 'folder'
        ? folders.find((item) => item.slug === view.slug)?.criteria
        : view.kind === 'saved'
          ? 'Every file this rule matches, wherever it is filed.'
          : view.kind === 'all'
            ? 'Every sorted file, by folder. Open a folder, or scan the full list below.'
            : undefined;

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
          title={`Next: check the ${plural(reviewCount, 'file')} Vault was unsure about`}
          description="Keep each one where it is, or move it. One click each."
          collapsible={false}
          endContent={<Button label={`Review ${plural(reviewCount, 'file')}`} size="sm" variant="primary" onClick={startReview} />}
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
              Tax year {client.taxYear}, prepared by {client.preparer}
            </Text>
          </VStack>
          <TextInput
            label="Search this client's files"
            isLabelHidden
            type="search"
            startIcon="search"
            placeholder={`Search ${client.name}'s files`}
            value={query}
            onChange={setQuery}
            hasClear
            width="100%"
            containerClassName="w-full md:w-96"
          />
        </HStack>

        <CompactNav {...navProps} />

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
            onOpen={setSelected}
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
                <Button label="Review one by one" variant="primary" onClick={startReview} />
              ) : (
                <Button label="Add files" icon={<Icon icon="upload" />} onClick={() => fileRef.current?.click()} isDisabled={busy} />
              )}
            </HStack>
            {view.kind === 'all' && !searching && filedDocs.length > 0 && (
              <>
                <FolderGrid
                  folders={folders}
                  docs={filedDocs}
                  onOpenFolder={(slug) => navProps.onView({ kind: 'folder', slug })}
                  onOpenDoc={setSelected}
                />
                <Heading level={3}>Every file</Heading>
              </>
            )}
            <DocumentTable
              docs={filedDocs}
              showFolder={view.kind !== 'folder' || searching}
              folderName={folderName}
              onOpen={setSelected}
              empty={
                <EmptyState
                  isCompact
                  title={searching ? 'No file matches that search' : view.kind === 'review' ? 'Nothing needs review' : 'No files here yet'}
                  description={
                    searching
                      ? 'Try a vendor, an amount, or part of the file name.'
                      : view.kind === 'review'
                        ? 'Every filed document landed with confidence.'
                        : inboxCount > 0
                          ? 'Sort the inbox to fill the folders.'
                          : 'Drop files on this page to add them to the inbox.'
                  }
                />
              }
            />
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
        onClose={() => setSelected(null)}
        onMove={(doc, slug) => void onMove(doc, slug)}
        onConfirm={(doc) => void onConfirm(doc)}
        onDelete={onDelete}
        reviewLeft={reviewLeft}
        offer={offer}
        onMakeRule={() => void onMakeRule()}
        onDismissOffer={() => setOffer(null)}
        onNext={selected && !selected.needsReview && nextAfterSelected ? () => advance(selected.id) : null}
      />
    </section>
  );
}
