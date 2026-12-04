import { decodeCourse, type Course } from './course';
import { decodeLayout, type PredefinedLayout } from './layout';
import { decodeRound, type Round } from './round';
import type { AppStore } from './storage';

const KEYS = {
  rounds: 'hyzercaddy_web_rounds_v1',
  courses: 'hyzercaddy_web_courses_v1',
  layouts: 'hyzercaddy_web_layouts_v1',
  prefs: 'hyzercaddy_web_prefs_v1',
};

function readMap<T>(key: string, decode: (json: string) => T): Map<string, T> {
  const result = new Map<string, T>();
  if (typeof localStorage === 'undefined') return result;
  const raw = localStorage.getItem(key);
  if (!raw) return result;
  const entries = JSON.parse(raw) as Record<string, string>;
  for (const [id, snapshot] of Object.entries(entries)) {
    result.set(id, decode(snapshot));
  }
  return result;
}

function writeMap<T>(key: string, map: Map<string, T>) {
  if (typeof localStorage === 'undefined') return;
  const serialized: Record<string, string> = {};
  for (const [id, item] of map.entries()) {
    serialized[id] = JSON.stringify(item);
  }
  localStorage.setItem(key, JSON.stringify(serialized));
}

function readPrefs(): Record<string, string> {
  if (typeof localStorage === 'undefined') return {};
  const raw = localStorage.getItem(KEYS.prefs);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, string>;
  } catch {
    return {};
  }
}

function createWebAppStore(): AppStore {
  return {
    async loadActiveRound(): Promise<Round | null> {
      const rounds = Array.from(readMap(KEYS.rounds, decodeRound).values())
        .filter((r) => r.status === 'active')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return rounds[0] ?? null;
    },

    async saveRound(round: Round): Promise<void> {
      const validated = decodeRound(JSON.stringify(round));
      const map = readMap(KEYS.rounds, decodeRound);
      map.set(validated.id, validated);
      writeMap(KEYS.rounds, map);
    },

    async listFinishedRounds(): Promise<Round[]> {
      return Array.from(readMap(KEYS.rounds, decodeRound).values())
        .filter((r) => r.status === 'finished')
        .sort((a, b) => (b.finishedAt ?? b.createdAt).localeCompare(a.finishedAt ?? a.createdAt));
    },

    async deleteRound(roundId: string): Promise<void> {
      const map = readMap(KEYS.rounds, decodeRound);
      map.delete(roundId);
      writeMap(KEYS.rounds, map);
    },

    async listCourses(): Promise<Course[]> {
      return Array.from(readMap(KEYS.courses, decodeCourse).values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
    },

    async saveCourse(course: Course): Promise<void> {
      const validated = decodeCourse(JSON.stringify(course));
      const map = readMap(KEYS.courses, decodeCourse);
      map.set(validated.id, validated);
      writeMap(KEYS.courses, map);
    },

    async deleteCourse(courseId: string): Promise<void> {
      const courses = readMap(KEYS.courses, decodeCourse);
      courses.delete(courseId);
      writeMap(KEYS.courses, courses);

      const layouts = readMap(KEYS.layouts, decodeLayout);
      let changed = false;
      for (const [id, layout] of layouts.entries()) {
        if (layout.courseId === courseId) {
          layouts.delete(id);
          changed = true;
        }
      }
      if (changed) {
        writeMap(KEYS.layouts, layouts);
      }
    },

    async listLayouts(): Promise<PredefinedLayout[]> {
      return Array.from(readMap(KEYS.layouts, decodeLayout).values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );
    },

    async saveLayout(layout: PredefinedLayout): Promise<void> {
      const validated = decodeLayout(JSON.stringify(layout));
      const map = readMap(KEYS.layouts, decodeLayout);
      map.set(validated.id, validated);
      writeMap(KEYS.layouts, map);
    },

    async deleteLayout(layoutId: string): Promise<void> {
      const map = readMap(KEYS.layouts, decodeLayout);
      map.delete(layoutId);
      writeMap(KEYS.layouts, map);
    },

    async getPreference(key: string): Promise<string | null> {
      const prefs = readPrefs();
      return prefs[key] ?? null;
    },

    async setPreference(key: string, value: string): Promise<void> {
      if (typeof localStorage === 'undefined') return;
      const prefs = readPrefs();
      prefs[key] = value;
      localStorage.setItem(KEYS.prefs, JSON.stringify(prefs));
    },
  };
}

let cached: Promise<AppStore> | undefined;

export function openAppStore(): Promise<AppStore> {
  if (!cached) {
    cached = Promise.resolve(createWebAppStore());
  }
  return cached;
}
