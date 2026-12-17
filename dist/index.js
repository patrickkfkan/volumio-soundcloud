"use strict";
var __classPrivateFieldSet = (this && this.__classPrivateFieldSet) || function (receiver, state, value, kind, f) {
    if (kind === "m") throw new TypeError("Private method is not writable");
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a setter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot write private member to an object whose class did not declare it");
    return (kind === "a" ? f.call(receiver, value) : f ? f.value = value : state.set(receiver, value)), value;
};
var __classPrivateFieldGet = (this && this.__classPrivateFieldGet) || function (receiver, state, kind, f) {
    if (kind === "a" && !f) throw new TypeError("Private accessor was defined without a getter");
    if (typeof state === "function" ? receiver !== state || !f : !state.has(receiver)) throw new TypeError("Cannot read private member from an object whose class did not declare it");
    return kind === "m" ? f : kind === "a" ? f.call(receiver) : f ? f.value : state.get(receiver);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _ControllerSoundCloud_instances, _ControllerSoundCloud_context, _ControllerSoundCloud_config, _ControllerSoundCloud_commandRouter, _ControllerSoundCloud_browseController, _ControllerSoundCloud_searchController, _ControllerSoundCloud_playController, _ControllerSoundCloud_doGetUIConfig, _ControllerSoundCloud_formatTime, _ControllerSoundCloud_getAccountStatusText, _ControllerSoundCloud_getVolumioAddresses, _ControllerSoundCloud_onCredentialsChanged, _ControllerSoundCloud_configGetLocaleOptions, _ControllerSoundCloud_stopActive, _ControllerSoundCloud_addToBrowseSources;
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
const kew_1 = __importDefault(require("kew"));
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
const v_conf_1 = __importDefault(require("v-conf"));
const SoundCloudContext_1 = __importDefault(require("./lib/SoundCloudContext"));
const BrowseController_1 = __importDefault(require("./lib/controller/browse/BrowseController"));
const SearchController_1 = __importDefault(require("./lib/controller/search/SearchController"));
const PlayController_1 = __importDefault(require("./lib/controller/play/PlayController"));
const Misc_1 = require("./lib/util/Misc");
const locales_json_1 = __importDefault(require("./assets/locales.json"));
const model_1 = __importDefault(require("./lib/model"));
const UIConfigHelper_1 = __importDefault(require("./lib/config/UIConfigHelper"));
const TokenRefresher_1 = __importDefault(require("./lib/util/TokenRefresher"));
const Credentials_1 = require("./lib/util/Credentials");
const os_1 = __importDefault(require("os"));
const PluginInfo_1 = require("./lib/util/PluginInfo");
const REST_ENDPOINT = 'soundcloud';
/*
 * Volumio keeps a plugin's instance after uninstalling it, and with the
 * loader each (re)install gets its own copy of the modules. Make sure only
 * one instance is active: a new one stops the previous one first, so two
 * token refreshers never race for the same single-use refresh token.
 */
const ACTIVE_INSTANCE_KEY = Symbol.for('volumio.music_service.soundcloud.activeInstance');
const globalRegistry = globalThis;
class ControllerSoundCloud {
    constructor(context) {
        _ControllerSoundCloud_instances.add(this);
        _ControllerSoundCloud_context.set(this, void 0);
        _ControllerSoundCloud_config.set(this, void 0);
        _ControllerSoundCloud_commandRouter.set(this, void 0);
        _ControllerSoundCloud_browseController.set(this, void 0);
        _ControllerSoundCloud_searchController.set(this, void 0);
        _ControllerSoundCloud_playController.set(this, void 0);
        // Stops what keeps running in the background. Also called by a newer instance.
        _ControllerSoundCloud_stopActive.set(this, () => {
            TokenRefresher_1.default.stop();
            __classPrivateFieldGet(this, _ControllerSoundCloud_commandRouter, "f").removePluginRestEndpoint?.({ endpoint: REST_ENDPOINT });
        });
        __classPrivateFieldSet(this, _ControllerSoundCloud_context, context, "f");
        __classPrivateFieldSet(this, _ControllerSoundCloud_commandRouter, context.coreCommand, "f");
    }
    getUIConfig() {
        return (0, Misc_1.jsPromiseToKew)(__classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_doGetUIConfig).call(this))
            .fail((error) => {
            SoundCloudContext_1.default.getLogger().error(`[soundcloud] getUIConfig(): Cannot populate configuration - ${error}`);
            throw error;
        });
    }
    /**
     * The fields are shown empty (saved values are never sent to the browser),
     * so an empty field means "keep what is saved". oauth_token and
     * oauth_refresh_token belong together: entering a new oauth_token replaces
     * both. Signing out is done with the Sign out button.
     */
    configSaveCredentials(data) {
        const entered = (0, Credentials_1.normalizeCredentials)({
            accessToken: data['accessToken'] || '',
            refreshToken: data['refreshToken'] || '',
            cookie: data['cookie'] || ''
        });
        const saved = {
            accessToken: SoundCloudContext_1.default.getConfigValue('accessToken'),
            refreshToken: SoundCloudContext_1.default.getConfigValue('refreshToken'),
            cookie: SoundCloudContext_1.default.getConfigValue('cookie')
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
            SoundCloudContext_1.default.toast('info', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_NOTHING_CHANGED'));
            return;
        }
        if (!creds.accessToken) {
            SoundCloudContext_1.default.toast('warning', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_ERR_NO_ACCESS_TOKEN'));
            return;
        }
        (0, Credentials_1.storeCredentials)(creds);
        __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_onCredentialsChanged).call(this, true);
    }
    configRefreshNow() {
        void TokenRefresher_1.default.refresh().then((ok) => {
            SoundCloudContext_1.default.toast(ok ? 'success' : 'error', SoundCloudContext_1.default.getI18n(ok ? 'SOUNDCLOUD_REFRESHED' : 'SOUNDCLOUD_REFRESH_FAILED'));
            SoundCloudContext_1.default.refreshUIConfig();
        });
    }
    configSignOut() {
        (0, Credentials_1.storeCredentials)({ accessToken: '', refreshToken: '', cookie: '' });
        __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_onCredentialsChanged).call(this, false);
        SoundCloudContext_1.default.toast('success', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SIGNED_OUT'));
    }
    /**
     * REST endpoint for the browser extension:
     * POST /api/v1/pluginEndpoint { endpoint: 'soundcloud', data: { action, ... } }
     * Returns a plain object (Volumio wraps it in { success, data }).
     */
    restEndpoint(data) {
        const action = data?.action;
        const info = (0, PluginInfo_1.getPluginInfo)();
        if (action === 'ping') {
            const status = TokenRefresher_1.default.getStatus();
            return {
                plugin: 'soundcloud',
                version: info.version,
                source: info.repoName,
                manuallyInstalled: info.manuallyInstalled,
                signedIn: !!SoundCloudContext_1.default.getConfigValue('accessToken'),
                accountName: SoundCloudContext_1.default.get('accountName') || null,
                expiresAt: status.expiresAt,
                canRenew: !!SoundCloudContext_1.default.getConfigValue('refreshToken')
            };
        }
        if (action === 'setCredentials') {
            const cookies = Array.isArray(data.cookies) ? data.cookies.slice(0, 200) : [];
            const recognized = (0, Credentials_1.recognizeCookies)(cookies);
            if (!recognized) {
                return { ok: false, error: SoundCloudContext_1.default.getI18n('SOUNDCLOUD_ERR_NO_TOKEN_FOUND', cookies.length) };
            }
            (0, Credentials_1.storeCredentials)({
                accessToken: recognized.accessToken,
                refreshToken: recognized.refreshToken,
                cookie: recognized.cookie
            }, recognized.refreshTokenAlternatives.map((c) => c.value), recognized.accessTokenExpiresAt);
            SoundCloudContext_1.default.getLogger().info(`[soundcloud] Credentials received from browser extension: access token from cookie "${recognized.accessTokenName}", ` +
                `refresh token from "${recognized.refreshTokenName || '-'}"` +
                (recognized.refreshTokenAlternatives.length ? `, alternatives: ${recognized.refreshTokenAlternatives.map((c) => c.name).join(', ')}` : ''));
            __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_onCredentialsChanged).call(this, true);
            return {
                ok: true,
                // Cookie names the extension should remove from the browser to hand the login over.
                used: [recognized.accessTokenName, recognized.refreshTokenName, ...recognized.refreshTokenAlternatives.map((c) => c.name)].filter(Boolean),
                canRenew: !!recognized.refreshToken
            };
        }
        return { ok: false, error: `Unknown action: ${action}` };
    }
    configSaveGeneralSettings(data) {
        const itemsPerPage = parseInt(data['itemsPerPage'], 10);
        const itemsPerSection = parseInt(data['itemsPerSection'], 10);
        const combinedSearchResults = parseInt(data['combinedSearchResults'], 10);
        if (!itemsPerPage) {
            SoundCloudContext_1.default.toast('error', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SETTINGS_ERR_ITEMS_PER_PAGE'));
            return;
        }
        if (!itemsPerSection) {
            SoundCloudContext_1.default.toast('error', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SETTINGS_ERR_ITEMS_PER_SECTION'));
            return;
        }
        if (!combinedSearchResults) {
            SoundCloudContext_1.default.toast('error', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SETTINGS_ERR_COMBINED_SEARCH_RESULTS'));
            return;
        }
        const oldLocale = SoundCloudContext_1.default.getConfigValue('locale');
        const newLocale = data['locale'].value;
        const localeChanged = oldLocale !== newLocale;
        SoundCloudContext_1.default.setConfigValue('locale', newLocale);
        SoundCloudContext_1.default.setConfigValue('itemsPerPage', itemsPerPage);
        SoundCloudContext_1.default.setConfigValue('itemsPerSection', itemsPerSection);
        SoundCloudContext_1.default.setConfigValue('combinedSearchResults', combinedSearchResults);
        SoundCloudContext_1.default.setConfigValue('loadFullPlaylistAlbum', !!data['loadFullPlaylistAlbum']);
        if (localeChanged) {
            SoundCloudContext_1.default.getCache().clear();
        }
        if (localeChanged) {
            model_1.default.setLocale(newLocale);
        }
        SoundCloudContext_1.default.toast('success', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SETTINGS_SAVED'));
    }
    configSaveCacheSettings(data) {
        const cacheMaxEntries = parseInt(data['cacheMaxEntries'], 10);
        const cacheTTL = parseInt(data['cacheTTL'], 10);
        if (cacheMaxEntries < 1000) {
            SoundCloudContext_1.default.toast('error', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SETTINGS_ERR_CACHE_MAX_ENTRIES'));
            return;
        }
        if (cacheTTL < 600) {
            SoundCloudContext_1.default.toast('error', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SETTINGS_ERR_CACHE_TTL'));
            return;
        }
        SoundCloudContext_1.default.setConfigValue('cacheMaxEntries', cacheMaxEntries);
        SoundCloudContext_1.default.setConfigValue('cacheTTL', cacheTTL);
        SoundCloudContext_1.default.getCache().setMaxEntries(cacheMaxEntries);
        SoundCloudContext_1.default.getCache().setTTL(cacheTTL);
        SoundCloudContext_1.default.toast('success', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SETTINGS_SAVED'));
        SoundCloudContext_1.default.refreshUIConfig();
    }
    configSavePlaybackSettings(data) {
        SoundCloudContext_1.default.setConfigValue('skipPreviewTracks', !!data['skipPreviewTracks']);
        SoundCloudContext_1.default.setConfigValue('addPlayedToHistory', !!data['addPlayedToHistory']);
        // Soundcloud-testing
        SoundCloudContext_1.default.setConfigValue('logTranscodings', !!data['logTranscodings']);
        SoundCloudContext_1.default.toast('success', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SETTINGS_SAVED'));
    }
    configClearCache() {
        SoundCloudContext_1.default.getCache().clear();
        SoundCloudContext_1.default.toast('success', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_CACHE_CLEARED'));
        SoundCloudContext_1.default.refreshUIConfig();
    }
    onVolumioStart() {
        const configFile = __classPrivateFieldGet(this, _ControllerSoundCloud_commandRouter, "f").pluginManager.getConfigurationFile(__classPrivateFieldGet(this, _ControllerSoundCloud_context, "f"), 'config.json');
        __classPrivateFieldSet(this, _ControllerSoundCloud_config, new v_conf_1.default(), "f");
        __classPrivateFieldGet(this, _ControllerSoundCloud_config, "f").loadFile(configFile);
        return kew_1.default.resolve();
    }
    onStart() {
        SoundCloudContext_1.default.init(__classPrivateFieldGet(this, _ControllerSoundCloud_context, "f"), __classPrivateFieldGet(this, _ControllerSoundCloud_config, "f"));
        __classPrivateFieldSet(this, _ControllerSoundCloud_browseController, new BrowseController_1.default(), "f");
        __classPrivateFieldSet(this, _ControllerSoundCloud_searchController, new SearchController_1.default(), "f");
        __classPrivateFieldSet(this, _ControllerSoundCloud_playController, new PlayController_1.default(), "f");
        (0, Credentials_1.migrateLegacyConfig)();
        (0, Credentials_1.applyCredentials)();
        model_1.default.setLocale(SoundCloudContext_1.default.getConfigValue('locale'));
        const previous = globalRegistry[ACTIVE_INSTANCE_KEY];
        if (previous && previous.stop !== __classPrivateFieldGet(this, _ControllerSoundCloud_stopActive, "f")) {
            SoundCloudContext_1.default.getLogger().info('[soundcloud] Stopping a previous plugin instance that was still active.');
            try {
                previous.stop();
            }
            catch {
                // Ignore
            }
        }
        globalRegistry[ACTIVE_INSTANCE_KEY] = { stop: __classPrivateFieldGet(this, _ControllerSoundCloud_stopActive, "f") };
        TokenRefresher_1.default.start();
        void (0, Credentials_1.fetchAccountName)();
        __classPrivateFieldGet(this, _ControllerSoundCloud_commandRouter, "f").addPluginRestEndpoint?.({
            endpoint: REST_ENDPOINT,
            type: 'music_service',
            name: 'soundcloud',
            method: 'restEndpoint'
        });
        __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_addToBrowseSources).call(this);
        return kew_1.default.resolve();
    }
    onStop() {
        __classPrivateFieldGet(this, _ControllerSoundCloud_stopActive, "f").call(this);
        if (globalRegistry[ACTIVE_INSTANCE_KEY]?.stop === __classPrivateFieldGet(this, _ControllerSoundCloud_stopActive, "f")) {
            delete globalRegistry[ACTIVE_INSTANCE_KEY];
        }
        __classPrivateFieldGet(this, _ControllerSoundCloud_commandRouter, "f").volumioRemoveToBrowseSources('SoundCloud');
        return (0, Misc_1.jsPromiseToKew)((async () => {
            await __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")?.reset();
            __classPrivateFieldSet(this, _ControllerSoundCloud_browseController, null, "f");
            __classPrivateFieldSet(this, _ControllerSoundCloud_searchController, null, "f");
            __classPrivateFieldSet(this, _ControllerSoundCloud_playController, null, "f");
            SoundCloudContext_1.default.reset();
        })());
    }
    getConfigurationFiles() {
        return ['config.json'];
    }
    handleBrowseUri(uri) {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_browseController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return (0, Misc_1.jsPromiseToKew)(__classPrivateFieldGet(this, _ControllerSoundCloud_browseController, "f").browseUri(uri));
    }
    explodeUri(uri) {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_browseController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return (0, Misc_1.jsPromiseToKew)(__classPrivateFieldGet(this, _ControllerSoundCloud_browseController, "f").explodeUri(uri));
    }
    clearAddPlayTrack(track) {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return (0, Misc_1.jsPromiseToKew)(__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").clearAddPlayTrack(track));
    }
    stop() {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").stop();
    }
    pause() {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").pause();
    }
    resume() {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").resume();
    }
    play() {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").play();
    }
    seek(position) {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").seek(position);
    }
    next() {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").next();
    }
    previous() {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").previous();
    }
    search(query) {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_searchController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return (0, Misc_1.jsPromiseToKew)(__classPrivateFieldGet(this, _ControllerSoundCloud_searchController, "f").search(query));
    }
    random(value) {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").setRandom(value);
    }
    repeat(value, repeatSingle) {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        return __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").setRepeat(value, repeatSingle);
    }
    goto(data) {
        if (!__classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f")) {
            return kew_1.default.reject('SoundCloud plugin is not started');
        }
        const defer = kew_1.default.defer();
        __classPrivateFieldGet(this, _ControllerSoundCloud_playController, "f").getGotoUri(data.type, data.uri).then((uri) => {
            if (uri) {
                if (!__classPrivateFieldGet(this, _ControllerSoundCloud_browseController, "f")) {
                    return kew_1.default.reject('SoundCloud plugin is not started');
                }
                defer.resolve(__classPrivateFieldGet(this, _ControllerSoundCloud_browseController, "f").browseUri(uri));
            }
        })
            .catch((error) => {
            defer.reject(error);
        });
        return defer.promise;
    }
}
_ControllerSoundCloud_context = new WeakMap(), _ControllerSoundCloud_config = new WeakMap(), _ControllerSoundCloud_commandRouter = new WeakMap(), _ControllerSoundCloud_browseController = new WeakMap(), _ControllerSoundCloud_searchController = new WeakMap(), _ControllerSoundCloud_playController = new WeakMap(), _ControllerSoundCloud_stopActive = new WeakMap(), _ControllerSoundCloud_instances = new WeakSet(), _ControllerSoundCloud_doGetUIConfig = async function _ControllerSoundCloud_doGetUIConfig() {
    const langCode = __classPrivateFieldGet(this, _ControllerSoundCloud_commandRouter, "f").sharedVars.get('language_code');
    const _uiconf = await (0, Misc_1.kewToJSPromise)(__classPrivateFieldGet(this, _ControllerSoundCloud_commandRouter, "f").i18nJson(`${__dirname}/i18n/strings_${langCode}.json`, `${__dirname}/i18n/strings_en.json`, `${__dirname}/UIConfig.json`));
    const uiconf = UIConfigHelper_1.default.observe(_uiconf);
    const accountUIConf = uiconf.section_account;
    const extensionUIConf = uiconf.section_extension;
    const manualUIConf = uiconf.section_manual;
    const generalUIConf = uiconf.section_general;
    const playbackConf = uiconf.section_playback;
    const cacheUIConf = uiconf.section_cache;
    // Account status
    const accessToken = SoundCloudContext_1.default.getConfigValue('accessToken');
    const refreshToken = SoundCloudContext_1.default.getConfigValue('refreshToken');
    const cookie = SoundCloudContext_1.default.getConfigValue('cookie');
    if (accessToken && !SoundCloudContext_1.default.get('accountName')) {
        await Promise.race([(0, Credentials_1.fetchAccountName)(), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
    accountUIConf.description = __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_getAccountStatusText).call(this, langCode);
    accountUIConf.content.accountRefreshNow.hidden = !accessToken || !refreshToken;
    accountUIConf.content.accountSignOut.hidden = !accessToken;
    // Where this copy comes from: links follow package.json "repository".
    const info = (0, PluginInfo_1.getPluginInfo)();
    accountUIConf.content.accountAbout.onClick = { type: 'openUrl', url: info.repoUrl };
    accountUIConf.content.accountAbout.description = SoundCloudContext_1.default.getI18n('SOUNDCLOUD_ABOUT_DESC', info.version, info.repoName, SoundCloudContext_1.default.getI18n(info.manuallyInstalled ? 'SOUNDCLOUD_INSTALLED_MANUALLY' : 'SOUNDCLOUD_INSTALLED_STORE'));
    // The extension zip from the release of exactly this plugin version.
    extensionUIConf.content.extensionInstall.onClick = { type: 'openUrl', url: (0, PluginInfo_1.getReleaseAssetLink)(info, 'extension') };
    extensionUIConf.content.extensionReleases.onClick = { type: 'openUrl', url: `${info.repoUrl}/releases/latest` };
    // Extension
    const { address, ips } = __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_getVolumioAddresses).call(this);
    extensionUIConf.content.extensionVolumioAddress.value = address;
    extensionUIConf.content.extensionVolumioAddress.description = ips.length > 0 ?
        SoundCloudContext_1.default.getI18n('SOUNDCLOUD_DESC_EXTENSION_ADDRESS', ips.map((ip) => `http://${ip}`).join(', '))
        : SoundCloudContext_1.default.getI18n('SOUNDCLOUD_DESC_EXTENSION_ADDRESS_NO_IP');
    // Manual sign-in. Saved values are never sent to the browser: anyone on the
    // network (and possibly web pages, Volumio's API allows any origin) can
    // read this page's data. The fields stay empty; a placeholder says what is
    // saved, and saving with empty fields keeps it.
    const savedHint = (value) => value ?
        SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SAVED_VALUE', value.length > 12 ? value.slice(-4) : '••••')
        : '';
    manualUIConf.content.accessToken.value = '';
    manualUIConf.content.accessToken.attributes = [{ placeholder: savedHint(accessToken) }];
    manualUIConf.content.refreshToken.value = '';
    manualUIConf.content.refreshToken.attributes = [{ placeholder: savedHint(refreshToken) }];
    manualUIConf.content.cookie.value = '';
    manualUIConf.content.cookie.attributes = [{ placeholder: cookie ? SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SAVED_COOKIES', (0, Credentials_1.getCookieNames)(cookie).join(', ')) : '' }];
    // General
    const localeOptions = __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_configGetLocaleOptions).call(this);
    generalUIConf.content.locale.value = localeOptions.selected;
    generalUIConf.content.locale.options = localeOptions.options;
    generalUIConf.content.itemsPerPage.value = SoundCloudContext_1.default.getConfigValue('itemsPerPage');
    generalUIConf.content.itemsPerSection.value = SoundCloudContext_1.default.getConfigValue('itemsPerSection');
    generalUIConf.content.combinedSearchResults.value = SoundCloudContext_1.default.getConfigValue('combinedSearchResults');
    generalUIConf.content.loadFullPlaylistAlbum.value = SoundCloudContext_1.default.getConfigValue('loadFullPlaylistAlbum');
    // Playback
    playbackConf.content.skipPreviewTracks.value = SoundCloudContext_1.default.getConfigValue('skipPreviewTracks');
    playbackConf.content.addPlayedToHistory.value = SoundCloudContext_1.default.getConfigValue('addPlayedToHistory');
    playbackConf.content.addPlayedToHistory.hidden = !accessToken || !cookie;
    // Soundcloud-testing
    playbackConf.content.logTranscodings.value = SoundCloudContext_1.default.getConfigValue('logTranscodings');
    // Cache
    const cacheMaxEntries = SoundCloudContext_1.default.getConfigValue('cacheMaxEntries');
    const cacheTTL = SoundCloudContext_1.default.getConfigValue('cacheTTL');
    const cacheEntryCount = SoundCloudContext_1.default.getCache().getEntryCount();
    cacheUIConf.content.cacheMaxEntries.value = cacheMaxEntries;
    cacheUIConf.content.cacheTTL.value = cacheTTL;
    cacheUIConf.description = cacheEntryCount > 0 ?
        SoundCloudContext_1.default.getI18n('SOUNDCLOUD_CACHE_STATS', cacheEntryCount, Math.round(SoundCloudContext_1.default.getCache().getMemoryUsageInKB()).toLocaleString())
        : SoundCloudContext_1.default.getI18n('SOUNDCLOUD_CACHE_EMPTY');
    return uiconf;
}, _ControllerSoundCloud_formatTime = function _ControllerSoundCloud_formatTime(ms, langCode) {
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
}, _ControllerSoundCloud_getAccountStatusText = function _ControllerSoundCloud_getAccountStatusText(langCode) {
    const accessToken = SoundCloudContext_1.default.getConfigValue('accessToken');
    if (!accessToken) {
        return SoundCloudContext_1.default.getI18n('SOUNDCLOUD_STATUS_SIGNED_OUT');
    }
    const name = SoundCloudContext_1.default.get('accountName') || SoundCloudContext_1.default.getI18n('SOUNDCLOUD_ACCOUNT_UNKNOWN');
    const status = TokenRefresher_1.default.getStatus();
    const hasRefreshToken = !!SoundCloudContext_1.default.getConfigValue('refreshToken');
    if (status.error?.type === 'rejected') {
        return SoundCloudContext_1.default.getI18n('SOUNDCLOUD_STATUS_REJECTED');
    }
    if (status.expiresAt === null) {
        return hasRefreshToken ?
            SoundCloudContext_1.default.getI18n('SOUNDCLOUD_STATUS_OK_RENEWS', name)
            : SoundCloudContext_1.default.getI18n('SOUNDCLOUD_STATUS_OK_NO_EXPIRY', name);
    }
    if (!hasRefreshToken) {
        return status.expiresAt < Date.now() ?
            SoundCloudContext_1.default.getI18n('SOUNDCLOUD_STATUS_EXPIRED', __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_formatTime).call(this, status.expiresAt, langCode))
            : SoundCloudContext_1.default.getI18n('SOUNDCLOUD_STATUS_NO_REFRESH', name, __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_formatTime).call(this, status.expiresAt, langCode));
    }
    if (status.error?.type === 'temporary') {
        return SoundCloudContext_1.default.getI18n('SOUNDCLOUD_STATUS_TEMP_ERROR', name, status.error.message, status.nextRefreshAt ? __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_formatTime).call(this, status.nextRefreshAt, langCode) : '-');
    }
    const next = status.nextRefreshAt || status.expiresAt;
    return SoundCloudContext_1.default.getI18n('SOUNDCLOUD_STATUS_OK', name, __classPrivateFieldGet(this, _ControllerSoundCloud_instances, "m", _ControllerSoundCloud_formatTime).call(this, next, langCode));
}, _ControllerSoundCloud_getVolumioAddresses = function _ControllerSoundCloud_getVolumioAddresses() {
    let ips = [];
    try {
        const cached = __classPrivateFieldGet(this, _ControllerSoundCloud_commandRouter, "f").getCachedIPAddresses?.();
        const values = cached && typeof cached === 'object' ? Object.values(cached) : [];
        ips = values.filter((v) => typeof v === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(v) && v !== '127.0.0.1');
    }
    catch {
        // Ignore
    }
    if (ips.length === 0) {
        ips = Object.values(os_1.default.networkInterfaces()).flat()
            .filter((i) => !!i && i.family === 'IPv4' && !i.internal)
            .map((i) => i.address);
    }
    return { address: `http://${os_1.default.hostname()}.local`, ips: [...new Set(ips)] };
}, _ControllerSoundCloud_onCredentialsChanged = function _ControllerSoundCloud_onCredentialsChanged(showToast = true) {
    (0, Credentials_1.applyCredentials)();
    TokenRefresher_1.default.start();
    void (async () => {
        const accessToken = SoundCloudContext_1.default.getConfigValue('accessToken');
        const name = accessToken ? await (0, Credentials_1.fetchAccountName)() : null;
        if (showToast && accessToken) {
            if (name) {
                SoundCloudContext_1.default.toast('success', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_SIGNED_IN', name));
            }
            else {
                SoundCloudContext_1.default.toast('warning', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_ERR_TOKEN_INVALID'));
            }
            if (!SoundCloudContext_1.default.getConfigValue('refreshToken')) {
                SoundCloudContext_1.default.toast('warning', SoundCloudContext_1.default.getI18n('SOUNDCLOUD_WARN_NO_REFRESH_TOKEN'));
            }
        }
        SoundCloudContext_1.default.refreshUIConfig();
    })();
}, _ControllerSoundCloud_configGetLocaleOptions = function _ControllerSoundCloud_configGetLocaleOptions() {
    const options = locales_json_1.default.map((data) => ({
        value: data.locale,
        label: data.name
    }));
    const configValue = SoundCloudContext_1.default.getConfigValue('locale');
    const selected = options.find((option) => option.value === configValue) || {
        value: '',
        label: ''
    };
    return {
        options,
        selected
    };
}, _ControllerSoundCloud_addToBrowseSources = function _ControllerSoundCloud_addToBrowseSources() {
    const source = {
        name: 'SoundCloud',
        uri: 'soundcloud',
        plugin_type: 'music_service',
        plugin_name: 'soundcloud',
        albumart: '/albumart?sourceicon=music_service/soundcloud/dist/assets/images/soundcloud.png'
    };
    __classPrivateFieldGet(this, _ControllerSoundCloud_commandRouter, "f").volumioAddToBrowseSources(source);
};
module.exports = ControllerSoundCloud;
//# sourceMappingURL=index.js.map