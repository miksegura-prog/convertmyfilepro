import { useRef, useState, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { SEO } from '@/components/ui-custom/SEO';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

// Rebuild only supported markup; never attach imported DOM nodes to the live page.
function clean(source: string): string {
 const doc = new DOMParser().parseFromString(source, 'text/html');
 const out = document.createElement('div');
 const tags = new Set('p div span br h1 h2 h3 h4 h5 h6 strong b em i u s strike blockquote pre code ul ol li table thead tbody tfoot tr td th a img hr sub sup font'.split(' '));
 const drop = new Set('script style iframe object embed svg math template form input button link meta base video audio'.split(' '));
 function visit(node: Node, parent: HTMLElement) {
  if(node.nodeType===3){parent.append(document.createTextNode(node.textContent||''));return;}
  if(node.nodeType!==1)return;
  const el=node as HTMLElement; const tag=el.tagName.toLowerCase();
  if(drop.has(tag))return;
  if(!tags.has(tag)){Array.from(el.childNodes).forEach(n=>visit(n,parent));return;}
  const next=document.createElement(tag);
  for(const key of ['color','background-color','font-size','font-family','font-weight','font-style','text-decoration','text-align','vertical-align','border','padding','width','height']){
   const value=el.style.getPropertyValue(key); if(value && !/url\s*\(|\\|@|expression/i.test(value))next.style.setProperty(key,value);
  }
  for(const key of ['colspan','rowspan','size','color','face','align','alt','title']){const v=el.getAttribute(key);if(v)next.setAttribute(key,v);}
  if(tag==='a'){const href=el.getAttribute('href')||'';if(/^(https?:\/\/|mailto:|#)/i.test(href))next.setAttribute('href',href);}
  if(tag==='img'){const src=el.getAttribute('src')||'';if(!/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(src))return;next.setAttribute('src',src);next.style.maxWidth='100%';}
  Array.from(el.childNodes).forEach(n=>visit(n,next));parent.append(next);
 }
 Array.from(doc.body.childNodes).forEach(n=>visit(n,out));return out.innerHTML;
}
export default function HtmlStudio(){
 const {i18n,t}=useTranslation();const es=i18n.language.startsWith('es');const tr=(a:string,b:string)=>es?a:b;
 const [html,setHtml]=useState('<h1>HTML Studio</h1><p></p>');const [mode,setMode]=useState<'visual'|'code'|'preview'>('visual');const [msg,setMsg]=useState('');
 const [rows,setRows]=useState(3);const [cols,setCols]=useState(3);
 const editor=useRef<HTMLDivElement>(null);const selection=useRef<Range|null>(null);const history=useRef<string[]>([]);const future=useRef<string[]>([]);
 useLayoutEffect(()=>{if(mode==='visual'&&editor.current)editor.current.innerHTML=clean(html);},[mode]);
 function remember(){const s=window.getSelection();if(s?.rangeCount&&editor.current?.contains(s.anchorNode))selection.current=s.getRangeAt(0).cloneRange();}
 function update(next:string){if(next!==html){history.current.push(html);if(history.current.length>50)history.current.shift();future.current=[];setHtml(next);}}
 function replace(next:string){update(next);if(editor.current)editor.current.innerHTML=next;selection.current=null;}
 function switchMode(next:typeof mode){if(next!=='code'&&mode==='code')replace(clean(html));selection.current=null;setMode(next);}
 function command(cmd:string,value?:string){if(!editor.current)return;editor.current.focus();const s=window.getSelection();if(selection.current&&editor.current.contains(selection.current.commonAncestorContainer)){s?.removeAllRanges();s?.addRange(selection.current);}document.execCommand(cmd,false,value);update(editor.current.innerHTML);remember();}
 function insertTable(){const cell='<td style="border:1px solid #888;padding:8px"><br></td>';command('insertHTML','<table style="border:1px solid #888;width:100%"><tbody>'+('<tr>'+cell.repeat(cols)+'</tr>').repeat(rows)+'</tbody></table><p><br></p>');}
 function editTable(action:'rowAdd'|'rowRemove'|'colAdd'|'colRemove'|'remove'){
  const host=editor.current;const node=selection.current?.startContainer;const el=node?.nodeType===1?node as Element:node?.parentElement;const cell=el?.closest('td,th') as HTMLTableCellElement|null;const table=cell?.closest('table');const row=cell?.parentElement as HTMLTableRowElement|undefined;
  if(!host||!cell||!table||!row||!host.contains(table)){setMsg(tr('Selecciona una celda de la tabla.','Select a table cell.'));return;}
  if(action!=='remove'&&Array.from(table.rows).some(r=>Array.from(r.cells).some(c=>c.colSpan!==1||c.rowSpan!==1)||r.cells.length!==table.rows[0].cells.length)){setMsg(tr('No se admiten cambios estructurales en tablas con celdas combinadas o irregulares.','Structural edits are not supported for merged or irregular cells.'));return;}
  const makeCell=(r:HTMLTableRowElement,index:number)=>{const c=r.insertCell(index);c.style.cssText='border:1px solid #888;padding:8px';c.append(document.createElement('br'));return c;};
  const index=cell.cellIndex;let target:HTMLElement=cell;
  if(action==='remove'||(action==='rowRemove'&&table.rows.length===1)||(action==='colRemove'&&row.cells.length===1)){const p=document.createElement('p');p.append(document.createElement('br'));table.replaceWith(p);target=p;}
  else if(action==='rowAdd'){const count=row.cells.length;const r=table.insertRow(row.rowIndex+1);for(let i=0;i<count;i++)makeCell(r,-1);target=r.cells[index];}
  else if(action==='rowRemove'){const i=row.rowIndex;table.deleteRow(i);target=table.rows[Math.min(i,table.rows.length-1)].cells[index];}
  else if(action==='colAdd'){for(const r of Array.from(table.rows))makeCell(r,index+1);target=row.cells[index+1];}
  else if(action==='colRemove'){for(const r of Array.from(table.rows))r.deleteCell(index);target=row.cells[Math.min(index,row.cells.length-1)];}
  host.focus();const range=document.createRange();range.selectNodeContents(target);range.collapse(true);const sel=window.getSelection();sel?.removeAllRanges();sel?.addRange(range);selection.current=range.cloneRange();update(host.innerHTML);setMsg(tr('Tabla actualizada.','Table updated.'));
 }
 function undo(redo=false){const from=redo?future.current:history.current;const to=redo?history.current:future.current;const next=from.pop();if(next===undefined)return;to.push(html);setHtml(next);if(editor.current)editor.current.innerHTML=clean(next);selection.current=null;}
 const safe=()=>clean(html);
 async function copy(kind:'html'|'text'|'rich'){try{const markup=safe();const text=new DOMParser().parseFromString(markup,'text/html').body.textContent||'';if(kind==='rich')await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([markup],{type:'text/html'}),'text/plain':new Blob([text],{type:'text/plain'})})]);else await navigator.clipboard.writeText(kind==='html'?markup:text);setMsg(tr('Copiado','Copied'));}catch{setMsg(tr('No se pudo copiar. Usa el modo código y Ctrl+C.','Could not copy. Use code mode and Ctrl+C.'));}}
 function download(){const url=URL.createObjectURL(new Blob(['<!doctype html><html><head><meta charset="utf-8"></head><body>'+safe()+'</body></html>'],{type:'text/html'}));const a=document.createElement('a');a.href=url;a.download='html-studio.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const input='rounded border border-[var(--color-border)] bg-[var(--color-bg)] p-2';
 return <><SEO title={t('tools.htmlStudio.title')} description={t('tools.htmlStudio.description')} lang={es?'es':'en'} canonical="https://www.convertmyfilepro.com/html-studio"/><main className="mx-auto max-w-6xl space-y-5 py-6"><header><span className="text-sm font-semibold text-[var(--color-primary)]">FREE</span><h1 className="text-3xl font-bold">HTML Studio</h1><p>{t('tools.htmlStudio.description')}</p></header><Card className="space-y-4 p-4">
 <div className="flex flex-wrap gap-2">{(['visual','code','preview'] as const).map(m=><Button key={m} variant={mode===m?'default':'outline'} onClick={()=>switchMode(m)}>{m==='visual'?tr('Visual','Visual'):m==='code'?tr('Código HTML','HTML code'):tr('Vista previa','Preview')}</Button>)}<Button variant="outline" onClick={()=>undo()}>{tr('Deshacer','Undo')}</Button><Button variant="outline" onClick={()=>undo(true)}>{tr('Rehacer','Redo')}</Button><Button variant="outline" onClick={()=>replace(safe())}>{tr('Limpiar HTML','Clean HTML')}</Button></div>
 {mode==='visual'&&<div className="flex flex-wrap items-center gap-2">{[['bold','B'],['italic','I'],['underline','U'],['strikeThrough','S'],['insertUnorderedList','• List'],['insertOrderedList','1. List'],['justifyLeft','←'],['justifyCenter','↔'],['justifyRight','→'],['removeFormat',tr('Quitar formato','Clear format')]].map(([cmd,label])=><Button key={cmd} variant="outline" size="sm" onMouseDown={e=>e.preventDefault()} onClick={()=>command(cmd)}>{label}</Button>)}
 <select aria-label={tr('Encabezado','Heading')} className={input} defaultValue="p" onChange={e=>command('formatBlock',e.target.value)}>{['p','h1','h2','h3','blockquote','pre'].map(x=><option key={x}>{x}</option>)}</select><select aria-label={tr('Fuente','Font')} className={input} onChange={e=>command('fontName',e.target.value)}>{['Arial','Georgia','Verdana','Courier New','Times New Roman'].map(x=><option key={x}>{x}</option>)}</select><select aria-label={tr('Tamaño','Size')} className={input} defaultValue="3" onChange={e=>command('fontSize',e.target.value)}>{[1,2,3,4,5,6,7].map(x=><option key={x}>{x}</option>)}</select><input aria-label={tr('Color','Color')} type="color" onChange={e=>command('foreColor',e.target.value)}/><Button variant="outline" onMouseDown={e=>e.preventDefault()} onClick={()=>{const url=prompt('URL (https://)');if(url&&/^https?:\/\//i.test(url))command('createLink',url);}}>{tr('Enlace','Link')}</Button><label className="text-xs">{tr('Filas','Rows')} <select className={input} value={rows} onChange={e=>setRows(Number(e.target.value))}>{Array.from({length:20},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label><label className="text-xs">{tr('Columnas','Columns')} <select className={input} value={cols} onChange={e=>setCols(Number(e.target.value))}>{Array.from({length:12},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label><Button variant="outline" onMouseDown={e=>e.preventDefault()} onClick={insertTable}>{tr('Insertar tabla','Insert table')}</Button><label className={input}>{tr('Imagen local','Local image')}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="block max-w-48 text-xs" onChange={e=>{const f=e.target.files?.[0];if(!f||f.size>5*1024*1024||!/^image\/(png|jpeg|gif|webp)$/.test(f.type))return;const r=new FileReader();r.onload=()=>command('insertImage',String(r.result));r.readAsDataURL(f);e.target.value='';}}/></label></div>}
 {mode==='visual'&&<div className="flex flex-wrap gap-2 items-center"><span className="text-xs">{tr('Editar tabla (selecciona una celda)','Edit table (select a cell)')}</span>{([['rowAdd','+ Fila','+ Row'],['rowRemove','− Fila','− Row'],['colAdd','+ Columna','+ Column'],['colRemove','− Columna','− Column'],['remove','Eliminar tabla','Delete table']] as const).map(([action,a,b])=><Button key={action} size="sm" variant="outline" onMouseDown={e=>e.preventDefault()} onClick={()=>editTable(action)}>{tr(a,b)}</Button>)}</div>}
 {mode==='visual'&&<div ref={editor} contentEditable suppressContentEditableWarning role="textbox" aria-label={tr('Editor visual','Visual editor')} aria-multiline="true" className="min-h-80 overflow-auto rounded border bg-white p-5 text-black [&_h1]:text-3xl [&_h2]:text-2xl [&_h3]:text-xl [&_ul]:list-disc [&_ol]:list-decimal [&_li]:ml-6 [&_a]:text-blue-700 [&_a]:underline" onInput={e=>update(e.currentTarget.innerHTML)} onMouseUp={remember} onKeyUp={remember} onBlur={remember} onDrop={e=>e.preventDefault()} onPaste={e=>{e.preventDefault();const markup=e.clipboardData.getData('text/html');if(markup)command('insertHTML',clean(markup));else command('insertText',e.clipboardData.getData('text/plain'));}}/>}
 {mode==='code'&&<textarea aria-label="HTML" className={`${input} min-h-80 w-full font-mono`} value={html} onChange={e=>update(e.target.value)}/>}
 {mode==='preview'&&<iframe title={tr('Vista previa','Preview')} sandbox="" className="min-h-80 w-full rounded border bg-white" srcDoc={'<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><body>'+safe()+'</body>'}/>}
 <div className="flex flex-wrap gap-2"><label className={input}>{tr('Abrir HTML','Open HTML')}<input className="block max-w-52 text-xs" type="file" accept=".html,.htm,text/html" onChange={async e=>{const f=e.target.files?.[0];if(f&&f.size<=10*1024*1024)replace(clean(await f.text()));e.target.value='';}}/></label><Button onClick={download}>{tr('Descargar HTML','Download HTML')}</Button><Button variant="outline" onClick={()=>copy('html')}>{tr('Copiar HTML','Copy HTML')}</Button><Button variant="outline" onClick={()=>copy('text')}>{tr('Copiar texto','Copy text')}</Button><Button variant="outline" onClick={()=>copy('rich')}>{tr('Copiar con formato','Copy rich text')}</Button></div><p role="status">{msg}</p></Card><p className="text-sm">{tr('Editor de contenido HTML seguro: elimina scripts, estilos globales y recursos externos. Imágenes locales hasta 5 MB. No sustituye a un editor de sitios web completos.','Safe HTML content editor: removes scripts, global styles and external resources. Local images up to 5 MB. Not a full website editor.')}</p></main></>;
}
