import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useState, type FormEvent } from 'react';
import { ApiError, signIn } from './api';

/** The firm's sign-in. Clients never see it: their share link needs no account. */
export function SignIn({ onSignedIn }: { onSignedIn: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const user = await signIn(email.trim(), password);
      onSignedIn(user.email);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? 'Too many tries. Wait a minute, then try again.'
          : err instanceof Error
            ? err.message
            : 'Sign-in did not work. Try again.',
      );
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <VStack as="main" minHeight="100dvh" hAlign="center" vAlign="center" gap={6} className="bg-body px-4 py-12">
      <img src="/wordmark.svg" alt="Clerkbox" width={168} height={48} className="h-10 w-auto" />
      <Card padding={6} elevation="low" className="w-full max-w-sm">
        <form onSubmit={submit} noValidate>
          <VStack gap={5}>
            <VStack gap={1}>
              <Heading level={1}>Sign in</Heading>
              <Text color="secondary" display="block">
                Your practice's vault: clients, folders, checklists and share links.
              </Text>
            </VStack>
            <TextInput label="Email" type="email" autoComplete="username" value={email} onChange={setEmail} width="100%" />
            <TextInput
              label="Password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
              width="100%"
            />
            {error && <Banner status="error" title={error} collapsible={false} />}
            <Button label="Sign in" type="submit" variant="primary" size="lg" isLoading={busy} />
          </VStack>
        </form>
      </Card>
      <Text type="supporting" color="secondary" display="block" className="max-w-sm text-center">
        Running the demo with <code>make up</code>? The sign-in is printed in the terminal and set in <code>.env</code>.
      </Text>
    </VStack>
  );
}
