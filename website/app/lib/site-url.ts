/**
 * Resolve the public origin of the current deployment (console + docs share Nginx).
 *
 * Priority:
 * 1. `SITE_URL` / `VITE_SITE_URL` (explicit override, no trailing slash)
 * 2. Incoming request (`X-Forwarded-*` / `Host`) when provided
 * 3. `window.location.origin` in the browser
 * 4. Empty string (callers should fall back to same-origin relative paths)
 */

const TRAILING_SLASHES = /\/+$/;

export function normalizeSiteUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return trimmed.replace(TRAILING_SLASHES, '');
}

export function getSiteUrlFromEnv(): string {
  if (typeof process !== 'undefined') {
    const fromEnv = process.env.SITE_URL ?? process.env.VITE_SITE_URL;
    const normalized = normalizeSiteUrl(fromEnv);
    if (normalized) return normalized;
  }

  const fromVite = normalizeSiteUrl(
    import.meta.env.VITE_SITE_URL as string | undefined,
  );
  return fromVite;
}

function firstHeaderValue(value: string | null): string {
  if (!value) return '';
  return value.split(',')[0]?.trim() ?? '';
}

/** Host without port when the port is the scheme default. */
function stripDefaultPort(host: string, protocol: string): string {
  if (protocol === 'https' && host.endsWith(':443')) {
    return host.slice(0, -4);
  }
  if (protocol === 'http' && host.endsWith(':80')) {
    return host.slice(0, -3);
  }
  return host;
}

export function getSiteUrlFromRequest(request: Request): string {
  const fromEnv = getSiteUrlFromEnv();
  if (fromEnv) return fromEnv;

  const forwardedHost = firstHeaderValue(
    request.headers.get('x-forwarded-host'),
  );
  const hostHeader = firstHeaderValue(request.headers.get('host'));
  const host = forwardedHost || hostHeader;
  if (!host) return '';

  const forwardedProto = firstHeaderValue(
    request.headers.get('x-forwarded-proto'),
  );
  const protocol =
    forwardedProto ||
    new URL(request.url).protocol.replace(':', '') ||
    'https';

  const safeHost = stripDefaultPort(host, protocol);
  // Ignore bare loopback host:port from internal health checks when env unset —
  // still useful for local `react-router dev` against localhost.
  return normalizeSiteUrl(`${protocol}://${safeHost}`);
}

/**
 * Public site origin for the current deployment.
 * Prefer passing `request` on the server so Host / X-Forwarded-* are used.
 */
export function getSiteUrl(request?: Request): string {
  if (request) return getSiteUrlFromRequest(request);
  if (typeof window !== 'undefined' && window.location?.origin) {
    return normalizeSiteUrl(window.location.origin);
  }
  return getSiteUrlFromEnv();
}

/** Join origin + path (`/login`, `v1` → `/v1`). Empty origin → path-only. */
export function siteAbsoluteUrl(path = '', origin?: string): string {
  const base = normalizeSiteUrl(origin ?? getSiteUrl());
  if (!path) return base || '/';
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

/**
 * Placeholder written in MDX; rewritten at render with the live origin.
 * Avoid `{{...}}` — MDX treats curly braces as JSX.
 */
export const SITE_URL_PLACEHOLDER = '__SITE_URL__';

export function replaceSiteUrlPlaceholder(
  text: string,
  origin: string,
): string {
  if (!text.includes(SITE_URL_PLACEHOLDER)) return text;
  return text.split(SITE_URL_PLACEHOLDER).join(origin);
}
