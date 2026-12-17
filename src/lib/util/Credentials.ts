import sc from '../SoundCloudContext';
import Model, { ModelType } from '../model';

/**
 * SoundCloud credentials as the website keeps them (verified Dec 2026 in the
 * web player's code):
 *
 * - `oauth_token`: access token, a JWT (claims include `exp`, usually `client_id`)
 *   that expires within about a day. Readable by the page's JavaScript.
 * - `oauth_refresh_token`: single-use refresh token, HttpOnly. The web player
 *   never sees it; soundcloud.com/-/refresh-token renews server-side with it.
 * - Other cookies (`sc_anonymous_id`, `sc_session`, ...): only needed for
 *   "Add to play history".
 *
 * Plugin config:
 * - `accessToken`  = oauth_token
 * - `refreshToken` = oauth_refresh_token
 * - `refreshTokenAlternatives` = other refresh token candidates, tried in turn
 *   if SoundCloud rejects `refreshToken` (only set when the cookie names were
 *   not the expected ones)
 * - `cookie` = optional extra cookies, stored without the tokens
 * - `credentialsType` is derived: 'cookie' if extra cookies are set.
 *
 * Cookie names are not hardcoded for cookies received from the browser
 * extension: the access token is recognized by its content (a JWT with
 * `exp` and `client_id` or a soundcloud issuer), the refresh token by name, falling back to
 * HttpOnly auth-like cookies.
 */

export const TOKEN_COOKIE = 'oauth_token';
export const REFRESH_COOKIE = 'oauth_refresh_token';
/*
 * The only other cookies that are stored: what "Add to play history" needs
 * (soundcloud-fetch's EventTracking reads the three sc_* cookies and fetches
 * soundcloud.com with the cookie string to get an analytics id; datadome is
 * SoundCloud's bot protection for that page request). None of them is a
 * login credential. Session cookies that can create new logins (such as
 * connect_session) are never stored.
 */
export const EXTRA_COOKIES = [ 'sc_anonymous_id', 'sc_session', 'sc_tracking_user_id', 'datadome' ];
const MAX_EXTRA_COOKIE_LENGTH = 8192;
const MAX_COOKIE_VALUE_LENGTH = 4096;

export interface CredentialsInput {
  accessToken: string;
  refreshToken: string;
  cookie: string;
}

export interface BrowserCookie {
  name: string;
  value: string;
  domain?: string;
  httpOnly?: boolean;
  // Seconds since epoch (chrome.cookies), if the cookie is not a session cookie.
  expirationDate?: number;
}

export interface RecognizedCredentials {
  accessToken: string;
  accessTokenName: string;
  // From the cookie's expiry, for tokens that are not JWTs (ms), else 0.
  accessTokenExpiresAt: number;
  refreshToken: string;
  refreshTokenName: string;
  refreshTokenAlternatives: { name: string; value: string }[];
  cookie: string;
}

export function getJWTClaims(token: string): Record<string, any> {
  const parts = (token || '').trim().replace(/^OAuth\s+/i, '').split('.');
  if (parts.length !== 3) {
    return {};
  }
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return claims && typeof claims === 'object' ? claims : {};
  }
  catch {
    return {};
  }
}

/**
 * A JWT that looks like a SoundCloud login: has exp, and client_id or a
 * soundcloud issuer/subject/audience. (The web player treats client_id as
 * optional, so it is not required.)
 */
export function isSoundCloudJWT(claims: Record<string, any>): boolean {
  if (typeof claims.exp !== 'number') {
    return false;
  }
  if (typeof claims.client_id === 'string') {
    return true;
  }
  return [ claims.iss, claims.sub, claims.aud ].some((v) => /soundcloud/i.test(JSON.stringify(v ?? '')));
}

function splitCookie(cookie: string) {
  return cookie.split(';').map((part) => {
    const i = part.indexOf('=');
    return i > 0 ? { name: part.slice(0, i).trim(), value: part.slice(i + 1).trim() } : null;
  }).filter((p): p is { name: string; value: string } => !!p && !!p.name);
}

export function getCookieValue(cookie: string, name: string): string {
  const entry = splitCookie(cookie).find((p) => p.name === name);
  if (!entry) {
    return '';
  }
  try {
    return decodeURIComponent(entry.value);
  }
  catch {
    return entry.value;
  }
}

/** Keeps only the EXTRA_COOKIES of a cookie string (values unchanged). */
export function keepExtraCookies(cookie: string): string {
  return buildExtraCookie(splitCookie(cookie || ''));
}

/** Names of the cookies in a cookie string, for display without values. */
export function getCookieNames(cookie: string): string[] {
  return splitCookie(cookie || '').map((p) => p.name);
}

function buildExtraCookie(cookies: { name: string; value: string }[]): string {
  const ordered = EXTRA_COOKIES
    .map((name) => cookies.find((c) => c.name === name))
    .filter((c): c is { name: string; value: string } => !!c);
  const parts: string[] = [];
  let length = 0;
  for (const c of ordered) {
    const part = `${c.name}=${c.value}`;
    if (length + part.length + 2 > MAX_EXTRA_COOKIE_LENGTH) {
      continue;
    }
    parts.push(part);
    length += part.length + 2;
  }
  return parts.join('; ');
}

/**
 * Cleans up what the user pasted in the manual sign-in fields:
 * - strips "OAuth " prefixes, quotes and "name=" prefixes from the token fields;
 * - takes oauth_token / oauth_refresh_token from a pasted cookie string when the
 *   token fields are empty (or hold the whole cookie string);
 * - keeps only EXTRA_COOKIES of the cookie string, so neither the tokens nor any
 *   other session cookie is stored there.
 */
export function normalizeCredentials(input: CredentialsInput): CredentialsInput {
  const clean = (value: string, name: string) => {
    let v = (value || '').trim();
    if (v.includes(`${name}=`) && v.includes(';')) {
      // Whole cookie string pasted into a token field.
      v = getCookieValue(v, name);
    }
    return v
      .replace(new RegExp(`^${name}=`), '')
      .replace(/^OAuth\s+/i, '')
      .replace(/^"(.*)"$/, '$1')
      .trim();
  };
  let cookie = (input.cookie || '').trim();
  const pasted = (input.accessToken || '').trim();
  if (!cookie && pasted.includes(';') && pasted.includes(`${TOKEN_COOKIE}=`)) {
    // Whole Cookie header pasted into the oauth_token field.
    cookie = pasted;
  }
  const accessToken = clean(input.accessToken, TOKEN_COOKIE) || getCookieValue(cookie, TOKEN_COOKIE);
  const refreshToken = clean(input.refreshToken, REFRESH_COOKIE) || getCookieValue(cookie, REFRESH_COOKIE);
  return {
    accessToken,
    refreshToken,
    cookie: keepExtraCookies(cookie)
  };
}

/**
 * Picks the SoundCloud credentials out of all cookies the browser extension
 * found for soundcloud.com, without relying only on cookie names.
 */
export function recognizeCookies(input: BrowserCookie[]): RecognizedCredentials | null {
  const cookies = input
    .filter((c) => c && typeof c.name === 'string' && typeof c.value === 'string' && c.name && c.value)
    .filter((c) => !c.domain || /(^|\.)soundcloud\.com$/i.test(c.domain.replace(/^\./, '')))
    .filter((c) => c.value.length <= MAX_COOKIE_VALUE_LENGTH)
    .map((c) => {
      let value = c.value;
      try {
        value = decodeURIComponent(value);
      }
      catch {
        // Keep as is
      }
      return { name: c.name, value, raw: c.value, httpOnly: !!c.httpOnly, expirationDate: typeof c.expirationDate === 'number' ? c.expirationDate : null };
    });

  // Access token: the known name, else a JWT that looks like SoundCloud's
  // (see isSoundCloudJWT). Never e.g. a third-party "access_token" JWT.
  const now = Date.now() / 1000;
  const scJWTs = cookies
    .map((c) => ({ ...c, claims: getJWTClaims(c.value) }))
    .filter((c) => isSoundCloudJWT(c.claims));
  // Rank: SoundCloud-looking name first (oauth > auth > sc_), then still valid, then latest expiry.
  const nameRank = (name: string) => /oauth/i.test(name) ? 0 : /auth/i.test(name) ? 1 : /^sc_/i.test(name) ? 2 : 3;
  const access =
    cookies.find((c) => c.name === TOKEN_COOKIE) ||
    scJWTs.sort((a, b) =>
      (nameRank(a.name) - nameRank(b.name)) ||
      (Number(b.claims.exp > now) - Number(a.claims.exp > now)) ||
      (b.claims.exp - a.claims.exp))[0];
  if (!access) {
    return null;
  }

  // Refresh token candidates, best first.
  const isCandidate = (c: { name: string; value: string }) => c.name !== access.name && !isSoundCloudJWT(getJWTClaims(c.value));
  const seen = new Set<string>();
  const candidates = [
    ...cookies.filter((c) => c.name === REFRESH_COOKIE),
    ...cookies.filter((c) => /refresh/i.test(c.name)),
    // Renamed refresh cookie: HttpOnly and SoundCloud-looking. Never third-party
    // cookies, which would otherwise be sent to SoundCloud's token endpoint.
    ...cookies.filter((c) => c.httpOnly && /^(oauth|sc_|soundcloud)/i.test(c.name) && !EXTRA_COOKIES.includes(c.name))
  ].filter((c) => isCandidate(c) && !seen.has(c.name) && seen.add(c.name));

  const extra = cookies.filter((c) => EXTRA_COOKIES.includes(c.name));

  const accessToken = access.value.replace(/^OAuth\s+/i, '');
  const cookieExpiry = access.expirationDate && access.expirationDate > now ? Math.round(access.expirationDate * 1000) : 0;
  return {
    accessToken,
    accessTokenName: access.name,
    accessTokenExpiresAt: typeof getJWTClaims(accessToken).exp === 'number' ? 0 : cookieExpiry,
    refreshToken: candidates[0]?.value || '',
    refreshTokenName: candidates[0]?.name || '',
    refreshTokenAlternatives: candidates.slice(1).map((c) => ({ name: c.name, value: c.value })),
    // Extra cookies are sent on as they came (URL-encoded where the browser had them so).
    cookie: buildExtraCookie(extra.map((c) => ({ name: c.name, value: c.raw })))
  };
}

/**
 * Converts configs from 2.1.0 and earlier (Cookie mode with the token inside
 * the cookie string) to the current layout, and removes cookies stored by
 * 2.2.0-2.3.4 that are no longer kept (only EXTRA_COOKIES are).
 */
export function migrateLegacyConfig() {
  const current = {
    accessToken: sc.getConfigValue('accessToken'),
    refreshToken: sc.getConfigValue('refreshToken'),
    cookie: sc.getConfigValue('cookie')
  };
  if (sc.getConfigValue('credentialsType') === 'cookie' && current.cookie.includes(`${TOKEN_COOKIE}=`)) {
    // In 2.1.0 Cookie mode the token lived in the cookie string.
    current.accessToken = '';
  }
  const next = normalizeCredentials(current);
  if (next.accessToken !== current.accessToken || next.refreshToken !== current.refreshToken || next.cookie !== current.cookie) {
    sc.setConfigValue('accessToken', next.accessToken);
    sc.setConfigValue('refreshToken', next.refreshToken);
    sc.setConfigValue('cookie', next.cookie);
    sc.saveConfig();
  }
}

/**
 * When the access token expires (ms), if known: the JWT's exp, else what was
 * learned from the cookie or the token endpoint's expires_in. Null if unknown.
 */
export function getAccessTokenExpiry(): number | null {
  const exp = getJWTClaims(sc.getConfigValue('accessToken')).exp;
  if (typeof exp === 'number') {
    return exp * 1000;
  }
  const stored = sc.getConfigValue('accessTokenExpiresAt');
  return stored > 0 ? stored : null;
}

/** Stores new credentials (from the settings page or the browser extension). */
export function storeCredentials(creds: CredentialsInput, refreshTokenAlternatives: string[] = [], accessTokenExpiresAt = 0) {
  sc.setConfigValue('accessToken', creds.accessToken);
  sc.setConfigValue('accessTokenExpiresAt', accessTokenExpiresAt);
  sc.setConfigValue('refreshToken', creds.refreshToken);
  sc.setConfigValue('refreshTokenAlternatives', refreshTokenAlternatives);
  sc.setConfigValue('cookie', creds.cookie);
  sc.saveConfig();
  sc.getCache().clear();
  sc.delete('accountName');
}

/** Hands the configured credentials to the SoundCloud API client. */
export function applyCredentials() {
  const accessToken = sc.getConfigValue('accessToken');
  const cookie = sc.getConfigValue('cookie');
  if (accessToken && cookie) {
    sc.setConfigValue('credentialsType', 'cookie');
    Model.setCookie(`${cookie}; ${TOKEN_COOKIE}=${accessToken}`);
  }
  else {
    sc.setConfigValue('credentialsType', 'accessToken');
    Model.setAccessToken(accessToken);
  }
}

/**
 * Looks up the signed-in user's name (shown on the settings page). Also
 * verifies that the access token works.
 */
export async function fetchAccountName(): Promise<string | null> {
  if (!sc.getConfigValue('accessToken')) {
    sc.delete('accountName');
    return null;
  }
  try {
    const profile = await Model.getInstance(ModelType.Me).getMyProfile();
    const name = profile ? (profile.username || profile.fullName || profile.permalink || null) : null;
    if (name) {
      sc.set('accountName', name);
    }
    return name;
  }
  catch (error: any) {
    sc.getLogger().warn(`[soundcloud] Could not fetch profile: ${error?.message || error}`);
    return null;
  }
}
