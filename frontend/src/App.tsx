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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  restoreSamplePile,
  sortInbox,
  uploadFiles,
  type Client,
  type DocumentList,
  type DocumentRow,
  type Folder,
  type Rule,
} from './api';
import { DocumentDrawer } from './DocumentDrawer';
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
  confirmDelete: (doc: DocumentRow, run: () => Promise<void>) => void;
}

const STAGGER_MS = 260;

function DocumentsPage(props: PageProps) {
  const { client, folders, rules, view, aiOn, folderName, onView, refreshClients } = props;
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [list, setList] = useState<DocumentList | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [selected, setSelected] = useState<DocumentRow | null>(null);
  const [run, setRun] = useState<SortRun | null>(null);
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

  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(query), 200);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    if (sortingRef.current) return;
    let cancelled = false;
    const params = searching
      ? { q: debounced.trim() }
      : view.kind === 'inbox'
        ? { folder: INBOX }
        : view.kind === 'folder'
          ? { folder: view.slug }
          : view.kind === 'review'
            ? { review: true }
            : view.kind === 'saved'
              ? { rule: view.ruleId }
              : {};
    getDocuments(client.id, params)
      .then((result) => {
        if (cancelled) return;
        setList(result);
        setListError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setListError(message(err, 'The files did not load.'));
      });
    return () => {
      cancelled = true;
    };
  }, [client.id, view, debounced, searching, version]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    },
    [],
  );

  const counts = list?.counts ?? {};
  const reviewCount = list?.reviewCount ?? client.reviewCount;
  const inboxCount = counts[INBOX] ?? client.inboxCount;
  const docs = list?.documents ?? [];
  const waiting = view.kind === 'inbox' && !searching ? docs.filter((doc) => doc.folderSlug === INBOX && !run?.filed.some((f) => f.id === doc.id)) : [];
  const filedDocs = view.kind === 'all' && !searching ? docs.filter((doc) => doc.folderSlug !== INBOX) : docs;

  function bump(slug: string) {
    setBumped(null);
    window.requestAnimationFrame(() => setBumped(slug));
  }

  function applyEvent(event: string, data: string) {
    if (event === 'filed') {
      const doc = JSON.parse(data) as DocumentRow;
      setRun((current) =>
        current ? { ...current, leaving: [...current.leaving, doc.id] } : current,
      );
      window.setTimeout(() => {
        setRun((current) =>
          current
            ? { ...current, leaving: current.leaving.filter((id) => id !== doc.id), filed: [doc, ...current.filed] }
            : current,
        );
        setList((current) =>
          current
            ? {
                ...current,
                counts: {
                  ...current.counts,
                  [INBOX]: Math.max(0, (current.counts[INBOX] ?? 1) - 1),
                  [doc.folderSlug]: (current.counts[doc.folderSlug] ?? 0) + 1,
                },
                reviewCount: current.reviewCount + (doc.needsReview ? 1 : 0),
              }
            : current,
        );
        bump(doc.folderSlug);
      }, 300);
    } else if (event === 'done') {
      window.setTimeout(() => {
        sortingRef.current = false;
        setRun((current) => (current ? { ...current, running: false } : current));
        setBusy(false);
        void refreshClients();
        reload();
      }, 320);
    } else if (event === 'error') {
      sortingRef.current = false;
      setRun((current) => (current ? { ...current, running: false } : current));
      setBusy(false);
      toast({ body: data, type: 'error' });
      reload();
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
    try {
      // Show the pile first, then file it, so the room sees it leave.
      const inbox = await getDocuments(client.id, { folder: INBOX });
      sortingRef.current = true;
      setList(inbox);
      setRun({ total: inbox.documents.length, filed: [], leaving: [], running: true });
      if (view.kind !== 'inbox') onView({ kind: 'inbox' });
      queueRef.current = [];
      if (!timerRef.current) timerRef.current = window.setInterval(drain, STAGGER_MS);
      await sortInbox(client.id, (event, data) => {
        if (event === 'start') return;
        queueRef.current.push({ event, data });
      });
    } catch (err) {
      sortingRef.current = false;
      setBusy(false);
      setRun((current) => (current ? { ...current, running: false } : current));
      toast({ body: message(err, 'The inbox was not sorted.'), type: 'error' });
      reload();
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

  async function onMove(doc: DocumentRow, slug: string) {
    try {
      const moved = await moveDocument(doc.id, slug);
      setSelected(moved);
      setRun((current) =>
        current ? { ...current, filed: current.filed.map((item) => (item.id === moved.id ? moved : item)) } : current,
      );
      reload();
      void refreshClients();
      const from = doc.folderSlug;
      toast({
        body: slug === INBOX ? `Sent ${doc.filename} back to the inbox.` : `Moved to ${folderName(slug)}.`,
        endContent: (
          <Button
            label="Undo"
            size="sm"
            variant="ghost"
            onClick={async () => {
              const back = await moveDocument(doc.id, from);
              setSelected((current) => (current?.id === back.id ? back : current));
              reload();
              void refreshClients();
            }}
          />
        ),
      });
    } catch (err) {
      toast({ body: message(err, 'The file did not move.'), type: 'error' });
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
            onReview={() => navProps.onView({ kind: 'review' })}
            onAll={() => navProps.onView({ kind: 'all' })}
          />
        ) : (
          <VStack gap={4}>
            {inboxCount > 0 && !searching && (
              <Banner
                status="info"
                title={`${plural(inboxCount, 'file')} ${inboxCount === 1 ? 'is' : 'are'} waiting in the inbox`}
                description="They are not in any folder yet."
                collapsible={false}
                endContent={
                  <HStack gap={2}>
                    <Button label="Open inbox" size="sm" variant="ghost" onClick={() => navProps.onView({ kind: 'inbox' })} />
                    <Button label={`Sort ${plural(inboxCount, 'file')}`} size="sm" variant="primary" onClick={() => void onSort()} />
                  </HStack>
                }
              />
            )}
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
              <Button label="Add files" icon={<Icon icon="upload" />} onClick={() => fileRef.current?.click()} isDisabled={busy} />
            </HStack>
            {view.kind === 'all' && !searching && filedDocs.length > 0 && (
              <>
                <FolderGrid folders={folders} docs={filedDocs} onOpen={(slug) => navProps.onView({ kind: 'folder', slug })} />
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
        onDelete={onDelete}
      />
    </section>
  );
}
