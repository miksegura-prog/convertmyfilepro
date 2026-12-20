import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const blogDir = join(root, 'src/blog/posts');
const files = readdirSync(blogDir).filter(f => f.endsWith('-guide.ts'));
const app = readFileSync(join(root, 'src/App.tsx'), 'utf8');
const routes = new Set([...app.matchAll(/\bpath="([^"]+)"/g)].map(m => '/' + m[1]));
const errors = [];
let sumEs = 0, sumEn = 0;
const words = s => s.trim().split(/\s+/).filter(Boolean).length;
const parseEntries = (source, field) => [...source.matchAll(new RegExp('^\\s+' + field + ': ("(?:\\\\.|[^"\\\\])*")', 'gm'))]
  .map(m => JSON.parse(m[1]));

for (const name of files) {
  const path = join(blogDir, name);
  const source = readFileSync(path, 'utf8');
  const contents = parseEntries(source, 'content');
  const titles = parseEntries(source, 'title');
  const descriptions = parseEntries(source, 'description');
  const readingTimes = parseEntries(source, 'readTime');

  if (contents.length !== 2 || titles.length !== 2 || descriptions.length !== 2 || readingTimes.length !== 2) {
    errors.push(name + ': expected complete ES and EN article fields');
    continue;
  }

  if (!source.includes('updatedDate: "2026-12-20"')) {
    errors.push(name + ': missing documented revision date');
  }
  for (let i = 0; i < 2; i++) {
    const lang = i === 0 ? 'ES' : 'EN';
    const article = contents[i];
    const count = words(article);
    if (i === 0) sumEs += count;
    else sumEn += count;
    if (count < 450) errors.push(name + ' ' + lang + ': too short for the intended guide (' + count + ' words)');
    if (descriptions[i].length < 70 || descriptions[i].length > 180) {
      errors.push(name + ' ' + lang + ': meta description needs editing (' + descriptions[i].length + ' characters)');
    }
    const expectedMinutes = Math.max(2, Math.ceil(count / 180));
    if (readingTimes[i] !== expectedMinutes + ' min') errors.push(name + ' ' + lang + ': incorrect reading time');
    if (!/^##\s/m.test(article)) errors.push(name + ' ' + lang + ': no guide sections');
    if (article.includes('**No.** Todo el procesamiento') || article.includes('**No.** All processing')) {
      errors.push(name + ' ' + lang + ': inverted safety answer still present');
    }
    for (const match of article.matchAll(/\]\((\/[^)#\s]+)\)/g)) {
      if (!routes.has(match[1])) errors.push(name + ' ' + lang + ': broken local link ' + match[1]);
    }
  }
}

const sitemap = readFileSync(join(root, 'public/sitemap.xml'), 'utf8');
for (const filename of files) {
  const slug = filename.replace(/-guide\.ts$/, '');
  if (!sitemap.includes('/blog/' + slug + '</loc>')) {
    errors.push(filename + ': published blog URL is missing from sitemap.xml');
  }
}
if (files.length !== 10) errors.push('Expected 10 guides; found ' + files.length);
const renderer = readFileSync(join(root, 'src/blog/BlogPost.tsx'), 'utf8');
if (!renderer.includes('splitBlogMarkdown(content.content)')) errors.push('Missing responsive Markdown table rendering');
if (!renderer.includes('blogSchema')) errors.push('Missing BlogPosting structured data');
if (!renderer.includes('validVideoId')) errors.push('Missing opt-in future YouTube link integration');

if (errors.length) {
  errors.forEach(err => console.error('ERROR:', err));
  process.exitCode = 1;
} else {
  console.log('Blog content check OK: 10 bilingual guides, ' + sumEs + ' ES words, ' + sumEn + ' EN words. No invalid tool links, reading times aligned.');
}
