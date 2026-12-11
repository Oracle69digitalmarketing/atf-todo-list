'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';

function isValidEmail(email: string): boolean {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, setIsPending] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsPending(true);

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address');
      setIsPending(false);
      return;
    }

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
      });

      if (error) {
        // Generic message – do not reveal whether the address is registered
        setError('If an account exists, a password reset link has been sent.');
      } else {
        setSuccess(
          'If an account exists, a password reset link has been sent to your email.'
        );
      }
    } catch (e) {
      setError('An unexpected error occurred. Please try again later.');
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
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            Enter your email address below and we'll send you a reset link.
          </p>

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

          {isPending && (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">Sending reset link...</p>
          )}

          {(!error && !success && !isPending) && (
            <form onSubmit={handleSubmit} className="mt-6 space-y-6">
              <div>
                <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Email address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="mt-1 block w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-zinc-900 dark:text-zinc-100 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  placeholder="you@example.com"
                />
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2 disabled:opacity-50 transition-colors"
              >
                {isPending ? 'Sending...' : 'Send reset link'}
              </button>
            </form>
          )}

          {success && (
            <p className="mt-2 text-center text-sm text-zinc-600 dark:text-zinc-400">
              Check your email for the reset link. The link will expire in 24 hours.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
