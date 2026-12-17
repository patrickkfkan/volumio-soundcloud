import sc from '../SoundCloudContext';
import SoundCloud from 'soundcloud-fetch';
import { applyCredentials, fetchAccountName, getAccessTokenExpiry, getJWTClaims } from './Credentials';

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

class RefreshRejectedError extends Error {}

export interface TokenStatus {
  // When the current access token expires (ms), if known.
  expiresAt: number | null;
  // When the next automatic refresh is planned (ms), if any.
  nextRefreshAt: number | null;
  lastRefreshAt: number | null;
  // 'rejected': SoundCloud refused the refresh token, user must sign in again.
  // 'temporary': network/server error, will retry.
  error: { type: 'rejected' | 'temporary'; message: string } | null;
}

export default class TokenRefresher {

  static #timer: NodeJS.Timeout | null = null;
  static #failures = 0;
  static #running: Promise<boolean> | null = null;
  // Bumped on every (re)start/stop so stale timers and refreshes are ignored.
  static #generation = 0;
  static #status: TokenStatus = { expiresAt: null, nextRefreshAt: null, lastRefreshAt: null, error: null };

  static getStatus(): TokenStatus {
    return {
      ...this.#status,
      expiresAt: getAccessTokenExpiry()
    };
  }

  /** (Re)starts with the current config; call after credentials changed. */
  static start() {
    this.stop();
    this.#failures = 0;
    this.#status = { expiresAt: null, nextRefreshAt: null, lastRefreshAt: this.#status.lastRefreshAt, error: null };
    this.#schedule();
  }

  static stop() {
    this.#generation++;
    this.#clearTimer();
  }

  static #clearTimer() {
    if (this.#timer) {
      clearTimeout(this.#timer);
      this.#timer = null;
    }
    this.#status.nextRefreshAt = null;
  }

  static #schedule(delaySec?: number) {
    this.#clearTimer();
    const accessToken = sc.getConfigValue('accessToken');
    const refreshToken = sc.getConfigValue('refreshToken');
    if (!accessToken || !refreshToken) {
      sc.getLogger().info('[soundcloud] No refresh token configured - access token will not be renewed automatically.');
      return;
    }
    if (delaySec === undefined) {
      const expiresAt = getAccessTokenExpiry();
      if (expiresAt === null) {
        delaySec = UNKNOWN_EXPIRY_FIRST_REFRESH;
        sc.getLogger().info(`[soundcloud] Access token expiry unknown - refreshing in ${delaySec}s to learn it.`);
      }
      else {
        delaySec = Math.max(Math.floor((expiresAt - Date.now()) / 1000) - REFRESH_BUFFER, 0);
        sc.getLogger().info(`[soundcloud] Access token expires ${new Date(expiresAt).toISOString()}, refresh in ${Math.round(delaySec / 60)} min.`);
      }
    }
    const generation = this.#generation;
    const wait = Math.min(delaySec, MAX_WAIT);
    this.#status.nextRefreshAt = Date.now() + delaySec * 1000;
    this.#timer = setTimeout(() => {
      this.#timer = null;
      if (generation !== this.#generation) {
        return;
      }
      if (wait < delaySec) {
        // Long wait split up: re-evaluate from current config.
        this.#schedule();
        return;
      }
      void this.refresh();
    }, wait * 1000);
  }

  /** Refreshes now. Resolves true on success. */
  static refresh(): Promise<boolean> {
    if (!this.#running) {
      this.#running = this.#doRefresh().finally(() => {
        this.#running = null;
      });
    }
    return this.#running;
  }

  static async #doRefresh(): Promise<boolean> {
    const generation = this.#generation;
    const accessToken = sc.getConfigValue('accessToken');
    const refreshToken = sc.getConfigValue('refreshToken');
    if (!refreshToken) {
      return false;
    }
    try {
      const clientId = getJWTClaims(accessToken).client_id || await SoundCloud.generateClientId();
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
      if ([ 400, 401, 403 ].includes(response.status)) {
        throw new RefreshRejectedError(`SoundCloud rejected the refresh token (HTTP ${response.status})`);
      }
      if (!response.ok) {
        throw Error(`Token endpoint returned HTTP ${response.status}`);
      }
      const data = await response.json() as Record<string, any>;
      if (typeof data.access_token !== 'string' || !data.access_token) {
        throw Error('Token endpoint response has no access_token');
      }
      if (generation !== this.#generation) {
        // Credentials were changed by the user while we were refreshing.
        return false;
      }
      const newRefreshToken = typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : refreshToken;
      // Refresh token first: the old one is already spent.
      sc.setConfigValue('refreshToken', newRefreshToken);
      sc.setConfigValue('accessToken', data.access_token);
      sc.setConfigValue('refreshTokenAlternatives', []);
      // Expiry for tokens that are not JWTs: expires_in, else an assumed lifetime.
      const expiresIn = Number(data.expires_in);
      sc.setConfigValue('accessTokenExpiresAt', typeof getJWTClaims(data.access_token).exp === 'number' ? 0 :
        Date.now() + (expiresIn > 0 ? expiresIn : ASSUMED_LIFETIME) * 1000);
      sc.saveConfig();
      applyCredentials();
      this.#failures = 0;
      this.#status.error = null;
      this.#status.lastRefreshAt = Date.now();
      sc.getLogger().info('[soundcloud] Access token refreshed.');
      this.#schedule();
      if (!sc.get('accountName')) {
        void fetchAccountName();
      }
      return true;
    }
    catch (error: any) {
      if (generation !== this.#generation) {
        return false;
      }
      if (error instanceof RefreshRejectedError) {
        const alternatives = sc.getConfigValue('refreshTokenAlternatives');
        if (alternatives.length > 0) {
          // Cookie names were not the expected ones: try the next candidate.
          sc.getLogger().warn(`[soundcloud] ${error.message}; trying the next of ${alternatives.length} other refresh token candidate(s).`);
          sc.setConfigValue('refreshToken', alternatives[0]);
          sc.setConfigValue('refreshTokenAlternatives', alternatives.slice(1));
          sc.saveConfig();
          return this.#doRefresh();
        }
        sc.getLogger().error(`[soundcloud] ${error.message}. Sign in again in the plugin settings.`);
        this.#status.error = { type: 'rejected', message: error.message };
        sc.toast('error', sc.getI18n('SOUNDCLOUD_ERR_REFRESH_REJECTED'));
        sc.refreshUIConfig();
        return false;
      }
      const delay = Math.min(RETRY_DELAY_MIN * 2 ** this.#failures, RETRY_DELAY_MAX);
      this.#failures++;
      this.#status.error = { type: 'temporary', message: error?.message || String(error) };
      sc.getLogger().warn(`[soundcloud] Refreshing access token failed, retrying in ${delay}s: ${error?.message || error}`);
      this.#schedule(delay);
      return false;
    }
  }
}
