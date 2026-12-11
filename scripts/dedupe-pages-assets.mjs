import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(root, 'build');
const baseUrl = '/dive-into-embodied-ai/';
const locales = ['en', 'it'];
const sharedFolders = ['assets/images', 'assets/medias'];

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function dirSize(dir) {
  let total = 0;
  for (const file of walk(dir)) total += fs.statSync(file).size;
  return total;
}

for (const folder of sharedFolders) {
  assert(
    fs.existsSync(path.join(buildDir, folder)),
    `Missing default-locale directory build/${folder}; run full multi-locale npm run build first.`,
  );
}

const beforeBytes = dirSize(buildDir);
let removedFiles = 0;
let removedBytes = 0;
let promotedFiles = 0;

for (const locale of locales) {
  const localeDir = path.join(buildDir, locale);
  if (!fs.existsSync(localeDir)) continue;

  // 1. Ensure every image/media file referenced by this locale exists in root build/assets/{images,medias}/.
  for (const folder of sharedFolders) {
    const rootFolder = path.join(buildDir, folder);
    const localeFolder = path.join(localeDir, folder);
    if (!fs.existsSync(localeFolder)) continue;

    for (const filePath of walk(localeFolder)) {
      const rel = path.relative(localeFolder, filePath);
      const targetPath = path.join(rootFolder, rel);
      const size = fs.statSync(filePath).size;
      if (!fs.existsSync(targetPath)) {
        fs.mkdirSync(path.dirname(targetPath), {recursive: true});
        fs.copyFileSync(filePath, targetPath);
        promotedFiles++;
      } else {
        assert.equal(
          sha256(filePath),
          sha256(targetPath),
          `Hash mismatch between ${path.relative(root, filePath)} and ${path.relative(root, targetPath)}`,
        );
      }
      removedFiles++;
      removedBytes += size;
    }
  }

  // 2. Rewrite locale-prefixed image/media references in HTML, JS, and CSS to shared root baseUrl.
  const localeUrlRe = new RegExp(`${baseUrl.replace(/\//g, '\\/')}${locale}\\/assets\\/(images|medias)\\/`, 'g');
  const webpackPublicPathRe = /([A-Za-z_$][\w$]*)\.p\+"assets\/(images|medias)\//g;
  const sharedAssetRefRe = new RegExp(`${baseUrl.replace(/\//g, '\\/')}assets\\/(images|medias)\\/([^"'\\s<>)]+)`, 'g');

  for (const filePath of walk(localeDir)) {
    const ext = path.extname(filePath);
    if (!['.html', '.js', '.css'].includes(ext)) continue;
    const original = fs.readFileSync(filePath, 'utf8');
    let updated = original.replace(localeUrlRe, `${baseUrl}assets/$1/`);
    if (ext === '.js') {
      updated = updated.replace(webpackPublicPathRe, `"${baseUrl}assets/$2/`);
    }
    if (updated !== original) {
      fs.writeFileSync(filePath, updated, 'utf8');
    }

    // Strict post-rewrite verification
    assert(
      !localeUrlRe.test(updated),
      `${path.relative(root, filePath)}: leftover locale asset URL after rewrite`,
    );
    if (ext === '.js') {
      assert(
        !webpackPublicPathRe.test(updated),
        `${path.relative(root, filePath)}: leftover webpack publicPath asset expression after rewrite`,
      );
    }
    for (const match of updated.matchAll(sharedAssetRefRe)) {
      const folder = match[1];
      const assetName = decodeURIComponent(match[2].split(/[?#]/)[0]);
      const diskPath = path.join(buildDir, 'assets', folder, assetName);
      assert(
        fs.existsSync(diskPath),
        `${path.relative(root, filePath)}: shared asset missing on disk: assets/${folder}/${assetName}`,
      );
    }
  }

  // 3. Remove the now-unused duplicate locale directories.
  for (const folder of sharedFolders) {
    const localeFolder = path.join(localeDir, folder);
    if (fs.existsSync(localeFolder)) {
      fs.rmSync(localeFolder, {recursive: true, force: true});
    }
  }
}

const afterBytes = dirSize(buildDir);
const fmtMB = bytes => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
console.log(
  `Deduplicated ${removedFiles} locale image/media files (${fmtMB(removedBytes)} saved, ${promotedFiles} promoted): build/ ${fmtMB(beforeBytes)} -> ${fmtMB(afterBytes)}.`,
);
