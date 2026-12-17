/**
 * Where this copy of the plugin comes from, for links and the "About" line.
 *
 * - Source: package.json "repository", set by whoever builds the package (a
 *   fork's own releases point to the fork, the official package to the
 *   official repository). Links use the repository's default branch (HEAD),
 *   so they always lead to the right repository.
 * - Channel: Volumio writes volumio_info.manually_installed = true into
 *   package.json when a plugin is installed from a zip file (upload);
 *   plugins installed from the plugin store do not have it.
 */
export interface PluginInfo {
    version: string;
    repoUrl: string;
    repoName: string;
    manuallyInstalled: boolean;
}
/** git+https://github.com/a/b.git, git@github.com:a/b.git, github:a/b -> https://github.com/a/b */
export declare function normalizeRepoUrl(input: unknown): string | null;
export declare function getPluginInfo(): PluginInfo;
/** Link to a file or folder on the repository's default branch. */
export declare function getRepoLink(info: PluginInfo, kind: 'blob' | 'tree', filePath: string, anchor?: string): string;
/**
 * Release assets have fixed names (see scripts/package.js), so a release
 * tagged v<version> can be linked to directly: the file for exactly this
 * plugin version, or 'latest' for the newest release.
 */
export declare const RELEASE_ASSETS: {
    plugin: string;
    extension: string;
};
export declare function getReleaseAssetLink(info: PluginInfo, asset: keyof typeof RELEASE_ASSETS, release?: 'version' | 'latest'): string;
//# sourceMappingURL=PluginInfo.d.ts.map