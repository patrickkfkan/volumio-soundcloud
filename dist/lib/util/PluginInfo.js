"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RELEASE_ASSETS = void 0;
exports.normalizeRepoUrl = normalizeRepoUrl;
exports.getPluginInfo = getPluginInfo;
exports.getRepoLink = getRepoLink;
exports.getReleaseAssetLink = getReleaseAssetLink;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const FALLBACK_REPO = 'https://github.com/patrickkfkan/volumio-soundcloud';
/** git+https://github.com/a/b.git, git@github.com:a/b.git, github:a/b -> https://github.com/a/b */
function normalizeRepoUrl(input) {
    const raw = typeof input === 'string' ? input : (input && typeof input === 'object' ? input.url : null);
    if (typeof raw !== 'string' || !raw.trim()) {
        return null;
    }
    let s = raw.trim()
        .replace(/^git\+/, '')
        .replace(/^git@github\.com:/, 'https://github.com/')
        .replace(/^github:/, 'https://github.com/')
        .replace(/^git:\/\//, 'https://')
        .replace(/\.git$/, '')
        .replace(/\/+$/, '');
    if (/^[\w.-]+\/[\w.-]+$/.test(s)) {
        s = `https://github.com/${s}`;
    }
    try {
        const url = new URL(s);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') {
            return null;
        }
        return `https://${url.host}${url.pathname.replace(/\/+$/, '')}`;
    }
    catch {
        return null;
    }
}
function getPluginInfo() {
    let pkg = {};
    try {
        // dist/lib/util -> plugin root
        pkg = JSON.parse(fs_1.default.readFileSync(path_1.default.resolve(__dirname, '../../../package.json'), 'utf8'));
    }
    catch {
        // Keep defaults
    }
    const repoUrl = normalizeRepoUrl(pkg.repository) || FALLBACK_REPO;
    return {
        version: typeof pkg.version === 'string' ? pkg.version : '?',
        repoUrl,
        repoName: repoUrl.replace(/^https:\/\/[^/]+\//, ''),
        manuallyInstalled: !!pkg.volumio_info?.manually_installed
    };
}
/** Link to a file or folder on the repository's default branch. */
function getRepoLink(info, kind, filePath, anchor) {
    return `${info.repoUrl}/${kind}/HEAD/${filePath}${anchor ? `#${anchor}` : ''}`;
}
/**
 * Release assets have fixed names (see scripts/package.js), so a release
 * tagged v<version> can be linked to directly: the file for exactly this
 * plugin version, or 'latest' for the newest release.
 */
exports.RELEASE_ASSETS = {
    plugin: 'volumio-soundcloud.zip',
    extension: 'soundcloud-volumio-extension.zip'
};
function getReleaseAssetLink(info, asset, release = 'version') {
    return release === 'latest' ?
        `${info.repoUrl}/releases/latest/download/${exports.RELEASE_ASSETS[asset]}`
        : `${info.repoUrl}/releases/download/v${info.version}/${exports.RELEASE_ASSETS[asset]}`;
}
//# sourceMappingURL=PluginInfo.js.map