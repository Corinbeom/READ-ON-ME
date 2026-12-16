export const SIGNUP_REF_KEY = 'signup-ref:v1';

const REF_PATTERN = /^[a-z0-9_-]{1,32}$/;

export function parseSignupRef(search: string): string | null {
  const match = /[?&]ref=([^&#]*)/.exec(search);
  if (!match) return null;
  let value: string;
  try {
    value = decodeURIComponent(match[1]).trim().toLowerCase();
  } catch {
    return null;
  }
  return REF_PATTERN.test(value) ? value : null;
}

// A stored ref only travels with requests when it still looks like a link tag.
export function validRef(value: string | null | undefined): string | null {
  return value && REF_PATTERN.test(value) ? value : null;
}

// First touch wins: a later ?ref visit never replaces the source that brought the reader in.
export function nextStoredRef(stored: string | null, incoming: string | null): string | null {
  if (stored && REF_PATTERN.test(stored)) return stored;
  return incoming;
}

// Network, auth and server failures keep the ref for the next sign-in; a definite answer (stored, too old, invalid) ends it.
export function shouldForgetRef(status: number | undefined): boolean {
  return status !== undefined && status < 500 && status !== 401 && status !== 403;
}
