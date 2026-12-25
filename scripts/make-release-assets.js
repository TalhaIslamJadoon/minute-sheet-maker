'use strict';
/*
 * Build GitHub Release assets for electron-updater.
 *
 * Usage:
 *   node scripts/make-release-assets.js <installer.exe> <output-dir>
 *
 * Writes into <output-dir>:
 *   Minute-Sheet-Maker-Setup-<version>.exe  (copied installer)
 *   latest.yml                              (electron-updater feed)
 *
 * latest.yml format (electron-builder compatible):
 *   version: 1.3.0
 *   files:
 *     - url: Minute-Sheet-Maker-Setup-1.3.0.exe
 *       sha512: <base64 SHA-512 of the installer>
 *       size: <bytes>
 *   path: Minute-Sheet-Maker-Setup-1.3.0.exe
 *   sha512: <same base64 SHA-512>
 *   releaseDate: '<ISO date>'
 *
 * No blockmap: the app sets disableDifferentialDownload=true because
 * the installer is hand-built NSIS; full download + SHA-512 verify is
 * the reliable route.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function sha512Base64(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha512');
    const stream = fs.createReadStream(file);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('base64')));
  });
}

async function main() {
  const installerArg = process.argv[2];
  const outDirArg = process.argv[3];
  if (!installerArg || !outDirArg) {
    console.error('Usage: node scripts/make-release-assets.js <installer.exe> <output-dir>');
    process.exit(2);
  }
  const root = path.join(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const version = pkg.version;
  const installerName = 'Minute-Sheet-Maker-Setup-' + version + '.exe';
  const installerPath = path.resolve(installerArg);
  const outDir = path.resolve(outDirArg);
  fs.mkdirSync(outDir, { recursive: true });

  const stat = fs.statSync(installerPath);
  if (!stat.isFile() || stat.size < 1024 * 1024) {
    throw new Error('Installer file missing or suspiciously small: ' + installerPath);
  }
  const sha512 = await sha512Base64(installerPath);
  const destInstaller = path.join(outDir, installerName);
  if (path.resolve(destInstaller) !== installerPath) {
    fs.copyFileSync(installerPath, destInstaller);
  }
  const releaseDate = new Date().toISOString();
  const latestYml = [
    'version: ' + version,
    'files:',
    '  - url: ' + installerName,
    '    sha512: ' + sha512,
    '    size: ' + stat.size,
    'path: ' + installerName,
    'sha512: ' + sha512,
    "releaseDate: '" + releaseDate + "'",
    ''
  ].join('\n');
  const latestPath = path.join(outDir, 'latest.yml');
  fs.writeFileSync(latestPath, latestYml, 'utf8');
  console.log(JSON.stringify({
    version,
    installer: destInstaller,
    installerBytes: stat.size,
    latestYml: latestPath,
    sha512,
    releaseDate
  }, null, 2));
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
