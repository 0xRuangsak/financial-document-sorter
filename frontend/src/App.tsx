import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyRules,
  createRule,
  deleteDocument,
  deleteRule,
  fileUrl,
  formatMoney,
  getClients,
  getDocuments,
  getHealth,
  getPile,
  getRules,
  getTaxonomy,
  moveDocument,
  sortPile,
  uploadFiles,
  type Client,
  type DocumentRow,
  type Folder,
  type Rule,
} from './api';

const primary =
  '!bg-[#444fbf] !text-white hover:!bg-[#3a44a6] !rounded-full !border-0';
const ghost = '!rounded-full !text-[#303994] hover:!bg-[#444fbf]/5';

export function App() {
  const [clients, setClients] = useState<Client[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [clientId, setClientId] = useState<string | null>(null);
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [ruleId, setRuleId] = useState<string | null>(null);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pane, setPane] = useState<'files' | 'rules'>('files');
  const [pileCount, setPileCount] = useState(0);
  const [jev, setJev] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const client = clients.find((item) => item.id === clientId) ?? null;
  const selected = docs.find((item) => item.id === selectedId) ?? null;
  const saved = rules.filter((rule) => rule.savedSearch);
  const names = useMemo(() => new Map(folders.map((item) => [item.slug, item.name])), [folders]);

  const refreshDocs = useCallback(async () => {
    if (!clientId) return;
    const result = await getDocuments(clientId, {
      q: query.trim() || undefined,
      folder: folder ?? undefined,
      rule: ruleId ?? undefined,
      review: reviewOnly || undefined,
    });
    setDocs(result.documents);
    setCounts(result.counts);
  }, [clientId, query, folder, ruleId, reviewOnly]);

  useEffect(() => {
    void (async () => {
      try {
        const [health, taxonomy, loadedClients, loadedRules] = await Promise.all([
          getHealth(),
          getTaxonomy(),
          getClients(),
          getRules(),
        ]);
        setJev(health.jevConfigured);
        setFolders(taxonomy.folders);
        setClients(loadedClients);
        setRules(loadedRules);
        const paypers = loadedClients.find((item) => item.code === 'paypers') ?? loadedClients[0];
        if (paypers) setClientId(paypers.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not reach Vault');
      }
    })();
  }, []);

  useEffect(() => {
    if (!clientId) return;
    const handle = window.setTimeout(() => {
      void refreshDocs().catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Could not load documents'),
      );
    }, 180);
    void getPile(clientId)
      .then((pile) => setPileCount(pile.files.length))
      .catch(() => setPileCount(0));
    return () => window.clearTimeout(handle);
  }, [clientId, refreshDocs]);

  function folderName(slug: string) {
    return names.get(slug) ?? slug;
  }

  async function onUpload(list: FileList | File[]) {
    if (!clientId) return;
    const files = [...list];
    if (!files.length) return;
    setBusy('Uploading');
    setError(null);
    try {
      const filed = await uploadFiles(clientId, files);
      setNotice(`Filed ${filed.length} ${filed.length === 1 ? 'file' : 'files'}.`);
      setPane('files');
      if (filed[0]) {
        setSelectedId(filed[0].id);
        setHighlight(filed[0].id);
      }
      await refreshDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(null);
    }
  }

  async function onSort() {
    if (!clientId) return;
    setBusy('Sorting the pile');
    setError(null);
    setNotice(null);
    setPane('files');
    setFolder(null);
    setRuleId(null);
    try {
      await sortPile(clientId, (event, data) => {
        if (event === 'start') {
          setDocs((current) => {
            const next = current.filter((doc) => doc.origin !== 'demo-pile');
            const nextCounts: Record<string, number> = {};
            for (const item of next) {
              nextCounts[item.folderSlug] = (nextCounts[item.folderSlug] ?? 0) + 1;
            }
            setCounts(nextCounts);
            return next;
          });
        } else if (event === 'filed') {
          const doc = JSON.parse(data) as DocumentRow;
          setDocs((current) => [doc, ...current.filter((item) => item.id !== doc.id)]);
          setCounts((current) => ({
            ...current,
            [doc.folderSlug]: (current[doc.folderSlug] ?? 0) + 1,
          }));
          setSelectedId(doc.id);
          setHighlight(doc.id);
        } else if (event === 'error') {
          throw new Error(data);
        } else if (event === 'done') {
          const payload = JSON.parse(data) as { count: number };
          setNotice(`Sorted ${payload.count} files from the year-end pile.`);
        }
      });
      await refreshDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sort failed');
    } finally {
      setBusy(null);
    }
  }

  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return (
    <div className="min-h-[100dvh] bg-white text-[#434343]">
      <header className="border-b border-[#f0f0f0]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-4 px-4 py-4 md:px-12">
          <img src="/paypers-lockup.png" alt="Paypers" className="h-8 w-auto" />
          <div className="min-w-0">
            <p className="text-[0.75rem] font-medium tracking-wide text-[#8c8c8c]">Vault</p>
            <p className="text-[1rem] font-semibold text-[#141414]">Northline Ledger</p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {jev != null && (
              <Badge
                label={jev ? 'Jev connected' : 'Keyword fallback'}
                className={
                  jev
                    ? '!bg-[#444fbf]/10 !text-[#303994]'
                    : '!bg-[#f5f5f5] !text-[#595959]'
                }
              />
            )}
            <Button
              label="Rules"
              variant="ghost"
              className={ghost}
              onClick={() => setPane(pane === 'rules' ? 'files' : 'rules')}
            />
            <Button
              label="Upload files"
              variant="secondary"
              className="!rounded-full"
              onClick={() => fileRef.current?.click()}
              isDisabled={busy != null}
            />
            {client?.code === 'paypers' && (
              <Button
                label={busy === 'Sorting the pile' ? 'Sorting' : 'Sort the year-end pile'}
                variant="primary"
                className={primary}
                isLoading={busy === 'Sorting the pile'}
                isDisabled={busy != null && busy !== 'Sorting the pile'}
                onClick={() => void onSort()}
              />
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target.files) void onUpload(event.target.files);
              event.target.value = '';
            }}
          />
        </div>
      </header>

      {error && (
        <div className="mx-auto mt-4 max-w-[1440px] px-4 md:px-12">
          <div className="rounded-[14px] border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-[#991b1b]">
            {error}
          </div>
        </div>
      )}
      {notice && (
        <div className="mx-auto mt-4 max-w-[1440px] px-4 md:px-12">
          <div className="rounded-[14px] border border-[#d9def7] bg-[#444fbf]/5 px-4 py-3 text-[#303994]">
            {notice}
          </div>
        </div>
      )}

      <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-6 md:px-12 lg:grid-cols-[240px_minmax(0,1fr)_320px]">
        <aside className="flex flex-col gap-6">
          <section>
            <p className="mb-2 text-[0.75rem] font-semibold tracking-wide text-[#8c8c8c]">Clients</p>
            <div className="flex flex-col gap-1">
              {clients.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`rounded-xl px-3 py-2 text-left ${
                    item.id === clientId ? 'bg-[#444fbf]/10 text-[#303994]' : 'hover:bg-[#f5f5f5]'
                  }`}
                  onClick={() => {
                    setClientId(item.id);
                    setFolder(null);
                    setRuleId(null);
                    setSelectedId(null);
                    setPane('files');
                  }}
                >
                  <span className="block font-semibold text-[#141414]">{item.name}</span>
                  <span className="text-[0.875rem] text-[#595959]">
                    {item.taxYear} · {item.preparer}
                  </span>
                </button>
              ))}
            </div>
          </section>
          <section>
            <p className="mb-2 text-[0.75rem] font-semibold tracking-wide text-[#8c8c8c]">Folders</p>
            <button
              type="button"
              className={`mb-1 flex w-full items-center justify-between rounded-xl px-3 py-2 text-left ${
                folder == null && !ruleId && !reviewOnly ? 'bg-[#444fbf]/10 text-[#303994]' : 'hover:bg-[#f5f5f5]'
              }`}
              onClick={() => {
                setFolder(null);
                setRuleId(null);
                setReviewOnly(false);
              }}
            >
              <span>All files</span>
              <span className="text-[0.875rem] text-[#8c8c8c]">{total}</span>
            </button>
            {folders.map((item) => (
              <button
                key={item.slug}
                type="button"
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left ${
                  folder === item.slug ? 'bg-[#444fbf]/10 text-[#303994]' : 'hover:bg-[#f5f5f5]'
                }`}
                onClick={() => {
                  setFolder(item.slug);
                  setRuleId(null);
                  setReviewOnly(false);
                  setPane('files');
                }}
              >
                <span>{item.name}</span>
                <span className="text-[0.875rem] text-[#8c8c8c]">{counts[item.slug] ?? 0}</span>
              </button>
            ))}
            <button
              type="button"
              className={`mt-1 flex w-full items-center justify-between rounded-xl px-3 py-2 text-left ${
                reviewOnly ? 'bg-[#444fbf]/10 text-[#303994]' : 'hover:bg-[#f5f5f5]'
              }`}
              onClick={() => {
                setReviewOnly(true);
                setFolder(null);
                setRuleId(null);
                setPane('files');
              }}
            >
              <span>Needs review</span>
            </button>
          </section>
          <section>
            <p className="mb-2 text-[0.75rem] font-semibold tracking-wide text-[#8c8c8c]">
              Saved searches
            </p>
            {saved.map((rule) => (
              <button
                key={rule.id}
                type="button"
                className={`mb-1 w-full rounded-xl px-3 py-2 text-left text-[0.875rem] ${
                  ruleId === rule.id ? 'bg-[#444fbf]/10 text-[#303994]' : 'hover:bg-[#f5f5f5]'
                }`}
                onClick={() => {
                  setRuleId(rule.id);
                  setFolder(null);
                  setReviewOnly(false);
                  setPane('files');
                }}
              >
                {rule.name}
              </button>
            ))}
          </section>
        </aside>

        <main
          className={`min-w-0 rounded-3xl border border-dashed px-4 py-4 ${
            over ? 'border-[#444fbf] bg-[#444fbf]/5' : 'border-[#f0f0f0]'
          }`}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            void onUpload(event.dataTransfer.files);
          }}
        >
          {pane === 'rules' ? (
            <RulesPane
              client={client}
              folders={folders}
              rules={rules}
              busy={busy}
              onCreate={async (input) => {
                setBusy('Saving rule');
                setError(null);
                try {
                  await createRule(input);
                  setRules(await getRules());
                  setNotice('Rule saved. It files the next document, and Apply rules moves files already here.');
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not save the rule');
                } finally {
                  setBusy(null);
                }
              }}
              onDelete={async (id) => {
                await deleteRule(id);
                setRules(await getRules());
                if (ruleId === id) setRuleId(null);
              }}
              onApply={async () => {
                if (!clientId) return;
                setBusy('Applying rules');
                setError(null);
                try {
                  const result = await applyRules(clientId);
                  setNotice(
                    result.updated === 0
                      ? 'No filed document matched a different rule.'
                      : `Moved ${result.updated} ${result.updated === 1 ? 'file' : 'files'} with rules.`,
                  );
                  await refreshDocs();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Could not apply rules');
                } finally {
                  setBusy(null);
                }
              }}
            />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <Heading level={2} className="!text-[#141414]">
                    {client?.name ?? 'Vault'}
                  </Heading>
                  <p className="text-[0.875rem] text-[#595959]">
                    {client?.code === 'paypers'
                      ? `Year-end pile holds ${pileCount} files. Sort them into these folders.`
                      : 'Already sorted for this client. Search or open a folder.'}
                  </p>
                </div>
                <div className="w-full max-w-sm">
                  <TextInput
                    label="Search files"
                    isLabelHidden
                    placeholder="Search filename, text, or vendor"
                    value={query}
                    onChange={setQuery}
                  />
                </div>
              </div>
              {docs.length === 0 ? (
                <div className="rounded-[14px] border border-[#d9def7] bg-[#444fbf]/5 px-5 py-8">
                  <p className="font-semibold text-[#141414]">Nothing in this view yet.</p>
                  <p className="mt-1 max-w-[62ch] text-[#434343]">
                    Drop PDFs and images here, or sort the Paypers Studio pile. Rules run first.
                    Jev classifies what the rules do not claim. Keywords file the document if Jev
                    cannot be reached.
                  </p>
                </div>
              ) : (
                <ul className="flex flex-col gap-2">
                  {docs.map((doc) => (
                    <li key={doc.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(doc.id)}
                        className={`grid w-full grid-cols-[minmax(0,1.4fr)_auto_auto] items-center gap-3 rounded-2xl border border-[#f0f0f0] bg-white px-4 py-3 text-left shadow-[0px_0px_32px_0px_rgba(101,136,220,0.1)] ${
                          selectedId === doc.id || highlight === doc.id ? 'ring-2 ring-[#6588DC]' : ''
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-[#141414]">{doc.filename}</span>
                          <span className="block truncate text-[0.875rem] text-[#595959]">
                            {doc.vendor || doc.excerpt || 'No extracted text'}
                          </span>
                        </span>
                        <span className="text-[0.875rem] text-[#595959]">{folderName(doc.folderSlug)}</span>
                        <span className="text-right">
                          <span
                            className={`block font-semibold ${
                              doc.folderSlug === 'income' ? 'text-[#43a824]' : 'text-[#141414]'
                            }`}
                          >
                            {formatMoney(doc.amountCents, doc.folderSlug === 'income')?.text ?? '—'}
                          </span>
                          <span className="text-[0.75rem] text-[#8c8c8c]">
                            {Math.round(doc.confidence * 100)}% · {doc.classifier}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </main>

        <Detail
          doc={selected}
          folders={folders}
          onMove={async (id, slug) => {
            const next = await moveDocument(id, slug);
            setDocs((current) => current.map((item) => (item.id === id ? next : item)));
            await refreshDocs();
          }}
          onDelete={async (id) => {
            if (!window.confirm('Remove this file from the vault?')) return;
            await deleteDocument(id);
            setSelectedId(null);
            await refreshDocs();
          }}
        />
      </div>
    </div>
  );
}

function Detail({
  doc,
  folders,
  onMove,
  onDelete,
}: {
  doc: DocumentRow | null;
  folders: Folder[];
  onMove: (id: string, slug: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [slug, setSlug] = useState('');
  useEffect(() => {
    setSlug(doc?.folderSlug ?? '');
  }, [doc?.id, doc?.folderSlug]);
  if (!doc) {
    return (
      <Card padding={4} className="h-fit !rounded-2xl !shadow-[0px_0px_32px_0px_rgba(101,136,220,0.1)]">
        <p className="font-semibold text-[#141414]">Document</p>
        <p className="mt-1 text-[0.875rem] text-[#595959]">
          Select a file to see why it was filed, then move it if the folder is wrong.
        </p>
      </Card>
    );
  }
  const probs = Object.entries(doc.probabilities ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const previewable = doc.mime.startsWith('image/') || doc.mime === 'application/pdf' || doc.mime.startsWith('text/');
  return (
    <Card padding={4} className="h-fit !rounded-2xl !shadow-[0px_0px_32px_0px_rgba(101,136,220,0.1)]">
      <p className="break-words font-semibold text-[#141414]">{doc.filename}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Badge label={doc.classifier} className="!bg-[#444fbf]/10 !text-[#303994]" />
        {doc.needsReview && <Badge label="Needs review" variant="error" />}
      </div>
      <p className="mt-3 text-[0.875rem] text-[#595959]">{doc.detail}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-[0.875rem]">
        <div>
          <dt className="text-[#8c8c8c]">Vendor</dt>
          <dd className="text-[#141414]">{doc.vendor ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-[#8c8c8c]">Amount</dt>
          <dd className={doc.folderSlug === 'income' ? 'font-semibold text-[#43a824]' : 'text-[#141414]'}>
            {formatMoney(doc.amountCents, false)?.text ?? '—'}
          </dd>
        </div>
        <div>
          <dt className="text-[#8c8c8c]">Date</dt>
          <dd className="text-[#141414]">{doc.docDate ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-[#8c8c8c]">Confidence</dt>
          <dd className="text-[#141414]">{Math.round(doc.confidence * 100)}%</dd>
        </div>
      </dl>
      {probs.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1">
          {probs.map(([key, value]) => (
            <li key={key} className="grid grid-cols-[1fr_auto] gap-2 text-[0.75rem] text-[#595959]">
              <span>{folders.find((item) => item.slug === key)?.name ?? key}</span>
              <span>{Math.round(value * 100)}%</span>
            </li>
          ))}
        </ul>
      )}
      <label className="mt-4 block text-[0.875rem] text-[#595959]" htmlFor="move-folder">
        Move to
        <select
          id="move-folder"
          className="mt-1 w-full rounded-xl border border-[#f0f0f0] bg-white px-3 py-2 text-[#141414] focus:outline focus:outline-2 focus:outline-[#444fbf]"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
        >
          {folders.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-3 flex gap-2">
        <Button
          label="Move"
          variant="primary"
          className={primary}
          onClick={() => void onMove(doc.id, slug)}
          isDisabled={slug === doc.folderSlug}
        />
        <Button label="Remove" variant="destructive" onClick={() => void onDelete(doc.id)} />
      </div>
      <div className="mt-4 overflow-hidden rounded-2xl border border-[#f0f0f0]">
        {doc.mime.startsWith('image/') && (
          <img src={fileUrl(doc.id)} alt="" className="max-h-80 w-full object-contain bg-[#f5f5f5]" />
        )}
        {doc.mime === 'application/pdf' && (
          <iframe title={doc.filename} src={fileUrl(doc.id)} className="h-80 w-full bg-[#f5f5f5]" />
        )}
        {doc.mime.startsWith('text/') && (
          <p className="max-h-80 overflow-auto whitespace-pre-wrap p-3 text-[0.875rem]">{doc.excerpt}</p>
        )}
        {!previewable && (
          <p className="p-3 text-[0.875rem] text-[#595959]">
            This file type is stored and searchable by name. There is no preview.
          </p>
        )}
      </div>
    </Card>
  );
}

function RulesPane({
  client,
  folders,
  rules,
  busy,
  onCreate,
  onDelete,
  onApply,
}: {
  client: Client | null;
  folders: Folder[];
  rules: Rule[];
  busy: string | null;
  onCreate: (input: {
    name: string;
    clientId: string | null;
    field: string;
    operator: string;
    pattern: string;
    folderSlug: string;
    priority: number;
    savedSearch: boolean;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onApply: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [field, setField] = useState('vendor');
  const [operator, setOperator] = useState('contains');
  const [pattern, setPattern] = useState('');
  const [folderSlug, setFolderSlug] = useState('expenses');
  const [priority, setPriority] = useState('100');
  const [savedSearch, setSavedSearch] = useState(true);
  const [scope, setScope] = useState<'firm' | 'client'>('firm');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Heading level={2} className="!text-[#141414]">
            Rules
          </Heading>
          <p className="max-w-[62ch] text-[0.875rem] text-[#595959]">
            A matching rule files the document and Jev is not asked. Higher priority wins.
            Saved searches use the same pattern.
          </p>
        </div>
        <Button
          label="Apply rules"
          variant="primary"
          className={primary}
          isLoading={busy === 'Applying rules'}
          onClick={() => void onApply()}
        />
      </div>
      <ul className="flex flex-col gap-2">
        {rules.map((rule) => (
          <li
            key={rule.id}
            className="flex items-start justify-between gap-3 rounded-2xl border border-[#f0f0f0] px-4 py-3"
          >
            <div className="min-w-0">
              <p className="font-semibold text-[#141414]">{rule.name}</p>
              <p className="break-all text-[0.875rem] text-[#595959]">
                {rule.field} {rule.operator} “{rule.pattern}” → {rule.folderSlug} · priority {rule.priority}
                {rule.savedSearch ? ' · saved search' : ''}
                {rule.clientId ? ' · this client' : ' · whole firm'}
              </p>
            </div>
            <div className="shrink-0">
              <Button label="Delete" variant="ghost" className={ghost} onClick={() => void onDelete(rule.id)} />
            </div>
          </li>
        ))}
      </ul>
      <form
        className="grid gap-3 rounded-2xl border border-[#f0f0f0] p-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void onCreate({
            name,
            clientId: scope === 'client' ? client?.id ?? null : null,
            field,
            operator,
            pattern,
            folderSlug,
            priority: Number(priority) || 100,
            savedSearch,
          });
          setName('');
          setPattern('');
        }}
      >
        <TextInput label="Rule name" value={name} onChange={setName} />
        <TextInput label="Pattern" value={pattern} onChange={setPattern} placeholder="Staples or (?i)w-?2" />
        <label className="text-[0.875rem] text-[#595959]">
          Field
          <select className="mt-1 w-full rounded-xl border border-[#f0f0f0] px-3 py-2" value={field} onChange={(e) => setField(e.target.value)}>
            <option value="vendor">Vendor</option>
            <option value="filename">Filename</option>
            <option value="text">Text</option>
          </select>
        </label>
        <label className="text-[0.875rem] text-[#595959]">
          Operator
          <select className="mt-1 w-full rounded-xl border border-[#f0f0f0] px-3 py-2" value={operator} onChange={(e) => setOperator(e.target.value)}>
            <option value="contains">Contains</option>
            <option value="matches">Matches pattern</option>
          </select>
        </label>
        <label className="text-[0.875rem] text-[#595959]">
          Folder
          <select className="mt-1 w-full rounded-xl border border-[#f0f0f0] px-3 py-2" value={folderSlug} onChange={(e) => setFolderSlug(e.target.value)}>
            {folders.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <TextInput label="Priority" value={priority} onChange={setPriority} />
        <label className="flex items-center gap-2 text-[0.875rem] text-[#434343]">
          <input type="checkbox" checked={savedSearch} onChange={(e) => setSavedSearch(e.target.checked)} />
          Also a saved search
        </label>
        <label className="flex items-center gap-2 text-[0.875rem] text-[#434343]">
          <input
            type="checkbox"
            checked={scope === 'client'}
            onChange={(e) => setScope(e.target.checked ? 'client' : 'firm')}
          />
          Only {client?.name ?? 'this client'}
        </label>
        <div className="md:col-span-2">
          <Button label="Save rule" type="submit" variant="primary" className={primary} isDisabled={!name.trim() || !pattern.trim()} />
        </div>
      </form>
    </div>
  );
}
