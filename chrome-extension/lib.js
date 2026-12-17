/* Shared helpers for the popup. No chrome.* calls here, so this file can be tested in Node. */
(function (root) {
  'use strict';

  const DEFAULT_URL = 'http://volumio.local';
  const ENDPOINT = 'soundcloud';

  /** "volumio.local" / "192.168.1.5:3000/" -> "http://volumio.local" / "http://192.168.1.5:3000" */
  function normalizeUrl(input) {
    let s = String(input || '').trim();
    if (!s) {
      return '';
    }
    if (!/^https?:\/\//i.test(s)) {
      s = 'http://' + s;
    }
    let url;
    try {
      url = new URL(s);
    }
    catch (e) {
      return '';
    }
    return url.origin;
  }

  function jwtClaims(value) {
    const parts = String(value || '').replace(/^OAuth\s+/i, '').split('.');
    if (parts.length !== 3) {
      return {};
    }
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const json = decodeURIComponent(Array.prototype.map.call(atob(b64 + '='.repeat((4 - b64.length % 4) % 4)),
        (c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
      const claims = JSON.parse(json);
      return claims && typeof claims === 'object' ? claims : {};
    }
    catch (e) {
      return {};
    }
  }

  function decode(value) {
    try {
      return decodeURIComponent(value);
    }
    catch (e) {
      return value;
    }
  }

  /** True for a JWT that looks like a SoundCloud login (exp plus client_id or a soundcloud issuer/subject). */
  function isSoundCloudJWT(claims) {
    if (typeof claims.exp !== 'number') {
      return false;
    }
    if (typeof claims.client_id === 'string') {
      return true;
    }
    return [ claims.iss, claims.sub, claims.aud ].some((v) => /soundcloud/i.test(JSON.stringify(v || '')));
  }

  /**
   * Is the browser signed in on soundcloud.com? Uses the cookie name SoundCloud
   * uses today (oauth_token, in any format), else any SoundCloud-looking JWT.
   * Returns { signedIn, expiresAt (ms) | null }. The plugin does the real recognition.
   */
  function loginInfo(cookies) {
    const now = Date.now() / 1000;
    const list = (cookies || []).filter((c) => c && c.value);
    const named = list.find((c) => c.name === 'oauth_token');
    if (named) {
      const claims = jwtClaims(decode(named.value));
      if (typeof claims.exp === 'number') {
        return { signedIn: claims.exp > now, expiresAt: claims.exp * 1000 };
      }
      // Older, non-JWT token: the cookie's own expiry is the best hint.
      return { signedIn: true, expiresAt: typeof named.expirationDate === 'number' ? named.expirationDate * 1000 : null };
    }
    const jwts = list.map((c) => jwtClaims(decode(c.value))).filter(isSoundCloudJWT);
    const valid = jwts.filter((c) => c.exp > now).sort((a, b) => b.exp - a.exp);
    if (valid.length > 0) {
      return { signedIn: true, expiresAt: valid[0].exp * 1000 };
    }
    return { signedIn: false, expiresAt: jwts.length ? Math.max(...jwts.map((c) => c.exp)) * 1000 : null };
  }

  // Cookies "Add to play history" needs; the plugin keeps only these besides the login.
  const EXTRA_COOKIES = [ 'sc_anonymous_id', 'sc_session', 'sc_tracking_user_id', 'datadome' ];

  /**
   * The cookies to send to Volumio: the login (oauth_*, anything named
   * *refresh*, SoundCloud-looking JWTs, HttpOnly sc_/soundcloud cookies in
   * case SoundCloud renames them) and EXTRA_COOKIES. Nothing else - in
   * particular not session cookies such as connect_session, consent or
   * tracking cookies, or third-party tokens.
   */
  function selectCookies(cookies) {
    return (cookies || []).filter((c) => c && c.name && c.value && (
      /^oauth_/i.test(c.name) ||
      /refresh/i.test(c.name) ||
      EXTRA_COOKIES.includes(c.name) ||
      (c.httpOnly && /^(sc_|soundcloud)/i.test(c.name)) ||
      isSoundCloudJWT(jwtClaims(decode(c.value)))
    ) && !/^connect_session$/i.test(c.name));
  }

  /**
   * True for addresses on the local network: *.local, names without a dot,
   * localhost, and private, loopback and link-local IP addresses.
   */
  function isLocalAddress(url) {
    let host;
    try {
      host = new URL(url).hostname.toLowerCase();
    }
    catch (e) {
      return false;
    }
    host = host.replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.lan') || host.endsWith('.home.arpa') || !host.includes('.') && !host.includes(':')) {
      return true;
    }
    const v4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (v4) {
      const [ a, b ] = [ Number(v4[1]), Number(v4[2]) ];
      return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
    }
    if (host.includes(':')) {
      return host === '::1' || /^f[cd]/.test(host) || /^fe[89ab]/.test(host);
    }
    return false;
  }

  /** Volumio's own device id (stable across plugin reinstalls), or null. */
  async function getVolumioDeviceId(baseUrl, fetchImpl) {
    const doFetch = fetchImpl || fetch;
    try {
      const response = await doFetch(baseUrl + '/api/v1/getSystemInfo', { signal: AbortSignal.timeout(10000) });
      const info = await response.json();
      return info && typeof info.id === 'string' && info.id ? { id: info.id, name: typeof info.name === 'string' ? info.name : '' } : null;
    }
    catch (e) {
      return null;
    }
  }

  /** URL to pass to chrome.cookies.remove() for a cookie from chrome.cookies.getAll(). */
  function cookieUrl(cookie) {
    const host = String(cookie.domain || '').replace(/^\./, '');
    return (cookie.secure ? 'https://' : 'http://') + host + (cookie.path || '/');
  }

  class VolumioError extends Error {
    constructor(code, message) {
      super(message || code);
      this.code = code;
    }
  }

  /**
   * Calls the SoundCloud plugin's REST endpoint on Volumio.
   * Volumio answers { success, data } or { success: false, error }.
   */
  async function callVolumio(baseUrl, data, fetchImpl) {
    const doFetch = fetchImpl || fetch;
    let response;
    try {
      response = await doFetch(baseUrl + '/api/v1/pluginEndpoint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: ENDPOINT, data }),
        signal: AbortSignal.timeout(10000)
      });
    }
    catch (e) {
      throw new VolumioError('unreachable', e && e.message);
    }
    if (!response.ok) {
      throw new VolumioError('http', 'HTTP ' + response.status);
    }
    let json;
    try {
      json = await response.json();
    }
    catch (e) {
      throw new VolumioError('notVolumio');
    }
    if (!json || json.success !== true) {
      // Endpoint not registered: plugin missing, disabled or too old.
      throw new VolumioError('noPlugin', json && json.error ? String(json.error) : '');
    }
    return json.data;
  }

  root.ScVolumio = { DEFAULT_URL, normalizeUrl, jwtClaims, loginInfo, selectCookies, isLocalAddress, getVolumioDeviceId, cookieUrl, callVolumio, VolumioError };
})(typeof window !== 'undefined' ? window : globalThis);
