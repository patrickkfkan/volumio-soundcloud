/*
 * `npm run package`: builds the files for a release into release/ (not
 * committed):
 *
 * - volumio-soundcloud.zip: the whole plugin with production dependencies,
 *   for installing from a zip file (plugin upload); package.json at the top
 *   level, as Volumio expects.
 * - soundcloud-volumio-extension.zip: the Chrome extension, in a folder
 *   "soundcloud-volumio-extension" to pick in Chrome's "Load unpacked".
 *
 * The names are fixed (the release tag v<version> carries the version), so
 * the plugin's settings page and install guides can link to
 * .../releases/download/v<version>/<name> and .../releases/latest/download/<name>.
 * Keep them in sync with RELEASE_ASSETS in src/lib/util/PluginInfo.ts.
 *
 * Run `npm run build` first; this script does not compile.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { zipDir } = require('./zip');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const releaseDir = path.join(root, 'release');

if (!fs.existsSync(path.join(root, 'dist', 'index.js'))) {
  console.error('dist/ is missing or incomplete - run `npm run build` first.');
  process.exit(1);
}

// What goes into the plugin package (no src, tests or dev tooling).
const INCLUDE = [ 'dist', 'dep', 'package.json', 'package-lock.json', 'config.json', 'install.sh', 'uninstall.sh', 'README.md', 'LICENSE' ];

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'volumio-soundcloud-'));
try {
  for (const item of INCLUDE) {
    const src = path.join(root, item);
    if (fs.existsSync(src)) {
      fs.cpSync(src, path.join(stage, item), { recursive: true });
    }
  }
  console.log('Installing production dependencies...');
  execFileSync('npm', [ 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund' ], { cwd: stage, stdio: 'inherit', shell: process.platform === 'win32' });

  fs.mkdirSync(releaseDir, { recursive: true });
  const pluginZip = path.join(releaseDir, 'volumio-soundcloud.zip');
  const count = zipDir(stage, pluginZip);
  const extZip = path.join(releaseDir, 'soundcloud-volumio-extension.zip');
  const extCount = zipDir(path.join(root, 'chrome-extension'), extZip, 'soundcloud-volumio-extension',
    (rel) => !rel.split('/').some((p) => p.startsWith('.')));
  console.log(`\nFor the GitHub release v${pkg.version}:`);
  console.log(`  release/${path.basename(pluginZip)} (${count} files)`);
  console.log(`  release/${path.basename(extZip)} (${extCount} files)`);
}
finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
