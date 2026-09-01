import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { useColorScheme } from 'react-native';
import type { SqlDatabase } from '@/db/adapter';
import { openDatabase } from '@/db/expoDatabase';
import { ensureProfile } from '@/db/repositories/catalog';
import type { Profile } from '@/db/models';
import { refreshAllSignals } from '@/services/signalService';
import { refreshAllMomentum } from '@/services/momentumService';
import { refreshStreak } from '@/services/gamificationService';
import { buildTheme, type Theme } from '@/design/theme';
import { startOfDay } from '@/domain/core/dates';

export interface Celebration {
  title: string;
  message: string;
  experience?: number;
}

interface AppContextValue {
  db: SqlDatabase | null;
  profile: Profile | null;
  theme: Theme;
  /** Bumped after every write, so screens know to reload. */
  revision: number;
  isReady: boolean;
  error: string | null;
  celebration: Celebration | null;
  /** Signals that data changed and screens should reload. */
  refresh: () => void;
  reloadProfile: () => Promise<void>;
  celebrate: (celebration: Celebration | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [db, setDb] = useState<SqlDatabase | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const lastRefreshedDay = useRef<number | null>(null);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const database = await openDatabase();
        const loaded = await ensureProfile(database);

        // Signal scores depend on the date, not only on edits, so a task that
        // was "due in three days" yesterday is rescored before it is shown.
        await refreshAllSignals(database);
        await refreshAllMomentum(database);
        await refreshStreak(database);

        if (cancelled) return;
        lastRefreshedDay.current = startOfDay(new Date()).getTime();
        setDb(database);
        setProfile(loaded);
      } catch (cause) {
        if (cancelled) return;
        // Never fail silently: the user needs to know their work is not saving.
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const reloadProfile = useCallback(async () => {
    if (!db) return;
    setProfile(await ensureProfile(db));
  }, [db]);

  const value = useMemo<AppContextValue>(
    () => ({
      db,
      profile,
      theme: buildTheme(scheme),
      revision,
      isReady: db != null && profile != null,
      error,
      celebration,
      refresh,
      reloadProfile,
      celebrate: setCelebration,
    }),
    [db, profile, scheme, revision, error, celebration, refresh, reloadProfile],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}

export function useTheme(): Theme {
  return useApp().theme;
}

/**
 * Loads data for a screen, reloading whenever the app's revision changes.
 *
 * Deliberately simple: SQLite reads for one person's data are fast, and a
 * cache-invalidation layer would be more machinery than this app needs.
 */
export function useQuery<T>(
  load: (db: SqlDatabase) => Promise<T>,
  initial: T,
  deps: unknown[] = [],
): { data: T; isLoading: boolean; reload: () => void } {
  const { db, revision } = useApp();
  const [data, setData] = useState<T>(initial);
  const [isLoading, setIsLoading] = useState(true);
  const [localRevision, setLocalRevision] = useState(0);

  // Held in a ref so an inline arrow function does not restart the effect on
  // every render.
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!db) return;
    let cancelled = false;

    (async () => {
      setIsLoading(true);
      try {
        const result = await loadRef.current(db);
        if (!cancelled) setData(result);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, revision, localRevision, ...deps]);

  return { data, isLoading, reload: () => setLocalRevision((value) => value + 1) };
}
