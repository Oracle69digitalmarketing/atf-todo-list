import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function isValidRedirectPath(path: string | null): boolean {
  if (!path) return false;
  if (!path.startsWith('/')) return false;
  if (path.startsWith('//')) return false;
  if (/:/.test(path.split('/')[0])) return false;
  return true;
}

const CANONICAL_ORIGIN = 'https://atf-todo-list.onrender.com';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next');

  if (!code) {
    return NextResponse.redirect(
      new URL('/forgot-password?error=invalid_callback', CANONICAL_ORIGIN)
    );
  }

  try {
    const supabase = await createClient();

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error || !data.session) {
      return NextResponse.redirect(
        new URL('/forgot-password?error=invalid_callback', CANONICAL_ORIGIN)
      );
    }

    // Default to reset-password if next is missing or unsafe
    const defaultTarget = '/reset-password';
    const target = isValidRedirectPath(next) ? next! : defaultTarget;

    return NextResponse.redirect(new URL(target, CANONICAL_ORIGIN));
  } catch (e) {
    console.error('Recovery callback error:', e);
    return NextResponse.redirect(new URL('/login', CANONICAL_ORIGIN));
  }
}
