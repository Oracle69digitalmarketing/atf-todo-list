'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, setIsPending] = useState<boolean>(false);
  const [sessionValidated, setSessionValidated] = useState(false);
  const router = useRouter();

  // Check for a valid recovery session on mount
  useEffect(() => {
    let mounted = true;
    ;(async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.getSession();
        if (error || !data.session) {
          if (mounted) {
            setError(
              'Your recovery session has expired or is invalid. <a href="/forgot-password">Request a new reset link</a>.'
            );
          }
        } else {
          // Session valid – we can proceed to password update
          if (mounted) {
            setSessionValidated(true);
          }
        }
      } catch (e) {
        if (mounted) {
          setError('Unable to verify recovery session.');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsPending(true);

    // Only allow submission after session validation
    if (!sessionValidated) {
      setError('Please wait while your recovery session is verified.');
      setIsPending(false);
      return;
    }

    // Validate password length and match
    if (password.length < 8) {
      setError('Password must be at least 8 characters long');
      setIsPending(false);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      setIsPending(false);
      return;
    }

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        setError('Failed to update password. Please try again.');
      } else {
        setSuccess('Your password has been updated successfully.');
        // Redirect to login after a short pause
        setTimeout(() => {
          router.push('/login');
        }, 2000);
      }
    } catch (e) {
      setError('An unexpected error occurred.');
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950 px-4">
      <div className="w-full max-w-md space-y-8 rounded-2xl bg-white dark:bg-zinc-900 p-8 shadow-xl border border-zinc-200 dark:border-zinc-800">
        <div>
          <h2 className="text-center text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Reset your password
          </h2>

          {!sessionValidated && (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Checking recovery session…
            </p>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-950/50 p-4 text-sm text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900">
              {error}
            </div>
          )}

          {success && (
            <div className="rounded-lg bg-green-50 dark:bg-green-950/50 p-4 text-sm text-green-700 dark:text-green-300 border border-green-200 dark:border-green-900">
              {success}
            </div>
          )}

          {(!success && !error) && (
            <form onSubmit={handleSubmit} className="mt-6 space-y-6">
              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  New password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={8}
                  required
                  className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-zinc-900 dark:text-zinc-100 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  placeholder="Password"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Confirm password
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  required
                  className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-zinc-900 dark:text-zinc-100 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  placeholder="Confirm Password"
                />
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2 disabled:opacity-50 transition-colors"
              >
                {isPending ? 'Updating...' : 'Update password'}
              </button>
            </form>
          )}

          {success && (
            <p className="mt-2 text-center text-sm text-zinc-600 dark:text-zinc-400">
              Password updated. You will be redirected to the login page shortly.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}