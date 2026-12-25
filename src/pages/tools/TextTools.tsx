import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEO } from '@/components/ui-custom/SEO';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Copy, ClipboardPaste, Download, Undo2, Trash2 } from 'lucide-react';
import { transformText, textStats, type TextOperation } from '@/lib/textTools';

const operations: [TextOperation, string, string][] = [
 ['upper','MAYÚSCULAS','UPPERCASE'], ['lower','minúsculas','lowercase'],
 ['firstUpper','Primera letra mayúscula','First letter uppercase'], ['firstLower','Primera letra minúscula','First letter lowercase'],
 ['title','Iniciales en mayúscula','Capitalize words'], ['invert','Invertir mayúsculas','Invert case'],
 ['spaces','Limpiar espacios','Clean spaces'], ['breaks','Eliminar saltos de línea','Remove line breaks'],
 ['empty','Eliminar líneas vacías','Remove empty lines'], ['accents','Eliminar acentos','Remove accents'],
 ['sortAsc','Ordenar A–Z','Sort A–Z'], ['sortDesc','Ordenar Z–A','Sort Z–A'], ['unique','Eliminar duplicados','Remove duplicate lines'],
];
export default function TextTools() {
 const { i18n, t } = useTranslation();
 const es = i18n.language.startsWith('es');
 const tr = (a:string,b:string) => es?a:b;
 const [text,setText] = useState('');
 const [history,setHistory] = useState<string[]>([]);
 const [find,setFind] = useState('');
 const [replacement,setReplacement] = useState('');
 const [message,setMessage] = useState('');
 const stats = textStats(text);
 function change(next:string) { if(next!==text){setHistory(h=>[...h.slice(-19),text]);setText(next);} setMessage(''); }
 function apply(op:TextOperation) { change(transformText(text,op,es?'es':'en',find,replacement)); }
 async function copy(){try{await navigator.clipboard.writeText(text);setMessage(tr('Texto copiado','Text copied'));}catch{setMessage(tr('Selecciona el texto y pulsa Ctrl+C.','Select the text and press Ctrl+C.'));}}
 async function paste(){try{change(await navigator.clipboard.readText());}catch{setMessage(tr('Pega directamente en el editor con Ctrl+V.','Paste directly into the editor with Ctrl+V.'));}}
 function download(){const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='text-tools.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const inputClass='w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3 text-[var(--color-text)]';
 return <>
 <SEO title={t('tools.textTools.title')} description={t('tools.textTools.description')} lang={es?'es':'en'} canonical="https://www.convertmyfilepro.com/text-tools" />
 <main className="mx-auto max-w-5xl space-y-6 py-6">
 <header><span className="text-sm font-semibold text-[var(--color-primary)]">FREE · {tr('Sin registro','No registration')}</span><h1 className="mt-2 text-3xl font-bold">{t('tools.textTools.title')}</h1><p className="mt-2 text-[var(--color-muted)]">{t('tools.textTools.description')}</p></header>
 <Card className="space-y-4 p-4 md:p-6">
 <div className="flex flex-wrap gap-2">
 <Button variant="outline" onClick={paste}><ClipboardPaste className="mr-2 h-4 w-4"/>{tr('Pegar','Paste')}</Button>
 <Button onClick={copy} disabled={!text}><Copy className="mr-2 h-4 w-4"/>{tr('Copiar texto','Copy text')}</Button>
 <Button variant="outline" disabled={!history.length} onClick={()=>{setText(history[history.length-1]);setHistory(h=>h.slice(0,-1));setMessage('');}}><Undo2 className="mr-2 h-4 w-4"/>{tr('Deshacer operación','Undo operation')}</Button>
 <Button variant="outline" disabled={!text} onClick={()=>change('')}><Trash2 className="mr-2 h-4 w-4"/>{tr('Limpiar','Clear')}</Button>
 <Button variant="outline" disabled={!text} onClick={download}><Download className="mr-2 h-4 w-4"/>TXT</Button>
 </div>
 <label htmlFor="text-tools-input" className="block font-medium">{tr('Texto editable','Editable text')}</label>
 <textarea id="text-tools-input" className={`${inputClass} min-h-64 resize-y`} value={text} onChange={e=>{setText(e.target.value);setMessage('');}} placeholder={tr('Pega o escribe tu texto aquí…','Paste or type your text here…')} spellCheck={false}/>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-live="polite">{[[tr('Palabras','Words'),stats.words],[tr('Caracteres','Characters'),stats.characters],[tr('Sin espacios','Without whitespace'),stats.noSpaces],[tr('Líneas','Lines'),stats.lines]].map(([label,n])=><div key={label} className="rounded-lg border border-[var(--color-border)] p-3"><div className="text-xl font-semibold">{n}</div><div className="text-sm text-[var(--color-muted)]">{label}</div></div>)}</div>
 <p role="status" className="min-h-5 text-sm">{message}</p>
 </Card>
 <Card className="space-y-4 p-4 md:p-6"><h2 className="text-xl font-semibold">{tr('Transformar texto','Transform text')}</h2><p className="text-sm text-[var(--color-muted)]">{tr('Cada operación modifica el texto directamente. Puedes deshacer hasta 20 operaciones.','Each operation updates the text directly. Undo up to 20 operations.')}</p>
 <div className="grid grid-cols-2 gap-2 md:grid-cols-3">{operations.map(([op,a,b])=><Button key={op} variant="outline" className="h-auto min-h-10 whitespace-normal" disabled={!text} onClick={()=>apply(op)}>{tr(a,b)}</Button>)}</div>
 <h2 className="pt-3 text-lg font-semibold">{tr('Buscar y reemplazar','Find and replace')}</h2><div className="grid gap-3 sm:grid-cols-2"><label>{tr('Buscar (distingue mayúsculas)','Find (case-sensitive)')}<input className={inputClass} value={find} onChange={e=>setFind(e.target.value)}/></label><label>{tr('Reemplazar por','Replace with')}<input className={inputClass} value={replacement} onChange={e=>setReplacement(e.target.value)}/></label></div><Button disabled={!find||!text} onClick={()=>apply('replace')}>{tr('Reemplazar todo','Replace all')}</Button>
 </Card>
 <p className="text-sm text-[var(--color-muted)]">{tr('El texto se procesa en tu navegador. No se envía a ningún servidor ni se guarda al cerrar la página.','Text is processed in your browser. It is not uploaded or saved when you close the page.')}</p>
 </main></>;
}
