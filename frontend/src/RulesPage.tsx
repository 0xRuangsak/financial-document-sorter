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
import { useState, type FormEvent } from 'react';
import type { Client, Folder, Rule } from './api';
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
  onDelete: (rule: Rule) => void;
  onRerun: () => Promise<void>;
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
  const clientName = (id: string | null) => clients.find((item) => item.id === id)?.name ?? 'one client';

  return (
    <VStack gap={8} className="mx-auto w-full max-w-4xl">
      <VStack gap={2}>
        <Heading level={1}>Rules</Heading>
        <Text color="secondary" display="block" className="max-w-prose">
          A rule files a document before the AI sees it, so the firm's habits always win. When more than one rule
          matches, the one with the highest priority decides. A rule can also sit in the sidebar as a saved search that
          finds every file it matches.
        </Text>
      </VStack>

      <VStack as="section" gap={3} aria-labelledby="rules-list">
        <HStack gap={3} wrap="wrap" vAlign="end" className="justify-between">
          <Heading level={2} id="rules-list">
            {rules.length === 1 ? '1 rule' : `${rules.length} rules`}
          </Heading>
        </HStack>
        {rules.length === 0 ? (
          <Text color="secondary">No rules yet. Every file goes to the AI, or to keywords when the AI is off.</Text>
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
                  <HStack gap={1.5} wrap="wrap">
                    <Token size="sm" label={rule.clientId ? `Only ${clientName(rule.clientId)}` : 'All clients'} />
                    <Token size="sm" label={`Priority ${rule.priority}`} />
                    {rule.savedSearch && <Token size="sm" color="blue" label="Saved search" />}
                  </HStack>
                </VStack>
                <Button label="Delete" variant="ghost" size="sm" onClick={() => props.onDelete(rule)} />
              </HStack>
            ))}
          </VStack>
        )}
      </VStack>

      <NewRuleForm {...props} />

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

function NewRuleForm({ folders, client, folderName, onCreate }: Props) {
  const [field, setField] = useState('vendor');
  const [operator, setOperator] = useState('contains');
  const [pattern, setPattern] = useState('');
  const [folderSlug, setFolderSlug] = useState('expenses');
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'firm' | 'client'>('firm');
  const [priority, setPriority] = useState('100');
  const [savedSearch, setSavedSearch] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  const trimmed = pattern.trim();
  const autoName = trimmed ? `${trimmed} goes to ${folderName(folderSlug)}` : '';
  const priorityNumber = Number(priority);
  const priorityOk = priority.trim() !== '' && Number.isInteger(priorityNumber) && priorityNumber >= 0 && priorityNumber <= 1000;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (!trimmed || !priorityOk) return;
    setSaving(true);
    const ok = await onCreate({
      name: name.trim() || autoName,
      clientId: scope === 'client' ? client?.id ?? null : null,
      field,
      operator,
      pattern: trimmed,
      folderSlug,
      priority: priorityNumber,
      savedSearch,
    });
    setSaving(false);
    if (ok) {
      setPattern('');
      setName('');
      setTried(false);
    }
  }

  return (
    <Card padding={5} elevation="low">
      <form onSubmit={submit} noValidate>
        <VStack gap={5}>
          <VStack gap={1}>
            <Heading level={2}>New rule</Heading>
            <Text color="secondary">Read it as a sentence: look at this, and if it matches, file it there.</Text>
          </VStack>

          <section aria-label="Rule" className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
            <Selector label="Look at" value={field} options={fieldOptions} onChange={(v) => v && setField(v)} width="100%" />
            <Selector label="Match when it" value={operator} options={operatorOptions} onChange={(v) => v && setOperator(v)} width="100%" />
            <TextInput
              label={operator === 'matches' ? 'Pattern' : 'Words'}
              placeholder={operator === 'matches' ? '(?i)w-?2' : 'Staples'}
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

          <section aria-label="Details" className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            <TextInput
              label="Name"
              isOptional
              placeholder={autoName || 'Staples goes to Expenses'}
              description="Shown next to every file this rule sorts."
              value={name}
              onChange={setName}
            />
            <TextInput
              label="Priority"
              description="0 to 1000. Higher wins when two rules match."
              value={priority}
              onChange={setPriority}
              status={!priorityOk ? { type: 'error', message: 'Use a whole number from 0 to 1000.' } : undefined}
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
              label="Show as a saved search"
              description="Adds it to the sidebar, where one click finds every file it matches."
              value={savedSearch}
              onChange={setSavedSearch}
            />
          </section>

          <HStack>
            <Button label="Save rule" type="submit" variant="primary" isLoading={saving} />
          </HStack>
        </VStack>
      </form>
    </Card>
  );
}
