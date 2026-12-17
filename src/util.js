'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

/** Reads a small text file, refusing anything larger than `max` bytes. */
async function readSmall(file, max = 2 * 1024 * 1024) {
  const stat = await fs.stat(file);
  if (!stat.isFile() || stat.size > max) throw new Error(`File is too large to read: ${file}`);
  return fs.readFile(file, 'utf8');
}

/** Reads `"key"  "value"` from Valve's text KeyValues (VDF / ACF) files. */
function vdfValue(text, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.match(new RegExp(`"${escaped}"\\s*"([^"\\r\\n]*)"`, 'i'))?.[1] ?? null;
}

/** A short, stable id for a game: `<store>-<20 hex chars>`. */
function stableId(store, key) {
  return `${store}-${crypto.createHash('sha256').update(String(key)).digest('hex').slice(0, 20)}`;
}

/** Runs a program and resolves with its text output (never throws; empty string on failure). */
function run(file, args, { timeout = 10000, maxBuffer = 4 * 1024 * 1024 } = {}) {
  return new Promise(resolve => execFile(file, args, { windowsHide: true, timeout, maxBuffer, encoding: 'utf8' },
    (error, stdout) => resolve(error ? '' : String(stdout))));
}

/** Reads one value from the Windows registry with reg.exe (Windows only). */
async function registryValue(key, name) {
  if (process.platform !== 'win32') return null;
  const reg = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
  const out = await run(reg, ['query', key, '/v', name], { timeout: 5000 });
  return out.match(new RegExp(`${name}\\s+REG_\\w+\\s+([^\\r\\n]+)`, 'i'))?.[1]?.trim() ?? null;
}

/** Cleans a display string: no control characters, trimmed, length-limited. */
function clean(value, max = 150) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Reads one attribute of the first matching XML tag (enough for MicrosoftGame.config). */
function xmlAttribute(xml, tag, attribute) {
  const element = xml.match(new RegExp(`<${tag}\\b([^>]*)>`, 'i'));
  const value = element?.[1].match(new RegExp(`\\b${attribute}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1];
  return value ? value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&apos;', "'") : null;
}

module.exports = { readSmall, vdfValue, stableId, run, registryValue, clean, xmlAttribute };
