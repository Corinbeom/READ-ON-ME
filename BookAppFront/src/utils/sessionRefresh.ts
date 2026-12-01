export type SessionRefresh =
  | { status: 'refreshed'; token: string }
  | { status: 'invalid' }
  | { status: 'unavailable' };

export interface SessionStorage {
  getItem(key: string): Promise<string | null>;
  multiGet(keys: string[]): Promise<readonly (readonly [string, string | null])[]>;
  multiSet(pairs: [string, string][]): Promise<void>;
}

export interface SessionRefresherDeps {
  storage: SessionStorage;
  exchange: (refreshToken: string) => Promise<{ access_token?: string; refresh_token?: string } | undefined>;
  statusOf: (error: unknown) => number | undefined;
  onRefreshed: (accessToken: string) => void;
}

/** Exchanges the stored refresh token once, even when several requests need a new access token. */
export function createSessionRefresher({ storage, exchange, statusOf, onRefreshed }: SessionRefresherDeps) {
  let pending: Promise<SessionRefresh> | null = null;

  // Another tab may rotate the shared refresh token first; its stored pair is then the live session.
  async function adoptNewerSession(used: string): Promise<SessionRefresh | null> {
    const [[, latest], [, access]] = await storage.multiGet(['refreshToken', 'accessToken']);
    if (!latest || latest === used || !access) return null;
    onRefreshed(access);
    return { status: 'refreshed', token: access };
  }

  async function run(): Promise<SessionRefresh> {
    const used = await storage.getItem('refreshToken');
    if (!used) return { status: 'invalid' };
    try {
      const next = await exchange(used);
      if (!next?.access_token || !next.refresh_token) return { status: 'unavailable' };
      await storage.multiSet([['accessToken', next.access_token], ['refreshToken', next.refresh_token]]);
      onRefreshed(next.access_token);
      return { status: 'refreshed', token: next.access_token };
    } catch (error) {
      const adopted = await adoptNewerSession(used);
      if (adopted) return adopted;
      return statusOf(error) === 401 ? { status: 'invalid' } : { status: 'unavailable' };
    }
  }

  return function refreshSession(): Promise<SessionRefresh> {
    pending ??= run().finally(() => { pending = null; });
    return pending;
  };
}
