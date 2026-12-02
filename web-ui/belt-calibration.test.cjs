const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const read=name=>fs.readFileSync(__dirname+'/'+name,'utf8');
const source=read('settings.js');
const {UIStrings}=require('./i18n.js');
const {parse,view}=vm.runInNewContext(source.slice(source.indexOf('function readBeltCalibration'),source.indexOf('const DeviceSettings='))+'\n({parse:readBeltCalibration,view:beltCalibrationView})');
test('only controller phases and complete, bounded results are accepted',()=>{
 assert.equal(parse('front|30').left,30);assert.equal(parse('rear|0').phase,'rear');assert.equal(parse('rear|31').phase,'unknown');
 assert.equal(parse('done|109|37|67|1').defaults,1);assert.equal(parse('done|109|37|67|0').decel,67);
 for(const raw of ['done','done|109|37|67|0|30','done|141|37|67|0','done|109|37|67|2','done|<i>|37|67|0'])assert.equal(parse(raw).phase,'unknown');
});
test('transport acceptance or a browser clock never asserts start, stop or completion',()=>{
 const p=(kind,before)=>({kind,before,until:8000});
 assert.equal(view(parse('idle'),p('start','idle'),true,500),'starting');
 assert.equal(view(parse('idle'),p('start','idle'),true,8000),'uncertain');
 assert.equal(view(parse('front|25'),p('start','idle'),true,9000),'front');
 assert.equal(view(parse('rear|1'),p('stop','front'),true,400),'stopping');
 assert.equal(view(parse('rear|1'),p('stop','front'),true,8000),'uncertain');
 assert.equal(view(parse('stopped'),p('stop','rear'),true,200),'stopped');
 assert.equal(view(parse('finishing'),null,true,9000),'finishing');
 assert.equal(view(parse('done|109|37|67|0'),null,false,9000),'offline');
 assert.equal(view(parse('rear|15'),null,true,0),'rear'); // SSE snapshot on reload
 assert.equal(view(parse('blocked_overheat'),p('start','idle'),true,200),'blocked_overheat');
});
test('simulated belt emits both phases and only publishes measurements on completion',()=>{
 const s=read('demo/mock.js');const events=[],E=new Map(),S={st:'stopped'};let now=10000;
 const m=vm.runInNewContext(s.slice(s.indexOf("const CAL='text_sensor/Belt Calibration Status'"),s.indexOf('function tick(){'))+'\n({startCalibration,stopCalibration,tickCalibration})',{
  E,S,set:(id,value)=>events.push([id,value]),pubIdle:()=>events.push(['control','idle']),Date:{now:()=>now}
 });
 m.startCalibration();m.startCalibration();m.tickCalibration(now+30000);assert.equal(events.filter(([,v])=>v==='front|30').length,1);assert(events.some(([,v])=>v==='rear|30'));
 m.stopCalibration();m.tickCalibration(now+60000);assert.equal(events.at(-1)[1],'stopped');assert(!events.some(([id])=>id.startsWith('number/')));
 events.length=0;now+=100000;m.startCalibration();m.tickCalibration(now+60000);assert(events.some(([,v])=>v==='finishing'));assert.equal(events.at(-1)[1],'done|109|37|67|0');
});
test('both markers save edits, lock during calibration, and unlock after a confirmed result',async()=>{
 class Node {
  constructor(){this.children=[];this.dataset={};this.style={};this.classList={toggle(){}};this.attrs={};}
  append(...nodes){this.children.push(...nodes)}
  setAttribute(k,v){this.attrs[k]=v} removeAttribute(k){delete this.attrs[k]} hasAttribute(k){return k in this.attrs}
  toggleAttribute(k,on){if(on)this.setAttribute(k,'');else this.removeAttribute(k)} addEventListener(k,f){(this.handlers??={})[k]=f} focus(){}
  setPointerCapture(id){this.pointerId=id} getScreenCTM(){return {inverse:()=>({})}}
  getComputedTextLength(){return 20}
  querySelector(k){return (this.bySelector??={})[k]??=new Node()}
  set innerHTML(s){this.children=Array.from(s.matchAll(/<(?:g|div) class=[^>]+>/g),([tag])=>{const n=new Node();n.dataset.n=tag.match(/data-n="([^"]+)"/)?.[1];n.append(new Node(),new Node());return n;});}
  get firstElementChild(){return this.children[0]} get lastElementChild(){return this.children.at(-1)}
 }
 const card=new Node(), nodes=new Map(), painters=[], requests=[];
 let raw='idle', fresh=true;
 const values={'TM Length':100,'TM Accel':35,'TM Decel':62},writes=[];
 const rows=Object.fromEntries(['TM Accel','TM Decel'].map(n=>[n,{f:['number',n],inp:{value:values[n]},dirty:false}]));
 const render=()=>painters.forEach(f=>f());
 const el=(tag,klass)=>{const n=new Node(); if(klass==='cw cw-unified')n.querySelector=id=>{
  if(!nodes.has(id)){const x=new Node();if(/^#cw-(step[12]|progress)$/.test(id))x.append(new Node(),new Node());
   if(id==='#cw-runfree-labels'){x.append(new Node(),new Node(),new Node());x.children[1].append(new Node(),new Node());}
   if(id==='#cw-progress')for(const part of x.children)part.append(new Node());nodes.set(id,x);}
  return nodes.get(id);
 };return n;};
 const api=vm.runInNewContext(source.slice(source.indexOf('function readBeltCalibration'),source.indexOf('const DeviceSettings='))+
  '\nconst beltEntity=()=>({value:getRaw()}); const readCal=()=>readBeltCalibration(getRaw());\n'+
  'let calibrationPending=null;const calibrationLocked=()=>!!calibrationPending||beltCalibrationInFlight(readCal().phase);\n'+
  source.slice(source.indexOf(' {const c=customs.belt,'),source.indexOf(' // ---- HR monitor')).concat('\n;({calibrationLocked})'),{
   customs:{belt:card},el,tx:(e,t)=>Object.assign(e,{textContent:t}),ST:(e,t)=>{e.textContent=t},W:(k,...args)=>k?UIStrings.text('ru',k,...args):'',painters,paint:render,
   getRaw:()=>raw,active:'belt',rowOf:n=>rows[n],numv:(_d,n)=>values[n]??null,
   DOMPoint:class{constructor(x){this.x=x;}matrixTransform(){return this;}},
   send:(row,v)=>{writes.push([row.f[1],v]);values[row.f[1]]=v;row.dirty=false;render();}, controls:{fresh:()=>fresh,send:async path=>{requests.push(path);}},ent:(_type,name)=>({name,min_value:name==='TM Accel'?20:60,max_value:name==='TM Accel'?60:90}),canEdit:()=>fresh,
   confirm:()=>true,clearTimeout(){},setTimeout(){},queueMicrotask
  });
 const [wizard]=card.children,q=id=>nodes.get('#cw-'+id),summary=q('summary'),open=summary.lastElementChild;
 render();assert.equal(q('flow').hidden,true);assert.equal(summary.hidden,false);assert.equal(q('markers').children.length,2);assert.equal(q('markers').hasAttribute('hidden'),false);
 const drag=(i,v,end='pointerup')=>{const svg=q('diagram'),target={closest:()=>q('markers').children[i]},event={target,button:0,pointerId:1,preventDefault(){},clientX:92+329*v/values['TM Length'],clientY:100};
  for(const type of ['pointerdown','pointermove',end])svg.handlers[type](event);};
 drag(0,39);drag(1,65);assert.deepEqual(writes,[['TM Accel',39],['TM Decel',65]]);
 drag(0,45,'pointercancel');assert.equal(values['TM Accel'],39);assert.equal(q('markers').children[0].dataset.value,39);
 open.onclick();assert.equal(q('flow').hidden,false);assert.equal(summary.hidden,true);assert.deepEqual(requests,[]);assert.equal(q('markers').hasAttribute('hidden'),true);
 q('close').onclick();assert.equal(q('flow').hidden,true);
 raw='front|21';render();assert.equal(q('flow').hidden,false);assert.equal(q('timer').textContent,'00:21');assert.equal(api.calibrationLocked(),true);drag(1,69);assert.equal(writes.length,2);
 await q('stop').onclick();assert.deepEqual(requests,['/button/Stop%20Treadmill/press']);assert.equal(wizard.dataset.phase,'stopping');assert.equal(q('close').hidden,true);
 fresh=false;render();assert.equal(wizard.dataset.phase,'offline');assert.equal(q('close').hidden,true);
 fresh=true;raw='stopped';render();assert.equal(wizard.dataset.phase,'stopped');assert.equal(q('close').hidden,false);assert.equal(api.calibrationLocked(),false);
 q('close').onclick();assert.equal(q('flow').hidden,true);assert.equal(summary.hidden,false);
 open.onclick();raw='done|109|37|67|0';Object.assign(values,{'TM Length':109,'TM Accel':37,'TM Decel':67});render();assert.equal(q('markers').hasAttribute('hidden'),false);assert.equal(q('steps').hidden,true);assert.equal(q('stage').hidden,true);assert.equal(q('runfree-labels').children[0].textContent,'РАЗГОН');assert.equal(q('runfree-labels').children[2].textContent,'ТОРМОЖЕНИЕ');assert.equal(q('markers').children[0].dataset.value,37);assert.equal(q('markers').children[1].dataset.value,67);
 drag(1,72);assert.deepEqual(writes.at(-1),['TM Decel',72]);assert.equal(q('markers').children[1].dataset.value,72);
});

test('calibration result does not render duplicate numeric cards',()=>assert.doesNotMatch(source,/id="cw-result"/));
