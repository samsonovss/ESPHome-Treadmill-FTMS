'use strict';
// Whole-store CAS. Never retry a mutation after conflict or uncertain network outcome.
class ProfileAPI {
 constructor(fetcher=(...args)=>fetch(...args)){this.fetcher=fetcher;this.data=null;this.writing=false;}
 async request(options){const controller=new AbortController();let timer;try{return await Promise.race([(async()=>{const r=await this.fetcher('/api/profiles',{...options,signal:controller.signal});return {ok:r.ok,status:r.status,data:await r.json()};})(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('profiles_timeout'));},8000);})]);}finally{clearTimeout(timer);}}
 async load(){const r=await this.request({cache:'no-store'});if(!r.ok)throw Error('profiles_unavailable');this.data=r.data;return this.data;}
 async save(items,active){if(this.writing||!this.data||this.data.pending||this.data.locked)throw Error('busy');this.writing=true;try{const r=await this.request({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:1,generation:this.data.generation,revision:this.data.revision,items,active})});const ack=r.data;if(!r.ok){const error=Error(ack.error||'save_failed');error.rejected=true;throw error;}if(r.status!==202||!ack.target_revision)throw Error('invalid_ack');return ack;}finally{this.writing=false;}}
}
// Compare the complete intended store, not just the edited name or a newer revision.
const hrMac=/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/i;
const profileFields=['id','name','age','weight','gender','hr_max_mode','hr_max_manual','resting_heart_rate','hr_zone_method'];
function profileYears(birth,today){if(!/^\d{4}-\d{2}-\d{2}$/.test(birth)||!/^\d{4}-\d{2}-\d{2}$/.test(today)||birth>today)return -1;return Number(today.slice(0,4))-Number(birth.slice(0,4))-(today.slice(5)<birth.slice(5)?1:0);}
function sameProfileStore(a,b){return a?.version===1&&b?.version===1&&a.active===b.active&&Array.isArray(a.items)&&Array.isArray(b.items)&&a.items.length===b.items.length&&new Set(a.items.map(p=>p.id)).size===a.items.length&&new Set(b.items.map(p=>p.id)).size===b.items.length&&a.items.every(p=>{const q=b.items.find(q=>q.id===p.id);return q&&profileFields.every(k=>(k==='age'&&p.birth_date)||p[k]===q[k])&&(p.birth_date??'')===(q.birth_date??'')&&(p.hr_monitor_mac??'')===(q.hr_monitor_mac??'');});}
function confirmsProfileStore(d,t){return d?.generation===t.before.generation&&Number.isInteger(d.revision)&&d.applied_revision===d.revision&&d.pending===false&&!d.error&&sameProfileStore(d,t.intended)&&(d.revision===t.before.revision+1||(d.revision===t.before.revision&&sameProfileStore(t.before,t.intended)));}
// Approved built-in artwork, inline per element (also works through shadow slots).
const profileAvatarArt={'male': '<circle cx="40" cy="40" r="40" fill="#203b4a"/><path d="M12 80v-9c0-16 12-25 28-25s28 9 28 25v9" fill="#69b6d4"/><path d="M33 43h14v13c-4 5-10 5-14 0" fill="#d9b39c"/><ellipse cx="40" cy="31" rx="16" ry="19" fill="#e6c2a9"/><path d="M24 33V23c0-11 8-16 17-16 12 0 18 7 16 20l-5 7-2-16c-7 5-13 7-22 6l-1 10z" fill="#29323c"/><path d="M23 68c10-6 24-6 34 0" stroke="#a8d7e8" stroke-width="2" fill="none"/>', 'female': '<circle cx="40" cy="40" r="40" fill="#35314c"/><path d="M20 56V29C20 14 29 7 40 7s20 7 20 22v27z" fill="#3a303d"/><path d="M12 80v-9c0-16 12-25 28-25s28 9 28 25v9" fill="#aaa0d6"/><path d="M33 43h14v13c-4 5-10 5-14 0" fill="#d9b39c"/><ellipse cx="40" cy="31" rx="15" ry="19" fill="#e6c2a9"/><path d="M24 28c-2-15 8-20 16-20 12 0 19 9 17 23-7-2-14-8-18-14-2 7-8 11-15 13z" fill="#3a303d"/><path d="M24 69c9-6 23-6 32 0" stroke="#d3ccef" stroke-width="2" fill="none"/>'};
function profileAgeLabel(age,language){const n=Number(age),plural=new Intl.PluralRules(language).select(n);const strings=profileStrings(),key='profiles.age_'+plural,label=strings.text(language,key,age);return label===key?strings.text(language,'profiles.age_other',age):label;}
function profileStrings(){return typeof module==='undefined'?UIStrings:require('./i18n.js').UIStrings;}
const ProfilesUI={mount({root,controls,lang,onProfile=()=>{},openZones=()=>{},personalBusy=()=>false}){
 const api=new ProfileAPI(),L=(key,...args)=>UIStrings.text(lang(),key,...args),el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const selector=el('button');const selectorAvatar=el('span'),selectorName=el('span','…'),selectorArrow=el('span','▾');selectorAvatar.className='profile-avatar profile-avatar-small';selectorName.className='profile-selector-name';selectorArrow.setAttribute('aria-hidden','true');selector.append(selectorAvatar,selectorName,selectorArrow);selector.id='profile-select';selector.type='button';selector.setAttribute('aria-haspopup','menu');selector.setAttribute('aria-expanded','false');selector.setAttribute('aria-controls','profile-menu');selector.disabled=true;document.getElementById('clock-now').before(selector);
 const panel=el('section');panel.className='profiles-panel';const profileCard=root.querySelector('.ds-card[data-id="profile"]');const oldHead=profileCard.querySelector('.ds-head');oldHead.after(panel);oldHead.remove();const title=el('h4'),note=el('p'),list=el('div'),message=el('p');message.setAttribute('role','status');panel.append(title,note,list,message);
 const dialog=el('dialog');dialog.className='profile-editor';document.body.append(dialog);let target=0,targetGeneration=null,fetching=false,waitingSince=null,unavailable=false;
 const waitLimit=15000;let attempt=null,unreadySince=null;
 // A failed filesystem is not a Wi-Fi error. Never turn a transient lease
 // conflict during startup into a permanent profile or archive failure.
 function profileIssue(key){
  if((window.treadmillProfileIssue||'')===key)return;
  window.treadmillProfileIssue=key;
  if(!key&&!attempt&&!target)message.textContent='';
  window.dispatchEvent(new Event('treadmill-profile-issue'));
 }
 const checkingText=()=>L("profiles.checking_save");
 const unconfirmedText=()=>L("profiles.save_unconfirmed_request_was_not_replayed_close");
 function failAttempt(text){attempt.settled=true;attempt.result=text;attempt.transaction?.failed(text);target=0;waitingSince=null;message.textContent=text;}
 const blocked=(includePersonal=true)=>(includePersonal&&personalBusy())||!api.data||api.writing||unavailable||!!target||api.data.pending||api.data.locked||!controls.fresh()||controls.state()!=='stopped';
 // Keep nodes (and unchanged text nodes) alive across telemetry and polling updates.
 const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 const avatar=(node,gender)=>{const key=gender==='Female'?'female':'male';if(node.dataset.avatar===key)return;node.dataset.avatar=key;node.setAttribute('aria-hidden','true');node.innerHTML='<svg viewBox="0 0 80 80" focusable="false" aria-hidden="true">'+profileAvatarArt[key]+'</svg>';};
 const disabled=(node,value)=>{value=!!value;if(node.disabled!==value)node.disabled=value;};
 const cards=new Map(),options=new Map();
 const add=el('button');add.type='button';add.className='profile-card profile-add';
 const plus=el('span','＋'),addLabel=el('span');plus.className='profile-add-plus';plus.setAttribute('aria-hidden','true');add.append(plus,addLabel);add.disabled=true;add.onclick=()=>editor();
 const menu=el('div');menu.id='profile-menu';menu.className='profile-menu';menu.hidden=true;menu.setAttribute('role','menu');document.body.append(menu);
 function reconcile(parent,nodes){for(const child of [...parent.children])if(!nodes.includes(child))child.remove();nodes.forEach((node,i)=>{if(parent.children[i]!==node)parent.insertBefore(node,parent.children[i]||null);});}
 function closeMenu(restore=false){if(menu.hidden)return;menu.hidden=true;selector.setAttribute('aria-expanded','false');if(restore)selector.focus();}
 function fitMenu(){if(menu.hidden)return;const r=selector.getBoundingClientRect(),gap=6,edge=8;const phone=innerWidth<=743||matchMedia('(orientation:landscape) and (max-height:500px) and (any-pointer:coarse)').matches;menu.style.width=phone?'max-content':Math.min(248,innerWidth-edge*2)+'px';const width=menu.getBoundingClientRect().width;const desired=document.documentElement.dir==='rtl'?r.left:r.right-width;menu.style.left=Math.max(edge,Math.min(desired,innerWidth-width-edge))+'px';const below=Math.max(0,innerHeight-r.bottom-gap-edge),above=Math.max(0,r.top-gap-edge),up=below<120&&above>below;menu.style.maxHeight=(up?above:below)+'px';menu.style.top=(up?Math.max(edge,r.top-gap-Math.min(above,menu.scrollHeight)):Math.max(edge,r.bottom+gap))+'px';}
 function openMenu(last=false){if(blocked())return;menu.hidden=false;selector.setAttribute('aria-expanded','true');fitMenu();const items=[...menu.children];(last?items.at(-1):options.get(api.data.active)||items[0])?.focus();}
 function choose(id){if(blocked())return;const p=api.data.items.find(p=>p.id===id);if(!p)return;closeMenu(true);if(id!==api.data.active)commit(api.data.items,id);}
 menu.addEventListener('keydown',e=>{const items=[...menu.children],i=items.indexOf(document.activeElement);let next;if(e.key==='Escape'){e.preventDefault();closeMenu(true);return;}if(e.key==='Tab'){closeMenu();return;}if(e.key==='ArrowDown')next=(i+1)%items.length;else if(e.key==='ArrowUp')next=(i-1+items.length)%items.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=items.length-1;if(next!==undefined){e.preventDefault();items[next]?.focus();}});
 selector.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();openMenu(e.key==='ArrowUp'||e.key==='End');if(e.key==='Home')menu.children[0]?.focus();}else if(e.key==='Escape')closeMenu(true);});
 document.addEventListener('pointerdown',e=>{const path=e.composedPath();if(!path.includes(selector)&&!path.includes(menu))closeMenu();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu(true);});
 window.addEventListener('resize',fitMenu);window.addEventListener('scroll',fitMenu,true);
 let refreshBirth=null;
 function render(){refreshBirth?.();text(title,L("profiles.users"));text(note,L("profiles.one_active_profile_for_the_treadmill_history"));const d=api.data;onProfile(d?.items.find(p=>p.id===d.active)||null,!blocked(false),!!d&&!d.pending&&!d.error&&d.applied_revision===d.revision);const active=d?.items.find(p=>p.id===d.active);text(selectorName,active?.name||'…');avatar(selectorAvatar,active?.gender);const busy=blocked();disabled(selector,busy);if(busy)closeMenu();if(!d){disabled(add,true);if(window.treadmillProfileIssue)text(message,L(window.treadmillProfileIssue));else if(unavailable&&unreadySince===null)text(message,L("profiles.profiles_unavailable_reconnect"));return;}
 const nodes=[],menuNodes=[];for(const p of d.items){let entry=cards.get(p.id);if(!entry){const card=el('article'),portrait=el('span'),name=el('strong'),badge=el('span'),detail=el('p'),edit=el('button');badge.className='profile-active-badge';portrait.className='profile-avatar profile-avatar-card';card.className='profile-card';card.dataset.profileId=p.id;edit.type='button';const id=p.id;edit.onclick=()=>{const latest=api.data?.items.find(q=>q.id===id);if(latest)editor(latest);};card.append(portrait,name,badge,detail,edit);entry={card,portrait,name,badge,detail,edit};cards.set(p.id,entry);}avatar(entry.portrait,p.gender);text(entry.name,p.name);const selected=p.id===d.active;entry.card.classList.toggle('profile-active',selected);text(entry.badge,selected?L("profiles.active"):'');text(entry.detail,`${profileAgeLabel(p.age,lang())} · ${p.weight} ${L("profiles.kg")}`);text(entry.edit,L("profiles.edit"));disabled(entry.edit,busy);nodes.push(entry.card);
 let option=options.get(p.id);if(!option){option=el('button');option.type='button';option.setAttribute('role','menuitemradio');const portrait=el('span'),name=el('span');portrait.className='profile-avatar profile-avatar-small';name.className='profile-option-name';const check=el('span','✓');check.className='profile-option-check';check.setAttribute('aria-hidden','true');option.append(portrait,name,check);const id=p.id;option.onclick=()=>choose(id);options.set(p.id,option);}avatar(option.children[0],p.gender);text(option.children[1],p.name);const checked=String(p.id===d.active);if(option.getAttribute('aria-checked')!==checked)option.setAttribute('aria-checked',checked);disabled(option,busy);menuNodes.push(option);}
 for(const id of cards.keys())if(!d.items.some(p=>p.id===id))cards.delete(id);for(const id of options.keys())if(!d.items.some(p=>p.id===id))options.delete(id);
 text(addLabel,L("profiles.add"));const label=L("profiles.add_user");if(add.getAttribute('aria-label')!==label)add.setAttribute('aria-label',label);disabled(add,busy||d.items.length>=8);nodes.push(add);reconcile(list,nodes);reconcile(menu,menuNodes);fitMenu();
 if(attempt){message.textContent=attempt.settled?attempt.result:checkingText();}
 else if(window.treadmillProfileIssue)message.textContent=L(window.treadmillProfileIssue);
 else if(unavailable)message.textContent=L("profiles.profiles_unavailable_application_unconfirmed_request_was_not");
 else if(target||d.pending){if(waitingSince===null)waitingSince=Date.now();message.textContent=Date.now()-waitingSince>=waitLimit?(d.locked?L("profiles.application_delayed_treadmill_busy_request_not_replayed"):L("profiles.treadmill_has_not_confirmed_application_request_not")):L("profiles.waiting_for_treadmill_application");}
 else {if(['ru','en',lang()].some(code=>message.textContent===UIStrings.text(code,'profiles.applied_on_treadmill')))text(message,L("profiles.applied_on_treadmill"));if(waitingSince!==null){if(d.error)message.textContent=unconfirmedText();else if(d.applied_revision>=d.revision)message.textContent=L("profiles.applied_on_treadmill");else message.textContent=L("profiles.application_unconfirmed_request_was_not_replayed");}waitingSince=null;}
 }
 async function refresh(){if(fetching||api.writing)return;fetching=true;const observing=attempt;try{const r=await api.request({cache:'no-store'});if(observing!==attempt)return;
 if(!r.ok){
  const reason=r.data?.error;
  if(reason==='storage_unavailable')profileIssue('profiles.storage_unavailable');
  else if(reason==='profiles_not_ready'||r.status===409){
   unreadySince??=Date.now();
   if(Date.now()-unreadySince>=waitLimit&&!api.data)profileIssue('profiles.profiles_unavailable_reconnect');
  }else if(!api.data)profileIssue('profiles.profiles_unavailable_reconnect');
  throw Error('profiles_unavailable');
 }
 const d=api.data=r.data;unavailable=false;unreadySince=null;profileIssue(d.error?'profiles.storage_unavailable':'');
 if(attempt&&confirmsProfileStore(d,attempt)){const transaction=attempt.transaction;attempt=null;target=0;waitingSince=null;transaction?.confirmed();message.textContent=L("profiles.applied_on_treadmill");}
 else if(attempt&&!attempt.settled){if(d.generation!==attempt.before.generation){failAttempt(L("profiles.treadmill_restarted_save_unconfirmed_request_was_not"));}else if(d.error){failAttempt(L("profiles.could_not_confirm_saving_on_treadmill_request"));}else if(Date.now()-attempt.started>=waitLimit){failAttempt(unconfirmedText());}}
 render();}catch{unavailable=true;if(!api.data&&!window.treadmillProfileIssue&&unreadySince===null)profileIssue('profiles.profiles_unavailable_reconnect');if(attempt&&!attempt.settled&&Date.now()-attempt.started>=waitLimit)failAttempt(unconfirmedText());render();selector.disabled=true;}finally{fetching=false;}}
 async function commit(items,active,transaction){if(api.writing)return;const current={started:Date.now(),settled:false,before:JSON.parse(JSON.stringify(api.data)),intended:JSON.parse(JSON.stringify({version:1,items,active})),transaction};attempt=current;try{const a=await api.save(items,active);if(a.generation!==current.before.generation||a.target_revision!==current.before.revision+1)throw Error('invalid_ack');target=a.target_revision;targetGeneration=a.generation;waitingSince=Date.now();unavailable=false;if(transaction)transaction.accepted();if(!transaction?.stayOpen)dialog.close();render();await refresh();}catch(e){current.started=Date.now();if(transaction)transaction.checking();message.textContent=checkingText();await refresh();}render();}
 selector.onclick=()=>{if(menu.hidden)openMenu();else closeMenu();};
 function closeButton(){const b=el('button',L("profiles.close"));b.type='button';b.onclick=()=>dialog.close();dialog.append(b);}
 function editor(original){if(blocked())return;const p={...(original||{id:'p-'+Array.from(crypto.getRandomValues(new Uint8Array(9)),b=>b.toString(16).padStart(2,'0')).join(''),name:'',age:30,weight:70,gender:'Male',hr_max_mode:'Formula',hr_max_manual:190,resting_heart_rate:60,hr_zone_method:'Percent'})};dialog.replaceChildren(el('h2',L("profiles.user")));const form=el('form');
 const defs=[['name',L("profiles.name"),null],['weight',L("profiles.weight_kg"),[40,100]],['gender',L("profiles.sex"),['Male','Female']]];
 for(const [key,label,options] of defs){const row=el('label',label);let input;if(options&&typeof options[0]==='string'){input=el('select');for(const v of options){const o=el('option',v);o.value=v;input.append(o);}}else{input=el('input');input.type=options?'number':'text';if(options){input.min=options[0];input.max=options[1];input.step=1;}else input.maxLength=60;}input.name=key;input.value=p[key];input.required=true;row.append(input);form.append(row);}
 let birth;
 function paintBirth(){
  if(!birth)return;
  const date=birth.value,today=api.data?.local_date,years=profileYears(date,today),changed=date!==(original?.birth_date??'');
  birth.setCustomValidity(!date?L("profiles.birth_date_required"):changed&&!today?L("profiles.time_not_synced"):changed&&(years<16||years>100)?L("profiles.birth_date_age_range"):'');
 }
 if(Object.hasOwn(api.data,'local_date')){
  const row=el('label',L("profiles.birth_date"));birth=el('input');birth.type='date';birth.name='birth_date';birth.value=p.birth_date??'';birth.required=true;
  row.append(birth);form.elements.weight.closest('label').before(row);birth.oninput=paintBirth;paintBirth();
  let lastDate=api.data.local_date;
  refreshBirth=()=>{if(lastDate===api.data?.local_date)return;lastDate=api.data?.local_date;paintBirth();if(!saving&&status.textContent.includes(L("profiles.time_not_synced")))status.textContent='';};
  dialog.addEventListener('close',()=>{refreshBirth=null;},{once:true});
 }
 const supportsMonitor=api.data.items.some(q=>Object.hasOwn(q,'hr_monitor_mac'));let monitor,scan,scanTimer;
 if(supportsMonitor){
  const row=el('label',L("profiles.hr_monitor"));monitor=el('select');monitor.name='hr_monitor_mac';row.className='profile-monitor';row.append(monitor);
  scan=el('button',L("profiles.hr_monitor_scan"));scan.type='button';scan.className='profile-monitor-scan';const info=el('p',L("profiles.hr_monitor_hint"));info.className='profile-monitor-hint';info.setAttribute('role','status');form.append(row,scan,info);
  const entity=k=>controls.entities.get(k),scanKey='button/hr_scan';let optionsKey='',scanAt=0;
  const paintMonitor=()=>{
   const d=entity('text_sensor/hr_scan_result'),result=controls.fresh()?String(d?.value??d?.state??''):'';
   const rows=new Map([['',L("profiles.hr_monitor_shared")]]),selected=monitor.options.length?monitor.value:(p.hr_monitor_mac??'');
   for(const line of result.split(';')){const [key,label]=line.split('|');if(hrMac.test(key)&&key!=='00:00:00:00:00:00')rows.set(key.toUpperCase(),label?`${label} · ${key.toUpperCase()}`:key.toUpperCase());}
   for(const key of [selected,p.hr_monitor_mac])if(key&&!rows.has(key))rows.set(key,key);
   const next=JSON.stringify([...rows]);if(next!==optionsKey){monitor.replaceChildren(...[...rows].map(([key,label])=>new Option(label,key)));monitor.value=selected;optionsKey=next;}
   scan.disabled=saving||uncertain||blocked()||!entity(scanKey)||result==='scanning'||(scanAt>0&&Date.now()-scanAt<1000);
   if(result==='scanning')info.textContent=L("settings.searching");else if(scanAt&&result==='none')info.textContent=L("settings.nothing_found_wear_the_strap_or");else if(result!=='scanning'&&info.textContent===L("settings.searching"))info.textContent=L("profiles.hr_monitor_hint");
  };
  scan.onclick=async()=>{if(scan.disabled||blocked())return;scanAt=Date.now();paintMonitor();try{const r=await controls.send('/button/'+encodeURIComponent(entity(scanKey).name)+'/press');if(!r.ok)throw Error();}catch{info.textContent=L("settings.no_connection");}paintMonitor();};
  monitor.append(new Option(L("profiles.hr_monitor_shared"),''));if(p.hr_monitor_mac){monitor.append(new Option(p.hr_monitor_mac,p.hr_monitor_mac));monitor.value=p.hr_monitor_mac;}
  scanTimer=setInterval(paintMonitor,350);dialog.addEventListener('close',()=>clearInterval(scanTimer),{once:true});queueMicrotask(paintMonitor);
 }
 const zones=el('button',L("profiles.hr_zones"));zones.type='button';zones.className='profile-zones';form.append(zones);
 function enterZones(){if(blocked()||api.data.active!==p.id){status.textContent=L("profiles.cannot_open_zones_wait_for_a_stopped");return;}onProfile(api.data.items.find(q=>q.id===p.id),true);dialog.close();openZones();}
 zones.onclick=()=>{if(saving||uncertain||blocked()){status.textContent=L("profiles.cannot_open_zones_yet_wait_for_a");return;}const dirty=initial!==snapshot()||!original;if(dirty&&!confirm(L("profiles.save_changes_and_open_this_user_s")))return;if(!dirty&&api.data.active===p.id){enterZones();return;}toZones=true;form.requestSubmit();if(!saving&&!uncertain)toZones=false;};
 const status=el('p');status.className='profile-editor-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');form.append(status);
 let saving=false,uncertain=false,toZones=false;const snapshot=()=>JSON.stringify([...defs.map(([k])=>form.elements[k].value),birth?.value,monitor?.value]);let initial=snapshot(),submittedBaseline=initial;
 const savingText=()=>L("profiles.saving_wait_for_the_response_before_closing");
 const transaction={get stayOpen(){return toZones;},accepted(){if(!toZones)saving=false;},confirmed(){initial=submittedBaseline;saving=false;uncertain=false;setBusy(false);status.textContent=L("profiles.applied_on_treadmill");if(toZones){toZones=false;if(dialog.open&&initial===snapshot())enterZones();}},checking(){saving=false;uncertain=true;setBusy(false);status.textContent=checkingText();},failed(text){toZones=false;saving=false;uncertain=true;setBusy(false);status.textContent=text;}};
 function setBusy(value){form.setAttribute('aria-busy',String(value));for(const [key] of defs)form.elements[key].disabled=value;if(birth)birth.disabled=value;if(monitor){monitor.disabled=value;scan.disabled=value||uncertain;}save.disabled=value||uncertain;if(del)del.disabled=value||uncertain||api.data.items.length===1;zones.disabled=value||uncertain;closeB.disabled=value;closeB.title=value?savingText():'';}
 function submit(items,active){if(saving)return;if(uncertain){status.textContent=L("profiles.previous_request_outcome_is_unknown_close_the");return;}if(blocked()){status.textContent=L("profiles.saving_is_unavailable_wait_for_connection_a");return;}submittedBaseline=snapshot();saving=true;setBusy(true);status.textContent=savingText();commit(items,active,transaction);}
 form.addEventListener('invalid',e=>{status.textContent=L("profiles.check_field")+(e.target===birth?L("profiles.birth_date"):defs.find(([key])=>key===e.target.name)?.[1])+L("profiles.")+e.target.validationMessage;},true);
 const save=el('button',L("profiles.save"));save.type='submit';save.className='profile-save';const actions=el('div');actions.className='profile-actions';actions.append(save);form.append(actions);form.onsubmit=e=>{e.preventDefault();paintBirth();if(!form.reportValidity())return;for(const [key,,options]of defs)p[key]=options&&typeof options[0]==='number'?Number(form.elements[key].value):form.elements[key].value.trim();if(!p.name||new TextEncoder().encode(p.name).length>60){form.elements.name.setCustomValidity(L("profiles.name_1_60_bytes"));form.reportValidity();form.elements.name.oninput=()=>form.elements.name.setCustomValidity('');return;}const latest=api.data.items.find(q=>q.id===p.id);if(latest)for(const key of profileFields.slice(5))p[key]=latest[key];if(latest&&birth&&!api.data.local_date)p.age=latest.age;if(birth){if(birth.value){p.birth_date=birth.value;const years=profileYears(birth.value,api.data.local_date);if(years>=16&&years<=100)p.age=years;}else delete p.birth_date;}if(monitor)p.hr_monitor_mac=monitor.value;const items=api.data.items.filter(q=>q.id!==p.id);items.push(p);submit(items,toZones?p.id:api.data.active);};dialog.append(form);
 let del=null;if(original){del=el('button',L("profiles.delete"));del.type='button';del.className='profile-delete';del.disabled=api.data.items.length===1;if(del.disabled)del.title=L("profiles.at_least_one_profile_is_required");del.onclick=()=>{if(saving||uncertain)return;if(blocked()){submit([],api.data.active);return;}if(!confirm(L("profiles.delete_user_shared_history_will_remain")))return;const items=api.data.items.filter(q=>q.id!==p.id);submit(items,api.data.active===p.id?items[0].id:api.data.active);};const deletion=el('div');deletion.className='profile-delete-group';deletion.append(del);actions.append(deletion);}const close=()=>{if(saving){status.textContent=savingText();return;}const dirty=initial!==snapshot();if(!dirty||confirm(uncertain?L("profiles.save_outcome_is_unknown_close_the_editor"):L("profiles.close_without_saving")))dialog.close();};const closeB=el('button',L("profiles.close"));closeB.type='button';closeB.className='profile-close';closeB.onclick=close;actions.append(closeB);dialog.oncancel=e=>{e.preventDefault();close();};dialog.showModal();
 }
 render();refresh();setInterval(refresh,2000);return {render};
}};
if(typeof module!=='undefined')module.exports={ProfileAPI,ProfilesUI,sameProfileStore,confirmsProfileStore,profileAgeLabel};
