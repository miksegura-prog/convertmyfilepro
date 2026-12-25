import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const readJson = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
const es = readJson('src/i18n/locales/es.json');
const en = readJson('src/i18n/locales/en.json');

function flatten(value, path = '', result = new Map()) {
  if (typeof value === 'string') {
    result.set(path, value);
  } else if (Array.isArray(value)) {
    value.forEach((child, index) => flatten(child, `${path}[${index}]`, result));
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, path ? `${path}.${key}` : key, result);
    }
  }
  return result;
}

const esStrings = flatten(es);
const enStrings = flatten(en);
const errors = [];
for (const key of esStrings.keys()) if (!enStrings.has(key)) errors.push(`Missing EN key: ${key}`);
for (const key of enStrings.keys()) if (!esStrings.has(key)) errors.push(`Missing ES key: ${key}`);

function placeholders(str) {
  return [...str.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)]
    .map((match) => match[1]).sort().join(',');
}

for (const [key, esText] of esStrings) {
  const enText = enStrings.get(key);
  if (typeof enText !== 'string') continue;
  if (!esText.trim() || !enText.trim()) errors.push(`Empty translation: ${key}`);
  if (placeholders(esText) !== placeholders(enText)) {
    errors.push(`Interpolation mismatch: ${key} (ES ${placeholders(esText)} / EN ${placeholders(enText)})`);
  }
}

function collectSourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return collectSourceFiles(path);
    return /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

// Static t('key') and i18n.t('key') calls are checked in both catalogs.
// Computed keys (t(`tools.${id}.title`)) are checked through catalog parity
// and targeted browser QA; no source regex can prove every dynamic value.
function hasCatalogKey(catalog, dottedKey) {
  return dottedKey.split('.').reduce((value, part) => (
    value && typeof value === 'object' ? value[part] : undefined
  ), catalog) !== undefined;
}

let staticReferences = 0;
const staticKeyPattern = /\b(?:t|i18n\.t)\(\s*(['"])([a-zA-Z0-9_.-]+)\1/g;
for (const file of collectSourceFiles(join(root, 'src'))) {
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(staticKeyPattern)) {
    staticReferences++;
    const key = match[2];
    if (key.endsWith('.') && /^\s*\+/.test(text.slice(match.index + match[0].length))) continue;
    if (!hasCatalogKey(es, key) || !hasCatalogKey(en, key)) {
      errors.push(`Unknown translation key ${key} in ${relative(root, file)}`);
    }
  }
}

const uniqueErrors = [...new Set(errors)];
if (uniqueErrors.length) {
  console.error(`i18n audit failed: ${uniqueErrors.length} error(s)\n${uniqueErrors.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`i18n OK: ${esStrings.size} matching ES/EN strings, ${staticReferences} static references validated.`);
}
