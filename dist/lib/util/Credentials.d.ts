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
export declare const TOKEN_COOKIE = "oauth_token";
export declare const REFRESH_COOKIE = "oauth_refresh_token";
export declare const EXTRA_COOKIES: string[];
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
    expirationDate?: number;
}
export interface RecognizedCredentials {
    accessToken: string;
    accessTokenName: string;
    accessTokenExpiresAt: number;
    refreshToken: string;
    refreshTokenName: string;
    refreshTokenAlternatives: {
        name: string;
        value: string;
    }[];
    cookie: string;
}
export declare function getJWTClaims(token: string): Record<string, any>;
/**
 * A JWT that looks like a SoundCloud login: has exp, and client_id or a
 * soundcloud issuer/subject/audience. (The web player treats client_id as
 * optional, so it is not required.)
 */
export declare function isSoundCloudJWT(claims: Record<string, any>): boolean;
export declare function getCookieValue(cookie: string, name: string): string;
/** Keeps only the EXTRA_COOKIES of a cookie string (values unchanged). */
export declare function keepExtraCookies(cookie: string): string;
/** Names of the cookies in a cookie string, for display without values. */
export declare function getCookieNames(cookie: string): string[];
/**
 * Cleans up what the user pasted in the manual sign-in fields:
 * - strips "OAuth " prefixes, quotes and "name=" prefixes from the token fields;
 * - takes oauth_token / oauth_refresh_token from a pasted cookie string when the
 *   token fields are empty (or hold the whole cookie string);
 * - keeps only EXTRA_COOKIES of the cookie string, so neither the tokens nor any
 *   other session cookie is stored there.
 */
export declare function normalizeCredentials(input: CredentialsInput): CredentialsInput;
/**
 * Picks the SoundCloud credentials out of all cookies the browser extension
 * found for soundcloud.com, without relying only on cookie names.
 */
export declare function recognizeCookies(input: BrowserCookie[]): RecognizedCredentials | null;
/**
 * Converts configs from 2.1.0 and earlier (Cookie mode with the token inside
 * the cookie string) to the current layout, and removes cookies stored by
 * 2.2.0-2.3.4 that are no longer kept (only EXTRA_COOKIES are).
 */
export declare function migrateLegacyConfig(): void;
/**
 * When the access token expires (ms), if known: the JWT's exp, else what was
 * learned from the cookie or the token endpoint's expires_in. Null if unknown.
 */
export declare function getAccessTokenExpiry(): number | null;
/** Stores new credentials (from the settings page or the browser extension). */
export declare function storeCredentials(creds: CredentialsInput, refreshTokenAlternatives?: string[], accessTokenExpiresAt?: number): void;
/** Hands the configured credentials to the SoundCloud API client. */
export declare function applyCredentials(): void;
/**
 * Looks up the signed-in user's name (shown on the settings page). Also
 * verifies that the access token works.
 */
export declare function fetchAccountName(): Promise<string | null>;
//# sourceMappingURL=Credentials.d.ts.map