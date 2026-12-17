import fs from 'fs';
import path from 'path';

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
  // e.g. https://github.com/patrickkfkan/volumio-soundcloud
  repoUrl: string;
  // e.g. patrickkfkan/volumio-soundcloud
  repoName: string;
  manuallyInstalled: boolean;
}

const FALLBACK_REPO = 'https://github.com/patrickkfkan/volumio-soundcloud';

/** git+https://github.com/a/b.git, git@github.com:a/b.git, github:a/b -> https://github.com/a/b */
export function normalizeRepoUrl(input: unknown): string | null {
  const raw = typeof input === 'string' ? input : (input && typeof input === 'object' ? (input as any).url : null);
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

export function getPluginInfo(): PluginInfo {
  let pkg: any = {};
  try {
    // dist/lib/util -> plugin root
    pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../package.json'), 'utf8'));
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
export function getRepoLink(info: PluginInfo, kind: 'blob' | 'tree', filePath: string, anchor?: string) {
  return `${info.repoUrl}/${kind}/HEAD/${filePath}${anchor ? `#${anchor}` : ''}`;
}

/**
 * Release assets have fixed names (see scripts/package.js), so a release
 * tagged v<version> can be linked to directly: the file for exactly this
 * plugin version, or 'latest' for the newest release.
 */
export const RELEASE_ASSETS = {
  plugin: 'volumio-soundcloud.zip',
  extension: 'soundcloud-volumio-extension.zip'
};

export function getReleaseAssetLink(info: PluginInfo, asset: keyof typeof RELEASE_ASSETS, release: 'version' | 'latest' = 'version') {
  return release === 'latest' ?
    `${info.repoUrl}/releases/latest/download/${RELEASE_ASSETS[asset]}`
    : `${info.repoUrl}/releases/download/v${info.version}/${RELEASE_ASSETS[asset]}`;
}
