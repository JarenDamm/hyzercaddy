import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Unix timestamp in seconds
  user: {
    id: string;
    email: string;
  };
};

export interface SessionStorage {
  load(): Promise<AuthSession | null>;
  save(session: AuthSession): Promise<void>;
  clear(): Promise<void>;
}

const META_KEY = 'hyzercaddy_auth_meta';
const CHUNK_PREFIX = 'hyzercaddy_auth_chunk_';
const CHUNK_SIZE = 1800; // Stays safely under Android/iOS 2048-byte SecureStore limits.

export interface KeyValueSecureBackend {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

function isValidSession(raw: unknown): raw is AuthSession {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return false;
  const s = raw as Record<string, unknown>;
  const u = s.user as Record<string, unknown> | undefined;
  return (
    typeof s.accessToken === 'string' &&
    s.accessToken.length > 0 &&
    typeof s.refreshToken === 'string' &&
    s.refreshToken.length > 0 &&
    typeof s.expiresAt === 'number' &&
    Number.isFinite(s.expiresAt) &&
    typeof u === 'object' &&
    u !== null &&
    typeof u.id === 'string' &&
    u.id.length > 0 &&
    typeof u.email === 'string' &&
    u.email.length > 0
  );
}

// Stores auth tokens strictly in device SecureStore (never in SQLite or logs),
// chunking values larger than 1.8 KB and cleaning up stale chunks on update/sign-out.
export function createSecureSessionStorage(
  backend: KeyValueSecureBackend = SecureStore,
): SessionStorage {
  async function clearChunks(count: number) {
    for (let i = 0; i < count; i++) {
      try {
        await backend.deleteItemAsync(`${CHUNK_PREFIX}${i}`);
      } catch {
        /* Best-effort cleanup of stale chunks. */
      }
    }
  }

  async function readChunkCount(): Promise<number> {
    const raw = await backend.getItemAsync(META_KEY);
    if (!raw) return 0;
    const count = Number(raw);
    return Number.isSafeInteger(count) && count > 0 && count <= 32 ? count : 0;
  }

  return {
    async load(): Promise<AuthSession | null> {
      try {
        const count = await readChunkCount();
        if (count === 0) return null;
        const parts: string[] = [];
        for (let i = 0; i < count; i++) {
          const part = await backend.getItemAsync(`${CHUNK_PREFIX}${i}`);
          if (part === null) return null;
          parts.push(part);
        }
        const parsed: unknown = JSON.parse(parts.join(''));
        return isValidSession(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },

    async save(session: AuthSession): Promise<void> {
      const serialized = JSON.stringify(session);
      const chunks: string[] = [];
      for (let offset = 0; offset < serialized.length; offset += CHUNK_SIZE) {
        chunks.push(serialized.slice(offset, offset + CHUNK_SIZE));
      }
      const previousCount = await readChunkCount();
      for (let i = 0; i < chunks.length; i++) {
        await backend.setItemAsync(`${CHUNK_PREFIX}${i}`, chunks[i]!);
      }
      await backend.setItemAsync(META_KEY, String(chunks.length));
      if (previousCount > chunks.length) {
        for (let i = chunks.length; i < previousCount; i++) {
          try {
            await backend.deleteItemAsync(`${CHUNK_PREFIX}${i}`);
          } catch {
            /* Ignore extra chunk cleanup errors. */
          }
        }
      }
    },

    async clear(): Promise<void> {
      const count = await readChunkCount();
      await clearChunks(Math.max(count, 4));
      try {
        await backend.deleteItemAsync(META_KEY);
      } catch {
        /* Ignore if already absent. */
      }
    },
  };
}

const webStorageBackend: KeyValueSecureBackend = {
  async getItemAsync(key: string) {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  },
  async setItemAsync(key: string, value: string) {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  },
  async deleteItemAsync(key: string) {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  },
};

export const deviceSessionStorage = createSecureSessionStorage(
  Platform.OS === 'web' ? webStorageBackend : SecureStore,
);
