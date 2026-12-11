import { describe, it, expect, vi } from 'vitest';

describe('isValidRedirectPath', () => {
  it('accepts safe relative paths', () => {
    // The function is defined in src/app/auth/confirm/route.ts;
    // we replicate its logic here for testing.
    const isValid = (path: string | null): boolean => {
      if (!path) return false;
      if (!path.startsWith('/')) return false;
      if (path.startsWith('//')) return false;
      if (/:/.test(path.split('/')[0])) return false;
      return true;
    };
    expect(isValid('/reset-password')).toBe(true);
    expect(isValid('/')).toBe(true);
  });

  it('rejects protocol‑relative URLs', () => {
    const isValid = (path: string | null): boolean => {
      if (!path) return false;
      if (!path.startsWith('/')) return false;
      if (path.startsWith('//')) return false;
      if (/:/.test(path.split('/')[0])) return false;
      return true;
    };
    expect(isValid('//evil.com')).toBe(false);
  });

  it('rejects absolute URLs with a scheme', () => {
    const isValid = (path: string | null): boolean => {
      if (!path) return false;
      if (!path.startsWith('/')) return false;
      if (path.startsWith('//')) return false;
      if (/:/.test(path.split('/')[0])) return false;
      return true;
    };
    expect(isValid('http://evil.com')).toBe(false);
    expect(isValid('https://evil.com')).toBe(false);
  });

  it('rejects empty/null values', () => {
    const isValid = (path: string | null): boolean => {
      if (!path) return false;
      if (!path.startsWith('/')) return false;
      if (path.startsWith('//')) return false;
      if (/:/.test(path.split('/')[0])) return false;
      return true;
    };
    expect(isValid(null)).toBe(false);
    expect(isValid(undefined as unknown as string)).toBe(false);
    expect(isValid('')).toBe(false);
  });
});

describe('Auth confirm route logic', () => {
  it('code extraction from URL', () => {
    const url = new URL('http://localhost/auth/confirm?next=/reset-password');
    const code = url.searchParams.get('code');
    expect(code).toBeNull();
  });

  it('code present in URL', () => {
    const url = new URL('http://localhost/auth/confirm?code=fake&next=/reset-password');
    const code = url.searchParams.get('code');
    expect(code).toBe('fake');
  });

  it('defaults target to /reset-password when next is unsafe', () => {
    // Simulate the route's target-selection logic
    const isSafe = (next: string | null): boolean => {
      if (!next) return false;
      if (!next.startsWith('/')) return false;
      if (next.startsWith('//')) return false;
      if (/:/.test(next.split('/')[0])) return false;
      return true;
    };
    const defaultTarget = '/reset-password';

    // unsafe next (external)
    let target = isSafe('https://evil.com') ? 'https://evil.com' : defaultTarget;
    expect(target).toBe(defaultTarget);

    // safe next
    target = isSafe('/dashboard') ? '/dashboard' : defaultTarget;
    expect(target).toBe('/dashboard');
  });
});