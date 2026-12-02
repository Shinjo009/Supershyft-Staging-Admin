/** Short-lived cache for GET /employees/auth/me (never stores the token value). */

export const EMPLOYEE_ME_CACHE_TTL_MS = 5 * 60 * 1000;

export type CachedEmployeeMe = {
  employee_id: number;
  name: string;
  role: string;
  permissions: unknown;
  pending_task_count: number | null;
};

type CacheEntry = {
  key: string;
  fetchedAt: number;
  data: CachedEmployeeMe;
};

const STORAGE_KEY = "dev-admin:employee-me-cache-v1";

let memoryEntry: CacheEntry | null = null;

function fingerprintToken(accessToken: string): string {
  let hash = 0;
  for (let i = 0; i < accessToken.length; i += 1) {
    hash = (hash * 31 + accessToken.charCodeAt(i)) | 0;
  }
  return `t:${hash}:${accessToken.length}`;
}

function readSession(): CacheEntry | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed?.key || typeof parsed.fetchedAt !== "number" || !parsed.data) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSession(entry: CacheEntry): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // ignore quota / private mode
  }
}

export function clearEmployeeMeCache(): void {
  memoryEntry = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getFreshEmployeeMe(
  accessToken: string,
  now = Date.now()
): CachedEmployeeMe | null {
  const key = fingerprintToken(accessToken);
  const entry = memoryEntry?.key === key ? memoryEntry : readSession();
  if (!entry || entry.key !== key) return null;
  if (now - entry.fetchedAt > EMPLOYEE_ME_CACHE_TTL_MS) return null;
  memoryEntry = entry;
  return entry.data;
}

export function setEmployeeMeCache(
  accessToken: string,
  data: CachedEmployeeMe,
  fetchedAt = Date.now()
): void {
  const entry: CacheEntry = {
    key: fingerprintToken(accessToken),
    fetchedAt,
    data,
  };
  memoryEntry = entry;
  writeSession(entry);
}
