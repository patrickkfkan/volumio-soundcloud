// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import libQ from 'kew';
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import vconf from 'v-conf';

import sc from './lib/SoundCloudContext';
import BrowseController from './lib/controller/browse/BrowseController';
import SearchController, { type SearchQuery } from './lib/controller/search/SearchController';
import PlayController from './lib/controller/play/PlayController';
import { jsPromiseToKew, kewToJSPromise } from './lib/util/Misc';
import { type QueueItem } from './lib/controller/browse/view-handlers/ExplodableViewHandler';
import locales from './assets/locales.json';
import Model from './lib/model';
import UIConfigHelper from './lib/config/UIConfigHelper';
import TokenRefresher from './lib/util/TokenRefresher';
import { applyCredentials, type BrowserCookie, fetchAccountName, getCookieNames, migrateLegacyConfig, normalizeCredentials, recognizeCookies, storeCredentials } from './lib/util/Credentials';
import os from 'os';
import { getPluginInfo, getReleaseAssetLink } from './lib/util/PluginInfo';

const REST_ENDPOINT = 'soundcloud';

/*
 * Volumio keeps a plugin's instance after uninstalling it, and with the
 * loader each (re)install gets its own copy of the modules. Make sure only
 * one instance is active: a new one stops the previous one first, so two
 * token refreshers never race for the same single-use refresh token.
 */
const ACTIVE_INSTANCE_KEY = Symbol.for('volumio.music_service.soundcloud.activeInstance');
type ActiveInstance = { stop: () => void };
const globalRegistry = globalThis as unknown as Record<symbol, ActiveInstance | undefined>;

interface GotoParams extends QueueItem {
  type: 'album' | 'artist';
}

class ControllerSoundCloud {
  #context: any;
  #config: any;
  #commandRouter: any;

  #browseController: BrowseController | null;
  #searchController: SearchController | null;
  #playController: PlayController | null;

  constructor(context: any) {
    this.#context = context;
    this.#commandRouter = context.coreCommand;
  }

  getUIConfig() {
    return jsPromiseToKew(this.#doGetUIConfig())
      .fail((error: any) => {
        sc.getLogger().error(`[soundcloud] getUIConfig(): Cannot populate configuration - ${error}`);
        throw error;
      });
  }

  async #doGetUIConfig() {
    const langCode = this.#commandRouter.sharedVars.get('language_code');
    const _uiconf = await kewToJSPromise(this.#commandRouter.i18nJson(
      `${__dirname}/i18n/strings_${langCode}.json`,
      `${__dirname}/i18n/strings_en.json`,
      `${__dirname}/UIConfig.json`)) ;
    const uiconf = UIConfigHelper.observe(_uiconf);

    const accountUIConf = uiconf.section_account;
    const extensionUIConf = uiconf.section_extension;
    const manualUIConf = uiconf.section_manual;
    const generalUIConf = uiconf.section_general;
    const playbackConf = uiconf.section_playback;
    const cacheUIConf = uiconf.section_cache;

    // Account status
    const accessToken = sc.getConfigValue('accessToken');
    const refreshToken = sc.getConfigValue('refreshToken');
    const cookie = sc.getConfigValue('cookie');
    if (accessToken && !sc.get('accountName')) {
      await Promise.race([ fetchAccountName(), new Promise((resolve) => setTimeout(resolve, 3000)) ]);
    }
    accountUIConf.description = this.#getAccountStatusText(langCode);
    accountUIConf.content.accountRefreshNow.hidden = !accessToken || !refreshToken;
    accountUIConf.content.accountSignOut.hidden = !accessToken;

    // Where this copy comes from: links follow package.json "repository".
    const info = getPluginInfo();
    accountUIConf.content.accountAbout.onClick = { type: 'openUrl', url: info.repoUrl };
    accountUIConf.content.accountAbout.description = sc.getI18n('SOUNDCLOUD_ABOUT_DESC', info.version, info.repoName,
      sc.getI18n(info.manuallyInstalled ? 'SOUNDCLOUD_INSTALLED_MANUALLY' : 'SOUNDCLOUD_INSTALLED_STORE'));
    // The extension zip from the release of exactly this plugin version.
    extensionUIConf.content.extensionInstall.onClick = { type: 'openUrl', url: getReleaseAssetLink(info, 'extension') };
    extensionUIConf.content.extensionReleases.onClick = { type: 'openUrl', url: `${info.repoUrl}/releases/latest` };

    // Extension
    const { address, ips } = this.#getVolumioAddresses();
    extensionUIConf.content.extensionVolumioAddress.value = address;
    extensionUIConf.content.extensionVolumioAddress.description = ips.length > 0 ?
      sc.getI18n('SOUNDCLOUD_DESC_EXTENSION_ADDRESS', ips.map((ip) => `http://${ip}`).join(', '))
      : sc.getI18n('SOUNDCLOUD_DESC_EXTENSION_ADDRESS_NO_IP');

    // Manual sign-in. Saved values are never sent to the browser: anyone on the
    // network (and possibly web pages, Volumio's API allows any origin) can
    // read this page's data. The fields stay empty; a placeholder says what is
    // saved, and saving with empty fields keeps it.
    const savedHint = (value: string) => value ?
      sc.getI18n('SOUNDCLOUD_SAVED_VALUE', value.length > 12 ? value.slice(-4) : '••••')
      : '';
    manualUIConf.content.accessToken.value = '';
    manualUIConf.content.accessToken.attributes = [ { placeholder: savedHint(accessToken) } ];
    manualUIConf.content.refreshToken.value = '';
    manualUIConf.content.refreshToken.attributes = [ { placeholder: savedHint(refreshToken) } ];
    manualUIConf.content.cookie.value = '';
    manualUIConf.content.cookie.attributes = [ { placeholder: cookie ? sc.getI18n('SOUNDCLOUD_SAVED_COOKIES', getCookieNames(cookie).join(', ')) : '' } ];

    // General
    const localeOptions = this.#configGetLocaleOptions();
    generalUIConf.content.locale.value = localeOptions.selected;
    generalUIConf.content.locale.options = localeOptions.options;
    generalUIConf.content.itemsPerPage.value = sc.getConfigValue('itemsPerPage');
    generalUIConf.content.itemsPerSection.value = sc.getConfigValue('itemsPerSection');
    generalUIConf.content.combinedSearchResults.value = sc.getConfigValue('combinedSearchResults');
    generalUIConf.content.loadFullPlaylistAlbum.value = sc.getConfigValue('loadFullPlaylistAlbum');

    // Playback
    playbackConf.content.skipPreviewTracks.value = sc.getConfigValue('skipPreviewTracks');
    playbackConf.content.addPlayedToHistory.value = sc.getConfigValue('addPlayedToHistory');
    playbackConf.content.addPlayedToHistory.hidden = !accessToken || !cookie;
    // Soundcloud-testing
    playbackConf.content.logTranscodings.value = sc.getConfigValue('logTranscodings');

    // Cache
    const cacheMaxEntries = sc.getConfigValue('cacheMaxEntries');
    const cacheTTL = sc.getConfigValue('cacheTTL');
    const cacheEntryCount = sc.getCache().getEntryCount();
    cacheUIConf.content.cacheMaxEntries.value = cacheMaxEntries;
    cacheUIConf.content.cacheTTL.value = cacheTTL;
    cacheUIConf.description = cacheEntryCount > 0 ?
      sc.getI18n('SOUNDCLOUD_CACHE_STATS', cacheEntryCount, Math.round(sc.getCache().getMemoryUsageInKB()).toLocaleString())
      : sc.getI18n('SOUNDCLOUD_CACHE_EMPTY');

    return uiconf;
  }

  #formatTime(ms: number, langCode?: string) {
    const date = new Date(ms);
    const sameDay = new Date().toDateString() === date.toDateString();
    try {
      return date.toLocaleString(langCode || undefined, sameDay ?
        { hour: '2-digit', minute: '2-digit' } :
        { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    }
    catch {
      return date.toISOString();
    }
  }

  #getAccountStatusText(langCode?: string) {
    const accessToken = sc.getConfigValue('accessToken');
    if (!accessToken) {
      return sc.getI18n('SOUNDCLOUD_STATUS_SIGNED_OUT');
    }
    const name = sc.get<string>('accountName') || sc.getI18n('SOUNDCLOUD_ACCOUNT_UNKNOWN');
    const status = TokenRefresher.getStatus();
    const hasRefreshToken = !!sc.getConfigValue('refreshToken');
    if (status.error?.type === 'rejected') {
      return sc.getI18n('SOUNDCLOUD_STATUS_REJECTED');
    }
    if (status.expiresAt === null) {
      return hasRefreshToken ?
        sc.getI18n('SOUNDCLOUD_STATUS_OK_RENEWS', name)
        : sc.getI18n('SOUNDCLOUD_STATUS_OK_NO_EXPIRY', name);
    }
    if (!hasRefreshToken) {
      return status.expiresAt < Date.now() ?
        sc.getI18n('SOUNDCLOUD_STATUS_EXPIRED', this.#formatTime(status.expiresAt, langCode))
        : sc.getI18n('SOUNDCLOUD_STATUS_NO_REFRESH', name, this.#formatTime(status.expiresAt, langCode));
    }
    if (status.error?.type === 'temporary') {
      return sc.getI18n('SOUNDCLOUD_STATUS_TEMP_ERROR', name, status.error.message,
        status.nextRefreshAt ? this.#formatTime(status.nextRefreshAt, langCode) : '-');
    }
    const next = status.nextRefreshAt || status.expiresAt;
    return sc.getI18n('SOUNDCLOUD_STATUS_OK', name, this.#formatTime(next, langCode));
  }

  #getVolumioAddresses(): { address: string; ips: string[] } {
    let ips: string[] = [];
    try {
      const cached = this.#commandRouter.getCachedIPAddresses?.();
      const values = cached && typeof cached === 'object' ? Object.values(cached) : [];
      ips = values.filter((v): v is string => typeof v === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(v) && v !== '127.0.0.1');
    }
    catch {
      // Ignore
    }
    if (ips.length === 0) {
      ips = Object.values(os.networkInterfaces()).flat()
        .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === 'IPv4' && !i.internal)
        .map((i) => i.address);
    }
    return { address: `http://${os.hostname()}.local`, ips: [ ...new Set(ips) ] };
  }

  #onCredentialsChanged(showToast = true) {
    applyCredentials();
    TokenRefresher.start();
    void (async () => {
      const accessToken = sc.getConfigValue('accessToken');
      const name = accessToken ? await fetchAccountName() : null;
      if (showToast && accessToken) {
        if (name) {
          sc.toast('success', sc.getI18n('SOUNDCLOUD_SIGNED_IN', name));
        }
        else {
          sc.toast('warning', sc.getI18n('SOUNDCLOUD_ERR_TOKEN_INVALID'));
        }
        if (!sc.getConfigValue('refreshToken')) {
          sc.toast('warning', sc.getI18n('SOUNDCLOUD_WARN_NO_REFRESH_TOKEN'));
        }
      }
      sc.refreshUIConfig();
    })();
  }

  /**
   * The fields are shown empty (saved values are never sent to the browser),
   * so an empty field means "keep what is saved". oauth_token and
   * oauth_refresh_token belong together: entering a new oauth_token replaces
   * both. Signing out is done with the Sign out button.
   */
  configSaveCredentials(data: any) {
    const entered = normalizeCredentials({
      accessToken: data['accessToken'] || '',
      refreshToken: data['refreshToken'] || '',
      cookie: data['cookie'] || ''
    });
    const saved = {
      accessToken: sc.getConfigValue('accessToken'),
      refreshToken: sc.getConfigValue('refreshToken'),
      cookie: sc.getConfigValue('cookie')
    };
    let creds;
    if (entered.accessToken) {
      // New login: the pair is replaced, extra cookies only if given.
      creds = { accessToken: entered.accessToken, refreshToken: entered.refreshToken, cookie: entered.cookie || saved.cookie };
    }
    else if (entered.refreshToken || entered.cookie) {
      // Adding to the saved login.
      creds = { accessToken: saved.accessToken, refreshToken: entered.refreshToken || saved.refreshToken, cookie: entered.cookie || saved.cookie };
    }
    else {
      sc.toast('info', sc.getI18n('SOUNDCLOUD_NOTHING_CHANGED'));
      return;
    }
    if (!creds.accessToken) {
      sc.toast('warning', sc.getI18n('SOUNDCLOUD_ERR_NO_ACCESS_TOKEN'));
      return;
    }
    storeCredentials(creds);
    this.#onCredentialsChanged(true);
  }

  configRefreshNow() {
    void TokenRefresher.refresh().then((ok) => {
      sc.toast(ok ? 'success' : 'error', sc.getI18n(ok ? 'SOUNDCLOUD_REFRESHED' : 'SOUNDCLOUD_REFRESH_FAILED'));
      sc.refreshUIConfig();
    });
  }

  configSignOut() {
    storeCredentials({ accessToken: '', refreshToken: '', cookie: '' });
    this.#onCredentialsChanged(false);
    sc.toast('success', sc.getI18n('SOUNDCLOUD_SIGNED_OUT'));
  }

  /**
   * REST endpoint for the browser extension:
   * POST /api/v1/pluginEndpoint { endpoint: 'soundcloud', data: { action, ... } }
   * Returns a plain object (Volumio wraps it in { success, data }).
   */
  restEndpoint(data: any) {
    const action = data?.action;
    const info = getPluginInfo();
    if (action === 'ping') {
      const status = TokenRefresher.getStatus();
      return {
        plugin: 'soundcloud',
        version: info.version,
        source: info.repoName,
        manuallyInstalled: info.manuallyInstalled,
        signedIn: !!sc.getConfigValue('accessToken'),
        accountName: sc.get<string>('accountName') || null,
        expiresAt: status.expiresAt,
        canRenew: !!sc.getConfigValue('refreshToken')
      };
    }
    if (action === 'setCredentials') {
      const cookies: BrowserCookie[] = Array.isArray(data.cookies) ? data.cookies.slice(0, 200) : [];
      const recognized = recognizeCookies(cookies);
      if (!recognized) {
        return { ok: false, error: sc.getI18n('SOUNDCLOUD_ERR_NO_TOKEN_FOUND', cookies.length) };
      }
      storeCredentials({
        accessToken: recognized.accessToken,
        refreshToken: recognized.refreshToken,
        cookie: recognized.cookie
      }, recognized.refreshTokenAlternatives.map((c) => c.value), recognized.accessTokenExpiresAt);
      sc.getLogger().info(`[soundcloud] Credentials received from browser extension: access token from cookie "${recognized.accessTokenName}", ` +
        `refresh token from "${recognized.refreshTokenName || '-'}"` +
        (recognized.refreshTokenAlternatives.length ? `, alternatives: ${recognized.refreshTokenAlternatives.map((c) => c.name).join(', ')}` : ''));
      this.#onCredentialsChanged(true);
      return {
        ok: true,
        // Cookie names the extension should remove from the browser to hand the login over.
        used: [ recognized.accessTokenName, recognized.refreshTokenName, ...recognized.refreshTokenAlternatives.map((c) => c.name) ].filter(Boolean),
        canRenew: !!recognized.refreshToken
      };
    }
    return { ok: false, error: `Unknown action: ${action}` };
  }

  configSaveGeneralSettings(data: any) {
    const itemsPerPage = parseInt(data['itemsPerPage'], 10);
    const itemsPerSection = parseInt(data['itemsPerSection'], 10);
    const combinedSearchResults = parseInt(data['combinedSearchResults'], 10);
    if (!itemsPerPage) {
      sc.toast('error', sc.getI18n('SOUNDCLOUD_SETTINGS_ERR_ITEMS_PER_PAGE'));
      return;
    }
    if (!itemsPerSection) {
      sc.toast('error', sc.getI18n('SOUNDCLOUD_SETTINGS_ERR_ITEMS_PER_SECTION'));
      return;
    }
    if (!combinedSearchResults) {
      sc.toast('error', sc.getI18n('SOUNDCLOUD_SETTINGS_ERR_COMBINED_SEARCH_RESULTS'));
      return;
    }

    const oldLocale = sc.getConfigValue('locale');
    const newLocale = data['locale'].value;
    const localeChanged = oldLocale !== newLocale;

    sc.setConfigValue('locale', newLocale);
    sc.setConfigValue('itemsPerPage', itemsPerPage);
    sc.setConfigValue('itemsPerSection', itemsPerSection);
    sc.setConfigValue('combinedSearchResults', combinedSearchResults);
    sc.setConfigValue('loadFullPlaylistAlbum', !!data['loadFullPlaylistAlbum']);

    if (localeChanged) {
      sc.getCache().clear();
    }

    if (localeChanged) {
      Model.setLocale(newLocale);
    }

    sc.toast('success', sc.getI18n('SOUNDCLOUD_SETTINGS_SAVED'));
  }

  configSaveCacheSettings(data: any) {
    const cacheMaxEntries = parseInt(data['cacheMaxEntries'], 10);
    const cacheTTL = parseInt(data['cacheTTL'], 10);
    if (cacheMaxEntries < 1000) {
      sc.toast('error', sc.getI18n('SOUNDCLOUD_SETTINGS_ERR_CACHE_MAX_ENTRIES'));
      return;
    }
    if (cacheTTL < 600) {
      sc.toast('error', sc.getI18n('SOUNDCLOUD_SETTINGS_ERR_CACHE_TTL'));
      return;
    }

    sc.setConfigValue('cacheMaxEntries', cacheMaxEntries);
    sc.setConfigValue('cacheTTL', cacheTTL);

    sc.getCache().setMaxEntries(cacheMaxEntries);
    sc.getCache().setTTL(cacheTTL);

    sc.toast('success', sc.getI18n('SOUNDCLOUD_SETTINGS_SAVED'));
    sc.refreshUIConfig();
  }

  configSavePlaybackSettings(data: any) {
    sc.setConfigValue('skipPreviewTracks', !!data['skipPreviewTracks']);
    sc.setConfigValue('addPlayedToHistory', !!data['addPlayedToHistory']);

    // Soundcloud-testing
    sc.setConfigValue('logTranscodings', !!data['logTranscodings']);

    sc.toast('success', sc.getI18n('SOUNDCLOUD_SETTINGS_SAVED'));
  }

  configClearCache() {
    sc.getCache().clear();
    sc.toast('success', sc.getI18n('SOUNDCLOUD_CACHE_CLEARED'));
    sc.refreshUIConfig();
  }

  #configGetLocaleOptions() {
    const options = locales.map((data) => ({
      value: data.locale,
      label: data.name
    }));

    const configValue = sc.getConfigValue('locale');
    const selected = options.find((option) => option.value === configValue) || {
      value: '',
      label: ''
    };

    return {
      options,
      selected
    };
  }

  onVolumioStart() {
    const configFile = this.#commandRouter.pluginManager.getConfigurationFile(this.#context, 'config.json');
    this.#config = new vconf();
    this.#config.loadFile(configFile);
    return libQ.resolve();
  }

  onStart() {
    sc.init(this.#context, this.#config);

    this.#browseController = new BrowseController();
    this.#searchController = new SearchController();
    this.#playController = new PlayController();

    migrateLegacyConfig();
    applyCredentials();

    Model.setLocale(sc.getConfigValue('locale'));

    const previous = globalRegistry[ACTIVE_INSTANCE_KEY];
    if (previous && previous.stop !== this.#stopActive) {
      sc.getLogger().info('[soundcloud] Stopping a previous plugin instance that was still active.');
      try {
        previous.stop();
      }
      catch {
        // Ignore
      }
    }
    globalRegistry[ACTIVE_INSTANCE_KEY] = { stop: this.#stopActive };

    TokenRefresher.start();
    void fetchAccountName();

    this.#commandRouter.addPluginRestEndpoint?.({
      endpoint: REST_ENDPOINT,
      type: 'music_service',
      name: 'soundcloud',
      method: 'restEndpoint'
    });

    this.#addToBrowseSources();

    return libQ.resolve();
  }

  // Stops what keeps running in the background. Also called by a newer instance.
  #stopActive = () => {
    TokenRefresher.stop();
    this.#commandRouter.removePluginRestEndpoint?.({ endpoint: REST_ENDPOINT });
  };

  onStop() {
    this.#stopActive();
    if (globalRegistry[ACTIVE_INSTANCE_KEY]?.stop === this.#stopActive) {
      delete globalRegistry[ACTIVE_INSTANCE_KEY];
    }
    this.#commandRouter.volumioRemoveToBrowseSources('SoundCloud');

    return jsPromiseToKew((async ()=> {
      await this.#playController?.reset();
      this.#browseController = null;
      this.#searchController = null;
      this.#playController = null;
      sc.reset();
    })());
  }

  getConfigurationFiles() {
    return [ 'config.json' ];
  }

  #addToBrowseSources() {
    const source = {
      name: 'SoundCloud',
      uri: 'soundcloud',
      plugin_type: 'music_service',
      plugin_name: 'soundcloud',
      albumart: '/albumart?sourceicon=music_service/soundcloud/dist/assets/images/soundcloud.png'
    };
    this.#commandRouter.volumioAddToBrowseSources(source);
  }

  handleBrowseUri(uri: string) {
    if (!this.#browseController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return jsPromiseToKew(this.#browseController.browseUri(uri));
  }

  explodeUri(uri: string) {
    if (!this.#browseController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return jsPromiseToKew(this.#browseController.explodeUri(uri));
  }

  clearAddPlayTrack(track: any) {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return jsPromiseToKew(this.#playController.clearAddPlayTrack(track));
  }

  stop() {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.stop();
  }

  pause() {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.pause();
  }

  resume() {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.resume();
  }

  play() {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.play();
  }

  seek(position: number) {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.seek(position);
  }

  next() {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.next();
  }

  previous() {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.previous();
  }

  search(query: SearchQuery) {
    if (!this.#searchController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return jsPromiseToKew(this.#searchController.search(query));
  }

  random(value: boolean) {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.setRandom(value);
  }

  repeat(value: boolean, repeatSingle: boolean) {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }
    return this.#playController.setRepeat(value, repeatSingle);
  }

  goto(data: GotoParams) {
    if (!this.#playController) {
      return libQ.reject('SoundCloud plugin is not started');
    }

    const defer = libQ.defer();

    this.#playController.getGotoUri(data.type, data.uri).then((uri) => {
      if (uri) {
        if (!this.#browseController) {
          return libQ.reject('SoundCloud plugin is not started');
        }
        defer.resolve(this.#browseController.browseUri(uri));
      }
    })
    .catch((error: unknown) => {
      defer.reject(error);
    });

    return defer.promise;
  }
}

export = ControllerSoundCloud;
