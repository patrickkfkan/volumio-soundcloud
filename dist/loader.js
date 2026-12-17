"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
/**
 * Plugin entry point (package.json "main").
 *
 * Volumio loads a plugin with `new (require(main))(context)` and never clears
 * Node's module cache. After reinstalling or updating the plugin without
 * restarting Volumio, the old code would keep running (and the settings page
 * stays empty, because the new UIConfig.json is read from disk).
 *
 * This loader removes the plugin's own modules (including its node_modules)
 * from the cache every time Volumio creates the plugin, then loads them
 * fresh. Keep this file small and stable: it is the one module that stays
 * cached. If it ever has to change, give it a new file name and point
 * package.json "main" to it, so the new version is loaded without a restart.
 */
const path_1 = __importDefault(require("path"));
const pluginRoot = path_1.default.resolve(__dirname, '..') + path_1.default.sep;
function ControllerSoundCloudLoader(context) {
    let cleared = 0;
    for (const key of Object.keys(require.cache)) {
        if (key.startsWith(pluginRoot) && key !== __filename) {
            delete require.cache[key];
            cleared++;
        }
    }
    if (cleared > 0) {
        context?.logger?.info?.(`[soundcloud] Reloading plugin code (${cleared} cached modules cleared).`);
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Controller = require('./index');
    return new Controller(context);
}
module.exports = ControllerSoundCloudLoader;
//# sourceMappingURL=loader.js.map