<a href='https://ko-fi.com/C0C5RGOOP' target='_blank'><img height='36' style='border:0px;height:36px;' src='https://storage.ko-fi.com/cdn/kofi2.png?v=3' border='0' alt='Buy Me a Coffee at ko-fi.com' /></a>

# SoundCloud plugin for Volumio

Volumio plugin for browsing and playing SoundCloud content.

### Installing or updating (from a release)

Use this to install a version that is not (yet) in the Volumio plugin store, for example from a fork.

1. In Volumio, go to **Plugins > Installed plugins** and uninstall SoundCloud if it is installed. Volumio does not install over an existing plugin, and uninstalling also removes its settings.
2. Download the plugin and upload it to Volumio, from a computer on the same network:
   ```
   curl -L -o volumio-soundcloud.zip https://github.com/<owner>/<repo>/releases/latest/download/volumio-soundcloud.zip
   curl -F "file=@volumio-soundcloud.zip" http://volumio.local/plugin-upload
   ```
   (`<owner>/<repo>` is the repository you install from. Use Volumio's IP address if `volumio.local` does not work.)
3. Turn SoundCloud on under **Plugins > Installed plugins**. A plugin uploaded this way is registered as disabled, because Volumio only asks "Enable plugin?" in its own web interface.
4. Open the plugin's settings and sign in - they guide you through it.

No restart is needed.

### Playback

The plugin uses `vlc` and `mpv` for playback. This functionality is provided by the [volumio-ext-players](https://github.com/patrickkfkan/volumio-ext-players) module.

Support for different stream formats

| Codec     | Protocol  | Bitrate   | Supported     | Remarks       |
|-----------|-----------|-----------|---------------|---------------|
| AAC       | HLS       | 160 kbps  | Yes           |               |
| Opus      | HLS       | 64 kbps   | Yes           |               |
| MP3       | HTTP      | 128 kbps  | Yes           |               |
| MP3       | HLS       | 128 kbp   | Partial       | Plays, but seeking will terminate playback.   |

High-quality streams (AAC 256kbps) available with Go+ accounts are not supported, but you can enable "Log Transcodings" in plugin settings and send me Volumio logs so I could see if they can be supported.

DRM-ed streams are not supported at all.

### Signing in

Without signing in you can browse, search and play public content. Signing in gives access to your library, likes, feed and play history. The plugin's settings show the sign-in status and guide you through signing in.

The login is SoundCloud's access token (`oauth_token`, valid for about a day) and refresh token (`oauth_refresh_token`, single use). The plugin renews the login by itself shortly before it expires.

### Building and releasing

- `npm run build` compiles `src/` to `dist/` (committed).
- `npm run package` (after `npm run build`) writes the files for a release to `release/` (not committed).
- Create a GitHub release tagged `v<version>` (the version in `package.json`, e.g. `v2.2.0`) and attach all files from `release/` with their names unchanged - the settings page and the install guide above link to them by name.

### Forks and links

Links on the settings page are built from `repository` and `version` in `package.json`, so a fork's own releases link to the fork. Set `repository` back to the upstream repository in a pull request. The settings page also shows the version, the repository and whether the plugin was installed from a zip file or from the plugin store.

### Security notes

These measures remove the easy, passive ways to get at your SoundCloud login. They cannot make Volumio itself secure: anyone on your network can control Volumio, and even install a plugin of their own through the unauthenticated plugin upload, which runs its install script as root. **Your network is the real boundary** - keep Volumio away from guest and IoT networks (for example in its own VLAN that only your own devices can reach).

- **Saved tokens are never sent to the browser.** Volumio's API has no authentication and allows requests from any origin, so anything on the settings page can be read by any device on your network (and possibly by web pages you visit). The sign-in fields therefore stay empty and only show the last characters of what is saved; leaving a field empty keeps the saved value. Entering a new `oauth_token` replaces the saved token pair.
- **Only what is needed is stored:** `oauth_token`, `oauth_refresh_token`, and for "Add to play history" `sc_anonymous_id`, `sc_session`, `sc_tracking_user_id` and `datadome`. Other cookies - including `connect_session`, which can create new logins - are dropped, also from configs saved by earlier versions.
- **Renewal** only talks to `https://secure.soundcloud.com/oauth/token`. Token values are never logged.
- **The REST endpoint** (`/api/v1/pluginEndpoint`, endpoint `soundcloud`) accepts a login but never returns one. Like the rest of Volumio's API it is unauthenticated: devices on your network can replace or remove the login, but not read it.
- **Traffic between browser and Volumio is plain HTTP**, as for all of Volumio. Use a network you trust; using Volumio's IP address (with a DHCP reservation) instead of `volumio.local` avoids name spoofing.
- **Tokens are stored in plain text** in `/data/configuration/music_service/soundcloud/config.json`. Keep SSH off or change Volumio's default SSH password.
- **If you suspect the login was copied:** on SoundCloud, log out on all devices (or change the password), then sign in again. Because refresh tokens are single-use, someone using a copied refresh token makes Volumio's next renewal fail, which shows up as "rejected" in the status.

### Changelog

2.2.0
- The login is renewed automatically with SoundCloud's refresh token, also for the older non-JWT tokens some accounts still get.
- New sign-in settings: status (who is signed in, next renewal, errors), "Renew login now", "Sign out", one-click sign-in with a companion Chrome extension (see [`chrome-extension`](chrome-extension)) or manual entry with step-by-step help. Existing settings are converted. Swedish translation of the new texts.
- Security: saved tokens are never sent to the browser, only the cookies that are needed are stored. See "Security notes".
- No Volumio restart needed after installing or updating the plugin.
- `npm run package` and an install guide for installing from a release.

2.1.0
- Use `vlc` and `mpv` for playback + remove `longStreamFormat` config option. Primary streams are now HLS+AAC which play fine (with seeking) even for lengthy ones.
- Add `cookie` config option, now required for "Add to play history" functionality.
- Add charts and feed to browseable content.

2.0.0
- Release for Bookworm-based Volumio

1.0.3
- Fix longer tracks cutting off early at 30-40 minutes into playback

1.0.2
- Fix plugin crash due to error in obtaining SoundCloud client ID

1.0.1
- Add library item filter
- Minor UI changes and bug fixes

1.0.0
- Migrate to TypeScript
- Add support for access to private resources through access token

0.1.5
- [Fixed] Manifest UI detection broken by Volumio commit [db5d61a](https://github.com/volumio/volumio3-backend/commit/db5d61a50dacb60d5132238c7f506f0000f07e07)

0.1.4
- [Fixed] Adding current song to playlist / favorites in Playback view
- [Changed] Because of fix above, track info now shows bitrate instead of bit depth and sample rate
- [Added] Go To Album / Artist*
- [Changed] Use plain text titles if Manifest UI is enabled

*&nbsp;Go To Album has the following behavior:
- Shows the album or playlist (non-system type) from which current track was originally selected; or
- Shows the track's artist, if the track was not selected from an album or playlist

0.1.3
- [Fixed] Translations

0.1.2
- [Changed] Minor change to loading of translations

0.1.1
- [Changed] Update plugin for Volumio 3

0.1.0a-20210103
- [Change] Update soundcloud-fetch module (fixes track ordering)
- [Fix] Strip newline characters from MPD tags that could cause error

0.1.0a
- Initial release
