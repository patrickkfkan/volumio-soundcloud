"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EXTRA_COOKIES = exports.REFRESH_COOKIE = exports.TOKEN_COOKIE = void 0;
exports.getJWTClaims = getJWTClaims;
exports.isSoundCloudJWT = isSoundCloudJWT;
exports.getCookieValue = getCookieValue;
exports.keepExtraCookies = keepExtraCookies;
exports.getCookieNames = getCookieNames;
exports.normalizeCredentials = normalizeCredentials;
exports.recognizeCookies = recognizeCookies;
exports.migrateLegacyConfig = migrateLegacyConfig;
exports.getAccessTokenExpiry = getAccessTokenExpiry;
exports.storeCredentials = storeCredentials;
exports.applyCredentials = applyCredentials;
exports.fetchAccountName = fetchAccountName;
const SoundCloudContext_1 = __importDefault(require("../SoundCloudContext"));
const model_1 = __importStar(require("../model"));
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
exports.TOKEN_COOKIE = 'oauth_token';
exports.REFRESH_COOKIE = 'oauth_refresh_token';
/*
 * The only other cookies that are stored: what "Add to play history" needs
 * (soundcloud-fetch's EventTracking reads the three sc_* cookies and fetches
 * soundcloud.com with the cookie string to get an analytics id; datadome is
 * SoundCloud's bot protection for that page request). None of them is a
 * login credential. Session cookies that can create new logins (such as
 * connect_session) are never stored.
 */
exports.EXTRA_COOKIES = ['sc_anonymous_id', 'sc_session', 'sc_tracking_user_id', 'datadome'];
const MAX_EXTRA_COOKIE_LENGTH = 8192;
const MAX_COOKIE_VALUE_LENGTH = 4096;
function getJWTClaims(token) {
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
function isSoundCloudJWT(claims) {
    if (typeof claims.exp !== 'number') {
        return false;
    }
    if (typeof claims.client_id === 'string') {
        return true;
    }
    return [claims.iss, claims.sub, claims.aud].some((v) => /soundcloud/i.test(JSON.stringify(v ?? '')));
}
function splitCookie(cookie) {
    return cookie.split(';').map((part) => {
        const i = part.indexOf('=');
        return i > 0 ? { name: part.slice(0, i).trim(), value: part.slice(i + 1).trim() } : null;
    }).filter((p) => !!p && !!p.name);
}
function getCookieValue(cookie, name) {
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
function keepExtraCookies(cookie) {
    return buildExtraCookie(splitCookie(cookie || ''));
}
/** Names of the cookies in a cookie string, for display without values. */
function getCookieNames(cookie) {
    return splitCookie(cookie || '').map((p) => p.name);
}
function buildExtraCookie(cookies) {
    const ordered = exports.EXTRA_COOKIES
        .map((name) => cookies.find((c) => c.name === name))
        .filter((c) => !!c);
    const parts = [];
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
function normalizeCredentials(input) {
    const clean = (value, name) => {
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
    if (!cookie && pasted.includes(';') && pasted.includes(`${exports.TOKEN_COOKIE}=`)) {
        // Whole Cookie header pasted into the oauth_token field.
        cookie = pasted;
    }
    const accessToken = clean(input.accessToken, exports.TOKEN_COOKIE) || getCookieValue(cookie, exports.TOKEN_COOKIE);
    const refreshToken = clean(input.refreshToken, exports.REFRESH_COOKIE) || getCookieValue(cookie, exports.REFRESH_COOKIE);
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
function recognizeCookies(input) {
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
    const nameRank = (name) => /oauth/i.test(name) ? 0 : /auth/i.test(name) ? 1 : /^sc_/i.test(name) ? 2 : 3;
    const access = cookies.find((c) => c.name === exports.TOKEN_COOKIE) ||
        scJWTs.sort((a, b) => (nameRank(a.name) - nameRank(b.name)) ||
            (Number(b.claims.exp > now) - Number(a.claims.exp > now)) ||
            (b.claims.exp - a.claims.exp))[0];
    if (!access) {
        return null;
    }
    // Refresh token candidates, best first.
    const isCandidate = (c) => c.name !== access.name && !isSoundCloudJWT(getJWTClaims(c.value));
    const seen = new Set();
    const candidates = [
        ...cookies.filter((c) => c.name === exports.REFRESH_COOKIE),
        ...cookies.filter((c) => /refresh/i.test(c.name)),
        // Renamed refresh cookie: HttpOnly and SoundCloud-looking. Never third-party
        // cookies, which would otherwise be sent to SoundCloud's token endpoint.
        ...cookies.filter((c) => c.httpOnly && /^(oauth|sc_|soundcloud)/i.test(c.name) && !exports.EXTRA_COOKIES.includes(c.name))
    ].filter((c) => isCandidate(c) && !seen.has(c.name) && seen.add(c.name));
    const extra = cookies.filter((c) => exports.EXTRA_COOKIES.includes(c.name));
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
function migrateLegacyConfig() {
    const current = {
        accessToken: SoundCloudContext_1.default.getConfigValue('accessToken'),
        refreshToken: SoundCloudContext_1.default.getConfigValue('refreshToken'),
        cookie: SoundCloudContext_1.default.getConfigValue('cookie')
    };
    if (SoundCloudContext_1.default.getConfigValue('credentialsType') === 'cookie' && current.cookie.includes(`${exports.TOKEN_COOKIE}=`)) {
        // In 2.1.0 Cookie mode the token lived in the cookie string.
        current.accessToken = '';
    }
    const next = normalizeCredentials(current);
    if (next.accessToken !== current.accessToken || next.refreshToken !== current.refreshToken || next.cookie !== current.cookie) {
        SoundCloudContext_1.default.setConfigValue('accessToken', next.accessToken);
        SoundCloudContext_1.default.setConfigValue('refreshToken', next.refreshToken);
        SoundCloudContext_1.default.setConfigValue('cookie', next.cookie);
        SoundCloudContext_1.default.saveConfig();
    }
}
/**
 * When the access token expires (ms), if known: the JWT's exp, else what was
 * learned from the cookie or the token endpoint's expires_in. Null if unknown.
 */
function getAccessTokenExpiry() {
    const exp = getJWTClaims(SoundCloudContext_1.default.getConfigValue('accessToken')).exp;
    if (typeof exp === 'number') {
        return exp * 1000;
    }
    const stored = SoundCloudContext_1.default.getConfigValue('accessTokenExpiresAt');
    return stored > 0 ? stored : null;
}
/** Stores new credentials (from the settings page or the browser extension). */
function storeCredentials(creds, refreshTokenAlternatives = [], accessTokenExpiresAt = 0) {
    SoundCloudContext_1.default.setConfigValue('accessToken', creds.accessToken);
    SoundCloudContext_1.default.setConfigValue('accessTokenExpiresAt', accessTokenExpiresAt);
    SoundCloudContext_1.default.setConfigValue('refreshToken', creds.refreshToken);
    SoundCloudContext_1.default.setConfigValue('refreshTokenAlternatives', refreshTokenAlternatives);
    SoundCloudContext_1.default.setConfigValue('cookie', creds.cookie);
    SoundCloudContext_1.default.saveConfig();
    SoundCloudContext_1.default.getCache().clear();
    SoundCloudContext_1.default.delete('accountName');
}
/** Hands the configured credentials to the SoundCloud API client. */
function applyCredentials() {
    const accessToken = SoundCloudContext_1.default.getConfigValue('accessToken');
    const cookie = SoundCloudContext_1.default.getConfigValue('cookie');
    if (accessToken && cookie) {
        SoundCloudContext_1.default.setConfigValue('credentialsType', 'cookie');
        model_1.default.setCookie(`${cookie}; ${exports.TOKEN_COOKIE}=${accessToken}`);
    }
    else {
        SoundCloudContext_1.default.setConfigValue('credentialsType', 'accessToken');
        model_1.default.setAccessToken(accessToken);
    }
}
/**
 * Looks up the signed-in user's name (shown on the settings page). Also
 * verifies that the access token works.
 */
async function fetchAccountName() {
    if (!SoundCloudContext_1.default.getConfigValue('accessToken')) {
        SoundCloudContext_1.default.delete('accountName');
        return null;
    }
    try {
        const profile = await model_1.default.getInstance(model_1.ModelType.Me).getMyProfile();
        const name = profile ? (profile.username || profile.fullName || profile.permalink || null) : null;
        if (name) {
            SoundCloudContext_1.default.set('accountName', name);
        }
        return name;
    }
    catch (error) {
        SoundCloudContext_1.default.getLogger().warn(`[soundcloud] Could not fetch profile: ${error?.message || error}`);
        return null;
    }
}
//# sourceMappingURL=Credentials.js.map