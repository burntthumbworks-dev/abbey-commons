#!/usr/bin/env node
// Copies verified public Abbey Commons data, sprites, and shelf items
// from C:\BurntThumbWorks\abbey-commons into GreenthumbAbbey/abbey-commons/data/
// after abbey-guard.mjs passes.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runGuard } from './abbey-guard.mjs';

function copyFileEnsuringDir(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

export function syncToSite(commonsRoot, siteAbbeyDir) {
  const guard = runGuard(commonsRoot);
  if (!guard.ok) {
    throw new Error(`Abbey Guard failed:\n${guard.errors.map((e) => ` - ${e}`).join('\n')}`);
  }

  const dataDir = path.join(siteAbbeyDir, 'data');
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });

  copyFileEnsuringDir(path.join(commonsRoot, 'world-state.json'), path.join(dataDir, 'world-state.json'));
  copyFileEnsuringDir(path.join(commonsRoot, 'guestbook.json'), path.join(dataDir, 'guestbook.json'));
  let copiedAssets = 2;
  for (const extra of ['town-hall.json', 'steward-builds.json']) {
    const src = path.join(commonsRoot, extra);
    if (fs.existsSync(src)) {
      copyFileEnsuringDir(src, path.join(dataDir, extra));
      copiedAssets += 1;
    }
  }

  const world = JSON.parse(fs.readFileSync(path.join(commonsRoot, 'world-state.json'), 'utf8'));

  for (const resident of world.residents) {
    for (const rel of [...new Set([resident.avatar, resident.sprite, resident.life, resident.profile_card, resident.animation_sheet])]) {
      if (rel) {
        copyFileEnsuringDir(path.join(commonsRoot, rel), path.join(dataDir, rel));
        copiedAssets += 1;
      }
    }
    for (const item of resident.shelf_items || []) {
      if (item.path) {
        copyFileEnsuringDir(path.join(commonsRoot, item.path), path.join(dataDir, item.path));
        copiedAssets += 1;
      }
    }
  }

  return { copiedAssets, fileCount: guard.fileCount };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const commonsRoot = path.resolve(process.argv[2] || process.cwd());
  const siteAbbeyDir = path.resolve(
    process.argv[3] || path.join(commonsRoot, '..', 'Websites', 'GreenthumbAbbey', 'abbey-commons'),
  );
  const res = syncToSite(commonsRoot, siteAbbeyDir);
  console.log(`SYNCED: ${res.copiedAssets} public Abbey Commons assets into ${siteAbbeyDir}`);
}
