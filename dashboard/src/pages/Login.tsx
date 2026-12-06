import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth';
import { AuthShell, Button, ErrorText, Input } from '../components/ui';

export function Login() {
  const { login, demoLogin } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password); // success → the guard sends us to the dashboard
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onDemo() {
    setError('');
    setBusy(true);
    try {
      await demoLogin();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Log in">
      <form onSubmit={submit} className="space-y-6">
        <Input label="Email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <ErrorText message={error} />
        <Button type="submit" disabled={busy} className="w-full py-3">
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-widest text-neutral-600">
        <span className="h-px flex-1 bg-neutral-800" />
        <span>or</span>
        <span className="h-px flex-1 bg-neutral-800" />
      </div>

      <Button type="button" variant="outline" disabled={busy} onClick={onDemo} className="w-full py-3">
        Try Live Demo (1-Click)
      </Button>
      <p className="mt-2 text-center text-xs text-neutral-500">
        Instant access to upload, transcode &amp; stream without signing up.
      </p>

      <p className="mt-8 text-sm text-neutral-500">
        No account?{' '}
        <Link to="/platform/signup" className="text-white underline underline-offset-4">
          Create one
        </Link>
      </p>
    </AuthShell>
  );
}
