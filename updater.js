'use strict';

/*
 * Auto-update controller for Minute Sheet Maker.
 *
 * Route chosen: electron-updater + GitHub Releases (public repo) + NSIS.
 * Why: it is the standard Electron updater, verifies the downloaded
 * installer against the SHA-512 in latest.yml, needs no token for a
 * public repository, and runs the NSIS installer silently
 * (--updated /S --force-run) before relaunching the app.
 *
 * The controller is deliberately small and injectable so the state
 * machine can be unit-tested with a fake updater (no network, no
 * Windows) in tests/run-tests.js.
 */

function parseVersion(version) {
  const text = String(version || '').trim().replace(/^v/i, '');
  const match = text.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
  if (!match) return null;
  return {
    parts: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split('.') : []
  };
}

/* Returns 1 when a > b, -1 when a < b, 0 when equal / unparsable-equal. */
function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (left.parts[i] !== right.parts[i]) return left.parts[i] > right.parts[i] ? 1 : -1;
  }
  if (!left.prerelease.length && !right.prerelease.length) return 0;
  if (!left.prerelease.length) return 1; // release > prerelease
  if (!right.prerelease.length) return -1;
  const len = Math.max(left.prerelease.length, right.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const l = left.prerelease[i];
    const r = right.prerelease[i];
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    const ln = /^\d+$/.test(l) ? Number(l) : null;
    const rn = /^\d+$/.test(r) ? Number(r) : null;
    if (ln !== null && rn !== null) {
      if (ln !== rn) return ln > rn ? 1 : -1;
    } else if (l !== r) {
      return l > r ? 1 : -1;
    }
  }
  return 0;
}

function isNewerVersion(currentVersion, candidateVersion) {
  return compareVersions(candidateVersion, currentVersion) > 0;
}

function cleanError(error) {
  const message = error && error.message ? String(error.message) : String(error || 'Unknown error');
  // Keep renderer messages short and free of URLs/query strings.
  return message.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 240);
}

/*
 * options:
 *   autoUpdater  electron-updater autoUpdater (or a fake in tests)
 *   currentVersion  app.getVersion()
 *   supported    false in dev/browser/non-Windows/no app-update.yml
 *   unsupportedReason  short Roman Urdu reason for the manual button
 *   send(state)  push state to renderer
 *   logger       optional {info,warn,error}
 */
function createUpdateController(options) {
  const opts = options || {};
  const autoUpdater = opts.autoUpdater || null;
  const currentVersion = String(opts.currentVersion || '0.0.0');
  const supported = Boolean(opts.supported && autoUpdater);
  const send = typeof opts.send === 'function' ? opts.send : function () {};
  const logger = opts.logger || console;

  let state = {
    status: supported ? 'idle' : 'unsupported',
    currentVersion,
    availableVersion: null,
    percent: null,
    message: supported
      ? 'Update check karne ke liye button dabayein.'
      : (opts.unsupportedReason || 'Is version mein auto-update available nahi hai.'),
    manual: false
  };
  let checkPromise = null;
  let downloadPromise = null;

  function publish(patch) {
    state = Object.assign({}, state, patch || {});
    try { send(Object.assign({}, state)); } catch (e) { /* renderer gone */ }
    return Object.assign({}, state);
  }

  function getState() {
    return Object.assign({}, state);
  }

  function configure() {
    if (!supported) return;
    // User decides: prompt first, download on click, install on click.
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    // Our installer is hand-built NSIS (no electron-builder blockmap /
    // cached old installer), so differential download would only fail
    // and fall back. Full download is the reliable route.
    autoUpdater.disableDifferentialDownload = true;
    autoUpdater.disableWebInstaller = true;
    if (logger) autoUpdater.logger = logger;

    autoUpdater.on('checking-for-update', () => {
      publish({ status: 'checking', percent: null, message: 'Naya version check ho raha hai…' });
    });
    autoUpdater.on('update-available', (info) => {
      const version = info && info.version ? String(info.version) : null;
      publish({
        status: 'available',
        availableVersion: version,
        percent: null,
        message: 'Naya version ' + (version ? 'v' + version : '') + ' available hai.'
      });
    });
    autoUpdater.on('update-not-available', () => {
      publish({
        status: 'not-available',
        availableVersion: null,
        percent: null,
        message: 'Software up to date hai (v' + currentVersion + ').'
      });
    });
    autoUpdater.on('download-progress', (progress) => {
      const percent = progress && typeof progress.percent === 'number'
        ? Math.max(0, Math.min(100, Math.round(progress.percent)))
        : null;
      publish({
        status: 'downloading',
        percent,
        message: 'Update download ho raha hai' + (percent === null ? '…' : ' — ' + percent + '%')
      });
    });
    autoUpdater.on('update-downloaded', (event) => {
      const version = event && event.version ? String(event.version) : state.availableVersion;
      publish({
        status: 'downloaded',
        availableVersion: version,
        percent: 100,
        message: 'Update v' + (version || '') + ' tayyar hai — install karke app restart karein.'
      });
    });
    autoUpdater.on('error', (error) => {
      // Startup/network errors must never block or scare the user.
      if (logger && logger.warn) logger.warn('Update error:', cleanError(error));
      publish({
        status: 'error',
        percent: null,
        message: state.manual
          ? 'Update check nahi ho saka — internet check karke dobara try karein.'
          : 'Update check khamoshi se ruk gaya; software normal chal raha hai.'
      });
    });
  }

  async function checkForUpdates(manual) {
    if (!supported) {
      return publish({ status: 'unsupported', manual: Boolean(manual) });
    }
    if (state.status === 'downloading' || state.status === 'downloaded') {
      return getState();
    }
    if (checkPromise) return checkPromise;
    publish({ manual: Boolean(manual) });
    checkPromise = (async () => {
      try {
        const result = await autoUpdater.checkForUpdates();
        const info = result && result.updateInfo ? result.updateInfo : null;
        if (info && info.version && !isNewerVersion(currentVersion, info.version)) {
          // Same/older version on the feed: definitely no prompt.
          publish({
            status: 'not-available',
            availableVersion: null,
            percent: null,
            message: 'Software up to date hai (v' + currentVersion + ').'
          });
        } else if (info && info.version && state.status === 'checking') {
          // Defensive: some updater builds resolve before emitting.
          publish({
            status: 'available',
            availableVersion: String(info.version),
            percent: null,
            message: 'Naya version v' + info.version + ' available hai.'
          });
        }
      } catch (error) {
        if (logger && logger.warn) logger.warn('Update check failed:', cleanError(error));
        publish({
          status: 'error',
          percent: null,
          message: manual
            ? 'Update check nahi ho saka — internet check karke dobara try karein.'
            : 'Update check khamoshi se ruk gaya; software normal chal raha hai.'
        });
      } finally {
        checkPromise = null;
      }
      return getState();
    })();
    return checkPromise;
  }

  async function downloadUpdate() {
    if (!supported) return getState();
    if (state.status === 'downloaded') return getState();
    if (downloadPromise) return downloadPromise;
    publish({ status: 'downloading', percent: 0, message: 'Update download ho raha hai — 0%' });
    downloadPromise = (async () => {
      try {
        await autoUpdater.downloadUpdate();
        if (state.status !== 'downloaded') {
          publish({
            status: 'downloaded',
            percent: 100,
            message: 'Update tayyar hai — install karke app restart karein.'
          });
        }
      } catch (error) {
        if (logger && logger.warn) logger.warn('Update download failed:', cleanError(error));
        publish({
          status: 'error',
          percent: null,
          message: 'Update download nahi ho saka — internet check karke dobara try karein.'
        });
      } finally {
        downloadPromise = null;
      }
      return getState();
    })();
    return downloadPromise;
  }

  function installUpdate() {
    if (!supported || state.status !== 'downloaded') return false;
    publish({ status: 'installing', message: 'Update install ho raha hai — app khud restart ho jayegi…' });
    // Silent NSIS install + relaunch. Installer receives:
    //   --updated /S --force-run [/D=<current install dir>]
    autoUpdater.quitAndInstall(true, true);
    return true;
  }

  configure();

  return { getState, checkForUpdates, downloadUpdate, installUpdate };
}

module.exports = {
  compareVersions,
  isNewerVersion,
  createUpdateController
};
