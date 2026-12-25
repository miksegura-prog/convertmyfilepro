import React, { useEffect } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, FileText } from 'lucide-react';
import { getSeoTool, getRelatedTools } from '@/data/seoTools';
import { SEO } from '@/components/ui-custom/SEO';
import { FAQ } from '@/components/ui-custom/FAQ';
import { ToolLayout } from '@/components/ui-custom/ToolLayout';
import { convertImage } from '@/tools/imageConverter';
import { convertAudioToMp3, convertAudioToWav } from '@/tools/audioConverter';
import { convertWavToFlac } from '@/tools/flacConverter';
import { mergePdfs, splitPdf, compressPdf, jpgToPdf } from '@/tools/pdfTools';
import { docxToPdf, xlsxToPdf, txtToPdf } from '@/tools/documentConverter';
import { compressVideoForWhatsApp } from '@/tools/videoCompressor';
import { compressImage, resizeImage, convertHeicToJpg } from '@/tools/imageConverter';
import { srtToVtt, vttToSrt, txtToSrt } from '@/tools/subtitleConverter';
import type { FileWithPreview } from '@/types';
import { Card } from '@/components/ui/card';
interface SeoToolPageProps {
  slugOverride?: string;
}

const excelPages: string[][] = [["excel-lowercase", "Convertir texto Excel a minúsculas", "Convert Excel text to lowercase", "Convierte el texto de un rango a minúsculas o cambia solo la primera letra.", "Convert text in a range to lowercase or change only the first letter."], ["excel-uppercase", "Convertir texto Excel a mayúsculas", "Convert Excel text to uppercase", "Aplica mayúsculas a celdas, rangos o columnas sin fórmulas.", "Apply uppercase to cells, ranges or columns without formulas."], ["excel-clean-text", "Limpiar texto en Excel", "Clean text in Excel", "Elimina espacios sobrantes, tildes o saltos de línea en celdas de texto.", "Remove extra spaces, accents or line breaks in text cells."], ["excel-find-replace", "Buscar y reemplazar texto en Excel", "Find and replace text in Excel", "Sustituye texto en rangos seleccionados; las expresiones regulares requieren PRO.", "Replace text in selected ranges; regular expressions require PRO."], ["excel-batch-edit", "Editar archivos Excel por lotes", "Batch edit Excel files", "Aplica la misma configuración a varios archivos XLSX con PRO.", "Apply the same settings to multiple XLSX files with PRO."]];
const ExcelLanding: React.FC<{ page: string[] }> = ({page}) => {
 const {i18n}=useTranslation(); const [params,setParams]=useSearchParams();
 const requested=params.get('lang'); const lang=requested==='es'||requested==='en'?requested:(i18n.language.startsWith('es')?'es':'en');
 const es=lang==='es'; const path=`https://convertmyfilepro.com/${page[0]}`;
 useEffect(()=>{if(requested!=='es'&&requested!=='en'){const next=new URLSearchParams(params);next.set('lang',lang);setParams(next,{replace:true});}else if(!i18n.language.startsWith(lang)){void i18n.changeLanguage(lang);}},[requested,lang,params,setParams,i18n]);
 return <main className="mx-auto max-w-4xl space-y-6 py-8"><SEO title={page[es?1:2]} description={page[es?3:4]} canonical={`${path}?lang=${lang}`} lang={lang} alternateLanguages={['es','en','x-default'].map(l=>({lang:l,href:`${path}?lang=${l==='es'?'es':'en'}`}))}/><div className="flex gap-4"><Link to={`/${page[0]}?lang=es`}>Español</Link><Link to={`/${page[0]}?lang=en`}>English</Link></div><h1 className="text-3xl font-bold">{page[es?1:2]}</h1><p>{page[es?3:4]}</p><Card className="space-y-4 p-6"><h2 className="text-xl font-bold">{es?'Cómo funciona':'How it works'}</h2><ol className="list-decimal space-y-2 pl-5"><li>{es?'Carga un archivo XLSX.':'Load an XLSX file.'}</li><li>{es?'Selecciona la hoja, el rango y la operación.':'Choose the worksheet, range and operation.'}</li><li>{es?'Revisa los cambios y descarga una copia.':'Preview changes and download a copy.'}</li></ol><p>{es?'Procesamiento local. Se omiten fórmulas, números y texto enriquecido.':'Local processing. Formulas, numbers and rich text are skipped.'}</p><Link className="inline-block rounded-xl bg-emerald-700 px-5 py-3 text-white" to="/excel-tools">{es?'Abrir herramientas Excel':'Open Excel tools'}</Link><p><Link to="/pro">{es?'Consultar funciones PRO':'Explore PRO features'}</Link></p></Card><h2 className="text-xl font-bold">{es?'Herramientas relacionadas':'Related tools'}</h2>{excelPages.filter(p=>p[0]!==page[0]).map(p=><p key={p[0]}><Link to={`/${p[0]}?lang=${lang}`}>{p[es?1:2]}</Link></p>)}</main>;
};
const SeoToolPage: React.FC<SeoToolPageProps> = (props) => {
 const {slug}=useParams<{slug:string}>(); const page=excelPages.find(p=>p[0]===(props.slugOverride||slug));
 return page?<ExcelLanding page={page}/>:<ExistingSeoToolPage {...props}/>;
};
const ExistingSeoToolPage: React.FC<SeoToolPageProps> = ({slugOverride}) => {
  const { slug: routeSlug } = useParams<{ slug: string }>();
  const slug = slugOverride || routeSlug;
  const { t, i18n } = useTranslation();
  const isSpanish = i18n.language?.startsWith('es');
  const tool = slug ? getSeoTool(slug) : undefined;

  if (!tool) {
    return (
      <div className="text-center py-20">
        <h1 className="text-4xl font-bold mb-4">404</h1>
        <p>{t('ui.seoTool.notFound')}</p>
        <Link to="/">{t('ui.seoTool.goHome')}</Link>
      </div>
    );
  }

  const title = isSpanish ? tool.h1Es : tool.h1;
  const desc = isSpanish ? tool.seoDescriptionEs || t('ui.seoTool.metaDescription', { name: tool.h1Es }) : tool.seoDescription;
  const metaTitle = isSpanish ? tool.seoTitleEs || tool.h1Es : tool.seoTitle;
  const keywords = isSpanish ? tool.keywordsEs : tool.keywords;
  const faqs = isSpanish ? tool.faqItemsEs : tool.faqItems;
  const steps = isSpanish ? tool.howToStepsEs : tool.howToSteps;
  const related = slug ? getRelatedTools(slug) : [];

  const handleConvert = async (files: FileWithPreview[], o: { setProgress: (p: number) => void }) => {
    const n = files.length;
    switch (tool.converterType) {
      case 'image-convert': {
        const format = tool.converterOptions?.format;
        const fmt = format === 'jpeg' || format === 'png' || format === 'webp' || format === 'avif'
          ? format
          : 'png';
        const q = tool.converterOptions?.quality as number;
        for (let i = 0; i < n; i++) {
          o.setProgress((i / n) * 50);
          files[i].result = await convertImage(files[i].file, { format: fmt, quality: q });
          files[i].resultUrl = URL.createObjectURL(files[i].result!);
          o.setProgress(((i + 1) / n) * 100);
        }
        break;
      }
      case 'image-compress': {
        for (let i = 0; i < n; i++) {
          o.setProgress((i / n) * 50);
          files[i].result = await compressImage(files[i].file, 0.8);
          files[i].resultUrl = URL.createObjectURL(files[i].result!);
          o.setProgress(((i + 1) / n) * 100);
        }
        break;
      }
      case 'image-resize': {
        files[0].result = await resizeImage(files[0].file, 0, 0, true);
        files[0].resultUrl = URL.createObjectURL(files[0].result!);
        o.setProgress(100);
        break;
      }
      case 'heic-to-jpg': {
        for (let i = 0; i < n; i++) {
          o.setProgress((i / n) * 50);
          files[i].result = await convertHeicToJpg(files[i].file);
          files[i].resultUrl = URL.createObjectURL(files[i].result!);
          o.setProgress(((i + 1) / n) * 100);
        }
        break;
      }
      case 'audio-to-mp3': {
        for (let i = 0; i < n; i++) {
          const sp = Math.round((i / n) * 100);
          const ep = Math.round(((i + 1) / n) * 100);
          files[i].result = await convertAudioToMp3(files[i].file, {
            bitrate: 128, onProgress: (p) => o.setProgress(sp + Math.round((p / 100) * (ep - sp)))
          });
          files[i].resultUrl = URL.createObjectURL(files[i].result!);
        }
        o.setProgress(100);
        break;
      }
      case 'audio-to-wav': {
        for (let i = 0; i < n; i++) {
          const sp = Math.round((i / n) * 100);
          const ep = Math.round(((i + 1) / n) * 100);
          files[i].result = await convertAudioToWav(files[i].file, {
            onProgress: (p) => o.setProgress(sp + Math.round((p / 100) * (ep - sp))),
          });
          files[i].resultUrl = URL.createObjectURL(files[i].result!);
        }
        o.setProgress(100);
        break;
      }
      case 'wav-to-flac': {
        for (let i = 0; i < n; i++) {
          const sp = Math.round((i / n) * 100);
          const ep = Math.round(((i + 1) / n) * 100);
          files[i].result = await convertWavToFlac(files[i].file, {
            onProgress: (p) => o.setProgress(sp + Math.round((p / 100) * (ep - sp))),
          });
          files[i].resultUrl = URL.createObjectURL(files[i].result!);
        }
        o.setProgress(100);
        break;
      }
      case 'video-compress': {
        files[0].result = await compressVideoForWhatsApp(files[0].file, {
          targetSizeMB: 15, onProgress: (p) => o.setProgress(p)
        });
        files[0].resultUrl = URL.createObjectURL(files[0].result!);
        o.setProgress(100);
        break;
      }
      case 'pdf-merge': {
        o.setProgress(30);
        const blob = await mergePdfs(files.map(f => f.file));
        o.setProgress(100);
        files[0].result = blob; files[0].resultUrl = URL.createObjectURL(blob);
        break;
      }
      case 'pdf-split': {
        o.setProgress(30);
        const blobs = await splitPdf(files[0].file, '1-2');
        o.setProgress(100);
        files[0].result = blobs[0]; files[0].resultUrl = URL.createObjectURL(blobs[0]);
        break;
      }
      case 'pdf-compress': {
        for (let i = 0; i < n; i++) {
          o.setProgress((i / n) * 50);
          files[i].result = await compressPdf(files[i].file);
          files[i].resultUrl = URL.createObjectURL(files[i].result!);
          o.setProgress(((i + 1) / n) * 100);
        }
        break;
      }
      case 'images-to-pdf': {
        o.setProgress(30);
        const blob = await jpgToPdf(files.map(f => f.file));
        o.setProgress(100);
        files[0].result = blob; files[0].resultUrl = URL.createObjectURL(blob);
        break;
      }
      case 'doc-to-pdf': {
        const dt = (tool.converterOptions?.docType as string) || 'txt';
        for (let i = 0; i < n; i++) {
          o.setProgress((i / n) * 50);
          let blob: Blob;
          if (dt === 'docx') blob = await docxToPdf(files[i].file);
          else if (dt === 'xlsx') blob = await xlsxToPdf(files[i].file);
          else blob = await txtToPdf(files[i].file);
          files[i].result = blob; files[i].resultUrl = URL.createObjectURL(blob);
          o.setProgress(((i + 1) / n) * 100);
        }
        break;
      }
      case 'subtitle-convert': {
        const direction = (tool.converterOptions?.direction as string) || 'srt-to-vtt';
        for (let i = 0; i < n; i++) {
          o.setProgress((i / n) * 50);
          const content = await files[i].file.text();
          let result: string;
          if (direction === 'vtt-to-srt') result = vttToSrt(content);
          else if (direction === 'txt-to-srt') result = txtToSrt(content);
          else result = srtToVtt(content);
          const mime = direction === 'srt-to-vtt' ? 'text/vtt' : 'text/plain';
          files[i].result = new Blob([result], { type: mime });
          files[i].resultUrl = URL.createObjectURL(files[i].result!);
          o.setProgress(((i + 1) / n) * 100);
        }
        break;
      }
      default: o.setProgress(100);
    }
  };

  // SEO landing pages share the existing local transcription engine.
  if (tool.converterType === 'audio-to-text') {
    return (
      <div className="max-w-4xl mx-auto">
        <SEO
          title={metaTitle}
          description={desc}
          keywords={keywords}
          canonical={`https://convertmyfilepro.com/${slug}`}
        />
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-3">{title}</h1>
          <p className="mx-auto max-w-3xl text-lg text-muted">
            {isSpanish ? tool.landingTextEs || tool.descriptionEs || desc
              : tool.landingText || tool.description}
          </p>
        </div>
        <section className="my-8">
          <h2 className="mb-5 text-center text-2xl font-bold">
            {isSpanish ? 'Cómo hacerlo en 3 pasos' : 'How to do it in 3 steps'}
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {steps.map((step, index) => (
              <Card key={step} className="p-5">
                <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-primary)] font-bold text-white">
                  {index + 1}
                </span>
                <p className="text-sm">{step}</p>
              </Card>
            ))}
          </div>
        </section>
        <Card className="space-y-4 p-6 text-center">
          <p>{isSpanish
            ? 'El audio se procesa en tu dispositivo; el archivo no se sube a nuestros servidores. La primera vez, el navegador puede descargar el modelo Whisper y guardarlo en caché.'
            : 'Your audio is processed on your device; the file is not uploaded to our servers. The browser may download and cache the Whisper model on first use.'}</p>
          <Link to="/audio-to-text" className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-6 py-3 text-white">
            <FileText className="h-5 w-5" />
            {isSpanish ? 'Abrir el transcriptor de audio' : 'Open the audio transcriber'}
          </Link>
          {tool.proText && (
            <p className="text-sm text-[var(--color-muted)]">
              {isSpanish ? tool.proTextEs : tool.proText}
            </p>
          )}
        </Card>
        <FAQ items={faqs} />
        {related.length > 0 && renderRelated(related, isSpanish, t('ui.seoTool.related'), t('ui.seoTool.use'))}
      </div>
    );
  }

  if (tool.converterType === 'ocr') {
    return (
      <div className="max-w-4xl mx-auto">
        <SEO title={metaTitle} description={desc} keywords={keywords} />

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-3">{title}</h1>
          <p>{desc}</p>
        </div>
        <Card className="p-8 text-center">
          <p className="mb-4">{t('ui.seoTool.ocrNotice')}</p>
          <Link to="/ocr" className="inline-flex items-center gap-2 bg-accent text-white px-6 py-3 rounded-xl">
            <FileText className="w-5 h-5" />{t('ui.seoTool.useOcr')}
          </Link>
        </Card>
        <FAQ items={faqs} />
        {related.length > 0 && renderRelated(related, isSpanish, t('ui.seoTool.related'), t('ui.seoTool.use'))}
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <SEO title={metaTitle} description={desc} keywords={keywords}
        canonical={`https://convertmyfilepro.com/convert/${slug}`} />

      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold mb-3">{title}</h1>
        <p className="text-muted text-lg max-w-2xl mx-auto">
          {isSpanish ? t('ui.seoTool.metaDescription', { name: tool.h1Es }) : tool.description}
        </p>
      </div>
      <ToolLayout
        toolId={slug || ''} title={isSpanish ? tool.h1Es : tool.title}
        description={desc} seoTitle={metaTitle} seoDescription={desc}
        accept={tool.accept} multiple={tool.multiple} maxFiles={tool.maxFiles}
        onConvert={handleConvert} outputFormat={tool.outputFormat} keywords={keywords} faqItems={faqs}
      />
      <section className="py-12">
        <h2 className="text-2xl font-bold text-center mb-8">
          {t('ui.seoTool.steps')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {steps.map((step, i) => (
            <div key={i} className="p-6 rounded-2xl bg-white dark:bg-card border shadow-sm">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-accent text-white font-bold flex items-center justify-center mb-4">{i + 1}</div>
              <p>{step}</p>
            </div>
          ))}
        </div>
      </section>
      {related.length > 0 && renderRelated(related, isSpanish, t('ui.seoTool.related'), t('ui.seoTool.use'))}
    </div>
  );
};

function renderRelated(tools: ReturnType<typeof getRelatedTools>, isSpanish: boolean, relatedTitle: string, useLabel: string) {
  return (
    <section className="py-8">
      <h2 className="text-2xl font-bold text-center mb-6">
        {relatedTitle}
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {tools.map((rt) => (
          <Link key={rt.slug} to={rt.pagePath || `/convert/${rt.slug}`}>
            <Card className="p-4 h-full hover:shadow-md border group cursor-pointer hover:-translate-y-0.5">
              <h3 className="text-sm font-semibold mb-1 group-hover:text-primary">
                {isSpanish ? rt.h1Es : rt.h1}
              </h3>
              <p className="text-xs text-muted line-clamp-2">
                {isSpanish ? rt.h1Es : rt.description}
              </p>
              <div className="flex items-center text-accent text-xs font-medium mt-2">
                <span>{useLabel}</span>
                <ArrowRight className="w-3 h-3 ml-1 group-hover:translate-x-1" />
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default SeoToolPage;