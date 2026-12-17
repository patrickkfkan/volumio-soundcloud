/* global chrome, ScVolumio */
'use strict';

const { DEFAULT_URL, normalizeUrl, loginInfo, selectCookies, isLocalAddress, getVolumioDeviceId, cookieUrl, callVolumio, VolumioError } = ScVolumio;
const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;
const $ = (id) => document.getElementById(id);

const state = {
  volumioUrl: '',
  volumioOk: false,
  soundCloudOk: false,
  handedOver: false,
  // Non-local address the user clicked Save for once; a second click confirms.
  pendingNonLocalUrl: '',
  // Non-local address the user has confirmed.
  confirmedNonLocalUrl: '',
  // Volumio device the extension was first used with: { id, name }.
  pinnedDevice: null,
  // Device id seen now, when it differs from pinnedDevice.
  otherDevice: null
};

function setStatus(id, text, kind) {
  const el = $(id);
  el.textContent = text || '';
  el.className = 'status' + (kind ? ' ' + kind : '');
}

function formatTime(ms) {
  return new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function updateSendButton() {
  $('send').disabled = !(state.volumioOk && state.soundCloudOk);
}

function getSoundCloudCookies() {
  return chrome.cookies.getAll({ domain: 'soundcloud.com' });
}

async function checkSoundCloud() {
  const cookies = await getSoundCloudCookies();
  const info = loginInfo(cookies);
  state.soundCloudOk = info.signedIn;
  if (cookies.length === 0 && !state.handedOver) {
    // soundcloud.com always sets some cookies; none at all means no site access.
    setStatus('scStatus', t('scNoAccess'), 'err');
  }
  else if (info.signedIn) {
    setStatus('scStatus', info.expiresAt ? t('scSignedIn', formatTime(info.expiresAt)) : t('scSignedInNoExpiry'), 'ok');
  }
  else if (info.expiresAt && !state.handedOver) {
    setStatus('scStatus', t('scExpired'), 'warn');
  }
  else if (state.handedOver) {
    setStatus('scStatus', t('scHandedOver'));
  }
  else {
    setStatus('scStatus', t('scSignedOut'), 'warn');
  }
  $('openSoundCloud').hidden = info.signedIn || state.handedOver;
  updateSendButton();
}

function describeVolumioError(e) {
  if (e instanceof VolumioError) {
    switch (e.code) {
      case 'unreachable': return t('errUnreachable', state.volumioUrl);
      case 'noPlugin': return t('errNoPlugin');
      case 'notVolumio': return t('errNotVolumio');
      default: return t('errGeneric', e.message);
    }
  }
  return t('errGeneric', e && e.message ? e.message : String(e));
}

function describeVolumioLogin(info) {
  if (info && info.signedIn) {
    return info.accountName ? t('volumioSignedInAs', info.accountName) : t('volumioSignedIn');
  }
  return t('volumioSignedOut');
}

async function hasPermission(url) {
  return chrome.permissions.contains({ origins: [ url + '/*' ] });
}

/**
 * Checks that the address is Volumio's device the extension was first used
 * with. Pins it the first time. Protects against sending the login to the
 * wrong device after an address change (e.g. another device got the IP).
 */
async function checkDevice() {
  const device = await getVolumioDeviceId(state.volumioUrl);
  state.otherDevice = null;
  if (!device) {
    return true; // Older Volumio without device id: nothing to compare.
  }
  if (!state.pinnedDevice) {
    state.pinnedDevice = device;
    await chrome.storage.local.set({ pinnedDevice: device });
    return true;
  }
  if (state.pinnedDevice.id === device.id) {
    return true;
  }
  state.otherDevice = device;
  return false;
}

async function checkVolumio() {
  state.volumioOk = false;
  $('trustDevice').hidden = true;
  updateSendButton();
  if (!state.volumioUrl) {
    setStatus('volumioStatus', t('enterAddress'), 'warn');
    return;
  }
  if (!isLocalAddress(state.volumioUrl) && state.confirmedNonLocalUrl !== state.volumioUrl) {
    setStatus('volumioStatus', t('nonLocalAddress'), 'err');
    return;
  }
  if (!await hasPermission(state.volumioUrl)) {
    setStatus('volumioStatus', t('needPermission'), 'warn');
    return;
  }
  setStatus('volumioStatus', t('connecting'));
  try {
    const info = await callVolumio(state.volumioUrl, { action: 'ping' });
    if (!await checkDevice()) {
      setStatus('volumioStatus', t('otherDevice', state.otherDevice.name || '?', state.pinnedDevice.name || '?'), 'err');
      $('trustDevice').hidden = false;
      return;
    }
    state.volumioOk = true;
    setStatus('volumioStatus', t('volumioConnected', info && info.version ? info.version : '?') + ' ' + describeVolumioLogin(info), 'ok');
  }
  catch (e) {
    setStatus('volumioStatus', describeVolumioError(e), 'err');
  }
  updateSendButton();
}

async function saveUrl() {
  const url = normalizeUrl($('volumioUrl').value);
  if (!url) {
    setStatus('volumioStatus', t('invalidAddress'), 'err');
    return;
  }
  $('volumioUrl').value = url;
  if (!isLocalAddress(url) && state.confirmedNonLocalUrl !== url) {
    if (state.pendingNonLocalUrl !== url) {
      // First click: warn. A second click on Save confirms.
      state.pendingNonLocalUrl = url;
      setStatus('volumioStatus', t('nonLocalConfirm'), 'err');
      $('saveUrl').textContent = t('saveAnyway');
      return;
    }
    state.confirmedNonLocalUrl = url;
    await chrome.storage.local.set({ confirmedNonLocalUrl: url });
  }
  state.pendingNonLocalUrl = '';
  $('saveUrl').textContent = t('saveAndTest');
  // Must run in the click handler: Chrome asks the user for access to this address.
  const granted = await chrome.permissions.request({ origins: [ url + '/*' ] });
  if (!granted) {
    setStatus('volumioStatus', t('permissionDenied'), 'err');
    return;
  }
  state.volumioUrl = url;
  await chrome.storage.local.set({ volumioUrl: url });
  await checkVolumio();
}

async function removeBrowserLogin(names) {
  const cookies = await getSoundCloudCookies();
  const toRemove = cookies.filter((c) => names.includes(c.name));
  await Promise.all(toRemove.map((c) => chrome.cookies.remove({ url: cookieUrl(c), name: c.name, storeId: c.storeId })));
  // Reload open SoundCloud tabs so they drop the login they hold in memory.
  // Only tabs we have host access to (soundcloud.com) are returned with a URL.
  const tabs = await chrome.tabs.query({ url: [ '*://soundcloud.com/*', '*://*.soundcloud.com/*' ] });
  await Promise.all(tabs.map((tab) => chrome.tabs.reload(tab.id)));
  return toRemove.length;
}

async function send() {
  $('send').disabled = true;
  setStatus('sendStatus', t('sending'));
  try {
    // Re-check right before sending that this is still the same Volumio.
    if (!await checkDevice()) {
      await checkVolumio();
      setStatus('sendStatus', t('notSentOtherDevice'), 'err');
      return;
    }
    const cookies = selectCookies(await getSoundCloudCookies()).map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      httpOnly: c.httpOnly,
      expirationDate: c.expirationDate
    }));
    const result = await callVolumio(state.volumioUrl, { action: 'setCredentials', cookies });
    if (!result || !result.ok) {
      setStatus('sendStatus', result && result.error ? result.error : t('errGeneric', ''), 'err');
      updateSendButton();
      return;
    }
    let message = t('sent');
    if (!result.canRenew) {
      message += ' ' + t('sentNoRefresh');
    }
    if ($('handOver').checked && Array.isArray(result.used)) {
      await removeBrowserLogin(result.used);
      state.handedOver = true;
      message += ' ' + t('handedOver');
    }
    setStatus('sendStatus', message, result.canRenew ? 'ok' : 'warn');
    // Volumio looks up the account name in the background; show it when ready.
    setTimeout(async () => {
      await checkVolumio();
      await checkSoundCloud();
    }, 2000);
  }
  catch (e) {
    setStatus('sendStatus', describeVolumioError(e), 'err');
    updateSendButton();
  }
}

async function init() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  const stored = await chrome.storage.local.get({ volumioUrl: '', handOver: true, confirmedNonLocalUrl: '', pinnedDevice: null });
  state.volumioUrl = stored.volumioUrl;
  state.confirmedNonLocalUrl = stored.confirmedNonLocalUrl;
  state.pinnedDevice = stored.pinnedDevice;
  $('volumioUrl').value = stored.volumioUrl || DEFAULT_URL;
  $('handOver').checked = stored.handOver;

  $('saveUrl').addEventListener('click', saveUrl);
  $('volumioUrl').addEventListener('input', () => {
    state.pendingNonLocalUrl = '';
    $('saveUrl').textContent = t('saveAndTest');
  });
  $('trustDevice').addEventListener('click', async () => {
    if (state.otherDevice) {
      state.pinnedDevice = state.otherDevice;
      await chrome.storage.local.set({ pinnedDevice: state.otherDevice });
      await checkVolumio();
    }
  });
  $('volumioUrl').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      saveUrl();
    }
  });
  $('send').addEventListener('click', send);
  $('handOver').addEventListener('change', () => chrome.storage.local.set({ handOver: $('handOver').checked }));
  $('openSoundCloud').addEventListener('click', () => chrome.tabs.create({ url: 'https://soundcloud.com/signin' }));

  await Promise.all([ checkSoundCloud(), checkVolumio() ]);
}

init();
