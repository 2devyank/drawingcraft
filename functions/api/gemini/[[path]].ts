interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

interface Env {
  GEMINI_API_KEY?: string;
  RATE_LIMIT_DB?: D1Database;
  RATE_LIMIT_KV?: KVNamespace;
  MAX_FREE_ATTEMPTS_PER_IP?: string;
  RATE_LIMIT_WINDOW_HOURS?: string;
}

interface EventContext {
  request: Request;
  env: Env;
  params: { path?: string | string[] };
}

const ALLOWED_MODELS = new Set([
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-flash-latest',
  'gemini-3.8-flash',
  'gemini-pro-latest'
]);

const SERVER_FALLBACK_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen'
];

const MAX_BODY_BYTES = 8192;

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get('X-Forwarded-For');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}

async function hashIp(ip: string): Promise<string> {
  const data = new TextEncoder().encode(ip);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getRateConfig(env: Env): { maxAttempts: number; windowMs: number } {
  const parsedMax = Number(env.MAX_FREE_ATTEMPTS_PER_IP ?? '1');
  const maxAttempts = Number.isFinite(parsedMax) && parsedMax >= 1 ? Math.floor(parsedMax) : 1;

  const parsedHours = Number(env.RATE_LIMIT_WINDOW_HOURS ?? '24');
  // Set RATE_LIMIT_WINDOW_HOURS=0 for a permanent 1-time limit per IP
  const windowMs = Number.isFinite(parsedHours) && parsedHours > 0 ? Math.round(parsedHours * 3600 * 1000) : 0;

  return { maxAttempts, windowMs };
}

interface QuotaCheckResult {
  allowed: boolean;
  count: number;
  maxAttempts: number;
  resetAt: number | null;
}

async function ensureD1Schema(db: D1Database): Promise<void> {
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS ip_rate_limits (ip_hash TEXT PRIMARY KEY, attempts INTEGER NOT NULL, window_start INTEGER NOT NULL)'
    )
    .run();
}

async function checkQuota(env: Env, ipHash: string): Promise<QuotaCheckResult> {
  const { maxAttempts, windowMs } = getRateConfig(env);
  const now = Date.now();

  if (env.RATE_LIMIT_DB) {
    await ensureD1Schema(env.RATE_LIMIT_DB);
    const row = await env.RATE_LIMIT_DB.prepare(
      'SELECT attempts, window_start FROM ip_rate_limits WHERE ip_hash = ?'
    )
      .bind(ipHash)
      .first<{ attempts: number; window_start: number }>();

    if (!row) {
      return { allowed: true, count: 0, maxAttempts, resetAt: null };
    }

    const expired = windowMs > 0 && now - row.window_start >= windowMs;
    if (expired) {
      return { allowed: true, count: 0, maxAttempts, resetAt: null };
    }

    return {
      allowed: row.attempts < maxAttempts,
      count: row.attempts,
      maxAttempts,
      resetAt: windowMs > 0 ? row.window_start + windowMs : null
    };
  }

  if (env.RATE_LIMIT_KV) {
    const raw = await env.RATE_LIMIT_KV.get(`rl:${ipHash}`);
    if (!raw) {
      return { allowed: true, count: 0, maxAttempts, resetAt: null };
    }
    try {
      const parsed = JSON.parse(raw) as { attempts: number; windowStart: number };
      const expired = windowMs > 0 && now - parsed.windowStart >= windowMs;
      if (expired) {
        return { allowed: true, count: 0, maxAttempts, resetAt: null };
      }
      return {
        allowed: parsed.attempts < maxAttempts,
        count: parsed.attempts,
        maxAttempts,
        resetAt: windowMs > 0 ? parsed.windowStart + windowMs : null
      };
    } catch {
      return { allowed: true, count: 0, maxAttempts, resetAt: null };
    }
  }

  // Zero-config fallback using Cloudflare Edge Cache API
  const cache = (caches as unknown as { default?: Cache }).default;
  if (cache) {
    const cacheKey = new Request(`https://rate-limit.internal/${ipHash}`);
    const hit = await cache.match(cacheKey);
    if (hit) {
      const data = (await hit.json().catch(() => null)) as { attempts: number; windowStart: number } | null;
      if (data && (windowMs === 0 || now - data.windowStart < windowMs)) {
        return {
          allowed: data.attempts < maxAttempts,
          count: data.attempts,
          maxAttempts,
          resetAt: windowMs > 0 ? data.windowStart + windowMs : null
        };
      }
    }
  }

  return { allowed: true, count: 0, maxAttempts, resetAt: null };
}

async function incrementQuota(env: Env, ipHash: string): Promise<void> {
  const { windowMs } = getRateConfig(env);
  const now = Date.now();

  if (env.RATE_LIMIT_DB) {
    await ensureD1Schema(env.RATE_LIMIT_DB);
    const row = await env.RATE_LIMIT_DB.prepare(
      'SELECT attempts, window_start FROM ip_rate_limits WHERE ip_hash = ?'
    )
      .bind(ipHash)
      .first<{ attempts: number; window_start: number }>();

    if (!row || (windowMs > 0 && now - row.window_start >= windowMs)) {
      await env.RATE_LIMIT_DB.prepare(
        'INSERT INTO ip_rate_limits (ip_hash, attempts, window_start) VALUES (?, 1, ?) ON CONFLICT(ip_hash) DO UPDATE SET attempts = 1, window_start = ?'
      )
        .bind(ipHash, now, now)
        .run();
    } else {
      await env.RATE_LIMIT_DB.prepare(
        'UPDATE ip_rate_limits SET attempts = attempts + 1 WHERE ip_hash = ?'
      )
        .bind(ipHash)
        .run();
    }
    return;
  }

  if (env.RATE_LIMIT_KV) {
    const raw = await env.RATE_LIMIT_KV.get(`rl:${ipHash}`);
    let attempts = 1;
    let windowStart = now;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { attempts: number; windowStart: number };
        if (windowMs === 0 || now - parsed.windowStart < windowMs) {
          attempts = parsed.attempts + 1;
          windowStart = parsed.windowStart;
        }
      } catch {
        // reset on corrupt entry
      }
    }
    const ttlSeconds = windowMs > 0 ? Math.max(60, Math.ceil((windowStart + windowMs - now) / 1000)) : undefined;
    await env.RATE_LIMIT_KV.put(
      `rl:${ipHash}`,
      JSON.stringify({ attempts, windowStart }),
      ttlSeconds ? { expirationTtl: ttlSeconds } : undefined
    );
    return;
  }

  const cache = (caches as unknown as { default?: Cache }).default;
  if (cache) {
    const cacheKey = new Request(`https://rate-limit.internal/${ipHash}`);
    const hit = await cache.match(cacheKey);
    let attempts = 1;
    let windowStart = now;
    if (hit) {
      const existing = (await hit.json().catch(() => null)) as { attempts: number; windowStart: number } | null;
      if (existing && (windowMs === 0 || now - existing.windowStart < windowMs)) {
        attempts = existing.attempts + 1;
        windowStart = existing.windowStart;
      }
    }
    const maxAgeSeconds = windowMs > 0 ? Math.max(60, Math.ceil((windowStart + windowMs - now) / 1000)) : 31536000;
    await cache.put(
      cacheKey,
      new Response(JSON.stringify({ attempts, windowStart }), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${maxAgeSeconds}`
        }
      })
    );
  }
}

export async function onRequest(context: EventContext): Promise<Response> {
  const { request, env, params } = context;

  // Enforce same-origin when Origin header is present
  const origin = request.headers.get('Origin');
  const expectedOrigin = new URL(request.url).origin;
  if (origin && origin !== expectedOrigin) {
    return jsonResponse({ error: { code: 403, message: 'Cross-origin requests are not allowed.' } }, 403);
  }

  const segments = Array.isArray(params.path) ? params.path : params.path ? [params.path] : [];
  const subPath = segments.join('/');
  const apiKey = env.GEMINI_API_KEY?.trim() || '';

  // Read-only health/quota check (does not consume the IP's generation attempt)
  if (request.method === 'GET' && (subPath === 'v1beta/models' || subPath === 'health' || subPath === '')) {
    if (!apiKey) {
      return jsonResponse(
        { error: { code: 500, message: 'Server GEMINI_API_KEY is not configured in Cloudflare environment.' } },
        500
      );
    }
    const ipHash = await hashIp(getClientIp(request));
    const quota = await checkQuota(env, ipHash);
    return jsonResponse({
      ok: true,
      proxy: true,
      maxAttempts: quota.maxAttempts,
      remaining: Math.max(0, quota.maxAttempts - quota.count)
    });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: { code: 405, message: 'Method not allowed. Use POST.' } }, 405);
  }

  if (!apiKey) {
    return jsonResponse(
      { error: { code: 500, message: 'Server GEMINI_API_KEY is not configured.' } },
      500
    );
  }

  // Strictly restrict to v1beta/models/<allowed-model>:generateContent
  const match = subPath.match(/^v1beta\/models\/([a-zA-Z0-9._-]+):generateContent$/);
  if (!match) {
    return jsonResponse({ error: { code: 404, message: 'Unsupported Gemini endpoint.' } }, 404);
  }

  const requestedModel = match[1];
  if (!ALLOWED_MODELS.has(requestedModel)) {
    return jsonResponse(
      { error: { code: 400, message: `Model '${requestedModel}' is not permitted on this proxy.` } },
      400
    );
  }

  // Guard against oversized payloads
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return jsonResponse(
      { error: { code: 413, message: 'Prompt payload too large (max 8KB).' } },
      413
    );
  }

  try {
    const parsedBody = JSON.parse(rawBody) as { contents?: unknown };
    if (!parsedBody || !Array.isArray(parsedBody.contents) || parsedBody.contents.length === 0) {
      return jsonResponse({ error: { code: 400, message: 'Invalid request body: missing contents.' } }, 400);
    }
  } catch {
    return jsonResponse({ error: { code: 400, message: 'Invalid JSON request body.' } }, 400);
  }

  // Check per-IP rate limit before calling Gemini
  const ipHash = await hashIp(getClientIp(request));
  const quota = await checkQuota(env, ipHash);
  if (!quota.allowed) {
    const retryAfterSeconds = quota.resetAt ? Math.max(60, Math.ceil((quota.resetAt - Date.now()) / 1000)) : 86400;
    return jsonResponse(
      {
        error: {
          code: 429,
          status: 'RATE_LIMITED',
          message: `Free AI demo limit reached (${quota.maxAttempts} attempt per IP). Add your own Gemini API key in Settings or use Offline Templates.`
        }
      },
      429,
      { 'Retry-After': String(retryAfterSeconds) }
    );
  }

  // Try requested model then fallback models server-side so transient 503/404 doesn't waste the user's 1 attempt
  const modelsToTry = Array.from(new Set([requestedModel, ...SERVER_FALLBACK_MODELS]));
  let lastStatus = 502;
  let lastPayload: unknown = { error: { code: 502, message: 'Upstream Gemini request failed.' } };

  for (const model of modelsToTry) {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: rawBody
      }
    );

    const upstreamText = await upstream.text();
    let parsedUpstream: unknown = null;
    try {
      parsedUpstream = JSON.parse(upstreamText);
    } catch {
      parsedUpstream = { error: { code: upstream.status, message: upstreamText.slice(0, 300) } };
    }

    if (upstream.ok) {
      // Only consume the IP's free attempt once a diagram response succeeds
      await incrementQuota(env, ipHash);
      return jsonResponse(parsedUpstream, 200);
    }

    lastStatus = upstream.status;
    lastPayload = parsedUpstream;

    // Don't retry on client/auth errors
    if (upstream.status === 400 || upstream.status === 401 || upstream.status === 403) {
      break;
    }
  }

  return jsonResponse(lastPayload, lastStatus);
}
