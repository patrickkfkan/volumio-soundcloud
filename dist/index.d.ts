import { type SearchQuery } from './lib/controller/search/SearchController';
import { type QueueItem } from './lib/controller/browse/view-handlers/ExplodableViewHandler';
interface GotoParams extends QueueItem {
    type: 'album' | 'artist';
}
declare class ControllerSoundCloud {
    #private;
    constructor(context: any);
    getUIConfig(): any;
    /**
     * The fields are shown empty (saved values are never sent to the browser),
     * so an empty field means "keep what is saved". oauth_token and
     * oauth_refresh_token belong together: entering a new oauth_token replaces
     * both. Signing out is done with the Sign out button.
     */
    configSaveCredentials(data: any): void;
    configRefreshNow(): void;
    configSignOut(): void;
    /**
     * REST endpoint for the browser extension:
     * POST /api/v1/pluginEndpoint { endpoint: 'soundcloud', data: { action, ... } }
     * Returns a plain object (Volumio wraps it in { success, data }).
     */
    restEndpoint(data: any): {
        plugin: string;
        version: string;
        source: string;
        manuallyInstalled: boolean;
        signedIn: boolean;
        accountName: string | null;
        expiresAt: number | null;
        canRenew: boolean;
        ok?: undefined;
        error?: undefined;
        used?: undefined;
    } | {
        ok: boolean;
        error: string;
        plugin?: undefined;
        version?: undefined;
        source?: undefined;
        manuallyInstalled?: undefined;
        signedIn?: undefined;
        accountName?: undefined;
        expiresAt?: undefined;
        canRenew?: undefined;
        used?: undefined;
    } | {
        ok: boolean;
        used: string[];
        canRenew: boolean;
        plugin?: undefined;
        version?: undefined;
        source?: undefined;
        manuallyInstalled?: undefined;
        signedIn?: undefined;
        accountName?: undefined;
        expiresAt?: undefined;
        error?: undefined;
    };
    configSaveGeneralSettings(data: any): void;
    configSaveCacheSettings(data: any): void;
    configSavePlaybackSettings(data: any): void;
    configClearCache(): void;
    onVolumioStart(): any;
    onStart(): any;
    onStop(): any;
    getConfigurationFiles(): string[];
    handleBrowseUri(uri: string): any;
    explodeUri(uri: string): any;
    clearAddPlayTrack(track: any): any;
    stop(): any;
    pause(): any;
    resume(): any;
    play(): any;
    seek(position: number): any;
    next(): any;
    previous(): any;
    search(query: SearchQuery): any;
    random(value: boolean): any;
    repeat(value: boolean, repeatSingle: boolean): any;
    goto(data: GotoParams): any;
}
export = ControllerSoundCloud;
//# sourceMappingURL=index.d.ts.map