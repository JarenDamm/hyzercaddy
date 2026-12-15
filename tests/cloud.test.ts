import { createSupabaseCloudClient } from '../src/cloud';
import { createLayoutFromCourse } from '../src/layout';
import { createCourseDraft, sampleCourse } from '../src/course';
import { createSecureSessionStorage, type AuthSession, type KeyValueSecureBackend } from '../src/secureSession';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

function memorySecureBackend(): KeyValueSecureBackend & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItemAsync: async (key) => map.get(key) ?? null,
    setItemAsync: async (key, value) => {
      map.set(key, value);
    },
    deleteItemAsync: async (key) => {
      map.delete(key);
    },
  };
}

function mockResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  } as Response;
}

test('secure session storage chunks large JWT sessions and cleans up on update/clear', async () => {
  const backend = memorySecureBackend();
  const storage = createSecureSessionStorage(backend);
  expect(await storage.load()).toBeNull();

  const largeSession: AuthSession = {
    accessToken: 'a'.repeat(3000),
    refreshToken: 'r'.repeat(1200),
    expiresAt: 1900000000,
    user: { id: 'user-1', email: 'player@example.com' },
  };
  await storage.save(largeSession);
  expect(backend.map.size).toBeGreaterThan(2);
  expect(await storage.load()).toEqual(largeSession);

  // Saving a smaller session removes leftover higher-index chunks.
  const smallSession: AuthSession = {
    accessToken: 'short-token',
    refreshToken: 'short-refresh',
    expiresAt: 1900000000,
    user: { id: 'user-1', email: 'player@example.com' },
  };
  await storage.save(smallSession);
  expect(await storage.load()).toEqual(smallSession);

  await storage.clear();
  expect(await storage.load()).toBeNull();
  expect(backend.map.size).toBe(0);
});

test('cloud client enforces OTP validation, atomic complete publish, and fail-closed download validation', async () => {
  const unconfigured = createSupabaseCloudClient(null);
  expect(unconfigured.configured).toBe(false);
  await expect(unconfigured.searchSharedCourses({})).rejects.toThrow(/not configured/i);

  const calls: { url: string; method?: string; auth?: string | null; body?: unknown }[] = [];
  const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      url,
      method: init?.method,
      auth: headers.Authorization ?? null,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });

    if (url.endsWith('/auth/v1/otp')) return mockResponse(200, {});
    if (url.endsWith('/auth/v1/verify')) {
      return mockResponse(200, {
        access_token: 'jwt-123',
        refresh_token: 'ref-456',
        expires_in: 3600,
        user: { id: 'u-1', email: 'jaren@example.com' },
      });
    }
    if (url.endsWith('/rest/v1/rpc/get_course_revision')) {
      const req = JSON.parse(String(init?.body)) as { p_course_id: string };
      if (req.p_course_id === 'corrupt') return mockResponse(200, { schemaVersion: 999 });
      return mockResponse(200, { ...sampleCourse, sample: undefined, origin: 'shared', creatorId: 'u-1', revision: 2 });
    }
    if (url.endsWith('/rest/v1/rpc/publish_course')) {
      const req = JSON.parse(String(init?.body)) as { p_course: typeof sampleCourse };
      return mockResponse(200, { ...req.p_course, origin: 'shared', creatorId: 'u-1', revision: 1 });
    }
    if (url.includes('/rest/v1/course_reports')) {
      return mockResponse(200, [
        {
          id: 'rep-1',
          course_id: sampleCourse.id,
          hole_number: 2,
          reporter_id: 'u-1',
          note: 'Basket moved to Long sleeve',
          status: init?.method === 'PATCH' ? 'resolved' : 'open',
          created_at: '2026-12-02T16:00:00.000Z',
          resolved_at: init?.method === 'PATCH' ? '2026-12-02T16:05:00.000Z' : null,
        },
      ]);
    }
    return mockResponse(200, []);
  });

  const client = createSupabaseCloudClient(
    { url: 'https://demo.supabase.co', anonKey: 'anon-key' },
    fetchMock,
  );

  await expect(client.requestEmailOtp('not-an-email')).rejects.toThrow(/valid email/i);
  await client.requestEmailOtp('jaren@example.com');
  const session = await client.verifyEmailOtp('jaren@example.com', '123456');
  expect(session.user.email).toBe('jaren@example.com');

  // Incomplete course is rejected before touching the network.
  const incomplete = createCourseDraft('Draft', 6, () => 'id');
  await expect(client.publishSharedCourse(session, incomplete)).rejects.toThrow(/Configure all 6/);

  // Complete course publishes with creator Bearer token.
  const published = await client.publishSharedCourse(session, sampleCourse);
  expect(published.origin).toBe('shared');
  expect(published.creatorId).toBe('u-1');

  // Corrupt download fails closed before replacing local data.
  await expect(client.downloadSharedCourse('corrupt')).rejects.toThrow(/cannot be read/i);
  const downloaded = await client.downloadSharedCourse(sampleCourse.id);
  expect(downloaded.revision).toBe(2);

  // Reports require non-empty note and valid hole number.
  await expect(
    client.submitCourseReport(session, { courseId: sampleCourse.id, holeNumber: 0, note: 'Bad hole' }),
  ).rejects.toThrow(/positive whole number/i);
  const submitted = await client.submitCourseReport(session, {
    courseId: sampleCourse.id,
    holeNumber: 2,
    note: 'Basket moved to Long sleeve',
  });
  expect(submitted.status).toBe('open');
  const resolved = await client.resolveCourseReport(session, submitted.id);
  expect(resolved.status).toBe('resolved');
});

test('publishes and lists official shared course layouts via Supabase RPCs', async () => {
  let id = 0;
  const officialLayout = createLayoutFromCourse(sampleCourse, 'Club Shorts', 'first', () => `ly-${++id}`);
  const fetchMock = jest.fn(async (url: string) => {
    if (url.endsWith('/rpc/publish_shared_course_layout')) {
      return new Response(JSON.stringify(officialLayout), { status: 200 });
    }
    if (url.endsWith('/rpc/list_shared_course_layouts')) {
      return new Response(JSON.stringify([officialLayout]), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });

  const client = createSupabaseCloudClient(
    { url: 'https://example.supabase.co', anonKey: 'anon-key' },
    fetchMock as unknown as typeof fetch,
  );
  const session = {
    accessToken: 'tok',
    refreshToken: 'ref',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u1', email: 'creator@example.com' },
  };

  const published = await client.publishSharedCourseLayout!(session, officialLayout);
  expect(published.name).toBe('Club Shorts');

  const listed = await client.listSharedCourseLayouts!(sampleCourse.id);
  expect(listed).toHaveLength(1);
  expect(listed[0]?.name).toBe('Club Shorts');
});

test('deleteAccount calls delete_my_account RPC with caller access token', async () => {
  const calls: { url: string; method?: string; auth?: string }[] = [];
  const fetchMock = async (input: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url: input, method: init?.method, auth: headers.Authorization });
    return mockResponse(204, undefined);
  };
  const client = createSupabaseCloudClient(
    { url: 'https://example.supabase.co', anonKey: 'anon-key' },
    fetchMock,
  );
  const session: AuthSession = {
    accessToken: 'user-jwt-123',
    refreshToken: 'ref-123',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u1', email: 'player@example.com' },
  };

  await client.deleteAccount!(session);
  expect(calls).toEqual([
    {
      url: 'https://example.supabase.co/rest/v1/rpc/delete_my_account',
      method: 'POST',
      auth: 'Bearer user-jwt-123',
    },
  ]);
});
