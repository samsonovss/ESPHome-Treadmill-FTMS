'use strict';
// Real-data adapter for the embedded concept page. Reads firmware entities only; commands go through
// TreadmillControls (same safety rules as before). Card nudges (speed/incline ±) send Set Speed /
// Set Incline through controls.command(): allowed() already gates on a running belt, fresh state and
// board.mode==='manual' for speed, so the regulator modes keep their buttons disabled like the firmware guard.
const ConceptLive={api({controls,t,connecting=()=>false}){
 const ent=k=>controls.entities.get(k),val=k=>{const d=ent(k);if(d?._cached&&(k==='select/workout_program'||k==='select/map'))return null;return d?.value??d?.state;};
 const num=k=>{if(!controls.shown())return null;const d=ent(k);if(!d||d.value===''||d.value==null)return null;const v=Number(d.value);return Number.isFinite(v)?v:null;};
 const pulseMode=p=>['Pulse Zone','Fat Burn','Recovery run'].includes(p),mmss=s=>Math.floor(s/60)+':'+String(Math.round(s%60)).padStart(2,'0');
 const names={None:t('live.program_quick_start'),'Pulse Zone':t('live.program_hr_zone'),'Fat Burn':t('live.program_fat_burn'),'Recovery run':t('live.program_recovery'),HIIT:'HIIT',Fartlek:t('live.program_fartlek')};
 // Firmware: zone k spans 50+10(k−1) … 60+10(k−1) % of HRmax (or of the reserve above resting HR, Karvonen).
 // HRmax = formula by age/sex or the measured value. "Selected Data" publishes the selected zone.
 function hrModel(){const age=num('number/age'),male=val('select/gender')!=='Female';if(age==null)return null;const formula=male?214-0.8*age:209-0.7*age,man=num('number/hr_max_manual'),
  max=val('select/hr_max_mode')==='Manual'&&man>=120&&man<=230?man:formula,rest=num('number/resting_heart_rate'),karv=val('select/hr_zone_method')==='Karvonen'&&rest>=30&&rest<max-20,base=karv?rest:0;
  return {max,formula,rest:karv?rest:null,at:p=>Math.round(base+(max-base)*p)};}
 function zones(){const m=String(val('text_sensor/selected_data')??'').match(/Zone\s*(\d)\D+(\d+)\D+(\d+)/);if(!m)return null;const z=+m[1],lo=+m[2],hi=+m[3];if(z<1||z>5||!(hi>lo))return null;
  // Firmware "HR Zones" (max=…;rest=…;b=50…100 %): single source of the bounds; formula below only for older firmware.
  {const b=String(val('text_sensor/hr_zones')??'').match(/b=([\d.,]+)/)?.[1]?.split(',').map(Number);if(b?.length===6&&b.every(Number.isFinite))return {z,target:[b[z-1],b[z]],inner:b.slice(1,5),b};}
  const h=hrModel();if(h)return {z,target:[lo,hi],inner:[.6,.7,.8,.9].map(h.at),b:[.5,.6,.7,.8,.9,1].map(h.at)};const max=lo/(.5+(z-1)*.1);return {z,target:[lo,hi],inner:[.6,.7,.8,.9].map(f=>Math.round(max*f))};}
 const RL=typeof RoutesLib!=='undefined'?RoutesLib:null,builtins=()=>typeof MAP_PROFILES!=='undefined'?MAP_PROFILES.routes:{};
 // "Custom route" on the belt → the library route whose name was uploaded last (fallback: raw active points).
 function customName(){const a=RL?.active();if(!a)return null;const b=builtins(),l0=RL.byName(b),lib={...l0,...RL.zwByName({...b,...l0})};return Object.keys(lib).find(n=>n.slice(0,60)===a.name)??null;}
 function allRoutes(){const b=builtins();if(!RL)return b;if(['treadmill_real_grade_at_maximum','treadmill_real_grade_at_zero','treadmill_maximum_incline_level','board_max_incline'].every(k=>num('number/'+k)!=null))RL.setCal({real:1,g0:num('number/treadmill_real_grade_at_zero')??0,gmax:num('number/treadmill_real_grade_at_maximum')??15,max:num('number/treadmill_maximum_incline_level')??15,mstep:(()=>{const bm=num('number/board_max_incline'),ml=num('number/treadmill_maximum_incline_level'),d=bm&&ml>=1&&bm>ml?bm/ml:1;return Math.max(0.1,Math.round(10/d)/10);})() /* incline step = board step (Motor board → Incline step), 12.10 */});if(!RL.loaded())RL.load();RL.zwLoad();const l0=RL.byName(b),lib={...l0,...RL.zwByName({...b,...l0})},a=RL.active();const out={...b,...lib};if(a&&!customName())out[a.name+' (на дорожке)']={points:a.points,endKm:a.points.at(-1)[0],active:true};return out;}
 function route(){const m=controls.fresh()?val('select/map'):null;if(m===RL?.CUSTOM){RL.refreshActive();const n=customName(),a=RL.active();const r=n?allRoutes()[n]:null;return a?{name:n??a.name,points:a.points,geom:r?.geom??null,virtual:!!(r?.zwsaved||r?.zwrec||r?.cat),detail:r?.detail}:null;}
  const r=m&&m!=='None'?builtins()[m]:null;return r?{name:m,points:r.points}:null;}
 let latch=null, warmRoute=null, idleOffset=null, phaseReport=null, previousStatus=null, stoppedStatus=null;
 // Card nudge step: speed follows the handrail step entity (same 0.1 grid as Set Speed, fallback 0.5);
 // incline uses the Set Incline entity step (1 level).
 const nudgeStep=k=>{if(k!=='speed')return controls.traits(k)?.step??1;const hs=Number(ent('number/handrail_speed_step')?.value);return Number.isFinite(hs)&&hs>0?hs:0.5;};
 return {
  snapshot(){const fresh=controls.fresh(),p=fresh?val('select/workout_program'):null,r=route(),z=zones(),st0=controls.state(),running=st0==='running'||st0==='paused';
   // Firmware overwrites Set Warm-up/Run/Cool-down with REMAINING minutes while running, so latch the plan while stopped.
   const raw=k=>num('number/'+k)??0,t0=num('sensor/treadmill_time')??0,cur={'set_warm-up_time':raw('set_warm-up_time'),set_run_time:raw('set_run_time'),'set_cool-down_time':raw('set_cool-down_time'),hiit_cycles:raw('hiit_cycles')};
   if(!running||latch?.p!==p){latch=running?{p,v:{...cur,set_run_time:cur.set_run_time+t0/60}}:fresh?{p,v:cur}:null;
    /* 17.10: the firmware counts cycles / minutes DOWN while running — a page opened (or reloaded, iPad) mid-run must not take those as the plan: keep the plan latched at the start in localStorage */
    const at=Date.now()-t0*1000;try{if(running){const sv=JSON.parse(localStorage.getItem('tm.plan.latch')||'null');if(sv&&sv.p===p&&Math.abs(sv.at-at)<15000)latch.v={...latch.v,...sv.v};}else if(latch)localStorage.setItem('tm.plan.latch',JSON.stringify({p,at:Date.now(),v:latch.v}));}catch{}}
   else if(running&&t0<3){try{localStorage.setItem('tm.plan.latch',JSON.stringify({p,at:Date.now()-t0*1000,v:latch.v}));}catch{}}
   const n=k=>k in cur?(running&&latch?Math.max(latch.v[k],cur[k]):cur[k]):raw(k),warm=n('set_warm-up_time')*60,cool=n('set_cool-down_time')*60;
   // Route + pulse program = map workout (incline by map, speed by pulse): the route decides the layout.
   const byPulse=pulseMode(p);let mode=p==='HIIT'?'hiit':p==='Fartlek'?'fartlek':r?'map':byPulse?'pulse':'manual',total=null,hiit=null,sub='';
   if(mode==='hiit'){hiit={warm,hi:n('hiit_high_duration'),lo:n('hiit_low_duration'),cycles:n('hiit_cycles'),cool,low:n('hiit_low_speed'),high:n('hiit_high_speed'),manual:val('select/hiit_work_mode')==='Manual'};if(hiit.hi&&hiit.lo&&hiit.cycles){total=warm+hiit.cycles*(hiit.hi+hiit.lo)+cool;sub=t('live.hiit_summary',hiit.cycles,mmss(hiit.hi),mmss(hiit.lo),hiit.manual?t('live.speed_kmh',hiit.high):t('live.by_hr'),hiit.low);}else hiit=null;}
   else if(mode==='fartlek'){const g=String(val('text/fartlek_plan')??'').split(',').map(x=>x.split('/').map(Number)).filter(a=>a[0]>0&&a[1]>0);total=g.reduce((s,a)=>s+a[0],0)||null;sub=g.length?t('live.fartlek_summary',g.length,Math.min(...g.map(a=>a[1])),Math.max(...g.map(a=>a[1]))):t('live.no_plan');}
   else if(mode!=='map'){const run=n('set_run_time')*60;if(run)total=warm+run+(byPulse?cool:0);}   // route: length is in km — no time total (was 1:06:00 from the pulse program's Run Time)
   if(mode==='pulse')sub=z?t('live.pulse_target',z.z,z.target[0],z.target[1]):t('live.no_selected_data');
   if(mode==='map')sub=t('live.map_incline')+(byPulse?(z?t('live.map_hr',z.z,z.target[0],z.target[1]):t('live.hr_speed')):t('live.manual_speed'));if(mode==='manual')sub=fresh?t('live.manual_control'):connecting()?'':t('live.offline');
   const name=(p?names[p]??p:'—')+(r&&mode!=='map'?' · '+r.name:mode==='map'?' · '+r.name:'');
   // Real phase from firmware "Status" text sensor (remaining time is published by the firmware).
   const statusEntity=ent('text_sensor/status');
   if(!running){if(fresh&&previousStatus)stoppedStatus=previousStatus;phaseReport=null;previousStatus=null;}
   else if(statusEntity&&statusEntity!==stoppedStatus&&!statusEntity._cached)previousStatus=statusEntity;
   const rawStatus=statusEntity===stoppedStatus||statusEntity?._cached?'':String(val('text_sensor/status')??'');
   // Pause replaces Status, not the workout phase. Retain the report until Status is restored.
   const st=rawStatus==='Pause'&&phaseReport?phaseReport.status:rawStatus;
   const rem=x=>x?(+x[1])*60+(+x[2]):null;let phase=null,prem=null,wait=null,cycLeft=null;
   if(rawStatus==='Pause'&&phaseReport)({phase,prem,wait,cycLeft}=phaseReport);
   else if(/^Warm-up/.test(st)){phase='warm';prem=rem(st.match(/\((\d+):(\d+)\)/));const w=st.match(/Need (\d+)/);wait=/Wait pulse/.test(st)?'pulse':w?+w[1]:null;if(/Done/.test(st)){phase='run';prem=null;}}
   else if(/^Cool-down/.test(st)){phase='cool';prem=rem(st.match(/\((\d+):(\d+)\)/));if(/Done/.test(st))phase='done';}
   else if(/^(HIIT )?High |^Recovery /.test(st)){phase=/^Recovery /.test(st)?'rest':'work';prem=rem(st.match(/\((\d+):(\d+)\)\s*$/));const c=st.match(/C:(\d+)/);cycLeft=c?+c[1]:null;}
   else if(/^Fartlek \d+\/\d+ /.test(st)){phase=/ Fast /.test(st)?'work':'rest';prem=rem(st.match(/\((\d+):(\d+)\)\s*$/));}
   else if(/^Route: Running/.test(st)||mode==='map'&&/^(?:Route|Z\d+ \d+-\d+) · \d+(?:\.\d+)? km left$/.test(st))phase='run';
   else if(/^Fartlek: done/.test(st))phase='done';
   else if(/^HIIT/.test(st))phase='hiit';
   else if(/^Program: Done/.test(st))phase='done';
   else if(/(^|, )Z\d: .*\((\d+):(\d+)\)\s*$/.test(st)){phase='run';prem=rem(st.match(/\((\d+):(\d+)\)\s*$/));}
   else if(mode==='manual'&&/^Manual Mode \((\d+):(\d+)\)$/.test(st)){phase='run';prem=rem(st.match(/\((\d+):(\d+)\)$/));}
   // Running and Status arrive separately. Manual Mode itself can precede Warm-up.
   // Use the known start plan, then let explicit phase telemetry take precedence.
   if(running&&!phase&&/^(?:Idle|Manual Mode|)$/.test(st)){
    const warmKnown=num('number/set_warm-up_time')!=null;
    if(warmKnown&&warm>0&&(!phaseReport||phaseReport.starting)&&t0<warm){phase='warm';prem=warm-t0;}
    else if(mode==='manual'&&warmKnown&&(warm===0||phaseReport?.phase==='run'||
      (st===''&&phaseReport?.phase==='warm'&&!phaseReport.wait&&val('select/warm-up_mode')==='Time'&&t0>=warm))){
     phase='run';const run=n('set_run_time')*60;
     if(run>0&&(!warm||st===''))prem=Math.max(0,run-Math.max(0,t0-warm));
    }
   }
   if(running&&phase&&rawStatus!=='Pause')phaseReport={phase,prem,wait,cycLeft,status:st,starting:phase==='warm'&&!/^Warm-up/.test(st)};
   // Status and distance offset are separate events. After observing a route warm-up,
   // keep route progress at zero until its offset arrives, not just until Status changes.
   const offsetEntity=ent('sensor/route_km_offset'),offset=num('sensor/route_km_offset'),dist=num('sensor/treadmill_distance');
   if(fresh){
    if(!running||mode!=='map'){warmRoute=null;idleOffset=offsetEntity;}
    else if(phase==='warm'){
     warmRoute??={firstOffset:offsetEntity,moved:false};
     if(dist>0)warmRoute.moved=true;
    }
    if(warmRoute&&offset!=null&&!offsetEntity._cached&&offsetEntity!==idleOffset&&
       (offset>0||(offset===0&&dist===0&&!warmRoute.moved&&offsetEntity!==warmRoute.firstOffset))&&phase!=='warm')warmRoute=null;
   }
   const plan={warm,run:n('set_run_time')*60,cool};
   const hr=num('sensor/heart_rate');
   const notice=controls.notice?t(controls.notice):'';
   // warm-up pulse threshold (firmware: base + (max − base) × Warm-up Target HR %) from the HR Zones bounds b (50…100 %)
   const wuHr=(()=>{const b=String(val('text_sensor/hr_zones')??'').match(/b=([\d.,]+)/)?.[1]?.split(',').map(Number),pc=num('number/warm-up_target_hr')??60;return b?.length===6&&b.every(Number.isFinite)?Math.round(b[0]+(b[5]-b[0])*(pc-50)/50):null;})();
   return {connecting:connecting(),wuHr,routeKph:ent('sensor/treadmill_speed')?._cached?0:(num('sensor/treadmill_speed')??0),routeOff:offset??0,routeOffsetPending:!!warmRoute,warmUp:phase==='warm',state:controls.state()==='unknown'?'stopped':controls.state(),fresh,mode,byPulse,name,sub,total,zones:z,route:r?.points??null,routeGeom:r?.geom??null,routeVirtual:!!(r?.virtual||r?.zwsaved||r?.cat),motorTemp:num('sensor/motor'),minSave:num('number/min_workout_to_save'),freeRunAvail:!!ent('switch/free_running_mode'),freeRun:controls.fresh()&&[true,'ON'].includes(val('switch/free_running_mode')),beltPos:num('sensor/my_distance'),belt:{L:num('number/tm_length'),A:num('number/tm_accel'),D:num('number/tm_decel')},hrLink:controls.shown()?val('text_sensor/pulse_monitor'):null,appLink:controls.shown()?val('text_sensor/zwift'):null,btModel:controls.shown()?val('text_sensor/bt_model'):null,ftmsStatus:controls.shown()?val('text_sensor/ftms_status'):null,overheatLimit:num('number/overheat_stop_temperature'),routeDetail:r?.detail??null,routeName:r?.name??null,hiit,notice,noticeKey:controls.notice,status:st,phase,prem,wait,cycLeft,plan,phaseStart:num('sensor/phase_start'),
    sample:{t:num('sensor/treadmill_time'),hr:hr>0?hr:null,spd:num('sensor/treadmill_speed')??num('sensor/treadmill_speed_motor'),inc:num('sensor/treadmill_incline'),dist,cal:num('sensor/calories_burned')}};},
  libraryOwner:()=>window.treadmillHistoryOwner||'',
  programs:(()=>{const hc=typeof TreadmillHistory!=='undefined'?new TreadmillHistory.Client():null;return {
   cache:new Map(),rev:()=>num('sensor/programs_revision'),
   async list(){const owner=window.treadmillHistoryOwner;if(!owner)throw Error('profile');this.cache.clear();const l=JSON.parse(await hc.request('/api/programs/list',false)),out=[];for(const {id} of l.items||[]){const p=JSON.parse(await hc.request('/api/programs/file?id='+id,false));if(owner!==window.treadmillHistoryOwner)throw Error('owner_changed');out.push(p);}if(owner!==window.treadmillHistoryOwner)throw Error('owner_changed');return out;},
   async remove(id,owner=window.treadmillHistoryOwner){if(!owner||owner!==window.treadmillHistoryOwner)throw Error('owner_changed');const r=await hc.fetcher('/api/programs/delete?id='+encodeURIComponent(id),{method:'POST',headers:{'X-Library-Owner':owner}});if(!r.ok)throw Error('delete');}};})(),
  presets:(()=>{const hc=typeof TreadmillHistory!=='undefined'?new TreadmillHistory.Client():null;return {
   async get(kind){const owner=window.treadmillHistoryOwner;if(!owner)throw Error("profile");const d=JSON.parse(await hc.request('/api/presets?kind='+kind,false));if(owner!==window.treadmillHistoryOwner)throw Error("owner_changed");if(!d||!Array.isArray(d.items))throw Error('presets');return d.items;},
   async save(kind,items,owner=window.treadmillHistoryOwner){if(!owner||owner!==window.treadmillHistoryOwner)throw Error("owner_changed");const r=await hc.fetcher('/api/presets?kind='+kind,{method:'POST',headers:{'Content-Type':'application/json','X-Library-Owner':owner},body:JSON.stringify({items})});if(!r.ok)throw Error('presetsSave');}};})(),
  async achievements(owner){
   if(!owner||owner!==window.treadmillHistoryOwner)throw Error('owner_changed');
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
   try{const r=await fetch('/api/achievements',{cache:'no-store',signal:controller.signal,headers:{'X-Library-Owner':owner}});
    if(!r.ok)throw Error('achievements_unavailable');const result=await r.json();
    if(owner!==window.treadmillHistoryOwner)throw Error('owner_changed');return result;
   }finally{clearTimeout(timer);}
  },
  async goals(owner,item){
   if(!owner||owner!==window.treadmillHistoryOwner)throw Error('owner_changed');
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
   try{const r=await fetch('/api/presets?kind=goals',{cache:'no-store',signal:controller.signal,method:item?'POST':'GET',headers:{'X-Library-Owner':owner,...(item?{'Content-Type':'application/json'}:{})},...(item?{body:JSON.stringify({items:[item]})}:{})});
    if(owner!==window.treadmillHistoryOwner||!r.ok)throw Error('goals_unavailable');
    const d=await r.json();if(owner!==window.treadmillHistoryOwner)throw Error('owner_changed');return d;
   }finally{clearTimeout(timer);}
  },
  history:(()=>{const hc=typeof TreadmillHistory!=='undefined'?new TreadmillHistory.Client():null,num=v=>v===''||v==null?null:(Number.isFinite(+v)?+v:null);
   const parse=text=>{const lines=text.trim().split(/\r?\n/),head=lines.shift().split(','),ix=k=>head.indexOf(k);const keep=['status','incline_level','incline_pct','target_zone','zone'].map(ix),prev=[];/* compact CSV: empty = previous value */return lines.map(l=>{const c=l.split(',');for(const i of keep)if(i>=0){if(c[i]==='')c[i]=prev[i]??'';else prev[i]=c[i];}return c;}).filter(c=>c[ix('status')]!=='paused').map(c=>({t:num(c[ix('elapsed_s')])??num(c[ix('time_s')]),hr:(v=>v>0?v:null)(num(c[ix('heart_rate')])),spd:num(c[ix('speed_kmh')]),inc:num(c[ix('incline_level')])??num(c[ix('incline_pct')]),dist:num(c[ix('distance_km')]),cal:num(c[ix('calories')]),tz:num(c[ix('target_zone')]),zone:num(c[ix('zone')]),tm:num(c[ix('time_s')])??num(c[ix('elapsed_s')])})).filter(r=>r.t!=null);};
   return {
    meta:new Map(),
    // summaries=1 (new firmware) embeds each summary JSON in the list: one request instead of one per workout.
    listCache:null,
    async unchanged(){const s=await hc.check();const same=!!(this.listCache&&this.listCache.ids.every(id=>this.meta.has(id))&&s.history_token&&s.history_token===this.listCache.token);if(same)this.listCache.meta=new Map(this.meta);return same;},
    async ids(onPage){if(!hc)throw Error('historyError');const status=await hc.check(),token=status.history_token;
     if(token&&this.listCache?.token===token){this.meta=new Map(this.listCache.meta);await onPage?.([...this.listCache.ids],true);return [...this.listCache.ids];}
     const out=[],seen=new Set();this.meta.clear();let after='',descending=null;
     for(let i=0;i<2048;i++){
      const page=JSON.parse(await hc.request('/workouts/list?order=desc&'+(after?'after='+after+'&':'')+'limit=20&summaries=1',false));
      if(!page||!Array.isArray(page.items)||page.items.length>20||page.items.some(x=>!TreadmillHistory.validId(x.id)))throw Error('historyInvalid');
      if(descending===null)descending=page.order==='desc';else if(descending!==(page.order==='desc'))throw Error('historyInvalid');
      let previous=after;
      for(const x of page.items){if(seen.has(x.id)||(previous&&(descending?x.id>=previous:x.id<=previous)))throw Error('historyInvalid');previous=x.id;seen.add(x.id);
       // CSV-only remnants have no owner or totals. Keep validating the raw cursor,
       // but do not request a known missing JSON. Older servers omit this flag.
       if(x.summary_available===false&&!x.summary)continue;
       out.push(x.id);if(x.summary&&typeof x.summary==='object')this.meta.set(x.id,x.summary);}
      if(page.next!=null&&page.next!==''&&(!TreadmillHistory.validId(page.next)||(after&&(descending?page.next>=after:page.next<=after))||(previous&&(descending?page.next>previous:page.next<previous))))throw Error('historyInvalid');
      // Old firmware ignores order=desc: don't auto-open an old record mid-scan.
      const ids=descending?[...out]:[...out].reverse();await onPage?.(ids,descending||!page.next);
      if(!page.next){this.listCache=token?{token,ids:[...ids],meta:new Map(this.meta)}:null;return ids;}after=page.next;
     }throw Error('historyIncomplete');},
    async assign(id,profile){
      // One mutation only. A lost reply or a busy archive is not a failed write.
      await this.idle();
      let ack,failed=false;
      try{ack=await hc.request('/api/workouts/assign?id='+id+'&profile='+encodeURIComponent(profile),true,'POST');}catch{}
      for(let i=0;i<40;i++){
        await new Promise(r=>setTimeout(r,500));
        if(Number.isSafeInteger(ack?.job)&&ack.id===id){try{
          const j=await hc.request('/api/workouts/job?job='+ack.job);
          if(j.id===id&&j.operation==='assign'&&j.state==='failed')failed=true;
        }catch{}}
        // Read back even after success: this also waits for the worker's FS lease.
        let m;try{m=JSON.parse(await hc.file(id,'json'));}catch{continue;}
        if(m.id===id&&m.profile?.id===profile)return;
        if(failed)throw Error('assignment_failed');
      }
      throw Error('assignment_unconfirmed');
    },
    async summary(id){return JSON.parse(await hc.file(id,'json'));},
    async rows(id){return parse(await hc.file(id,'csv'));},
    async download(id,type){let content,mime='text/plain';if(type==='fit'){const sm=JSON.parse(await hc.file(id,'json'));content=TreadmillFit.build(TreadmillFit.parseCSV(await hc.file(id,'csv'),sm.interrupted===true),sm);mime='application/octet-stream';}else{/* compact CSV on the board → full CSV for the user (every cell filled) */const raw=await hc.file(id,'csv'),rows=TreadmillFit.parseCSV(raw),head=raw.slice(0,raw.indexOf('\n')).split(','),q=v=>/[",\n]/.test(v)?'"'+String(v).replace(/"/g,'""')+'"':v;content=head.join(',')+'\n'+rows.map(r=>head.map(k=>q(r[k]??'')).join(',')).join('\n')+'\n';mime='text/csv';}const url=URL.createObjectURL(new Blob([content],{type:mime})),a=document.createElement('a');a.href=url;a.download=id+'.'+type;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);},
    // Delete for good (12.10): move to the trash, then purge the files. Old firmware has no purge — then it just stays in the trash.
    async trash(id){await this.op(id,'purge');},   // delete = purge in one step (12.10)
    // The recorder answers 500 "archive_busy" for ~1–3 s after each job: retry instead of failing a bulk delete (12.10).
    async idle(){for(let i=0;i<60;i++){try{const s=JSON.parse(await hc.request('/workouts/status',false));if(s&&s.state==='idle'&&!s.recording)return;}catch{}await new Promise(r=>setTimeout(r,500));}},
    // wait until the recorder is idle before each request — no 409/500 "archive_busy" storm in the log (12.10)
    async op(id,operation){let last;for(let i=0;i<10;i++){await this.idle();try{return await hc.mutate(id,operation);}catch(e){last=e;if(e.message==='historyOperationFailed')throw e;await new Promise(r=>setTimeout(r,2000));}}throw last;},
    // Workouts hidden by the old "soft" delete: list the trash and purge each (12.10).
    async trashIds(){if(!hc)return [];await hc.check();const out=[];let after='';for(let i=0;i<50;i++){let page;for(let k=0;;k++){try{page=JSON.parse(await hc.request('/api/workouts/trash/list?'+(after?'after='+after+'&':'')+'limit=20',false));break;}catch(e){if(k>=15)throw e;await new Promise(r=>setTimeout(r,700));}}const it=Array.isArray(page?.items)?page.items:[];for(const x of it)if(TreadmillHistory.validId(x.id))out.push(x.id);if(!page.next||!it.length)break;after=page.next;}return out;},
    async purge(id){await this.op(id,'purge');},
    async setMinSave(m){const r=await controls.send('/number/'+encodeURIComponent('Min Workout To Save')+'/set?value='+m);if(!r.ok)throw Error('rejected');},
    minSaveSec(){const d=ent('number/min_workout_to_save');const v=Number(d?.value??d?.state);return Number.isFinite(v)?v*60:120;}};})(),
  // Program setup: current firmware values + traits; apply writes only while stopped, never starts the belt.
  settings(){const tr=k=>{const d=ent(k);if(!d)return null;const r=[d.min_value,d.max_value,d.step].map(Number);return r.every(Number.isFinite)&&r[2]>0?{min:r[0],max:r[1],step:r[2]}:null;},opts=k=>{const d=ent(k),o=d?.option??d?.options;return Array.isArray(o)?o:[];},v=k=>{const x=val(k);return x==null?null:x;};
   const keys={run:'number/set_run_time',warm:'number/set_warm-up_time',cool:'number/set_cool-down_time',rwarm:'number/set_warm-up_time',rcool:'number/set_cool-down_time',hi:'number/hiit_high_duration',lo:'number/hiit_low_duration',low:'number/hiit_low_speed',high:'number/hiit_high_speed',cycles:'number/hiit_cycles'},out={fplan:v('text/fartlek_plan'),fname:v('text/fartlek_name'),program:v('select/workout_program'),zone:v('select/heart_rate_zone'),map:(m=>m===RL?.CUSTOM?(RL.refreshActive(),customName()??m):m)(v('select/map')),programs:opts('select/workout_program'),zones:opts('select/heart_rate_zone'),maps:opts('select/map'),hiitMode:v('select/hiit_work_mode'),rwMode:v('select/warm-up_mode'),rcMode:v('select/cool-down_mode'),hiitModes:opts('select/hiit_work_mode'),traits:{},keys};
   for(const [k,key]of Object.entries(keys)){out[k]=num(key);out.traits[k]=tr(key);}return out;},
  canApply:()=>controls.fresh()&&controls.state()==='stopped'&&!controls.pending.size,
  async apply(list){const scope=RL?.scope();if(!controls.fresh()||controls.state()!=='stopped')throw Error(t('live.must_stop'));for(let [key,value]of list){if(RL)RL.checkScope(scope);if(key==='select/map'&&RL&&value!=='None'&&!builtins()[value]){const r=allRoutes()[value];if(r?.cat){await RL.upload({name:value,geom:await RL.zwGeom(r.cat),detail:10,intensity:1},scope);}else{if(!r?.custom)throw Error(t('live.route_missing'));await RL.upload({...RL.get(r.custom),name:value},scope);}value=RL.CUSTOM;}if(RL)RL.checkScope(scope);const d=ent(key);if(!d)throw Error(t('live.missing_entity',key));const path='/'+d.domain+'/'+encodeURIComponent(d.name)+'/set?'+(d.domain==='select'?'option=':'value=')+encodeURIComponent(value);const r=await controls.send(path);if(!r.ok)throw Error('HTTP '+(r.status??''));await new Promise(res=>setTimeout(res,60));}},
  // Whole current workout from the recorder's PSRAM buffer (new firmware); null on old firmware.
  async live(){const rows=[];let from=0,meta=null;for(let i=0;i<20;i++){const c=new AbortController(),tm=setTimeout(()=>c.abort(),10000);let j;try{const r=await fetch('/api/workouts/live?from='+from,{cache:'no-store',signal:c.signal});if(!r.ok)return null;j=await r.json();}catch{return null;}finally{clearTimeout(tm);}
    meta=j;if(!Array.isArray(j.rows))return null;for(const x of j.rows)if(Array.isArray(x)&&!x[7])rows.push({t:x[1],hr:x[2]>0?x[2]:null,spd:x[3],inc:x[4],dist:x[5],cal:x[6]});from+=j.rows.length;if(!j.rows.length||from>=j.total)break;}return {id:meta?.id,active:!!meta?.active,rows};},
  routes:allRoutes,routesLib:RL,
  can:k=>controls.allowed(k),command:k=>controls.command(k),
  // RunFree: firmware switch remembers the previous mode (e.g. pulse) and restores it when turned off; from STOP it starts free running.
  async freeRun(on){const d=ent('switch/free_running_mode');if(!d||!controls.fresh()||controls.state()==='paused')return false;try{/* 16.10: from STOP the switch alone doesn't move the belt (firmware marks Free Run active before its start block) — start like ▶ first, then switch on (Nextion does switch + start_manual) */if(on&&controls.state()==='stopped'){if(!await controls.command('start'))return false;await new Promise(r=>setTimeout(r,1500));}const r=await controls.send('/switch/'+encodeURIComponent(d.name)+(on?'/turn_on':'/turn_off'));return !!r.ok;}catch{return false;}},
  canNudge:k=>controls.allowed(k)&&!!controls.traits(k),
  nudgePendingOther:k=>controls.fresh()&&controls.state()==='running'&&!!controls.traits(k)&&controls.entities.has('sensor/treadmill_'+k)&&(k!=='speed'||controls.board.mode==='manual')&&controls.pending.size>0&&[...controls.pending.keys()].every(x=>['speed','incline'].includes(x)&&x!==k),
  nudge:(k,dir)=>{const tr=controls.traits(k);if(!tr||!controls.allowed(k))return;
   // Base on the in-flight target when one is pending (rapid clicks stack), else the live sensor, else the set entity.
   const pend=controls.pending.get(k);
   let cur=pend?pend.value:Number(ent('sensor/treadmill_'+k)?.value);
   if(!Number.isFinite(cur))cur=Number(ent('number/set_'+k)?.value);
   if(!Number.isFinite(cur))cur=tr.min;
   const st=nudgeStep(k);
   let n=Math.round((cur-tr.min)/tr.step)+Math.round(dir*st/tr.step);
   let v=tr.min+n*tr.step;
   v=Math.min(tr.max,Math.max(tr.min,v));
   controls.command(k,+(+v).toFixed(4));}};
}};
