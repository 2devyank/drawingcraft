-- Cloudflare D1 schema for per-IP rate limiting in /api/gemini
CREATE TABLE IF NOT EXISTS ip_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
