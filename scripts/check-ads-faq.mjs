import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (file) => readFileSync(join(root, file), 'utf8');
const errors = [];

const banned = [
  /monetag/i, /propellerads/i, /n6wxm\.com/i, /3nbf4\.com/i,
  /vignette\.min\.js/i, /service-worker\.min\.js/i,
  /push-notifications?(?:\.min)?\.js/i,
];

function filesUnder(dir, predicate) {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(path, predicate);
    return predicate(entry.name) ? [path] : [];
  });
}
const runtimeFiles = [
  join(root, 'index.html'),
  ...filesUnder('src', (name) => /\.(?:ts|tsx|js|jsx|html)$/.test(name)),
  ...filesUnder('public', (name) => /\.(?:js|html)$/.test(name)),
];
for (const path of runtimeFiles) {
  const contents = readFileSync(path, 'utf8');
  for (const pattern of banned) {
    if (pattern.test(contents)) {
      errors.push(`Retired ad provider reference ${pattern} in ${relative(root, path)}`);
    }
  }
  if (/navigator\.serviceWorker\.register\s*\(/.test(contents)) {
    errors.push(`Old service worker registration in ${relative(root, path)}`);
  }
}
const index = read('index.html');
const sw = read('public/sw.js');
const wrangler = read('wrangler.toml');
if (!index.includes('pagead2.googlesyndication.com')) {
  errors.push('Existing AdSense verification/script reference must be preserved.');
}
if (!index.includes('serviceWorker.getRegistrations')) {
  errors.push('Missing selective legacy service worker cleanup.');
}
if (/\bimportScripts\s*\(/.test(sw) || /addEventListener\s*\(\s*['"]push/.test(sw)) {
  errors.push('Retired /sw.js still imports scripts or receives push events.');
}
if (!sw.includes('self.registration.unregister()')) {
  errors.push('Retired /sw.js must self-unregister.');
}
if (!wrangler.includes('"/sw.js"') || !wrangler.includes('run_worker_first')) {
  errors.push('Worker must handle the SW cache policy in wrangler.toml.');
}
const es = JSON.parse(read('src/i18n/locales/es.json'));
const en = JSON.parse(read('src/i18n/locales/en.json'));
const pageSources = filesUnder('src/pages/tools', (name) => name.endsWith('.tsx'));
const ids = new Set(['ocr', 'pdf-studio', 'pdf-studio-edit']);
for (const path of pageSources) {
  for (const match of readFileSync(path, 'utf8').matchAll(/\btoolId=["']([^"']+)["']/g)) {
    ids.add(match[1]);
  }
}
for (const match of read('src/data/seoTools.ts').matchAll(/\bslug:\s*'([^']+)'/g)) {
  ids.add(match[1]);
}
let qCount = 0;
for (const id of ids) {
  for (const [lang, cat] of [['es', es], ['en', en]]) {
    const entries = cat.toolFaq?.[id];
    if (!Array.isArray(entries) || entries.length === 0) {
      errors.push(`Missing tool-specific FAQ for ${id} in ${lang}`);
      continue;
    }
    for (const item of entries) {
      if (!item || typeof item.question !== 'string' || typeof item.answer !== 'string' ||
          !item.question.trim() || !item.answer.trim()) {
        errors.push(`Invalid FAQ item for ${id} in ${lang}`);
      }
      qCount++;
    }
  }
}
const expectedWav = {
  es: ['¿Se verá afectada la calidad del audio?', 'El formato MP3 utiliza compresión con pérdida para reducir el tamaño del archivo.'],
  en: ['Will the audio quality be affected?', 'MP3 uses lossy compression to reduce file size.'],
};
for (const [lang, cat] of [['es', es], ['en', en]]) {
  const wav = cat.toolFaq?.['wav-to-mp3']?.[0];
  const [question, answerStart] = expectedWav[lang];
  if (wav?.question !== question || !wav?.answer?.startsWith(answerStart)) {
    errors.push(`Missing approved WAV to MP3 FAQ in ${lang}`);
  }
}
const faq = read('src/components/ui-custom/FAQ.tsx');
if (!faq.includes('toolFaq.') || !faq.includes('FAQSchema')) {
  errors.push('Tool FAQ component must display matching catalog entries and FAQPage data.');
}
const plan = read('src/config/plans.ts');
const layout = read('src/components/ui-custom/ToolLayout.tsx');
if (!/FREE_BATCH_FILES\s*=\s*3\b/.test(plan) ||
    !/FREE_VIDEO_MB\s*=\s*50\b/.test(plan) ||
    !layout.includes('files.length > FREE_BATCH_FILES')) {
  errors.push('Documented Free limits must match enforced tool behavior.');
}
const unique = [...new Set(errors)];
if (unique.length) {
  console.error(`Ads/FAQ audit failed (${unique.length}):\n${unique.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`Ads/FAQ audit OK: ${runtimeFiles.length} runtime files clean, ${ids.size} tool IDs covered in ES/EN, ${qCount} localized FAQ entries.`);
}
