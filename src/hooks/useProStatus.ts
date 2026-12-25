import { useState, useEffect, useCallback } from 'react';

export const PRO_STORAGE_KEY = 'convertmyfilepro_pro';
const STORAGE_KEY = PRO_STORAGE_KEY;
const PRO_STATUS_EVENT = 'convertmyfilepro:pro-status';
const INITIAL_TIME = Date.now();

// The production Worker validates both Owner (signed HttpOnly cookie) and
// invitation sessions (revocable D1 entry). Never trust localStorage for Beta.
interface VerifiedAccess {
  owner: boolean;
  beta: boolean;
  expiresAt: number | null;
}
const noVerifiedAccess: VerifiedAccess = { owner: false, beta: false, expiresAt: null };
let accessPromise: Promise<VerifiedAccess> | null = null;
let accessCachedAt = 0;
let accessCached: VerifiedAccess = noVerifiedAccess;

function getVerifiedAccess(force = false): Promise<VerifiedAccess> {
  if (!force && Date.now() - accessCachedAt < 10_000) return Promise.resolve(accessCached);
  if (accessPromise) return accessPromise;
  accessPromise = fetch('/api/pro-beta/status', {
    credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
  }).then(async res => {
    if (!res.ok) return noVerifiedAccess;
    const data = await res.json() as Partial<VerifiedAccess>;
    return {
      owner: data.owner === true,
      beta: data.beta === true,
      expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : null,
    };
  }).catch(() => noVerifiedAccess).then(data => {
    accessCached = data;
    accessCachedAt = Date.now();
    return data;
  }).finally(() => { accessPromise = null; });
  return accessPromise;
}


interface ProStatus {
  active: boolean;
  expiresAt: number | null;
  sessionId: string | null;
  activatedAt: number | null;
}

interface PaidVerification {
  sessionId: string;
  expiresAt: number | null;
  checkedAt: number;
  pending?: Promise<number | null>;
}

const PAID_VERIFICATION_CACHE_MS = 5 * 60_000;
let paidVerification: PaidVerification | null = null;

function verifyPaidSession(sessionId: string): Promise<number | null> {
  if (paidVerification?.sessionId === sessionId && paidVerification.pending) {
    return paidVerification.pending;
  }
  if (paidVerification?.sessionId === sessionId &&
      Date.now() - paidVerification.checkedAt < PAID_VERIFICATION_CACHE_MS) {
    return Promise.resolve(paidVerification.expiresAt);
  }

  const pending = fetch(`/api/verify-stripe?session_id=${encodeURIComponent(sessionId)}`, {
    credentials: 'same-origin',
    cache: 'no-store',
  }).then(async response => {
    if (!response.ok) {
      console.error('Paid PRO verification was rejected', response.status);
      return null;
    }
    const data = await response.json() as {
      success?: boolean;
      sessionId?: string;
      expiresAt?: number;
    };
    const expiresAt = data.success === true && data.sessionId === sessionId &&
      typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt)
      ? data.expiresAt
      : null;
    if (expiresAt === null) console.error('Paid PRO session was not validated by the server');
    return expiresAt;
  }).catch((error: unknown) => {
    console.error('Paid PRO verification failed', error);
    return null;
  });
  const entry: PaidVerification = { sessionId, expiresAt: null, checkedAt: 0, pending };
  paidVerification = entry;
  void pending.then(expiresAt => {
    if (paidVerification === entry) {
      paidVerification = expiresAt === null
        ? null
        : { sessionId, expiresAt, checkedAt: Date.now() };
    }
  });
  return pending;
}

const defaultStatus: ProStatus = {
  active: false,
  expiresAt: null,
  sessionId: null,
  activatedAt: null,
};

function loadStatus(): ProStatus {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as ProStatus;
      // Keep an expired Stripe session ID so its current subscription period
      // can be confirmed by the server before dropping paid access.
      if (parsed.expiresAt && parsed.expiresAt < Date.now() && !parsed.sessionId) {
        localStorage.removeItem(STORAGE_KEY);
        return defaultStatus;
      }
      return parsed;
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
  return defaultStatus;
}

export function useProStatus() {
  const [status, setStatus] = useState<ProStatus>(loadStatus);
  const [now, setNow] = useState(INITIAL_TIME);
  const [verifiedPaid, setVerifiedPaid] = useState<{ sessionId: string; expiresAt: number } | null>(null);
  const [verifiedAccess, setVerifiedAccess] = useState<VerifiedAccess>(noVerifiedAccess);

  useEffect(() => {
    // Keep every hook instance (header, layout, tools) in sync: activation happens
    // in ProSuccess, but the header must switch to "PRO activo" without a reload.
    let mounted = true;
    let paidRefreshVersion = 0;
    const refresh = () => {
      accessCachedAt = 0;
      void getVerifiedAccess().then(data => { if (mounted) setVerifiedAccess(data); });
      const currentStatus = loadStatus();
      const version = ++paidRefreshVersion;
      setStatus(currentStatus);
      setNow(Date.now());
      if (!currentStatus.active || !currentStatus.sessionId) {
        setVerifiedPaid(null);
        return;
      }

      const sessionId = currentStatus.sessionId;
      void verifyPaidSession(sessionId).then(expiresAt => {
        if (!mounted || version !== paidRefreshVersion) return;
        if (expiresAt === null || expiresAt <= Date.now()) {
          setVerifiedPaid(null);
          return;
        }
        setVerifiedPaid({ sessionId, expiresAt });
        if (currentStatus.expiresAt !== expiresAt) {
          const refreshedStatus = { ...currentStatus, expiresAt };
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(refreshedStatus));
          } catch (error) {
            console.error('Could not update the cached PRO expiry', error);
          }
          setStatus(refreshedStatus);
        }
      });
    };

    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener(PRO_STATUS_EVENT, refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);

    // Revalidate revocations while a tab stays open (not only on focus).
    const interval = window.setInterval(() => {
      setNow(Date.now());
      accessCachedAt = 0;
      void getVerifiedAccess().then(data => { if (mounted) setVerifiedAccess(data); });
    }, 60_000);
    return () => {
      mounted = false;
      window.clearInterval(interval);
      window.removeEventListener('storage', refresh);
      window.removeEventListener(PRO_STATUS_EVENT, refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const isPro = status.active && status.sessionId !== null &&
    verifiedPaid?.sessionId === status.sessionId &&
    verifiedPaid.expiresAt > now &&
    status.expiresAt !== null && status.expiresAt > now;
  const isOwner = verifiedAccess.owner;
  const isBetaPro = verifiedAccess.beta && verifiedAccess.expiresAt !== null && verifiedAccess.expiresAt > now;
  const hasProAccess = isPro || isOwner || isBetaPro;

  const activatePro = useCallback(async (sessionId: string): Promise<boolean> => {
    // Keep the verified session ID as a local cache; access waits for server validation.
    const expiry = Date.now() + 365 * 24 * 60 * 60 * 1000;
    const newStatus: ProStatus = {
      active: true,
      expiresAt: expiry,
      sessionId,
      activatedAt: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newStatus));
    setStatus(newStatus);
    setVerifiedPaid(null);
    setNow(Date.now());
    window.dispatchEvent(new Event(PRO_STATUS_EVENT));
    const verifiedExpiry = await verifyPaidSession(sessionId);
    if (verifiedExpiry === null || verifiedExpiry <= Date.now()) return false;
    const currentStatus = loadStatus();
    if (!currentStatus.active || currentStatus.sessionId !== sessionId) return false;
    const verifiedStatus = { ...currentStatus, expiresAt: verifiedExpiry };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(verifiedStatus));
    } catch (error) {
      console.error('Could not update the cached PRO expiry', error);
    }
    setStatus(verifiedStatus);
    setVerifiedPaid({ sessionId, expiresAt: verifiedExpiry });
    setNow(Date.now());
    return true;
  }, []);

  const deactivatePro = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    paidVerification = null;
    setStatus(defaultStatus);
    setVerifiedPaid(null);
    setNow(Date.now());
    window.dispatchEvent(new Event(PRO_STATUS_EVENT));
  }, []);

  return {
    isPro,
    isOwner,
    isBetaPro,
    hasProAccess,
    betaExpiresAt: verifiedAccess.expiresAt,
    isProVisible: true,
    activatePro,
    deactivatePro,
    sessionId: status.sessionId,
    expiresAt: isPro ? verifiedPaid.expiresAt : null,
  };
}

// Singleton getter for non-hook contexts (e.g. AdSlot inline usage)
export function isProSync(): boolean {
  if (Date.now() - accessCachedAt < 60_000 && (accessCached.owner || (accessCached.beta && (accessCached.expiresAt ?? 0) > Date.now()))) return true;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as ProStatus;
      const verified = paidVerification;
      if (parsed.active && parsed.sessionId && parsed.expiresAt && parsed.expiresAt > Date.now() &&
          verified?.sessionId === parsed.sessionId && !verified.pending &&
          verified.expiresAt !== null && verified.expiresAt > Date.now() &&
          Date.now() - verified.checkedAt < PAID_VERIFICATION_CACHE_MS) {
        return true;
      }
    }
  } catch {
    // ignore
  }
  return false;
}
