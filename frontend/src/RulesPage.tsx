import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { previewRule, type Client, type Folder, type Rule, type RulePreview } from './api';
import { Confidence } from './Confidence';
import { ruleSentence } from './labels';

export interface NewRule {
  name: string;
  clientId: string | null;
  field: string;
  operator: string;
  pattern: string;
  folderSlug: string;
  priority: number;
  savedSearch: boolean;
}

interface Props {
  rules: Rule[];
  folders: Folder[];
  clients: Client[];
  client: Client | null;
  folderName: (slug: string) => string;
  onClient: (code: string) => void;
  onCreate: (rule: NewRule) => Promise<boolean>;
  onUpdate: (id: string, rule: NewRule) => Promise<boolean>;
  onDelete: (rule: Rule) => void;
  onRerun: () => Promise<void>;
  aiOn: boolean | null;
}

const fieldOptions = [
  { value: 'vendor', label: 'the vendor', description: 'The business name found on the document' },
  { value: 'filename', label: 'the file name', description: 'What the client called the file' },
  { value: 'text', label: 'the text', description: 'Any words inside the document' },
];

const operatorOptions = [
  { value: 'contains', label: 'contains', description: 'Plain words. Capital letters do not matter.' },
  { value: 'matches', label: 'matches the pattern', description: 'A regular expression, for advanced rules' },
];

export function RulesPage(props: Props) {
  const { rules, clients, client, folderName } = props;
  const [rerunning, setRerunning] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);
  const formRef = useRef<HTMLElement>(null);
  const clientName = (id: string | null) => clients.find((item) => item.id === id)?.name ?? 'one client';

  return (
    <VStack gap={8} className="mx-auto w-full max-w-4xl">
      <VStack gap={2}>
        <Heading level={1}>Rules</Heading>
        <Text color="secondary" display="block" className="max-w-prose">
          A rule tells Clerkbox where a kind of document always goes, so your practice's habits win
          {props.aiOn ? ' over the AI' : ''}. The same rule is also a search: put it in the sidebar under “Files by rule” to
          list every file it matches, filed or not.
        </Text>
      </VStack>

      <VStack as="section" gap={3} aria-labelledby="rules-list">
        <HStack gap={3} wrap="wrap" vAlign="end" className="justify-between">
          <Heading level={2} id="rules-list">
            {rules.length === 1 ? '1 rule' : `${rules.length} rules`}
          </Heading>
        </HStack>
        {rules.length === 0 ? (
          <Text color="secondary">No rules yet. Clerkbox sorts every file on its own until you add one.</Text>
        ) : (
          <VStack as="ul" gap={0} className="divide-y divide-border rounded-lg border border-border">
            {rules.map((rule) => (
              <HStack as="li" key={rule.id} gap={4} vAlign="start" className="justify-between px-4 py-3.5">
                <VStack gap={1.5} className="min-w-0">
                  <Text weight="semibold" display="block">
                    {rule.name}
                  </Text>
                  <Text display="block" wordBreak="break-word">
                    {ruleSentence(rule, folderName(rule.folderSlug))}
                  </Text>
                  {rule.operator === 'matches' && (
                    <details className="text-sm text-secondary">
                      <summary className="w-fit cursor-pointer rounded-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent">
                        Show pattern
                      </summary>
                      <Text type="supporting" color="secondary" display="block" wordBreak="break-all" className="mt-1 font-mono">
                        {rule.pattern}
                      </Text>
                    </details>
                  )}
                  <HStack gap={1.5} wrap="wrap">
                    <Token size="sm" label={rule.clientId ? `Only ${clientName(rule.clientId)}` : 'All clients'} />
                    {rule.savedSearch && <Token size="sm" color="blue" label="In the sidebar" />}
                  </HStack>
                </VStack>
                <HStack gap={1} className="shrink-0">
                  <Button
                    label="Edit"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditing(rule);
                      window.requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
                    }}
                  />
                  <Button label="Delete" variant="ghost" size="sm" onClick={() => props.onDelete(rule)} />
                </HStack>
              </HStack>
            ))}
          </VStack>
        )}
      </VStack>

      <section ref={formRef} aria-label={editing ? 'Edit rule' : 'New rule'}>
        <RuleForm key={editing?.id ?? 'new'} {...props} editing={editing} onDone={() => setEditing(null)} />
      </section>

      <Card padding={5} variant="muted">
        <VStack gap={3}>
          <Heading level={2}>Use rules on files already filed</Heading>
          <Text color="secondary" display="block" className="max-w-prose">
            New rules only touch files sorted from now on. Re-run them to move filed documents that a rule now claims.
            Files you moved by hand stay where you put them.
          </Text>
          <HStack gap={3} wrap="wrap" vAlign="end">
            <Selector
              label="Client"
              value={client?.code}
              options={clients.map((item) => ({ value: item.code, label: item.name }))}
              onChange={(code) => code && props.onClient(code)}
              width={240}
            />
            <Button
              label={`Re-run rules for ${client?.name ?? 'this client'}`}
              isLoading={rerunning}
              isDisabled={!client}
              onClick={async () => {
                setRerunning(true);
                try {
                  await props.onRerun();
                } finally {
                  setRerunning(false);
                }
              }}
            />
          </HStack>
        </VStack>
      </Card>
    </VStack>
  );
}

function RuleForm({
  folders,
  clients,
  client,
  folderName,
  onCreate,
  onUpdate,
  editing,
  onDone,
}: Props & { editing: Rule | null; onDone: () => void }) {
  const [field, setField] = useState(editing?.field ?? 'vendor');
  const [operator, setOperator] = useState(editing?.operator ?? 'contains');
  const [pattern, setPattern] = useState(editing?.pattern ?? '');
  const [folderSlug, setFolderSlug] = useState(editing?.folderSlug ?? 'expenses');
  const [name, setName] = useState(editing?.name ?? '');
  const [scope, setScope] = useState<'firm' | 'client'>(editing?.clientId ? 'client' : 'firm');
  const [priority, setPriority] = useState(String(editing?.priority ?? 100));
  const [savedSearch, setSavedSearch] = useState(editing?.savedSearch ?? true);
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  const trimmed = pattern.trim();
  const previewClient = scope === 'client' ? (editing?.clientId ?? client?.id ?? null) : null;
  const [preview, setPreview] = useState<RulePreview | null>(null);
  const [previewing, setPreviewing] = useState(false);

  // Live preview: what this rule would match and move, before it is saved.
  useEffect(() => {
    if (!trimmed) {
      setPreview(null);
      return;
    }
    const controller = new AbortController();
    setPreviewing(true);
    const handle = window.setTimeout(() => {
      previewRule({ clientId: previewClient, field, operator, pattern: trimmed, folderSlug }, controller.signal)
        .then((result) => {
          setPreview(result);
          setPreviewing(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) setPreviewing(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(handle);
      controller.abort();
    };
  }, [trimmed, field, operator, folderSlug, previewClient]);
  const autoName = trimmed ? `${trimmed} goes to ${folderName(folderSlug)}` : '';
  const priorityNumber = Number(priority);
  const priorityOk = priority.trim() !== '' && Number.isInteger(priorityNumber) && priorityNumber >= 0 && priorityNumber <= 1000;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (!trimmed || !priorityOk) return;
    setSaving(true);
    const input: NewRule = {
      name: name.trim() || autoName,
      // Editing keeps the rule's own client unless the preparer changes the scope.
      clientId: scope === 'client' ? (editing?.clientId ?? client?.id ?? null) : null,
      field,
      operator,
      pattern: trimmed,
      folderSlug,
      priority: priorityNumber,
      savedSearch,
    };
    const ok = editing ? await onUpdate(editing.id, input) : await onCreate(input);
    setSaving(false);
    if (ok) {
      setPattern('');
      setName('');
      setTried(false);
      onDone();
    }
  }

  return (
    <Card padding={5} elevation="low">
      <form onSubmit={submit} noValidate>
        <VStack gap={5}>
          <VStack gap={1}>
            <Heading level={2}>{editing ? `Edit “${editing.name}”` : 'New rule'}</Heading>
            <Text color="secondary">Read it as a sentence: look at this, and if it matches, file it there.</Text>
          </VStack>

          <section aria-label="Rule" className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
            <Selector label="Look at" value={field} options={fieldOptions} onChange={(v) => v && setField(v)} width="100%" />
            <Selector label="Match when it" value={operator} options={operatorOptions} onChange={(v) => v && setOperator(v)} width="100%" />
            <TextInput
              label={operator === 'matches' ? 'Pattern' : 'Words'}
              placeholder={operator === 'matches' ? 'For example (?i)w-?2' : 'For example, Staples'}
              value={pattern}
              onChange={setPattern}
              status={tried && !trimmed ? { type: 'error', message: 'Type what the rule should look for.' } : undefined}
            />
            <Selector
              label="File it in"
              value={folderSlug}
              options={folders.map((item) => ({ value: item.slug, label: item.name }))}
              onChange={(v) => v && setFolderSlug(v)}
              width="100%"
            />
          </section>

          <RulePreviewPanel
            preview={preview}
            busy={previewing}
            hasPattern={trimmed.length > 0}
            folder={folderName(folderSlug)}
            folderName={folderName}
            clientName={(id) => clients.find((item) => item.id === id)?.name ?? ''}
            scopeLabel={previewClient ? clients.find((item) => item.id === previewClient)?.name ?? 'this client' : 'all clients'}
          />

          <section aria-label="Details" className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            <TextInput
              label="Name"
              isOptional
              placeholder={autoName || 'For example, Staples goes to Expenses'}
              description="Shown next to every file this rule sorts."
              value={name}
              onChange={setName}
            />
            <VStack gap={1.5}>
              <Text weight="medium" display="block">
                Applies to
              </Text>
              <SegmentedControl label="Applies to" value={scope} onChange={(v) => setScope(v as 'firm' | 'client')}>
                <SegmentedControlItem value="firm" label="All clients" />
                <SegmentedControlItem value="client" label={client ? `Only ${client.name}` : 'This client'} />
              </SegmentedControl>
            </VStack>
            <CheckboxInput
              label="Show its files in the sidebar"
              description="Lists it under “Files by rule”, where one click shows every file it matches."
              value={savedSearch}
              onChange={setSavedSearch}
            />
          </section>

          {more ? (
            <section aria-label="More options" className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
              <TextInput
                label="Priority"
                description="When two rules match the same file, the higher number wins. Most rules never need this."
                value={priority}
                onChange={setPriority}
                status={!priorityOk ? { type: 'error', message: 'Use a whole number from 0 to 1000.' } : undefined}
              />
            </section>
          ) : (
            <HStack>
              <Button label="More options" variant="ghost" size="sm" onClick={() => setMore(true)} />
            </HStack>
          )}

          <HStack gap={2}>
            <Button label={editing ? 'Save changes' : 'Save rule'} type="submit" variant="primary" isLoading={saving} />
            {editing && <Button label="Cancel" variant="ghost" onClick={onDone} />}
          </HStack>
        </VStack>
      </form>
    </Card>
  );
}

const effectWords: Record<string, string> = {
  move: 'would move',
  already: 'already there',
  waiting: 'in the inbox',
  kept: 'you moved it; stays',
};

/** What the rule would do, shown as it is typed: the same rule files and searches. */
function RulePreviewPanel({
  preview,
  busy,
  hasPattern,
  folder,
  folderName,
  clientName,
  scopeLabel,
}: {
  preview: RulePreview | null;
  busy: boolean;
  hasPattern: boolean;
  folder: string;
  folderName: (slug: string) => string;
  clientName: (id: string) => string;
  scopeLabel: string;
}) {
  return (
    <VStack gap={3} className="rounded-lg border border-border bg-muted/40 p-4" aria-live="polite" aria-busy={busy}>
      <Text weight="semibold" display="block">
        Preview
      </Text>
      {!hasPattern ? (
        <Text color="secondary" display="block">
          Type what the rule looks for and Clerkbox shows every file it matches in {scopeLabel}, before you save.
        </Text>
      ) : preview?.error ? (
        <Text display="block" className="text-on-danger-muted">
          That pattern does not work yet: {preview.error}
        </Text>
      ) : preview == null ? (
        <Text color="secondary">Looking…</Text>
      ) : preview.matched === 0 ? (
        <Text color="secondary" display="block">
          No file in {scopeLabel} matches yet. It will still file new uploads that match.
        </Text>
      ) : (
        <>
          <Text display="block">
            Matches <Text weight="semibold">{preview.matched === 1 ? '1 file' : `${preview.matched} files`}</Text> in {scopeLabel}.{' '}
            {preview.wouldMove > 0 && (
              <>
                Re-running rules would move <Text weight="semibold">{preview.wouldMove}</Text> to {folder}.{' '}
              </>
            )}
            {preview.waiting > 0 && <>{preview.waiting} waiting in the inbox will go to {folder} when sorted. </>}
            {preview.keptByHand > 0 && <>{preview.keptByHand} you moved by hand will stay where you put them.</>}
          </Text>
          <VStack as="ul" gap={0} className="divide-y divide-border rounded-md border border-border bg-surface">
            {preview.documents.map((doc) => (
              <HStack as="li" key={doc.id} gap={3} wrap="wrap" vAlign="center" className="justify-between px-3 py-2">
                <VStack gap={0} className="min-w-0">
                  <Text weight="medium" maxLines={1}>
                    {doc.filename}
                  </Text>
                  <Text type="supporting" color="secondary" maxLines={1}>
                    {clientName(doc.clientId)} · {doc.folderSlug === 'inbox' ? 'Inbox' : folderName(doc.folderSlug)}
                    {doc.vendor ? ` · ${doc.vendor}` : ''}
                  </Text>
                </VStack>
                <HStack gap={2} vAlign="center">
                  {doc.folderSlug !== 'inbox' && <Confidence doc={doc} />}
                  <Token size="sm" color={doc.effect === 'move' ? 'teal' : 'default'} label={effectWords[doc.effect] ?? doc.effect} />
                </HStack>
              </HStack>
            ))}
          </VStack>
          {preview.matched > preview.documents.length && (
            <Text type="supporting" color="secondary">
              And {preview.matched - preview.documents.length} more.
            </Text>
          )}
        </>
      )}
    </VStack>
  );
}
