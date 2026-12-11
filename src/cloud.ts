import { courseReadiness, decodeCourse, type Course } from './course';
import { decodeLayout, type PredefinedLayout } from './layout';
import type { AuthSession } from './secureSession';

export type SharedCourseSummary = {
  id: string;
  creatorId: string;
  name: string;
  city: string;
  region: string;
  country: string;
  locationNote: string;
  revision: number;
  intendedHoleCount: number;
  updatedAt: string;
};

export type CourseReport = {
  id: string;
  courseId: string;
  courseName?: string;
  holeNumber: number | null;
  reporterId: string;
  note: string;
  status: 'open' | 'resolved';
  createdAt: string;
  resolvedAt: string | null;
};

export type SearchCourseFilters = {
  query?: string;
  city?: string;
  region?: string;
  country?: string;
};

export type CloudConfig = {
  url: string;
  anonKey: string;
};

export interface CloudClient {
  readonly configured: boolean;
  requestEmailOtp(email: string): Promise<void>;
  verifyEmailOtp(email: string, code: string): Promise<AuthSession>;
  refreshSession(session: AuthSession): Promise<AuthSession>;
  signOut(session: AuthSession): Promise<void>;
  deleteAccount?(session: AuthSession): Promise<void>;
  searchSharedCourses(filters: SearchCourseFilters): Promise<SharedCourseSummary[]>;
  downloadSharedCourse(courseId: string): Promise<Course>;
  publishSharedCourse(session: AuthSession, course: Course): Promise<Course>;
  submitCourseReport(
    session: AuthSession,
    input: { courseId: string; holeNumber: number | null; note: string },
  ): Promise<CourseReport>;
  listCreatorReports(session: AuthSession): Promise<CourseReport[]>;
  resolveCourseReport(session: AuthSession, reportId: string): Promise<CourseReport>;
  listSharedCourseLayouts?(courseId: string): Promise<PredefinedLayout[]>;
  publishSharedCourseLayout?(
    session: AuthSession,
    layout: PredefinedLayout,
  ): Promise<PredefinedLayout>;
}

export function readPublicCloudConfig(): CloudConfig | null {
  const url = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function extractErrorMessage(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null) {
    const obj = body as Record<string, unknown>;
    const candidate = obj.msg ?? obj.error_description ?? obj.message ?? obj.error;
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return fallback;
}

function mapSessionPayload(payload: unknown): AuthSession {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Unexpected authentication response from Supabase.');
  }
  const data = payload as Record<string, unknown>;
  const user = data.user as Record<string, unknown> | undefined;
  const accessToken = data.access_token;
  const refreshToken = data.refresh_token;
  const expiresAt =
    typeof data.expires_at === 'number'
      ? data.expires_at
      : Math.floor(Date.now() / 1000) + (typeof data.expires_in === 'number' ? data.expires_in : 3600);

  if (
    typeof accessToken !== 'string' ||
    !accessToken ||
    typeof refreshToken !== 'string' ||
    !refreshToken ||
    !user ||
    typeof user.id !== 'string' ||
    typeof user.email !== 'string'
  ) {
    throw new Error('Authentication response was missing session details.');
  }
  return {
    accessToken,
    refreshToken,
    expiresAt,
    user: { id: user.id, email: user.email },
  };
}

function mapSummary(row: Record<string, unknown>): SharedCourseSummary {
  return {
    id: String(row.id ?? ''),
    creatorId: String(row.creator_id ?? ''),
    name: String(row.name ?? ''),
    city: String(row.city ?? ''),
    region: String(row.region ?? ''),
    country: String(row.country ?? ''),
    locationNote: String(row.location_note ?? ''),
    revision: Number(row.revision ?? 1),
    intendedHoleCount: Number(row.intended_hole_count ?? 0),
    updatedAt: String(row.updated_at ?? ''),
  };
}

function mapReport(row: Record<string, unknown>): CourseReport {
  const courseRel = row.courses as Record<string, unknown> | undefined;
  return {
    id: String(row.id ?? ''),
    courseId: String(row.course_id ?? ''),
    courseName: typeof courseRel?.name === 'string' ? courseRel.name : undefined,
    holeNumber: typeof row.hole_number === 'number' ? row.hole_number : null,
    reporterId: String(row.reporter_id ?? ''),
    note: String(row.note ?? ''),
    status: row.status === 'resolved' ? 'resolved' : 'open',
    createdAt: String(row.created_at ?? ''),
    resolvedAt: typeof row.resolved_at === 'string' ? row.resolved_at : null,
  };
}

export function createSupabaseCloudClient(
  config: CloudConfig | null = readPublicCloudConfig(),
  fetchImpl: FetchLike = fetch,
): CloudClient {
  function requireConfig(): CloudConfig {
    if (!config) {
      throw new Error(
        'Cloud sharing is not configured in this build. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
      );
    }
    return config;
  }

  async function requestJson(
    path: string,
    init: { method?: string; body?: unknown; accessToken?: string; headers?: Record<string, string> } = {},
  ): Promise<unknown> {
    const cfg = requireConfig();
    const headers: Record<string, string> = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
      ...(init.accessToken ? { Authorization: `Bearer ${init.accessToken}` } : { Authorization: `Bearer ${cfg.anonKey}` }),
      ...(init.headers ?? {}),
    };

    let response: Response;
    try {
      response = await fetchImpl(`${cfg.url}${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch {
      throw new Error('Could not reach HyzerCaddy cloud. Check your internet connection; offline play still works.');
    }

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      throw new Error(extractErrorMessage(parsed, `Cloud request failed (${response.status}).`));
    }
    return parsed;
  }

  return {
    configured: config !== null,

    async requestEmailOtp(email: string): Promise<void> {
      const normalized = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        throw new Error('Enter a valid email address.');
      }
      await requestJson('/auth/v1/otp', {
        method: 'POST',
        body: { email: normalized, create_user: true },
      });
    },

    async verifyEmailOtp(email: string, code: string): Promise<AuthSession> {
      const normalized = email.trim().toLowerCase();
      const token = code.trim();
      if (!token) throw new Error('Enter the one-time code sent to your email.');
      const payload = await requestJson('/auth/v1/verify', {
        method: 'POST',
        body: { email: normalized, token, type: 'email' },
      });
      return mapSessionPayload(payload);
    },

    async refreshSession(session: AuthSession): Promise<AuthSession> {
      const payload = await requestJson('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: { refresh_token: session.refreshToken },
      });
      return mapSessionPayload(payload);
    },

    async signOut(session: AuthSession): Promise<void> {
      try {
        await requestJson('/auth/v1/logout', {
          method: 'POST',
          accessToken: session.accessToken,
        });
      } catch {
        /* Local token removal still completes even if offline. */
      }
    },

    async deleteAccount(session: AuthSession): Promise<void> {
      await requestJson('/rest/v1/rpc/delete_my_account', {
        method: 'POST',
        accessToken: session.accessToken,
      });
    },

    async searchSharedCourses(filters: SearchCourseFilters): Promise<SharedCourseSummary[]> {
      const payload = await requestJson('/rest/v1/rpc/search_courses', {
        method: 'POST',
        body: {
          p_query: (filters.query ?? '').trim(),
          p_city: (filters.city ?? '').trim(),
          p_region: (filters.region ?? '').trim(),
          p_country: (filters.country ?? '').trim(),
        },
      });
      if (!Array.isArray(payload)) return [];
      return payload
        .filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null)
        .map(mapSummary);
    },

    async downloadSharedCourse(courseId: string): Promise<Course> {
      const payload = await requestJson('/rest/v1/rpc/get_course_revision', {
        method: 'POST',
        body: { p_course_id: courseId },
      });
      if (!payload || typeof payload !== 'object') {
        throw new Error('That shared course could not be found.');
      }
      const validated = decodeCourse(JSON.stringify(payload));
      return {
        ...validated,
        origin: 'shared',
        downloadedAt: new Date().toISOString(),
      };
    },

    async publishSharedCourse(session: AuthSession, course: Course): Promise<Course> {
      const readiness = courseReadiness(course);
      if (!readiness.isComplete) {
        throw new Error(
          `Configure all ${readiness.intendedCount} intended holes and add a course name before publishing.`,
        );
      }
      const payload = await requestJson('/rest/v1/rpc/publish_course', {
        method: 'POST',
        accessToken: session.accessToken,
        body: { p_course: course },
      });
      if (!payload || typeof payload !== 'object') {
        throw new Error('Course publish response was empty. Retry to reconcile safely.');
      }
      const published = decodeCourse(JSON.stringify(payload));
      return {
        ...published,
        origin: 'shared',
        downloadedAt: new Date().toISOString(),
      };
    },

    async submitCourseReport(session, input): Promise<CourseReport> {
      const note = input.note.trim();
      if (!note) throw new Error('Enter a description of the course correction.');
      if (input.holeNumber !== null && (!Number.isSafeInteger(input.holeNumber) || input.holeNumber < 1)) {
        throw new Error('Hole number must be a positive whole number or left blank.');
      }
      const payload = await requestJson('/rest/v1/course_reports', {
        method: 'POST',
        accessToken: session.accessToken,
        headers: { Prefer: 'return=representation' },
        body: {
          course_id: input.courseId,
          hole_number: input.holeNumber,
          reporter_id: session.user.id,
          note,
          status: 'open',
        },
      });
      const first = Array.isArray(payload) ? payload[0] : payload;
      if (!first || typeof first !== 'object') {
        throw new Error('Report submission returned an unexpected response.');
      }
      return mapReport(first as Record<string, unknown>);
    },

    async listCreatorReports(session: AuthSession): Promise<CourseReport[]> {
      const payload = await requestJson(
        '/rest/v1/course_reports?select=id,course_id,hole_number,reporter_id,note,status,created_at,resolved_at,courses(name)&order=status.asc,created_at.desc',
        { accessToken: session.accessToken },
      );
      if (!Array.isArray(payload)) return [];
      return payload
        .filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null)
        .map(mapReport);
    },

    async resolveCourseReport(session: AuthSession, reportId: string): Promise<CourseReport> {
      const payload = await requestJson(
        `/rest/v1/course_reports?id=eq.${encodeURIComponent(reportId)}`,
        {
          method: 'PATCH',
          accessToken: session.accessToken,
          headers: { Prefer: 'return=representation' },
          body: {
            status: 'resolved',
            resolved_at: new Date().toISOString(),
          },
        },
      );
      const first = Array.isArray(payload) ? payload[0] : payload;
      if (!first || typeof first !== 'object') {
        throw new Error('Could not mark report resolved. Verify you own this course.');
      }
      return mapReport(first as Record<string, unknown>);
    },

    async listSharedCourseLayouts(courseId: string): Promise<PredefinedLayout[]> {
      const payload = await requestJson('/rest/v1/rpc/list_shared_course_layouts', {
        method: 'POST',
        body: { p_course_id: courseId },
      });
      if (!Array.isArray(payload)) return [];
      const decoded: PredefinedLayout[] = [];
      for (const item of payload) {
        try {
          decoded.push(decodeLayout(JSON.stringify(item)));
        } catch {
          /* Skip malformed layout rows. */
        }
      }
      return decoded;
    },

    async publishSharedCourseLayout(
      session: AuthSession,
      layout: PredefinedLayout,
    ): Promise<PredefinedLayout> {
      if (!layout.name.trim()) {
        throw new Error('Enter a layout name before publishing.');
      }
      if (layout.holes.length === 0) {
        throw new Error('Add at least one hole to this layout before publishing.');
      }
      const payload = await requestJson('/rest/v1/rpc/publish_shared_course_layout', {
        method: 'POST',
        accessToken: session.accessToken,
        body: { p_layout: layout },
      });
      if (!payload || typeof payload !== 'object') {
        throw new Error('Layout publish returned an empty response.');
      }
      return decodeLayout(JSON.stringify(payload));
    },
  };
}

export const defaultCloudClient = createSupabaseCloudClient();
