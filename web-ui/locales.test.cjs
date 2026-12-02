'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {UIStrings,createUIStrings}=require('./i18n.js');
const read=(file)=>fs.readFileSync(path.join(__dirname,file),'utf8');
const catalogs={ru:require('./locales/ru.json'),en:require('./locales/en.json')};
const parts=s=>[...new Set([...s.matchAll(/\{(\d+)\}/g)].map(m=>Number(m[1])))].sort((a,b)=>a-b);
const files=['app.js','settings.js','profiles.js','diag.js','concept-live.js','routes-lib.js','routes-map.js','preview/concept/index.html','index.html'];
test('RU and EN have matching keys and interpolation slots',()=>{
 const ru=catalogs.ru.messages,en=catalogs.en.messages;
 assert.deepEqual(Object.keys(ru).sort(),Object.keys(en).sort());
 for(const key in ru){assert.equal(typeof ru[key],'string',`${key} (ru)`);assert.equal(typeof en[key],'string',`${key} (en)`);assert.deepEqual(parts(ru[key]),parts(en[key]),key);}
});
test('literal catalog references resolve in both languages',()=>{
 const names=/["'`](?:(?:shell|profiles|settings|concept|live|routes)\.[a-zA-Z0-9_.]+)["'`]/g;
 for(const file of files){
  for(const match of read(file).matchAll(names)){
   const [token]=match;
   if(token.slice(1,-1).endsWith('.')||/^\s*\+/.test(read(file).slice(match.index+token.length))&&token.endsWith("_'"))continue;
   const key=token.slice(1,-1);
   for(const lang of ['ru','en'])assert(Object.hasOwn(catalogs[lang].messages,key),`${file}: ${lang} missing ${key}`);
  }
 }
});
test('catalog fallback and interpolation preserve content',()=>{
 const t=createUIStrings({en:{messages:{sample:'{1}: {0}',onlyEnglish:'English'}},ru:{messages:{sample:'{0} — {1}',empty:''}}});
 assert.equal(t.text('ru','sample','A','B'),'A — B');assert.equal(t.text('en','sample','{1}','$&'),'$&: {1}');
 assert.equal(t.text('ru','onlyEnglish'),'English');assert.equal(t.text('ru','empty'),'');assert.equal(t.text('xx','missing'),'missing');
 assert.equal(t.hasLanguage('toString'),false);assert.equal(UIStrings.hasLanguage('ru'),true);
});

test('composed workout labels resolve from the same per-language catalogs',()=>{
 for(const lang of ['ru','en'])assert(!Object.hasOwn(catalogs[lang],'phrases'));
 assert.doesNotMatch(read('preview/concept/index.html'),/LOCALES\.en\??\.phrases|__EN_PHRASES/);
 const ui=createUIStrings({ru:{messages:{'x.long':'Пульсовая зона','x.short':'зона','x.unit':'км/ч'}},en:{messages:{'x.long':'Heart rate zone','x.short':'zone','x.unit':'km/h'}}});
 const translate=ui.fragments('en','x.');
 assert.equal(translate('Пульсовая зона · 4 км/ч'),'Heart rate zone · 4 km/h');
 assert.equal(translate('зонам · зона'),'зонам · zone');
 assert.equal(ui.fragments('ru','x.')('Пульсовая зона'),'Пульсовая зона');
 assert.equal(translate(5),5);
});

test('all visible preview choices have valid locale metadata and real navigation translations',()=>{
 const codes='en zh-CN ja es pt-BR ko de fr hi ar it vi nl fa tr uk id pl th ru sv'.split(' ');
 const all=Object.fromEntries(fs.readdirSync(path.join(__dirname,'locales')).filter(x=>x.endsWith('.json')).map(f=>[f.slice(0,-5),JSON.parse(read('locales/'+f))]));
 assert.deepEqual(Object.keys(all).filter(k=>all[k].listed!==false).sort((a,b)=>all[a].order-all[b].order),codes);
 assert.equal(all['zh-TW'].listed,false);
 const ui=createUIStrings(all);
 for(const [code,l] of Object.entries(all)){
  assert.equal(l.lang,code);assert.equal(l.dir,['ar','fa'].includes(code)?'rtl':'ltr');assert.equal(l.preview,!['ru','en','es','ja','pt-BR','vi','zh-CN'].includes(code));
  assert.ok(l.label&&l.flag);for(const key of Object.keys(l.messages))assert.ok(Object.hasOwn(all.en.messages,key),code+': '+key);
  assert.ok(l.messages['concept.markup.workout']);if(l.preview)assert.notEqual(ui.text(code,'concept.markup.workout'),all.en.messages['concept.markup.workout']);
 }
 assert.equal(ui.text('ar','settings.acceleration_delay'),ui.text('en','settings.acceleration_delay'));
});

test('Japanese and Simplified Chinese cover the workout shell, settings, profiles and diagnostics',()=>{
 const expected=Object.keys(catalogs.en.messages).filter(k=>/^(settings|profiles|diag|live|shell|concept\.markup)\./.test(k));
 for(const code of ['ja','zh-CN']){
  const messages=JSON.parse(read(`locales/${code}.json`)).messages;
  assert.deepEqual(expected.filter(k=>!Object.hasOwn(messages,k)),[],`${code} missing keys`);
  for(const key of expected)assert.deepEqual(parts(messages[key]),parts(catalogs.en.messages[key]),`${code} ${key}`);
 }
});
