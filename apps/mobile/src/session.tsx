import React, { createContext, useContext, useEffect, useState } from 'react';
import { api, restoreSession, setSignedOutHandler, signOut as apiSignOut } from './api/client';
import type { Role } from './api/types';

export interface Me { id: string; phone: string; display_name: string | null; role: Role }
export interface Session { me: Me | null; loading: boolean; reload: () => Promise<void>; signOut: () => Promise<void> }
/** Exported so dev tooling (src/dev/Showcase.tsx) can render screens with a sample user. */
export const SessionContext = createContext<Session>({ me: null, loading: true, reload: async () => {}, signOut: async () => {} });
const Ctx = SessionContext;
export const useSession = () => useContext(Ctx);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = async () => {
    try { setMe(await api<Me>('GET', '/v1/me')); } catch { setMe(null); }
  };
  useEffect(() => {
    setSignedOutHandler(() => setMe(null));
    restoreSession().then((ok) => (ok ? reload() : undefined)).finally(() => setLoading(false));
  }, []);
  const signOut = async () => { await apiSignOut(); setMe(null); };
  return <Ctx.Provider value={{ me, loading, reload, signOut }}>{children}</Ctx.Provider>;
}
