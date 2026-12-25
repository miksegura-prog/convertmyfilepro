export type TextOperation = 'upper'|'lower'|'firstUpper'|'firstLower'|'title'|'invert'|'spaces'|'breaks'|'empty'|'accents'|'sortAsc'|'sortDesc'|'unique'|'replace';
const lines = (s:string) => s.split(/\r\n|\r|\n/);
export function transformText(s:string, op:TextOperation, locale='en', find='', replacement=''):string {
 switch(op){
 case 'upper':return s.toLocaleUpperCase(locale);
 case 'lower':return s.toLocaleLowerCase(locale);
 case 'firstUpper':return s.replace(/\p{L}/u,c=>c.toLocaleUpperCase(locale));
 case 'firstLower':return s.replace(/\p{L}/u,c=>c.toLocaleLowerCase(locale));
 case 'title':return s.replace(/(^|[^\p{L}\p{M}\p{N}])\p{L}/gu,c=>c.toLocaleUpperCase(locale));
 case 'invert':return s.replace(/\p{L}/gu,c=>c===c.toLocaleUpperCase(locale)?c.toLocaleLowerCase(locale):c.toLocaleUpperCase(locale));
 case 'spaces':return lines(s).map(l=>l.trim().replace(/[\t ]+/g,' ')).join('\n');
 case 'breaks':return s.replace(/\r\n|\r|\n/g,' ');
 case 'empty':return lines(s).filter(l=>l.trim()).join('\n');
 case 'accents':return s.normalize('NFD').replace(/\p{M}/gu,'').normalize('NFC');
 case 'sortAsc':return lines(s).sort((a,b)=>a.localeCompare(b,locale)).join('\n');
 case 'sortDesc':return lines(s).sort((a,b)=>b.localeCompare(a,locale)).join('\n');
 case 'unique':return [...new Set(lines(s))].join('\n');
 case 'replace':return find?s.split(find).join(replacement):s;
 }
}
export function textStats(s:string){return {words:s.trim()?s.trim().split(/\s+/u).length:0,characters:[...s].length,noSpaces:[...s.replace(/\s/gu,'')].length,lines:s?lines(s).length:0};}
