"use strict";
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _a, _TokenRefresher_timer, _TokenRefresher_failures, _TokenRefresher_running, _TokenRefresher_generation, _TokenRefresher_status, _TokenRefresher_clearTimer, _TokenRefresher_schedule, _TokenRefresher_doRefresh;
Object.defineProperty(exports, "__esModule", { value: true });
const SoundCloudContext_1 = __importDefault(require("../SoundCloudContext"));
const soundcloud_fetch_1 = __importDefault(require("soundcloud-fetch"));
const Credentials_1 = require("./Credentials");
/**
 * Keeps the SoundCloud access token valid.
 *
 * Since SoundCloud's new login flow, the web player's `oauth_token` is a JWT
 * that expires within about a day. SoundCloud's own server renews it with the
 * `oauth_refresh_token` cookie against the token endpoint below; this class
 * does the same, so the user only has to sign in once.
 *
 * Refresh tokens are single use: every refresh returns a new one, which is
 * written to the plugin config before anything else.
 */
const TOKEN_URL = 'https://secure.soundcloud.com/oauth/token';
// Refresh this many seconds before the access token expires.
const REFRESH_BUFFER = 600;
// Retry delays after temporary errors (network, 429, 5xx).
const RETRY_DELAY_MIN = 60;
const RETRY_DELAY_MAX = 900;
// Longest single wait; the schedule is re-evaluated after it.
const MAX_WAIT = 12 * 3600;
// Access token with unknown expiry (not a JWT, no cookie expiry): refresh
// soon to learn expires_in from the token endpoint...
const UNKNOWN_EXPIRY_FIRST_REFRESH = 60;
// ...and if the endpoint does not say either, assume this lifetime.
const ASSUMED_LIFETIME = 6 * 3600;
class RefreshRejectedError extends Error {
}
class TokenRefresher {
    static getStatus() {
        return {
            ...__classPrivateFieldGet(this, _a, "f", _TokenRefresher_status),
            expiresAt: (0, Credentials_1.getAccessTokenExpiry)()
        };
    }
    /** (Re)starts with the current config; call after credentials changed. */
    static start() {
        this.stop();
        __classPrivateFieldSet(this, _a, 0, "f", _TokenRefresher_failures);
        __classPrivateFieldSet(this, _a, { expiresAt: null, nextRefreshAt: null, lastRefreshAt: __classPrivateFieldGet(this, _a, "f", _TokenRefresher_status).lastRefreshAt, error: null }, "f", _TokenRefresher_status);
        __classPrivateFieldGet(this, _a, "m", _TokenRefresher_schedule).call(this);
    }
    static stop() {
        var _b;
        __classPrivateFieldSet(this, _a, (_b = __classPrivateFieldGet(this, _a, "f", _TokenRefresher_generation), _b++, _b), "f", _TokenRefresher_generation);
        __classPrivateFieldGet(this, _a, "m", _TokenRefresher_clearTimer).call(this);
    }
    /** Refreshes now. Resolves true on success. */
    static refresh() {
        if (!__classPrivateFieldGet(this, _a, "f", _TokenRefresher_running)) {
            __classPrivateFieldSet(this, _a, __classPrivateFieldGet(this, _a, "m", _TokenRefresher_doRefresh).call(this).finally(() => {
                __classPrivateFieldSet(this, _a, null, "f", _TokenRefresher_running);
            }), "f", _TokenRefresher_running);
        }
        return __classPrivateFieldGet(this, _a, "f", _TokenRefresher_running);
    }
}
_a = TokenRefresher, _TokenRefresher_clearTimer = function _TokenRefresher_clearTimer() {
    if (__classPrivateFieldGet(this, _a, "f", _TokenRefresher_timer)) {
        clearTimeout(__classPrivateFieldGet(this, _a, "f", _TokenRefresher_timer));
        __classPrivateFieldSet(this, _a, null, "f", _TokenRefresher_timer);
    }
    __classPrivateFieldGet(this, _a, "f", _TokenRefresher_status).nextRefreshAt = null;
}, _TokenRefresher_schedule = function _TokenRefresher_schedule(delaySec) {
    __classPrivateFieldGet(this, _a, "m", _TokenRefresher_clearTimer).call(this);
    const accessToken = SoundCloudContext_1.default.getConfigValue('accessToken');
    const refreshToken = SoundCloudContext_1.default.getConfigValue('refreshToken');
    if (!accessToken || !refreshToken) {
        SoundCloudContext_1.default.getLogger().info('[soundcloud] No refresh token configured - access token will not be renewed automatically.');
        return;
    }
    if (delaySec === undefined) {
        const expiresAt = (0, Credentials_1.getAccessTokenExpiry)();
        if (expiresAt === null) {
            delaySec = UNKNOWN_EXPIRY_FIRST_REFRESH;
            SoundCloudContext_1.default.getLogger().info(`[soundcloud] Access token expiry unknown - refreshing in ${delaySec}s to learn it.`);
        }
        else {
            delaySec = Math.max(Math.floor((expiresAt - Date.now()) / 1000) - REFRESH_BUFFER, 0);
            SoundCloudContext_1.default.getLogger().info(`[soundcloud] Access token expires ${new Date(expiresAt).toISOString()}, refresh in ${Math.round(delaySec / 60)} min.`);
        }
    }
    const generation = __classPrivateFieldGet(this, _a, "f", _TokenRefresher_generation);
    const wait = Math.min(delaySec, MAX_WAIT);
    __classPrivateFieldGet(this, _a, "f", _TokenRefresher_status).nextRefreshAt = Date.now() + delaySec * 1000;
    __classPrivateFieldSet(this, _a, setTimeout(() => {
        __classPrivateFieldSet(this, _a, null, "f", _TokenRefresher_timer);
        if (generation !== __classPrivateFieldGet(this, _a, "f", _TokenRefresher_generation)) {
            return;
        }
        if (wait < delaySec) {
            // Long wait split up: re-evaluate from current config.
            __classPrivateFieldGet(this, _a, "m", _TokenRefresher_schedule).call(this);
            return;
        }
        void this.refresh();
    }, wait * 1000), "f", _TokenRefresher_timer);
}, _TokenRefresher_doRefresh = async function _TokenRefresher_doRefresh() {
    var _b;
    const generation = __classPrivateFieldGet(this, _a, "f", _TokenRefresher_generation);
    const accessToken = SoundCloudContext_1.default.getConfigValue('accessToken');
    const refreshToken = SoundCloudContext_1.default.getConfigValue('refreshToken');
    if (!refreshToken) {
        return false;
    }
    try {
        const clientId = (0, Credentials_1.getJWTClaims)(accessToken).client_id || await soundcloud_fetch_1.default.generateClientId();
        const response = await fetch(TOKEN_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Accept': 'application/json'
            },
            body: new URLSearchParams({
                client_id: clientId,
                grant_type: 'refresh_token',
                refresh_token: refreshToken
            }).toString(),
            signal: AbortSignal.timeout(30000)
        });
        if ([400, 401, 403].includes(response.status)) {
            throw new RefreshRejectedError(`SoundCloud rejected the refresh token (HTTP ${response.status})`);
        }
        if (!response.ok) {
            throw Error(`Token endpoint returned HTTP ${response.status}`);
        }
        const data = await response.json();
        if (typeof data.access_token !== 'string' || !data.access_token) {
            throw Error('Token endpoint response has no access_token');
        }
        if (generation !== __classPrivateFieldGet(this, _a, "f", _TokenRefresher_generation)) {
            // Credentials were changed by the user while we were refreshing.
            return false;
        }
        const newRefreshToken = typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : refreshToken;
        // Refresh token first: the old one is already spent.
        SoundCloudContext_1.default.setConfigValue('refreshToken', newRefreshToken);
        SoundCloudContext_1.default.setConfigValue('accessToken', data.access_token);
        SoundCloudContext_1.default.setConfigValue('refreshTokenAlternatives', []);
        // Expiry for tokens that are not JWTs: expires_in, else an assumed lifetime.
        const expiresIn = Number(data.expires_in);
        SoundCloudContext_1.default.setConfigValue('accessTokenExpiresAt', typeof (0, Credentials_1.getJWTClaims)(data.access_token).exp === 'number' ? 0 :
            Date.now() + (expiresIn > 0 ? expiresIn : ASSUMED_LIFETIME) * 1000);
        SoundCloudContext_1.default.saveConfig();
        (0, Credentials_1.applyCredentials)();
        __classPrivateFieldSet(this, _a, 0, "f", _TokenRefresher_failures);
        __classPrivateFieldGet(this, _a, "f", _TokenRefresher_status).error = null;
        __classPrivateFieldGet(this, _a, "f", _TokenRefresher_status).lastRefreshAt = Date.now();
        SoundCloudContext_1.default.getLogger().info('[soundcloud] Access token refreshed.');
        __classPrivateFieldGet(this, _a, "m", _TokenRefresher_schedule).call(this);
        if (!SoundCloudContext_1.default.get('accountName')) {
            void (0, Credentials_1.fetchAccountName)();
        }
        return true;
    }
    catch (error) {
        if (generation !== __classPrivateFieldGet(this, _a, "f", _TokenRefresher_generation)) {
            return false;
        }
        if (error instanceof RefreshRejectedError) {
            const alternatives = SoundCloudContext_1.default.getConfigValue('refreshTokenAlternatives');
            if (alternatives.length > 0) {
                // Cookie names were not the expected ones: try the next candidate.
                SoundCloudContext_1.default.getLogger().warn(`[soundcloud] ${error.message}; trying the next of ${alternatives.length} other refresh token candidate(s).`);
                SoundCloudContext_1.default.setConfigValue('refreshToken', alternatives[0]);
                SoundCloudContext_1.default.setConfigValue('refreshTokenAlternatives', alternatives.slice(1));
                SoundCloudContext_1.default.saveConfig();
                return __classPrivateFieldGet(this, _a, "m", _TokenRefresher_doRefresh).call(this);
            }
            SoundCloudContext_1.default.getLogger().error(`[soundcloud] ${error.message}. Sign in again in the plugin settings.`);
            __classPrivateFieldGet(this, _a, "f", _TokenRefresher_status).error = { type: 'rejected', message: error.message };
            SoundCloudContext_1.default.toast('error', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_ERR_REFRESH_REJECTED'));
            SoundCloudContext_1.default.refreshUIConfig();
            return false;
        }
        const delay = Math.min(RETRY_DELAY_MIN * 2 ** __classPrivateFieldGet(this, _a, "f", _TokenRefresher_failures), RETRY_DELAY_MAX);
        __classPrivateFieldSet(this, _a, (_b = __classPrivateFieldGet(this, _a, "f", _TokenRefresher_failures), _b++, _b), "f", _TokenRefresher_failures);
        __classPrivateFieldGet(this, _a, "f", _TokenRefresher_status).error = { type: 'temporary', message: error?.message || String(error) };
        SoundCloudContext_1.default.getLogger().warn(`[soundcloud] Refreshing access token failed, retrying in ${delay}s: ${error?.message || error}`);
        __classPrivateFieldGet(this, _a, "m", _TokenRefresher_schedule).call(this, delay);
        return false;
    }
};
_TokenRefresher_timer = { value: null };
_TokenRefresher_failures = { value: 0 };
_TokenRefresher_running = { value: null };
// Bumped on every (re)start/stop so stale timers and refreshes are ignored.
_TokenRefresher_generation = { value: 0 };
_TokenRefresher_status = { value: { expiresAt: null, nextRefreshAt: null, lastRefreshAt: null, error: null } };
exports.default = TokenRefresher;
//# sourceMappingURL=TokenRefresher.js.map