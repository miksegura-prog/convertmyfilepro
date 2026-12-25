import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const exists = p => existsSync(new URL('../' + p, import.meta.url));
const app = read('src/App.tsx'), sitemap = read('public/sitemap.xml');
const paths = ['excel-tools','text-tools','html-studio','audio-to-text','ocr','owner','invite','faq','tutorials','pdf-studio/edit','excel-lowercase','excel-uppercase','excel-clean-text','excel-find-replace','excel-batch-edit','whatsapp-audio-to-text','whatsapp-audio-to-word','mp3-to-text','audio-to-word','audio-to-srt'];
for(const route of paths) {
 assert(app.includes('path="'+route+'"'), 'Missing route: '+route);
 if(!['owner','invite','pdf-studio/edit'].includes(route)) assert(sitemap.includes('/'+route), 'Missing sitemap route: '+route);
}
for(const file of ['ExcelTools','TextTools','HtmlStudio','AudioToText','OcrTool','PdfStudioEdit']) assert(exists('src/pages/tools/'+file+'.tsx'));
for(const f of ['src/owner/owner-api.ts','src/owner/brevo-email.ts','src/tools/ocrPdf.ts','src/tools/ocrExport.ts','src/tools/audioToText/audioWorker.ts','src/lib/pdf-studio/pdfEditEngine.ts','src/lib/feedback.ts']) assert(exists(f), f);
assert(exists('src/tools/flacConverter.ts'));
assert(read('src/pages/tools/WavToFlac.tsx').includes('convertWavToFlac('));
assert(read('src/pages/tools/WavToFlac.tsx').includes('outputFormat="flac"'));
assert(read('src/pages/SeoToolPage.tsx').includes("case 'wav-to-flac':"));
assert(read('src/tools/flacConverter.ts').includes("'-c:a', 'flac'"));
const posts = readdirSync(new URL('../src/blog/posts/',import.meta.url)).filter(f=>f.endsWith('-guide.ts'));
assert(posts.length>=30,'Blog catalog regression');
const index=read('src/blog/posts/index.ts'), slugs=new Set();
for(const post of posts) {
 const data=read('src/blog/posts/'+post);
 const slug=data.match(/"?slug"?:\s*["']([^"']+)/)?.[1];
 const image=data.match(/"?image"?:\s*["']([^"']+)/)?.[1];
 assert(slug && !slugs.has(slug),'Invalid or duplicate slug: '+post);
 slugs.add(slug);
 assert(index.includes(post.replace('.ts','')),'Unregistered post: '+post);
 assert(image && exists('public'+image),'Missing article illustration: '+post);
 assert(sitemap.includes('/blog/'+slug),'Missing article in sitemap: '+slug);
}
assert(read('src/worker.ts').includes('handleOwnerOrBetaApi') && read('src/worker.ts').includes('handleFeedback'));
assert(read('wrangler.toml').includes('binding = "DB"'));
assert(read('src/hooks/useProStatus.ts').includes('/api/pro-beta/status'));
assert(read('src/components/ui-custom/Layout.tsx').includes('hasProAccess'));
assert(read('src/components/ui-custom/ToolLayout.tsx').includes('hasProAccess'));
assert(read('package.json').includes('@huggingface/transformers'));
assert(!/\/owner(?:<|\?)/.test(sitemap) && !/\/invite(?:<|\?)/.test(sitemap));
console.log('Recovery audit OK: '+paths.length+' routes, '+slugs.size+' blog articles, Owner/PRO, PDF, feedback and audio modules present.');
