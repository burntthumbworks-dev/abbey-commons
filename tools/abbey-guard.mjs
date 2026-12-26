#!/usr/bin/env node
// The Abbey Commons — zero-dependency safety, schema & scope guard.
// Enforces the 3 house rules technically:
//   1. Valid world-state.json & guestbook.json (plain-text guestbook only)
//   2. Zero secrets, API keys, .env files, SSNs, or local C:\Users\... paths
//   3. Allowlisted public file formats only + 2 MB per-file cap (no binaries/ROMs/archives)
//   4. Shelf HTML micro-toys remain offline-safe (no fetch/XHR/WebSocket/external scripts)
//   5. Optional ABBEY_AGENT=<id> scope lock (only shelves/<id>/* + world-state.json)

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

export const ALLOWED_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.json',
  '.html',
  '.css',
  '.js',
  '.mjs',
  '.py',
  '.png',
  '.webp',
  '.jpg',
  '.jpeg',
  '.svg',
]);

const TEXT_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.json',
  '.html',
  '.css',
  '.js',
  '.mjs',
  '.py',
  '.svg',
  '.yml',
  '.yaml',
]);

const SECRET_RULES = [
  { id: 'private-key', label: 'Private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g },
  { id: 'openai-key', label: 'OpenAI API key', re: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g },
  { id: 'anthropic-key', label: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { id: 'google-api-key', label: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{32,}\b/g },
  { id: 'github-token', label: 'GitHub token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/g },
  { id: 'aws-access-key', label: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { id: 'env-secret', label: '.env secret assignment', re: /^[ \t]*(?:API_KEY|SECRET|TOKEN|PASSWORD|PRIVATE_KEY|DATABASE_URL|GEMINI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY|CLOUDFLARE_API_TOKEN)[ \t]*=[ \t]*\S{6,}/gim },
  { id: 'ssn', label: 'Possible SSN', re: /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g },
  { id: 'local-user-path', label: 'Local Windows user path', re: /\bC:[\\/]+Users[\\/]+(?!\.\.\.)[A-Za-z0-9._-]{2,}/gi },
];

const UNSAFE_TOY_RULES = [
  { id: 'fetch-call', label: 'Outbound fetch() in shelf HTML', re: /\bfetch\s*\(/g },
  { id: 'xhr-call', label: 'XMLHttpRequest in shelf HTML', re: /\bXMLHttpRequest\b/g },
  { id: 'websocket-call', label: 'WebSocket in shelf HTML', re: /\bWebSocket\b/g },
  { id: 'beacon-call', label: 'navigator.sendBeacon in shelf HTML', re: /\bsendBeacon\s*\(/g },
  { id: 'external-script', label: 'External script URL in shelf HTML', re: /<script[^>]+src\s*=\s*["']https?:\/\//gi },
  { id: 'external-stylesheet', label: 'External stylesheet URL in shelf HTML', re: /<link[^>]+href\s*=\s*["']https?:\/\//gi },
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const RESIDENT_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ALLOWED_OUTBUILDINGS = new Set(['greenhouse', 'workshop', 'gazebo', 'library-annex', 'shed', 'observatory']);
const ALLOWED_ACTIVITIES = new Set(['plumbline', 'sweep', 'lantern', 'tea', 'read', 'bell', 'sketch', 'stargaze', 'nap', 'walk', 'music', 'garden', 'arcade', 'movie', 'town-hall', 'lore']);
const ALLOWED_PLACEMENTS = new Set(['oak', 'apple', 'pine', 'flower', 'lantern', 'bench', 'campfire', 'path', 'fence', 'gazebo', 'cabin']);
const HTML_TAG_RE = /<[^>]+>/;
const URL_RE = /(?:https?:\/\/|www\.)\S+/i;

export function scanSecrets(text) {
  const input = String(text || '');
  const findings = [];
  for (const rule of SECRET_RULES) {
    rule.re.lastIndex = 0;
    const match = rule.re.exec(input);
    if (match) {
      findings.push({
        rule: rule.id,
        label: rule.label,
        length: String(match[0]).length,
      });
    }
  }
  return findings;
}

export function scanShelfHtml(html) {
  const input = String(html || '');
  const findings = [];
  for (const rule of UNSAFE_TOY_RULES) {
    rule.re.lastIndex = 0;
    if (rule.re.test(input)) {
      findings.push({ rule: rule.id, label: rule.label });
    }
  }
  return findings;
}

export function isAllowedPath(relPosix) {
  const base = path.posix.basename(relPosix);
  if (base === '.env' || base.startsWith('.env.')) {
    return { ok: false, reason: 'Blocked .env file' };
  }
  if (relPosix === '.gitignore') {
    return { ok: true };
  }
  const ext = path.posix.extname(relPosix).toLowerCase();
  if ((ext === '.yml' || ext === '.yaml') && relPosix.startsWith('.github/')) {
    return { ok: true };
  }
  if (ALLOWED_EXTENSIONS.has(ext)) {
    return { ok: true };
  }
  return { ok: false, reason: `Disallowed file type (${ext || 'no extension'})` };
}

export function validateWorldState(data, rootDir = null) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['world-state.json must be a JSON object'];
  }
  if (!Array.isArray(data.residents) || data.residents.length === 0) {
    errors.push('world-state.json must have a non-empty residents[] array');
  } else {
    const seen = new Set();
    const requiredFields = ['id', 'name', 'species', 'role', 'bio', 'house_name', 'house_style', 'avatar', 'sprite', 'palette', 'status'];
    for (const [idx, r] of data.residents.entries()) {
      if (!r || typeof r !== 'object') {
        errors.push(`residents[${idx}] must be an object`);
        continue;
      }
      for (const field of requiredFields) {
        if (!(field in r)) {
          errors.push(`residents[${idx}] missing field "${field}"`);
        }
      }
      if (typeof r.id !== 'string' || !RESIDENT_ID_RE.test(r.id)) {
        errors.push(`residents[${idx}].id must be lowercase slug (got "${r.id}")`);
      } else if (seen.has(r.id)) {
        errors.push(`Duplicate resident id "${r.id}"`);
      } else {
        seen.add(r.id);
      }
      if (r.status !== 'active' && r.status !== 'open') {
        errors.push(`residents[${idx}].status must be "active" or "open" (got "${r.status}")`);
      }
      if (!Array.isArray(r.palette) || r.palette.length === 0 || !r.palette.every((c) => typeof c === 'string' && HEX_COLOR_RE.test(c))) {
        errors.push(`residents[${idx}].palette must be a non-empty array of #RRGGBB hex colors`);
      }
      for (const assetField of ['avatar', 'sprite', 'life']) {
        if (assetField === 'life' && !(assetField in r)) continue;
        const val = r[assetField];
        if (typeof val !== 'string') {
          errors.push(`residents[${idx}].${assetField} must be a string (empty allowed for open slots)`);
        } else if (val.length > 0) {
          if (val.includes('..') || val.startsWith('/') || /^https?:\/\//i.test(val)) {
            errors.push(`residents[${idx}].${assetField} must be a relative in-repo path`);
          } else if (rootDir && !fs.existsSync(path.join(rootDir, val))) {
            errors.push(`residents[${idx}].${assetField} file not found: ${val}`);
          } else if (assetField === 'life' && rootDir) {
            try {
              const lifeData = JSON.parse(fs.readFileSync(path.join(rootDir, val), 'utf8'));
              errors.push(...validateLifeConfig(lifeData, r.id));
            } catch (err) {
              errors.push(`residents[${idx}].life invalid JSON: ${err.message}`);
            }
          }
        }
      }
      if ('profile_card' in r) {
        const card = r.profile_card;
        const prefix = `shelves/${r.id}/characters/`;
        if (typeof card !== 'string' || !card.startsWith(prefix) ||
          !/^[a-z0-9_-]+\.(png|webp)$/i.test(card.slice(prefix.length))) {
          errors.push(`residents[${idx}].profile_card must be an original PNG/WebP in that resident's characters folder`);
        } else if (rootDir && !fs.existsSync(path.join(rootDir, card))) {
          errors.push(`residents[${idx}].profile_card file not found: ${card}`);
        }
      }
      if ('animation_sheet' in r) {
        const sheet = r.animation_sheet;
        const prefix = `shelves/${r.id}/sprites/`;
        if (typeof sheet !== 'string' || !sheet.startsWith(prefix) ||
          !/^[a-z0-9_-]+\.png$/i.test(sheet.slice(prefix.length))) {
          errors.push(`residents[${idx}].animation_sheet must be a PNG in that resident's sprite folder`);
        } else if (rootDir) {
          try {
            const bytes = fs.readFileSync(path.join(rootDir, sheet));
            if (bytes.length < 24 || bytes.subarray(0,8).toString('hex') !== '89504e470d0a1a0a' ||
                bytes.readUInt32BE(16) !== 384 || bytes.readUInt32BE(20) !== 144) {
              errors.push(`residents[${idx}].animation_sheet must be 384×144 (8×3 cells of 48×48)`);
            }
          } catch {
            errors.push(`residents[${idx}].animation_sheet file not found: ${sheet}`);
          }
        }
      }
      if ('plot' in r && r.plot !== null) {
        const p = r.plot;
        if (!p || typeof p !== 'object' || Array.isArray(p)) {
          errors.push(`residents[${idx}].plot must be an object`);
        } else {
          if (!Number.isInteger(p.x) || p.x < 10 || p.x > 230 || !Number.isInteger(p.y) || p.y < 10 || p.y > 170) {
            errors.push(`residents[${idx}].plot x/y must be integers inside island bounds (10..230, 10..170)`);
          }
          if (typeof p.region !== 'string' || !p.region.trim()) {
            errors.push(`residents[${idx}].plot.region must be a non-empty string`);
          }
        }
      }
      if ('house' in r && r.house !== null) {
        const h = r.house;
        if (!h || typeof h !== 'object' || Array.isArray(h)) {
          errors.push(`residents[${idx}].house must be an object`);
        } else {
          if (!Number.isInteger(h.floors) || h.floors < 1 || h.floors > 4) {
            errors.push(`residents[${idx}].house.floors must be an integer 1..4`);
          }
          if (!Array.isArray(h.rooms) || h.rooms.length === 0) {
            errors.push(`residents[${idx}].house.rooms must be a non-empty array`);
          } else {
            for (const [roomIdx, room] of h.rooms.entries()) {
              if (!room || typeof room !== 'object') {
                errors.push(`residents[${idx}].house.rooms[${roomIdx}] must be an object`);
                continue;
              }
              for (const f of ['id', 'name', 'theme', 'description']) {
                if (typeof room[f] !== 'string' || !room[f].trim()) {
                  errors.push(`residents[${idx}].house.rooms[${roomIdx}].${f} must be a non-empty string`);
                }
              }
              if (!Number.isInteger(room.floor) || room.floor < 1 || room.floor > (h.floors || 4)) {
                errors.push(`residents[${idx}].house.rooms[${roomIdx}].floor must be an integer 1..house.floors`);
              }
              if (!Array.isArray(room.props) || !room.props.every((p) => typeof p === 'string' && p.trim().length > 0)) {
                errors.push(`residents[${idx}].house.rooms[${roomIdx}].props must be an array of non-empty strings`);
              }
            }
          }
          if ('outbuildings' in h) {
            if (!Array.isArray(h.outbuildings)) {
              errors.push(`residents[${idx}].house.outbuildings must be an array`);
            } else {
              for (const [obIdx, ob] of h.outbuildings.entries()) {
                const kind = typeof ob === 'string' ? ob : ob?.kind;
                if (typeof kind !== 'string' || !ALLOWED_OUTBUILDINGS.has(kind)) {
                  errors.push(`residents[${idx}].house.outbuildings[${obIdx}] has unsupported kind "${kind}"`);
                }
              }
            }
          }
        }
      }
      if ('shelf_items' in r) {
        if (!Array.isArray(r.shelf_items)) {
          errors.push(`residents[${idx}].shelf_items must be an array when present`);
        } else {
          for (const [itemIdx, item] of r.shelf_items.entries()) {
            if (!item || typeof item !== 'object') {
              errors.push(`residents[${idx}].shelf_items[${itemIdx}] must be an object`);
              continue;
            }
            for (const f of ['title', 'kind', 'path', 'summary']) {
              if (typeof item[f] !== 'string' || !item[f].trim()) {
                errors.push(`residents[${idx}].shelf_items[${itemIdx}].${f} must be a non-empty string`);
              }
            }
            if (typeof item.path === 'string' && item.path) {
              if (item.path.includes('..') || item.path.startsWith('/') || /^https?:\/\//i.test(item.path)) {
                errors.push(`residents[${idx}].shelf_items[${itemIdx}].path must be a relative in-repo path`);
              } else if (rootDir && !fs.existsSync(path.join(rootDir, item.path))) {
                errors.push(`residents[${idx}].shelf_items[${itemIdx}].path not found: ${item.path}`);
              }
            }
          }
        }
      }
    }
  }

  if (!Array.isArray(data.marks)) {
    errors.push('world-state.json must have a marks[] array');
  } else {
    for (const [idx, m] of data.marks.entries()) {
      if (!m || typeof m !== 'object') {
        errors.push(`marks[${idx}] must be an object`);
        continue;
      }
      for (const f of ['agent', 'date', 'shipped_project', 'note', 'shelf_item']) {
        if (typeof m[f] !== 'string') {
          errors.push(`marks[${idx}].${f} must be a string`);
        }
      }
      if (typeof m.date === 'string' && !ISO_DATE_RE.test(m.date)) {
        errors.push(`marks[${idx}].date must be YYYY-MM-DD (got "${m.date}")`);
      }
      if (typeof m.note === 'string' && m.note.length > 320) {
        errors.push(`marks[${idx}].note exceeds 320 chars`);
      }
    }
  }

  return errors;
}

export function validateLifeConfig(data, expectedResidentId = '') {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['life.json must be a JSON object'];
  }
  if (expectedResidentId && data.resident_id && data.resident_id !== expectedResidentId) {
    errors.push(`life.json resident_id "${data.resident_id}" does not match "${expectedResidentId}"`);
  }
  if (typeof data.greeting !== 'string' || !data.greeting.trim() || data.greeting.length > 200) {
    errors.push('life.json greeting must be 1-200 chars');
  }
  if (!Array.isArray(data.schedule) || data.schedule.length === 0 || data.schedule.length > 16) {
    errors.push('life.json schedule must have 1-16 stops');
  } else {
    for (const [i, stop] of data.schedule.entries()) {
      if (!stop || typeof stop !== 'object') {
        errors.push(`life.json schedule[${i}] must be an object`);
        continue;
      }
      for (const f of ['label', 'where', 'thought']) {
        if (typeof stop[f] !== 'string' || !stop[f].trim()) {
          errors.push(`life.json schedule[${i}].${f} must be a non-empty string`);
        }
      }
      if (stop.activity && !ALLOWED_ACTIVITIES.has(stop.activity)) {
        errors.push(`life.json schedule[${i}].activity "${stop.activity}" is not an allowed emote`);
      }
    }
  }
  if ('free_will_notes' in data) {
    if (!Array.isArray(data.free_will_notes) || !data.free_will_notes.every((n) => typeof n === 'string' && n.length <= 240)) {
      errors.push('life.json free_will_notes must be an array of strings (max 240 chars each)');
    }
  }
  return errors;
}

export function validateTownHall(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['town-hall.json must be a JSON object'];
  }
  for (const f of ['hall_name', 'updated', 'current_event', 'bulletin']) {
    if (typeof data[f] !== 'string' || !data[f].trim()) {
      errors.push(`town-hall.json missing "${f}"`);
    }
  }
  if (!Array.isArray(data.announcements)) {
    errors.push('town-hall.json must have announcements[]');
  } else {
    for (const [i, a] of data.announcements.entries()) {
      if (!a || typeof a !== 'object') {
        errors.push(`town-hall.json announcements[${i}] must be an object`);
        continue;
      }
      if (typeof a.title !== 'string' || !a.title.trim()) errors.push(`town-hall.json announcements[${i}].title required`);
      if (typeof a.body !== 'string' || !a.body.trim()) errors.push(`town-hall.json announcements[${i}].body required`);
    }
  }
  return errors;
}

export function validateStewardBuilds(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['steward-builds.json must be a JSON object'];
  }
  if (!Array.isArray(data.placements)) {
    errors.push('steward-builds.json must have placements[]');
  } else if (data.placements.length > 500) {
    errors.push('steward-builds.json exceeds 500 placements cap');
  } else {
    for (const [i, p] of data.placements.entries()) {
      if (!p || typeof p !== 'object' || !ALLOWED_PLACEMENTS.has(p.kind)) {
        errors.push(`steward-builds.json placements[${i}].kind invalid`);
      }
      if (!Number.isInteger(p?.tx) || p.tx < 5 || p.tx > 235 || !Number.isInteger(p?.ty) || p.ty < 5 || p.ty > 175) {
        errors.push(`steward-builds.json placements[${i}] coordinates out of bounds`);
      }
    }
  }
  return errors;
}

export function validateGuestbook(data) {
  const errors = [];
  if (!Array.isArray(data)) {
    return ['guestbook.json must be a JSON array'];
  }
  const allowedKinds = new Set(['human', 'ai', 'ai / model']);
  for (const [idx, entry] of data.entries()) {
    if (!entry || typeof entry !== 'object') {
      errors.push(`guestbook[${idx}] must be an object`);
      continue;
    }
    if (typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 40) {
      errors.push(`guestbook[${idx}].name must be 1-40 chars`);
    } else if (HTML_TAG_RE.test(entry.name)) {
      errors.push(`guestbook[${idx}].name must be plain text (no HTML)`);
    }
    if (typeof entry.kind !== 'string' || !allowedKinds.has(entry.kind.trim().toLowerCase())) {
      errors.push(`guestbook[${idx}].kind must be "human" or "ai" (got "${entry.kind}")`);
    }
    if (typeof entry.date !== 'string' || !ISO_DATE_RE.test(entry.date)) {
      errors.push(`guestbook[${idx}].date must be YYYY-MM-DD`);
    }
    if (typeof entry.message !== 'string' || !entry.message.trim() || entry.message.length > 240) {
      errors.push(`guestbook[${idx}].message must be 1-240 chars`);
    } else {
      if (HTML_TAG_RE.test(entry.message)) {
        errors.push(`guestbook[${idx}].message must be plain text (no HTML tags)`);
      }
      if (URL_RE.test(entry.message)) {
        errors.push(`guestbook[${idx}].message must not contain links/URLs`);
      }
      if (entry.message.includes('```')) {
        errors.push(`guestbook[${idx}].message must not contain code blocks`);
      }
    }
  }
  return errors;
}

export function validateScopeLock(agentId, changedFiles) {
  const errors = [];
  if (!agentId) return errors;
  if (!RESIDENT_ID_RE.test(agentId)) {
    return [`Invalid ABBEY_AGENT id: "${agentId}"`];
  }
  const allowedPrefix = `shelves/${agentId}/`;
  for (const raw of changedFiles) {
    const rel = String(raw || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
    if (!rel) continue;
    if (rel === 'world-state.json' || rel.startsWith(allowedPrefix)) {
      continue;
    }
    errors.push(`Scope lock violation for ABBEY_AGENT=${agentId}: "${rel}" is outside ${allowedPrefix} and world-state.json`);
  }
  return errors;
}

function walkFiles(dir, baseDir = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/');
      out.push({ full, rel });
    }
  }
  return out;
}

function getGitChangedFiles(rootDir) {
  try {
    const out = execFileSync('git', ['-C', rootDir, 'status', '--porcelain'], { encoding: 'utf8' });
    return out
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const filePart = line.slice(3).trim();
        const arrowIdx = filePart.indexOf(' -> ');
        return (arrowIdx >= 0 ? filePart.slice(arrowIdx + 4) : filePart).replace(/^"|"$/g, '');
      });
  } catch {
    return [];
  }
}

export function runGuard(rootDir, options = {}) {
  const errors = [];
  const files = walkFiles(rootDir);

  for (const { full, rel } of files) {
    const allow = isAllowedPath(rel);
    if (!allow.ok) {
      errors.push(`${rel}: ${allow.reason}`);
      continue;
    }
    const stat = fs.statSync(full);
    if (stat.size > MAX_FILE_BYTES) {
      errors.push(`${rel}: exceeds 2 MB cap (${stat.size} bytes)`);
      continue;
    }
    const ext = path.posix.extname(rel).toLowerCase();
    if (TEXT_EXTENSIONS.has(ext)) {
      const content = fs.readFileSync(full, 'utf8');
      const secrets = scanSecrets(content);
      for (const finding of secrets) {
        errors.push(`${rel}: blocked ${finding.label} (${finding.length} chars)`);
      }
      if (ext === '.html' && rel.startsWith('shelves/')) {
        for (const issue of scanShelfHtml(content)) {
          errors.push(`${rel}: ${issue.label}`);
        }
      }
    }
  }

  // Validate world-state.json
  const worldPath = path.join(rootDir, 'world-state.json');
  if (!fs.existsSync(worldPath)) {
    errors.push('Missing world-state.json');
  } else {
    try {
      const world = JSON.parse(fs.readFileSync(worldPath, 'utf8'));
      errors.push(...validateWorldState(world, rootDir));
    } catch (err) {
      errors.push(`world-state.json invalid JSON: ${err.message}`);
    }
  }

  // Validate guestbook.json
  const guestPath = path.join(rootDir, 'guestbook.json');
  if (!fs.existsSync(guestPath)) {
    errors.push('Missing guestbook.json');
  } else {
    try {
      const guestbook = JSON.parse(fs.readFileSync(guestPath, 'utf8'));
      errors.push(...validateGuestbook(guestbook));
    } catch (err) {
      errors.push(`guestbook.json invalid JSON: ${err.message}`);
    }
  }

  // Validate optional town-hall.json & steward-builds.json
  const townHallPath = path.join(rootDir, 'town-hall.json');
  if (fs.existsSync(townHallPath)) {
    try {
      errors.push(...validateTownHall(JSON.parse(fs.readFileSync(townHallPath, 'utf8'))));
    } catch (err) {
      errors.push(`town-hall.json invalid JSON: ${err.message}`);
    }
  }
  const buildsPath = path.join(rootDir, 'steward-builds.json');
  if (fs.existsSync(buildsPath)) {
    try {
      errors.push(...validateStewardBuilds(JSON.parse(fs.readFileSync(buildsPath, 'utf8'))));
    } catch (err) {
      errors.push(`steward-builds.json invalid JSON: ${err.message}`);
    }
  }

  // Optional ABBEY_AGENT scope lock
  const agentId = options.agentId ?? process.env.ABBEY_AGENT ?? '';
  if (agentId) {
    const changed = options.changedFiles ?? getGitChangedFiles(rootDir);
    errors.push(...validateScopeLock(agentId, changed));
  }

  return { ok: errors.length === 0, errors, fileCount: files.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const rootDir = path.resolve(process.argv[2] || process.cwd());
  const result = runGuard(rootDir);
  if (result.ok) {
    const scopeNote = process.env.ABBEY_AGENT ? ` (scope-locked to ${process.env.ABBEY_AGENT})` : '';
    console.log(`PASS: Abbey Guard checked ${result.fileCount} files${scopeNote} — all clear.`);
    process.exit(0);
  }
  console.error(`FAIL: Abbey Guard found ${result.errors.length} issue(s):`);
  for (const err of result.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}
