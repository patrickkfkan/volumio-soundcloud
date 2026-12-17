# SoundCloud → Volumio (Chrome extension)

Hands your soundcloud.com login over to the [SoundCloud plugin for Volumio](../README.md#signing-in) with one click, so you don't have to copy cookies by hand.

Requires the SoundCloud plugin 2.3.0 or later.

## Getting it

- In the SoundCloud plugin's settings: **Download the extension** (the version that matches the installed plugin).
- From a GitHub release of the plugin: `soundcloud-volumio-extension.zip`.

The plugin's `npm run package` builds the zip from this folder (into a folder `soundcloud-volumio-extension` inside the zip). The settings button links to `releases/download/v<plugin version>/soundcloud-volumio-extension.zip`, so attach it to each release with that exact name.

## Install (no Chrome Web Store needed)

1. Unzip `soundcloud-volumio-extension.zip` to a folder you keep (or use this folder from the source).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose this folder.
5. Pin the extension: puzzle piece in the toolbar > pin icon.

Works the same in Edge and Brave. The extension stays installed after restarting the browser but is not updated automatically: replace the folder and click the reload icon on `chrome://extensions`.

## Use

1. Sign in on soundcloud.com.
2. Click the extension's icon.
3. Enter the Volumio address shown in the plugin settings (for example `http://volumio.local` or `http://192.168.1.50`) and click **Save**. Chrome asks once for permission to contact that address.
4. Click **Send login to Volumio**.

With **Hand the login over** checked (default), the extension removes the browser's copy of the tokens it sent and reloads open SoundCloud tabs. SoundCloud's refresh token can only be used once, so the browser and Volumio must not keep the same login. soundcloud.com then gives the browser a new, separate login from its own session, so you normally stay signed in, and Volumio and the browser each renew their own login (verified Dec 2026).

## Permissions and what is sent

- `cookies` + `https://*.soundcloud.com/*`: read soundcloud.com cookies (including the HttpOnly `oauth_refresh_token`) and remove the handed-over ones. It cannot read cookies of other sites.
- Access to the Volumio address you enter (asked for at runtime, per address).
- `storage`: remembers the Volumio address and which Volumio device it was first used with.

Sent to Volumio (`POST /api/v1/pluginEndpoint`) and nowhere else: the login cookies (`oauth_*`, cookies named `*refresh*`, SoundCloud-looking JWTs, HttpOnly `sc_*`/`soundcloud*` cookies in case SoundCloud renames them) and the cookies play history needs (`sc_anonymous_id`, `sc_session`, `sc_tracking_user_id`, `datadome`). Not sent: session cookies such as `connect_session`, consent, tracking and third-party cookies.

Safeguards:
- An address outside your local network (not `*.local`, a name without a dot, or a private/loopback IP address) needs an extra confirmation, since whoever receives the login gets access to your SoundCloud account.
- The first time, the extension remembers Volumio's device id (`/api/v1/getSystemInfo`). If the address later answers as a different device - for example after another device got the IP address - nothing is sent until you confirm. This protects against mistakes; it is not a defense against a hostile device on your own network, which could copy the id.

Volumio itself has no authentication and uses plain HTTP, so use a network you trust.
