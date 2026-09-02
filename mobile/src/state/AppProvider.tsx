import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import { useColorScheme } from 'react-native';
import { useFocusEffect } from 'expo-router';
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
  /**
   * Non-zero while a confetti burst is running; each burst gets a new value,
   * which is also the key that restarts the animation.
   */
  confettiKey: number;
  /** Signals that data changed and screens should reload. */
  refresh: () => void;
  reloadProfile: () => Promise<void>;
  celebrate: (celebration: Celebration | null) => void;
  /** Throws confetti. Reserved for finishing something. */
  burstConfetti: () => void;
  clearConfetti: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [db, setDb] = useState<SqlDatabase | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [confettiKey, setConfettiKey] = useState(0);
  const lastRefreshedDay = useRef<number | null>(null);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const burstConfetti = useCallback(() => setConfettiKey((value) => value + 1), []);
  const clearConfetti = useCallback(() => setConfettiKey(0), []);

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
      confettiKey,
      refresh,
      reloadProfile,
      celebrate: setCelebration,
      burstConfetti,
      clearConfetti,
    }),
    [
      db, profile, scheme, revision, error, celebration, confettiKey,
      refresh, reloadProfile, burstConfetti, clearConfetti,
    ],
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
 * Loads data for a screen, and keeps it fresh.
 *
 * Reloads on three triggers: the app's revision changing (any write), the
 * screen regaining focus, and an explicit `reload()`.
 *
 * Focus handling lives in here rather than in each screen on purpose. Doing it
 * per screen means writing `useFocusEffect(useCallback(() => reload(), [reload]))`
 * nine times, and that is an infinite render loop the moment `reload` is not
 * referentially stable: a new identity re-arms the focus effect on every
 * render, which reloads, which renders. One correct implementation beats nine
 * chances to get it wrong.
 *
 * Deliberately simple otherwise: SQLite reads for one person's data are fast,
 * and a cache-invalidation layer would be more machinery than this app needs.
 *
 * `deps` must contain only primitives. An object or array literal changes
 * identity every render and will loop.
 */
export function useQuery<T>(
  load: (db: SqlDatabase) => Promise<T>,
  initial: T,
  deps: readonly unknown[] = [],
): { data: T; isLoading: boolean; reload: () => void } {
  const { db, revision } = useApp();
  const [data, setData] = useState<T>(initial);
  const [isLoading, setIsLoading] = useState(true);
  const [localRevision, setLocalRevision] = useState(0);

  // Held in a ref so an inline arrow function does not restart the effect on
  // every render.
  const loadRef = useRef(load);
  loadRef.current = load;

  // Stable for the lifetime of the screen. This is the identity the focus
  // effect below depends on, so it must never change.
  const reload = useCallback(() => setLocalRevision((value) => value + 1), []);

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

  // Data edited on another screen should be fresh on return. The first focus
  // is skipped because the effect above has already loaded by then, and
  // reloading again would do every query twice on mount.
  const hasFocused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!hasFocused.current) {
        hasFocused.current = true;
        return;
      }
      reload();
    }, [reload]),
  );

  return { data, isLoading, reload };
}
