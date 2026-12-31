'use strict';
// Device settings: firmware entities grouped into cards. Values live on the board (restore_value);
// edits are sent one at a time, only on a fresh, stopped belt. Telemetry confirms the value.
// Keep the latest display release and request budget across page reloads at this origin.
const NEXTION_CHECK_INTERVAL=6*60*60*1000;
function compareNextionVersions(x,y){
 const a=String(x).split('.').map(Number),b=String(y).split('.').map(Number);
 for(let i=0;i<3;i++){const delta=(a[i]||0)-(b[i]||0);if(delta)return delta;}return 0;
}
function makeNextionReleaseCheck({read,write,request,allowed,now=Date.now}){
 const version=/^\d+(?:\.\d+){0,2}$/;
 let data={at:null,until:0,latest:'',failed:false},busy=false;
 function restore(){try{const d=read();if(Number.isFinite(d?.at)&&(data.at===null||d.at>=data.at))data={
  at:d.at,until:Number.isFinite(d.until)?d.until:0,latest:version.test(d.latest)?d.latest:'',failed:d.failed===true};}catch{}}
 function save(){try{write(data);}catch{}}
 restore();
 function mayCheck(manual){const t=now();return !busy&&allowed()&&t>=data.until&&(data.at===null||t-data.at>=(manual?60000:NEXTION_CHECK_INTERVAL));}
 return {status:()=>({...data,busy}),canCheckManually:()=>mayCheck(true),async check(manual=false){
  if(!mayCheck(manual))return false;
  restore();if(!mayCheck(manual))return false;
  busy=true;data={...data,at:now()};save();
  try{
   const r=await request();if(!r.ok){
    const retry=r.headers.get('Retry-After'),remaining=r.headers.get('X-RateLimit-Remaining');
    const retryAt=retry?(/^\d+$/.test(retry)?now()+Number(retry)*1000:Date.parse(retry)):0;
    const reset=remaining==='0'?Number(r.headers.get('X-RateLimit-Reset'))*1000:0;
    const until=Math.max(retryAt||0,reset||0);
    if(until>now())data.until=until;
    else if(r.status===403||r.status===429)data.until=now()+NEXTION_CHECK_INTERVAL;
    throw new Error('Release check failed');
   }
   const releases=await r.json();let latest='';
   for(const release of releases){const m=/^display-v(\d+(?:\.\d+){0,2})$/.exec(release.tag_name||'');if(m&&!release.draft&&(!latest||compareNextionVersions(m[1],latest)>0))latest=m[1];}
   if(!latest)throw new Error('No display release');
   data={...data,latest,failed:false,until:0};
  }catch{data.failed=true;}finally{save();busy=false;}
  return true;
 }};
}
function readBeltCalibration(raw){
 const [phase,...fields]=String(raw??'').split('|');
 if(['front','rear'].includes(phase)&&fields.length===1&&/^(?:[0-9]|[12][0-9]|30)$/.test(fields[0]))return {phase,left:Number(fields[0])};
 if(phase==='done'&&fields.length===4&&fields.every(v=>/^\d{1,3}$/.test(v))){const [length,accel,decel,defaults]=fields.map(Number);if(length>=80&&length<=140&&accel>=20&&accel<=60&&decel>=60&&decel<=90&&defaults<=1)return {phase,length,accel,decel,defaults};}
 if(!fields.length&&['idle','finishing','stopping','stopped','failed','blocked_busy','blocked_overheat'].includes(phase))return {phase};
 return {phase:'unknown'};
}
function beltCalibrationInFlight(phase){return ['front','rear','finishing','stopping'].includes(phase);}
function beltCalibrationView(board,pending,fresh,now){
 if(!fresh)return 'offline';
 if(!pending)return board.phase;
 const moving=beltCalibrationInFlight(board.phase);
 if(pending.kind==='start'&&(moving||board.phase!=='unknown'&&board.phase!==pending.before))return board.phase;
 if(pending.kind==='stop'&&!moving&&['stopped','done','failed'].includes(board.phase)&&board.phase!==pending.before)return board.phase;
 return now>=pending.until?'uncertain':pending.kind==='start'?'starting':'stopping';
}
const DeviceSettings={mount({root,controls,t,lang}){
 const SVG=p=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+p+'</svg>';
 const W=(id,...args)=>id?UIStrings.text(lang(),id,...args):'',key=(d,n)=>d+'/'+n.toLowerCase().replaceAll(' ','_'),ent=(d,n)=>controls.entities.get(key(d,n));
 const personal={'Age':'age','Gender':'gender','HR Max Mode':'hr_max_mode','HR Max Manual':'hr_max_manual','Resting Heart Rate':'resting_heart_rate','HR Zone Method':'hr_zone_method'};
 const val=(d,n)=>{if(profileSync&&personal[n])return selectedProfile?.[personal[n]]??null;if(!controls.shown())return null;const e=ent(d,n);return e?(e.value??e.state):null;},numv=(d,n)=>{const v=val(d,n);return v===''||v==null||!Number.isFinite(+v)?null:+v;};
 // ---- Heart-rate model (mirrors firmware update_heart_rate_zones) ----
 const ZN=[["settings.zone.1.name","settings.zone.1.description"],["settings.zone.2.name","settings.zone.2.description"],["settings.zone.3.name","settings.zone.3.description"],["settings.zone.4.name","settings.zone.4.description"],["settings.zone.5.name","settings.zone.5.description"]];
 const ZC=['var(--blue-63)','var(--z2)','var(--amber-55a)','var(--orange-55)','var(--red-57)'];
 function hr(){const age=numv('number','Age'),male=val('select','Gender')!=='Female';if(age==null)return null;const formula=Math.round(male?214-0.8*age:209-0.7*age),man=numv('number','HR Max Manual'),
  manual=val('select','HR Max Mode')==='Manual'&&man>=120&&man<=230,max=manual?man:formula,rest=numv('number','Resting Heart Rate'),karv=val('select','HR Zone Method')==='Karvonen'&&rest>=30&&rest<max-20,base=karv?rest:0;
  return {age,male,formula,manual,max,rest,karv,b:[.5,.6,.7,.8,.9,1].map(p=>Math.round(base+(max-base)*p)),zone:+(val('select','Heart Rate Zone')??0)};}
 const LBL={Formula:"settings.option.formula",Manual:"settings.option.manual",Percent:"settings.option.percent",Karvonen:"settings.option.karvonen",Male:"settings.option.male",Female:"settings.option.female",Slow:"settings.option.slow",Hold:"settings.option.hold"};
 const optLabel=v=>Object.hasOwn(LBL,v)?W(LBL[v]):v;
 // [domain, entity, label key, unit key, readOnly, hint key, {show, hidden}] · {sec:key} · {custom:name}
 const G=[
  ['profile','<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',"settings.tab.profile","settings.tab.profile.description",[
   {custom:'tz'}]],
  ['hr','<path d="M4 20V14M9 20V10M14 20V6M19 20V3"/>',"settings.tab.hr","settings.tab.hr.description",[
   {custom:'zones'},
   {sec:"settings.hr.sec.max_heart_rate"},
   ['select','HR Max Mode',"settings.entity.hr_max_mode.label",'',0,"settings.entity.hr_max_mode.hint"],
   {custom:'maxinfo'},
   ['number','HR Max Manual',"settings.entity.hr_max_manual.label","settings.unit.row_bpm",0,"settings.entity.hr_max_manual.hint",{show:()=>val('select','HR Max Mode')==='Manual'}],
   {custom:'scan'},
   {sec:"settings.hr.sec.zone_method"},
   ['select','HR Zone Method',"settings.entity.hr_zone_method.label",'',0,"settings.entity.hr_zone_method.hint"],
   ['number','Resting Heart Rate',"settings.entity.resting_heart_rate.label","settings.unit.row_bpm",0,"settings.entity.resting_heart_rate.hint",{show:()=>val('select','HR Zone Method')==='Karvonen'}],
   ['select','Heart Rate Zone',"settings.entity.heart_rate_zone.label",'',0,'',{hidden:true}],
   ]],
  ['pulse','<path d="M3 12h4l2-5 4 10 2-5h6"/>',"settings.tab.pulse","settings.tab.pulse.description",[
   {tab:"settings.pulse.tab.program"},
   ['number','Pulse Adjust Interval',"settings.entity.pulse_adjust_interval.label","settings.unit.row_seconds",0,"settings.entity.pulse_adjust_interval.hint"],
   ['select','No Pulse Action',"settings.entity.no_pulse_action.label",'',0,"settings.entity.no_pulse_action.hint"],
   {tab:"settings.pulse.tab.warm_up"},
   ['number','Warm-up Target HR',"settings.entity.warm_up_target_hr.label","settings.unit.percent",0,"settings.entity.warm_up_target_hr.hint"],
   ['number','Warm-up Start Speed',"settings.entity.warm_up_start_speed.label","settings.unit.row_km_h",0,"settings.entity.warm_up_start_speed.hint"],
   ['number','Warm-up End Speed',"settings.entity.warm_up_end_speed.label","settings.unit.row_km_h",0,"settings.entity.warm_up_end_speed.hint"],
   ['number','Warm-up Speed Step',"settings.entity.warm_up_speed_step.label","settings.unit.row_km_h",0,"settings.entity.warm_up_speed_step.hint"],
   ['number','Warm-up Step Interval',"settings.entity.warm_up_step_interval.label","settings.unit.row_seconds",0,"settings.entity.warm_up_step_interval.hint"],
   ['number','Warm-up Max Speed',"settings.entity.warm_up_max_speed.label","settings.unit.row_km_h",0,"settings.entity.warm_up_max_speed.hint"],
   ['number','Warm-up Extra Step',"settings.entity.warm_up_extra_step.label","settings.unit.row_km_h",0,"settings.entity.warm_up_extra_step.hint"],
   ['number','Warm-up No Pulse Stop',"settings.entity.warm_up_no_pulse_stop.label","settings.unit.row_seconds",0,"settings.entity.warm_up_no_pulse_stop.hint"],
   {custom:'wudef'},
   {tab:"settings.pulse.tab.cool_down"},
   ['number','Cool-down Target HR',"settings.entity.cool_down_target_hr.label","settings.unit.percent",0,"settings.entity.cool_down_target_hr.hint"],
   ['number','Cool-down Step Interval',"settings.entity.cool_down_step_interval.label","settings.unit.row_seconds",0,"settings.entity.cool_down_step_interval.hint"],
   ['number','Cool-down Big Step',"settings.entity.cool_down_big_step.label","settings.unit.row_km_h",0,"settings.entity.cool_down_big_step.hint"],
   ['number','Cool-down Small Step',"settings.entity.cool_down_small_step.label","settings.unit.row_km_h",0,"settings.entity.cool_down_small_step.hint"],
   ['number','Cool-down Big Step Above',"settings.entity.cool_down_big_step_above.label","settings.unit.row_bpm",0,"settings.entity.cool_down_big_step_above.hint"],
   ['number','Cool-down Min Speed',"settings.entity.cool_down_min_speed.label","settings.unit.row_km_h",0,"settings.entity.cool_down_min_speed.hint"],
   ['number','Cool-down Hold At Min',"settings.entity.cool_down_hold_at_min.label","settings.unit.row_seconds",0,"settings.entity.cool_down_hold_at_min.hint"],
   {custom:'cddef'}]],
  ['hrm','<path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z"/>',"settings.tab.hrm","settings.tab.hrm.description",[
   {custom:'hrmon'},
   {sec:"settings.hrm.sec.signal_check"},
   {custom:'hrtest'}]],
  ['speed','<path d="M12 14l4-4"/><path d="M3.3 17a9 9 0 1 1 17.4 0"/>',"settings.tab.speed","settings.tab.speed.description",[
   {sec:"settings.speed.sec.belt"},
   ['select','Acceleration Profile',"settings.entity.acceleration_profile.label",'',0,"settings.entity.acceleration_profile.hint"],
   ['switch','Speed Correction Mode',"settings.entity.speed_correction_mode.label",'',0,"settings.entity.speed_correction_mode.hint"],
   ['select','Speed Correction Profile',"settings.entity.speed_correction_profile.label",'',0,"settings.entity.speed_correction_profile.hint"],
   ['sensor','Treadmill Speed Motor',"settings.entity.treadmill_speed_motor.label","settings.unit.row_km_h",1,'',{dec:1}],
   ['sensor','Treadmill Speed',"settings.entity.treadmill_speed.label","settings.unit.row_km_h",1,'',{dec:1}],
   {sec:"settings.speed.sec.fc_33_speed_sensor"},
   {custom:'sensorpick'},
   {sec:"settings.speed.sec.mechanics"},
   {custom:'geometry'}]],
  ['belt','<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M7 8h10M7 15h10"/>',"settings.tab.belt","settings.tab.belt.description",[
   {custom:'belt'},
   {sec:"settings.belt.sec.runfree"},{custom:"runfreeStart"},
   ['number','Free Run Step',"settings.entity.free_run_step.label","settings.unit.row_km_h",0,"settings.entity.free_run_step.hint"],
   ['number','Free Run Accel Delay',"settings.entity.free_run_accel_delay.label","settings.unit.row_seconds",0,"settings.entity.free_run_accel_delay.hint"],
   {sec:"settings.belt.sec.zones"},
   ['number','TM Length',"settings.entity.tm_length.label","settings.unit.row_cm",0,"settings.entity.tm_length.hint"],
   ['number','TM Accel',"settings.entity.tm_accel.label","settings.unit.row_cm",0,"settings.entity.tm_accel.hint"],
   ['number','TM Decel',"settings.entity.tm_decel.label","settings.unit.row_cm",0,"settings.entity.tm_decel.hint"]]],
  ['incline','<path d="M2 20l7-12 4 6 3-4 6 10z"/>',"settings.tab.incline","settings.tab.incline.description",[
   ['number','Treadmill Real Grade At Zero',"settings.entity.treadmill_real_grade_at_zero.label","settings.unit.percent",0,"settings.entity.treadmill_real_grade_at_zero.hint"],
   ['number','Treadmill Real Grade At Maximum',"settings.entity.treadmill_real_grade_at_maximum.label","settings.unit.percent",0,"settings.entity.treadmill_real_grade_at_maximum.hint"],
   {custom:'inccalc'},
   {sec:"settings.incline.fold.advanced"},
   ['number','Treadmill Maximum Incline Level',"settings.entity.treadmill_maximum_incline_level.label",'',0,"settings.entity.treadmill_maximum_incline_level.hint"]]],
  ['handrail','<rect x="9" y="3" width="6" height="18" rx="3"/><path d="M12 7v4M10 9h4M10 16h4"/>',"settings.tab.handrail","settings.tab.handrail.description",[
   ['number','Handrail Speed Step',"settings.entity.handrail_speed_step.label","settings.unit.row_km_h",0,"settings.entity.handrail_speed_step.hint"],
   ['number','Handrail Incline Step',"settings.entity.handrail_incline_step.label","settings.unit.row_level",0,"settings.entity.handrail_incline_step.hint"]]],
  ['zwift','<path d="M5 5h14L5 19h14"/>',"settings.tab.zwift","settings.tab.zwift.description",[
   {custom:'zwid'},
   {sec:"settings.zwift.sec.setup"},
   ['switch','Zwift Auto Incline',"settings.entity.zwift_auto_incline.label",'',0,"settings.entity.zwift_auto_incline.hint"],
   ['number','Zwift Incline Intensity',"settings.entity.zwift_incline_intensity.label","settings.unit.percent",0,"settings.entity.zwift_incline_intensity.hint"],
   {sec:"settings.zwift.sec.live"},
   ['text_sensor','Zwift',"settings.entity.zwift.label",'',1,"settings.entity.zwift.hint"],
   ['sensor','Zwift Requested Incline',"settings.entity.zwift_requested_incline.label","settings.unit.percent",1,"settings.entity.zwift_requested_incline.hint"],
   ['sensor','Zwift Mapped Treadmill Incline',"settings.entity.zwift_mapped_treadmill_incline.label",'',1,"settings.entity.zwift_mapped_treadmill_incline.hint"],
   ['sensor','Treadmill Incline',"settings.entity.treadmill_incline.label",'',1,"settings.entity.treadmill_incline.hint"]]],
  ['board','<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 6V3M12 6V3M16 6V3M8 21v-3M12 21v-3M16 21v-3"/>',"settings.tab.board","settings.tab.board.description",[
   {custom:'board'},
   {custom:'boardeng'},
   {custom:'motorfmt'},
   {custom:'motorcmd'},
   {custom:'listen'},
   {custom:'incstep'}]],
  ['consoles','<rect x="2" y="4" width="20" height="14" rx="3"/><path d="M6 8h12v3H6zM6 14.5h2m8 0h2M9 21h6m-3-3v3"/><circle cx="12" cy="14.5" r=".75"/>',"settings.tab.consoles","settings.tab.consoles.description",[
   ['switch','YPOO Console',"settings.ypoo.label",'',0,"settings.ypoo.hint"]]],
  ['safety','<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/>',"settings.tab.safety","settings.tab.safety.description",[
   {sec:"settings.safety.sec.vl53l1x_tof400c_position_sensor"},
   ['switch','Safety stop',"settings.entity.safety_stop.label",'',0,"settings.entity.safety_stop.hint"],
   {sec:"settings.safety.sec.motor_temperature_sensor_ds18b20"},
   ['switch','Overheat stop',"settings.entity.overheat_stop.label",'',0,"settings.entity.overheat_stop.hint"],
   ['number','Overheat Stop Temperature',"settings.entity.overheat_stop_temperature.label","settings.unit.celsius",0,"settings.entity.overheat_stop_temperature.hint"],
   ['number','Motor Temp Fault Reads',"settings.entity.motor_temp_fault_reads.label",'',0,"settings.entity.motor_temp_fault_reads.hint"],
   ['sensor','Motor Temp Read Errors',"settings.entity.motor_temp_read_errors.label",'',1,"settings.entity.motor_temp_read_errors.hint"],
   {custom:'motortemp'}]],
  ['display','<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',"settings.tab.display","settings.tab.display.description",[
   ['number','Display Brightness',"settings.entity.display_brightness.label","settings.unit.percent",0,"settings.entity.display_brightness.hint",{slider:1,cur:['sensor','Brightness Slider']}],
   ['switch','Disp. auto on-off',"settings.entity.disp_auto_on_off.label",'',0,"settings.entity.disp_auto_on_off.hint"],
   {sec:"settings.display.sec.position_scale_vl53l1x_tof400c_sensor"},['number','TM slider min',"settings.entity.tm_slider_min.label","settings.unit.row_cm",0,"settings.entity.tm_slider_min.hint"],['number','TM slider max',"settings.entity.tm_slider_max.label","settings.unit.row_cm",0,"settings.entity.tm_slider_max.hint"]]],
  ['conn','<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4"/>',"settings.tab.conn","settings.tab.conn.description",[
   {sec:"settings.conn.sec.about"},
   {custom:'about'},
   {sec:"settings.conn.sec.about_the_project"},
   {custom:'proj'}]],
  ['maintenance','<path d="M14 6a5 5 0 0 0-6 6L3 17a2 2 0 0 0 4 4l5-5a5 5 0 0 0 6-6l-3 3-4-4 3-3z"/>',"settings.tab.maintenance","settings.tab.maintenance.description",[{custom:'maintenance'}]],
  ['diag','<path d="M3 12h4l3-8 4 16 3-8h4"/>',"settings.tab.diag","settings.tab.diag.description",[
   {custom:'diag'}]],
  ['agents','<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4M9 14h.01M15 14h.01M9 17h6"/>',"settings.tab.agents","settings.tab.agents.description",[
   {custom:'mcp'}]]];
 const SH=(n,h)=>{if(n.__h!==h){n.__h=h;n.innerHTML=h;}};const ST=(n,t)=>{t=String(t??'');if(n.textContent!==t)n.textContent=t;}; // keep text selection: write only on change (12.10)
const el=(tag,cls,html)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(html!=null)n.innerHTML=html;return n;};
 const TXT=[],tx=(n,id,...args)=>{TXT.push([n,id,args]);return n;};
 const LK='tm.settings.tab';let active=(()=>{try{const v=localStorage.getItem(LK);return v==='user'?'hr':v==='fc33'?'speed':v||'hr';}catch{return 'hr';}})(),busy=false;
 const wrap=el('div','ds'),banner=el('div','ds-banner'),tabs=el('nav','ds-tabs'),body=el('div','ds-body');root.prepend(wrap);wrap.append(banner,tabs,body);

 let selectedProfile=null,profileReady=false,profileSync=false;
 const beltEntity=()=>ent('text_sensor','Belt Calibration Status');
 const readCal=()=>readBeltCalibration(beltEntity()?.value??beltEntity()?.state);
 const beltSettings=new Set(['Free Run Step','Free Run Accel Delay','TM Length','TM Accel','TM Decel']);
 let calibrationPending=null;
 const calibrationLocked=()=>!!calibrationPending||beltCalibrationInFlight(readCal().phase);
 const canEdit=row=>(!beltSettings.has(row?.f?.[1])||!calibrationLocked())&&controls.fresh()&&!busy&&(!['HR Max Mode','HR Max Manual','HR Zone Method','Resting Heart Rate','Heart Rate Zone'].includes(row?.f?.[1])||(profileReady&&!profileSync))&&(controls.state()==='stopped'||!!row?.opt?.live); // live rows (Speed tab, 12.10) editable while running
 const rows=[],cards={},customs={},painters=[];
 async function send(row,v){const d=ent(row.f[0],row.f[1]);if(!d||!canEdit(row))return false;busy=true;row.state='busy';row.msg='';paint();let ok=false;
  try{const base='/'+d.domain+'/'+encodeURIComponent(d.name),r=await controls.send(row.f[0]==='switch'?base+(v?'/turn_on':'/turn_off'):base+'/set?'+(row.f[0]==='select'?'option=':'value=')+encodeURIComponent(v));
   if(r.ok){ok=true;row.state='ok';setTimeout(()=>{if(row.state==='ok'){row.state='';paint();}},2500);}else{row.state='err';row.msg=W("settings.rejected_by_the_treadmill");}}
  catch{row.state='err';row.msg=W("settings.unconfirmed_check_the_value");}
  finally{busy=false;row.dirty=false;paint();}return ok;}
 const rowOf=n=>rows.find(r=>r.f[1]===n);
 function mkRow(f,list,info){const [dom,name,label,unitKey,ro,hint='',opt={}]=f;const row={f,opt,state:'',msg:'',dirty:false};
  if(ro){const c=el('div','ds-chip');row.val=el('b');c.append(tx(el('span'),label),row.val);row.box=c;info.append(c);rows.push(row);return;}
  const r=el('div','ds-row'),txt=el('div','ds-txt');txt.append(tx(el('label'),label),row.hint=el('small'));row.hintKey=hint;
  const ctl=el('div','ds-ctl');row.stat=el('span','ds-stat');
  if(dom==='switch'){row.tg=el('button','ds-tg');row.tg.setAttribute('role','switch');row.tg.onclick=()=>send(row,!row.tg.classList.contains('on'));ctl.append(row.tg);}
  else if(opt.slider){row.rg=el('input','ds-range');row.rg.type='range';row.rv=el('b','ds-rv');row.rg.oninput=()=>{row.dirty=true;const unit=W(unitKey);row.rv.textContent=row.rg.value+(unit?' '+unit:'');};row.rg.onchange=()=>send(row,+row.rg.value);ctl.append(row.rg,row.rv);}
  else if(dom==='select'){row.seg=el('div','ds-seg');row.sel=el('select','ds-select');row.sel.onchange=()=>send(row,row.sel.value);ctl.append(row.seg,row.sel);}
  else{const st=el('div','ds-step'),minus=el('button','ds-pm','−'),plus=el('button','ds-pm','+'),inp=el('input');inp.type='number';inp.inputMode='decimal';const u=tx(el('span','ds-unit'),unitKey);
   const commit=()=>{if(!row.dirty)return;const d=ent(dom,name);if(!d)return;let v=+inp.value;if(inp.value===''||!Number.isFinite(v)){row.state='err';row.msg=W("settings.enter_a_number");paint();return;}
    const lo=+d.min_value,hi=+d.max_value,s=+d.step;if(Number.isFinite(lo)&&v<lo||Number.isFinite(hi)&&v>hi){row.state='err';row.msg=W("settings.allowed_0_1",lo,hi);paint();return;}
    if(s>0)v=+(Math.round(v/s)*s).toFixed(6);send(row,v);};
   const bump=k=>{const d=ent(dom,name);if(!d||!canEdit(row))return;const s=+d.step||1,cur=+(inp.value||d.value||d.state||0);let v=+(cur+k*s).toFixed(6);v=Math.max(+d.min_value,Math.min(+d.max_value,v));inp.value=v;row.dirty=true;clearTimeout(row.t);row.t=setTimeout(commit,700);};
   minus.onclick=()=>bump(-1);plus.onclick=()=>bump(1);inp.oninput=()=>{row.dirty=true;row.state='';if(beltSettings.has(name))paint();};inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit();}if(e.key==='Escape'){row.dirty=false;inp.blur();paint();}};inp.onblur=()=>commit();
   st.append(minus,inp,u,plus);ctl.append(st);row.inp=inp;row.btns=[minus,plus];}
  ctl.append(row.stat);r.append(txt,ctl);row.box=r;if(opt.hidden)r.hidden=true;list.append(r);rows.push(row);}
 // Keep the normal settings write/acknowledgement path and a stable switch across SSE paints.
 function mountYpoo(card,row){
  card.innerHTML=`<style>
#yp{--c:#57d9ac;--m:#9eafc1;--l:#2a3542;color:#edf4fd;background:#12171e;font:15px/1.4 system-ui,sans-serif;container-type:inline-size;text-align:left;overflow:hidden;border-radius:15px}#yp *{box-sizing:border-box}#yp[data-s=off]{--c:#99a8ba}#yp[data-s=key],#yp[data-s=lost]{--c:#ff937b}#yp .ybody{padding:21px 24px}#yp .yflex,#yp .yrow{display:flex;align-items:center;gap:12px}#yp .yflex{justify-content:space-between}#yp .yk{font-size:11px;letter-spacing:1.55px;font-weight:700;color:var(--m);text-transform:uppercase}#yp .yb{font-size:11px;letter-spacing:.3px;background:#302a20;color:#edbe78;border:1px solid #58422a;border-radius:6px;padding:3px 7px;vertical-align:middle;white-space:nowrap}#yp .yt{font-size:23px;font-weight:720;letter-spacing:-.6px;line-height:1.35;margin:5px 0}#yp .ys{font-size:13px;color:var(--m);line-height:1.45}#yp button{appearance:none;cursor:pointer;font:inherit;color:inherit;border:0;background:none;min-height:44px;padding:0;touch-action:manipulation}#yp button:focus-visible{outline:2px solid #72baff;outline-offset:2px}#yp #ysw{flex:none;display:flex;align-items:center;gap:10px;font-weight:600}#yp #ysw i{display:block;width:60px;height:34px;padding:4px;border-radius:30px;background:#39bc91}#yp #ysw i:after{content:'';display:block;width:26px;height:26px;border-radius:50%;background:white;transform:translateX(26px);transition:transform .18s}#yp #ysw[aria-checked=false] i{background:#374351}#yp #ysw[aria-checked=false] i:after{transform:none}#yp .ynet{display:flex;align-items:center;justify-content:center;padding:18px 5% 15px;background:radial-gradient(ellipse at 50% 0,#1a2938,transparent 71%),#0c1118;border:1px solid var(--l);border-radius:14px;margin:17px 0 12px}#yp .ynode{display:grid;justify-items:center;gap:6px;font-weight:600;font-size:14px;min-width:88px}#yp .ynode svg{width:74px;height:49px;stroke:#b9cee4;fill:#15202e;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.7}#yp .ynode svg .accent{stroke:var(--c);fill:none}#yp .yline{height:2px;background:var(--c);flex:1;position:relative;margin:0 10px 24px;opacity:.85}#yp .yline:before,#yp .yline:after{position:absolute;content:'';width:8px;height:8px;top:-3px;border:solid var(--c);border-width:0 2px 2px 0;transform:rotate(135deg)}#yp .yline:after{right:0;transform:rotate(-45deg)}#yp .yline.screen,#yp[data-s=off] .yline,#yp[data-s=lost] .yline{background:none;border-top:2px dashed #536578;--c:#536578}#yp .ycards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}#yp .yc{background:#0d1219;border:1px solid var(--l);border-radius:12px;padding:13px 14px;min-width:0}#yp .yc svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}#yp .yc .yrow{gap:7px;font-size:13px;color:#a8b7c8}#yp .yc b{font-size:16px;display:block;margin-top:8px;line-height:1.2;color:var(--v,#9eafc1)}#yp .yc svg{color:var(--v,#9eafc1)}#yp .yalert{border-left:3px solid var(--c);margin:14px 0 19px;padding:2px 12px;font-size:14px;line-height:1.5;color:#d5e0ec}#yp .ygroup{display:grid;grid-template-columns:1fr 1fr;gap:0 24px;margin-top:8px}#yp .yg{display:flex;align-items:center;min-height:46px;gap:9px;border-top:1px solid var(--l);font-size:14px}#yp .yg code{font:600 12px ui-monospace,monospace;color:#adcae9;background:#1d2937;padding:4px 6px;border-radius:5px;flex:none}#yp .yg small{margin-left:auto;font-size:13px;white-space:nowrap;color:var(--m)}#yp .yg .good{color:#57d9ac}#yp .yg .bad{color:#ff937b}#yp .yinfo{font-size:13px;color:var(--m);border-top:1px solid var(--l);padding-top:12px}#yp .yinfo strong{color:#cadef2} @container (max-width:740px){#yp .ycards{grid-template-columns:1fr 1fr}#yp .ygroup{grid-template-columns:1fr}#yp .ybody{padding:16px}#yp .yc{padding:12px}#yp #ysw span{display:none}}@container (max-width:490px){#yp .ynet{padding:14px 6px}#yp .ynode{min-width:60px;font-size:12px}#yp .ynode svg{width:58px;height:41px}#yp .yline{margin-inline:4px}#yp .yt{font-size:19px}#yp .yb{display:table;margin-top:5px}#yp .yc .yrow{font-size:12px;gap:4px}#yp .yc b{font-size:14px}#yp .yc svg{width:18px;height:18px}#yp .yc{padding:10px 8px}#yp .ycards{gap:7px}#yp .ybody{padding:13px}#yp .yg{font-size:13px;gap:6px}#yp .yg small{font-size:12px}#yp .yflex{gap:5px}}
#yp .yg{flex-wrap:wrap}#yp .yc,#yp .yflex>div{min-width:0;overflow-wrap:anywhere}#yp .yc b{white-space:normal}#yp #ysw{min-height:44px}#yp #ysw:disabled{opacity:.65;cursor:default}#yp .yerror{color:#ff937b}#yp .ynode{overflow-wrap:anywhere}#yp .yrow svg{flex:none}#yp .yrow{flex-wrap:wrap}</style>
<div id="yp" data-s="off"><div class="ybody"><div class="yflex"><div><div class="yk"><span data-y="label"></span></div><div class="yt">YPOO YP-M2352 &nbsp;<span class="yb"><span data-y="beta"></span></span></div></div><div class="ycontrol"></div></div><div class="ys" data-y="hint"></div><div class="yerror" role="status"></div>
<div class="ynet"><div class="ynode"><svg viewBox="0 0 80 54"><path d="M11 5h58l6 29-8 9H13l-8-9z"/><rect x="16" y="11" width="48" height="16" rx="3"/><path class="accent" d="M21 21h7l4-6 6 9 5-6h15M17 34h7m32 0h7"/><circle cx="40" cy="35" r="4" class="accent"/><path d="M23 43v6m34-6v6M13 49h54"/></svg><span data-y="console"></span></div><div class="yline"></div><div class="ynode"><svg viewBox="0 0 80 54"><rect x="19" y="5" width="42" height="44" rx="5"/><path d="M13 12h6m-6 8h6m-6 8h6m-6 8h6m-6 8h6m42-32h6m-6 8h6m-6 8h6m-6 8h6m-6 8h6"/><path class="accent" d="M27 15v-5h6v5h6v-5h6v5h7M29 22h22v18H29zM35 28h10m-10 6h6"/></svg>ESP32</div><div class="yline screen"></div><div class="ynode"><svg viewBox="0 0 80 54"><rect x="5" y="5" width="70" height="39" rx="5"/><rect x="11" y="10" width="58" height="28" rx="2"/><path d="M33 44v5h14v-5M26 49h28"/><path class="accent" d="M17 31l9-7 8 3 12-10 8 5 8-7M17 16h10"/></svg>Nextion *</div></div>
<div class="ycards" aria-live="polite"></div><div class="yalert" role="status"></div>
<div class="yk"><span data-y="inputs"></span></div><div class="ygroup yin"></div><div class="yk" style="margin-top:16px"><span data-y="outputs"></span></div><div class="ygroup yout"></div><div class="yinfo" data-y="note"></div></div>
</div>`;
  const y=card.querySelector('#yp'),q=s=>y.querySelector(s),sw=row.tg,T=k=>W('settings.ypoo.'+k);
  for(const n of y.querySelectorAll('[data-y]'))tx(n,'settings.ypoo.'+n.dataset.y);
  sw.className='';sw.id='ysw';sw.type='button';sw.append(el('span'),el('i'));q('.ycontrol').append(sw,row.stat);
  row.box=y;row.hint=q('.yerror');row.hintKey='';
  const icons=['M3 4h18v13H3z M9 21h6m-3-4v4M7 9h4m-4 4h10','M3 12V4h6v8a3 3 0 0 0 6 0V4h6v8a9 9 0 0 1-18 0M3 8h6m6 0h6','M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5m-4 4a8 8 0 0 0 14 5l3-3m0 5v-5h-5','M4 20v-3m5 3v-8m5 8V8m5 12V4'];
  const values=['console','key','state_sync','lines'].map((k,i)=>{
   const box=el('div','yc'),label=el('div','yrow'),v=el('b');
   label.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[i]}"/></svg>`;
   label.append(tx(el('span'),'settings.ypoo.'+k));box.append(label,v);q('.ycards').append(box);return v;
  });
  function port(group,pin,k,value=''){
   const box=el('div','yg'),code=el('code'),v=el('small');ST(code,'GPIO '+pin);ST(v,value);
   box.append(code,tx(el('span'),'settings.ypoo.'+k),v);q(group).append(box);return {code,v};
  }
  const wire=port('.yin',4,'data'),d5=port('.yin',5,'d5'),key=port('.yin',47,'key');
  port('.yout',6,'heartbeat','38 Hz · 15.2 %');port('.yout',7,'button');port('.yout','40 / 39','speed','＋ / −');port('.yout','42 / 41','incline','＋ / −');
  row.paintYpoo=(ok,on,v,st)=>{
   const known=ok&&[true,false,'ON','OFF','on','off'].includes(v);
   sw.disabled=!known||st!=='stopped'||!canEdit(row);sw.setAttribute('aria-label',T('label'));ST(sw.firstChild,known?W(on?'settings.on':'settings.off'):'—');
   const status=ok?val('text_sensor','YPOO Status'):null,raw=ok?val('text_sensor','YPOO Input Status'):null;
   const k=String(status??'').toLowerCase().replaceAll(' ','_'),valid=['off','ready','start','run','sync','sync_error','key','wait','error','reboot'].includes(k);
   const a=valid&&!['off','error'].includes(k)&&/^GPIO(\d+) (HIGH|LOW) \| D5 ([\da-f]{2}|--) \| GPIO(\d+) ([\da-f]{8}|--)$/i.exec(raw||'');
   const count=a?Number(a[3]!=='--')+Number(a[5]!=='--'):0,low=a&&a[2]==='LOW',bad=low||['key','error','sync_error'].includes(k)||raw==='I/O ERROR';
   const good=!bad&&count===2&&['ready','run','sync','start'].includes(k),grey='#9eafc1',red='#ff937b',green='#57d9ac';
   y.dataset.s=bad?'key':good?'ok':'off';
   const metric=(i,text,color=grey)=>{ST(values[i],text);values[i].parentNode.style.setProperty('--v',color);};
   const state=T(valid?'state_'+k:'unknown');metric(0,k==='run'?T('running'):state,bad?red:good?green:grey);
   metric(1,a?(low?T('low'):'HIGH'):T('unknown'),low?red:grey);
   metric(2,['run','sync','sync_error','off'].includes(k)?state:'—',k==='sync_error'?red:k==='run'&&good?green:grey);
   metric(3,a?count+' / 2':'—',a&&count===2?green:grey);
   ST(q('.yalert'),!ok?W('settings.offline'):low||k==='key'?T('state_key'):raw==='I/O ERROR'?T('state_error'):good?T('guard'):state);
   ST(key.code,'GPIO '+(a?a[1]:47));ST(wire.code,'GPIO '+(a?a[4]:4));
   for(const [port,index] of [[wire,5],[d5,3],[key,2]]){const text=a&&a[index]!=='--'?a[index]:'—';ST(port.v,text);port.v.className=text==='LOW'?'bad':text==='—'||index===2?'':'good';}
  };
 }
 for(const [id,icon,label,description,items]of G){
  const tb=el('button','ds-tab');tb.dataset.id=id;tb.append(el('span','ds-ico',SVG(icon)),tx(el('span'),label));tb.onclick=()=>{active=id;try{localStorage.setItem(LK,id);}catch{}paint();};tabs.append(tb);
  const card=el('section','ds-card');card.dataset.id=id;const head=el('header','ds-head');head.append(tx(el('h3'),label),tx(el('p'),description));if(id==='board')head.hidden=true;card.append(head); // Motor board: its own tabs replace the title (11.10)
  let list=el('div','ds-list'),info=el('div','ds-info');const info0=info;let host=card,tbar=null;card.append(list);
  for(const it of items){if(it.tab){if(!tbar){tbar=el('div','ds-ptabs');card.append(tbar);}const k=id+':'+tbar.children.length,pane=el('div','ds-pane'),b=tx(el('button','ds-ptab'),it.tab);b.type='button';pane.dataset.k=b.dataset.k=k;b.onclick=()=>{for(const x of card.querySelectorAll('.ds-ptab,.ds-pane'))x.classList.toggle('on',x.dataset.k===k);try{localStorage.setItem('tm.ptab.'+id,k);}catch{}};tbar.append(b);card.append(pane);host=pane;list=el('div','ds-list');info=el('div','ds-info');pane.append(list,info);continue;}if(it.fold){const d=el('details','ds-fold');d.append(tx(el('summary','ds-sec'),it.fold));list=el('div','ds-list');info=el('div','ds-info');d.append(list,info);host.append(d);continue;}if(it.note){list.append(tx(el('p','ds-note'),it.note));continue;}if(it.custom){const c=el('div','ds-custom ds-'+it.custom);list.append(c);customs[it.custom]=c;continue;}
   if(it.sec){list=el('div','ds-list');info=el('div','ds-info');const h=el('h4','ds-sec');h.append(tx(el('span'),it.sec));host.append(h);if(it.help){const b=el('button','ds-help','?'),hc=el('div','ds-custom ds-helpbox');hc.hidden=true;b.type='button';b.onclick=()=>{hc.hidden=!hc.hidden;b.classList.toggle('on',!hc.hidden);};h.append(b);host.append(hc);customs[it.help]=hc;}host.append(list,info);continue;}if(id==='speed'&&Array.isArray(it))it[6]={...(it[6]||{}),live:1};mkRow(it,list,info);}
  if(id==='consoles')mountYpoo(card,rows[rows.length-1]);
  if(tbar){card.classList.add('ds-tabbed');head.hidden=true;let k=null;try{k=localStorage.getItem('tm.ptab.'+id);}catch{}const all=[...tbar.children];(all.find(x=>x.dataset.k===k)||all[0]).click();}
  if(info0.children.length)card.append(tx(el('h4','ds-sec'),"settings.now"),info0);for(const x of card.querySelectorAll('.ds-info'))if(!x.children.length)x.remove();body.append(card);cards[id]=card;}
 // Side menu (11.10): settings sections grouped on the left instead of 12 pills in two rows
 {const GR=[["settings.treadmill",['speed','belt','incline','handrail','board','consoles','safety','maintenance']],["settings.training",['profile','hr','pulse','hrm','zwift']],["settings.tab.conn",['display','conn','diag','agents']]],all=[...tabs.children];
  for(const [t,ids] of GR){const g=el('div','ds-grp');g.append(tx(el('div','ds-grpt'),t));for(const id of ids){const b=all.find(x=>x.dataset.id===id);if(b)g.append(b);}if(g.children.length>1)tabs.append(g);}
  const rest=all.filter(b=>!b.closest('.ds-grp'));if(rest.length){const g=el('div','ds-grp');g.append(...rest);tabs.append(g);}}
 const drawerMQ=matchMedia('(max-width:743px), (min-width:744px) and (max-width:1100px) and (orientation:portrait), (min-width:744px) and (min-height:600px) and (orientation:landscape) and (any-pointer:coarse)');
 const drawerTrigger=el('button','ds-drawer-trigger'),drawerCaption=el('span','ds-drawer-caption'),drawer=el('dialog','ds-drawer'),drawerHead=el('header','ds-drawer-head'),drawerTitle=tx(el('span'),'settings'),drawerClose=el('button','ds-drawer-close','×');
 drawerTrigger.type=drawerClose.type='button';drawerTrigger.setAttribute('aria-haspopup','dialog');drawerTrigger.setAttribute('aria-expanded','false');drawer.id='ds-settings-drawer';drawerTrigger.setAttribute('aria-controls',drawer.id);drawerTitle.id='ds-settings-drawer-title';drawer.setAttribute('aria-labelledby',drawerTitle.id);drawerClose.setAttribute('aria-label','×');
 drawerTrigger.append(el('span','ds-ico',SVG('<path d="M4 6h16M4 12h16M4 18h16"/>')),drawerCaption,el('span','ds-drawer-chevron','›'));drawerHead.append(drawerTitle,drawerClose);drawer.append(drawerHead);tabs.after(drawerTrigger);wrap.append(drawer);
 function drawerRestore(){if(tabs.parentNode===drawer)drawerTrigger.before(tabs);drawerTrigger.setAttribute('aria-expanded','false');}
 function drawerDismiss(){if(drawer.open)drawer.close();drawerRestore();}
 drawerTrigger.onclick=()=>{if(!drawerMQ.matches||drawer.open)return;drawer.append(tabs);try{drawer.showModal();drawerTrigger.setAttribute('aria-expanded','true');tabs.querySelector('.ds-tab.on')?.scrollIntoView({block:'nearest'});}catch(e){drawerRestore();}};
 drawerClose.onclick=drawerDismiss;drawer.addEventListener('close',()=>{drawerRestore();if(drawerTrigger.getClientRects().length)drawerTrigger.focus({preventScroll:true});});
 drawer.addEventListener('click',e=>{if(e.target!==drawer)return;const r=drawer.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)drawerDismiss();});
 tabs.addEventListener('click',e=>{if(drawer.open&&e.target.closest('.ds-tab'))drawerDismiss();});
 drawerMQ.addEventListener('change',()=>{if(!drawerMQ.matches)drawerDismiss();});
 const v40SettingsMQ=matchMedia('(max-width:743px), (orientation:landscape) and (max-height:500px) and (any-pointer:coarse)');
 const v40Back=el('div','v40-settings-back'),v40BackButton=el('button'),v40BackLabel=el('span'),v40Section=el('strong');
 v40BackButton.type='button';v40BackButton.append(el('span','ds-ico',SVG('<path d="m15 18-6-6 6-6"/>')),v40BackLabel);v40Back.append(v40BackButton,v40Section);body.before(v40Back);
 let v40IndexScroll=0;
 function v40SettingsIndex(restore=false){if(!v40SettingsMQ.matches)return;drawerDismiss();wrap.classList.remove('v40-setting-detail');requestAnimationFrame(()=>window.scrollTo(0,restore?v40IndexScroll:0));}
 function v40SettingsDetail(){if(!v40SettingsMQ.matches)return;if(!wrap.classList.contains('v40-setting-detail'))v40IndexScroll=window.scrollY;wrap.classList.add('v40-setting-detail');requestAnimationFrame(()=>window.scrollTo(0,0));}
 v40BackButton.onclick=()=>v40SettingsIndex(true);
 document.addEventListener('v40-settings-index',()=>{v40IndexScroll=0;v40SettingsIndex();});
 tabs.addEventListener('click',e=>{if(e.target.closest('.ds-tab'))v40SettingsDetail();});
 v40SettingsMQ.addEventListener('change',()=>{drawerDismiss();wrap.classList.remove('v40-setting-detail');});
 function paintSettingsDrawer(){const current=tabs.querySelector('.ds-tab.on>span:last-child');ST(drawerCaption,W('settings')+(current?' · '+current.textContent:''));ST(v40BackLabel,W('settings'));ST(v40Section,current?.textContent||'');drawerClose.setAttribute('aria-label',W('close')==='close'?'×':W('close'));if(drawer.open&&!drawerTrigger.getClientRects().length)drawerDismiss();}
 // ---- Zones hero: coloured bar, boundaries, click = target zone ----
 {const c=customs.zones,top=el('div','hz-top'),bar=el('div','hz-bar'),ticks=el('div','hz-ticks'),det=el('div','hz-det');c.append(top,bar,ticks,det);
  for(let i=0;i<5;i++){const s=el('button','hz-seg');s.style.setProperty('--c',ZC[i]);s.onclick=()=>{const row=rowOf('Heart Rate Zone');if(row&&String(i+1)!==String(val('select','Heart Rate Zone')))send(row,String(i+1));};bar.append(s);}
  painters.push(()=>{const h=hr();c.classList.toggle('off',!h);if(!h){SH(top,W("settings.no_age_data_no_connection"));return;}
   SH(top,`<div><small>${W("settings.hr.sec.max_heart_rate")}</small><b>${h.max}</b><span>${h.manual?W("settings.measured"):W("settings.by_formula")}</span></div>`+(h.karv?`<div><small>${W("settings.entity.resting_heart_rate.label")}</small><b>${h.rest}</b><span>${W("settings.karvonen")}</span></div>`:`<div><small>${W("settings.entity.hr_zone_method.label")}</small><b class="sm">${W("settings.option.percent")}</b></div>`));
   [...bar.children].forEach((s,i)=>{SH(s,`<b>Z${i+1}</b><span>${W(ZN[i][0])}</span>`);s.classList.toggle('on',h.zone===i+1);s.disabled=!profileReady||profileSync||!canEdit();s.title=W("settings.make_target_zone");});
   SH(ticks,h.b.map(v=>`<span>${v}</span>`).join(''));
   const z=h.zone>=1&&h.zone<=5?h.zone:null;SH(det,z?`<i style="background:${ZC[z-1]}"></i><div><b>${W("settings.entity.heart_rate_zone.label")}: Z${z} · ${W(ZN[z-1][0])} — ${h.b[z-1]}–${h.b[z]} ${W("settings.bpm")}</b><small>${W(ZN[z-1][1])} ${W("settings.click_a_zone_to_choose_another")}</small></div>`:'');});}
 // ---- Formula line under the max-HR source ----
 {const c=customs.maxinfo;painters.push(()=>{const h=hr();if(!h){c.innerHTML='';return;}const f=h.male?`214 − 0.8 × ${h.age}`:`209 − 0.7 × ${h.age}`;
  SH(c,`<span class="${h.manual?'':'on'}">${W("settings.formula")}: ${f} = <b>${h.formula}</b></span>`+(h.manual?`<span class="on">${W("settings.using_measured")}: <b>${h.max}</b></span>`:''));});}
 // History is shared: never infer a personal maximum from another user's workouts.
 {const b=el('button','ds-go');b.id='ds-runfree-start';b.type='button';b.hidden=true;b.append(tx(el('span'),'settings.start'),' · RunFree');customs.runfreeStart.append(b);}
 {const c=customs.scan,btn=tx(el('button','ds-ghost'),"settings.find_my_max_in_workouts");btn.type='button';btn.disabled=true;btn.classList.add('hr-history-search');c.append(btn,tx(el('p','hz-scan'),"settings.search_unavailable_workout_history_is_shared"));}
 // ---- Motor temperature: current value on a 3-band scale (bands follow the overheat limit) ----
 // Motor board PSA15H-0200 (11.10): everything learned from the original console — service menu (written like the
 // console does, board echoes each value), incline auto-calibration ([FADJ] + [ZT] polling), deck position, RESET.
 {const tz=root.querySelector('#tz')?.closest('label');if(tz&&customs.tz){tz.classList.add('tz-row');const sp=tz.querySelector('span');if(sp)sp.textContent=W("settings.time_zone");customs.tz.append(tz);customs.tz.append(tx(el('small','is-note'),"settings.stored_on_the_treadmill_display_clock"));}}
 {const c=customs.board,box=el('div','bd');c.append(box);
  const P=[['Board Wheel Size','WSIZE',W("settings.wheel_size_speed_factor"),'',183,W("settings.km_h_motor_speed")],
   ['Board Max Speed','SPDMAX',W("settings.max_speed"),W("settings.km_h"),13.4,''],
   ['Board Min Speed','SPDMIN',W("settings.min_speed"),W("settings.km_h"),0.6,''],
   ['Board Max Incline','INCMAX',W("settings.max_incline"),W("settings.lvl"),15,W("settings.set_by_the_incline_step_buttons")],
   ['Board NS1','NS1',W("settings.belt_motor_limit"),'',250,W("settings.default_250_not_confirmed_likely_a")],
   ['Board NS3','NS3',W("settings.belt_motor_speed"),'',20,W("settings.default_20_lower_belt_slower_than")],
   ['Board GC3','GC3',W("settings.belt_motor_smoothness"),'',20,W("settings.default_20_at_10_the_motor")]];
  box.innerHTML=`<div class="bd-cards"><div class="bd-card bd-board"><div class="bd-bh"><div><small>${W("settings.board")}</small><b>PSA15H-0200</b><span class="bd-v"></span></div><div class="bd-acts"><button class="bd-mini bd-readv" title="${W("settings.read_board_version")}">${W("settings.version")}</button><button class="bd-mini bd-danger bd-reset" title="${W("settings.reset_reboots_the_board_after_errors")}">RESET</button></div></div></div><div class="bd-card bd-pc"><small>${W("settings.real_incline_sensor")}</small><div class="bd-pp"><div><b class="bd-pos">—</b><span class="bd-posn"></span></div><div class="bd-raw"><small>${W("settings.potentiometer")}</small><b class="bd-rawv">—</b></div></div><button class="is-b bd-readp">${W("settings.read_position")}</button></div><div class="bd-card"><small>${W("settings.board_link")}</small><b class="bd-link">—</b><span class="bd-rep"></span></div></div>
   <h4>${W("settings.service_menu")}</h4><div class="bd-tbl"></div>
   <div class="mc-row"><button class="is-b bd-write">${W("settings.write_to_board")}</button><button class="is-b bd-fact">${W("settings.factory_values")}</button><span class="mc-bst bd-msg"></span></div>
   <small class="is-note">${W("settings.like_the_stock_onboard_computer_all")}</small>
   <h4>${W("settings.entity.handrail_incline_step.label")}</h4>
   <div class="mc-row bd-steps"><button class="is-b bd-st" data-m="15">${W("settings.1_0_factory")}</button><button class="is-b bd-st" data-m="30">0,5</button><button class="is-b bd-st" data-m="75">0,2</button><span class="mc-bst">${W("settings.now_2")}<b class="bd-div">—</b></span></div>
   <small class="is-note">${W("settings.a_smaller_step_follows_zwift_route")}</small>
   <details class="bd-eng"><summary>${W("settings.fine_tuning")}</summary><div class="bd-engb">
   <div class="bd-r"><div><b>${W("settings.descent_compensation")}</b><code>${W("settings.lvl")}</code><small>${W("settings.default_0_6_the_board_stops")}</small></div><input class="mc-tpl bd-comp" type="number" step="0.1" min="0" max="1.5"><span class="bd-u">${W("settings.lvl")}</span><span class="bd-ack bd-compok"></span></div>
   <div class="bd-r"><div><b>${W("settings.deck_position_source")}</b><small>${W("settings.used_to_know_the_deck_is")}</small></div><select class="mc-tpl bd-psrc"><option value="Авто">${W("settings.board.position_source.auto")}</option><option value="Датчик [ZT]">${W("settings.board.position_source.sensor")}</option><option value="Обратная связь [SETINC]">${W("settings.board.position_source.feedback")}</option></select><span class="bd-ack bd-psrcok"></span></div>
   <div class="bd-r"><div><b>${W("settings.position_query_command")}</b><small>${W("settings.zt_for_psa15h_another_board_may")}</small></div><input class="mc-tpl bd-pq" maxlength="24" spellcheck="false"><span class="bd-ack bd-pqok"></span></div>
   <div class="bd-r"><div><b>${W("settings.deck_position_result")}</b><small>${W("settings.what_the_firmware_currently_takes_as")}</small></div><b class="bd-ppos">—</b><span class="bd-u">${W("settings.lvl")}</span></div></div></details>
   <h4>${W("settings.incline_calibration")}</h4>
   <div class="bd-cal"><div class="bd-bar"><i class="bd-lo"></i><i class="bd-hi"></i><b class="bd-dot"></b></div><div class="bd-sc"><span class="bd-sl"></span><span class="bd-sr"></span><span class="bd-sh"></span></div><div class="bd-cals"></div></div>
   <h4>${W("settings.incline_step_test")}</h4>
   <div class="mc-row"><input type="range" class="bd-tst" min="0" max="15" step="1" value="0" style="flex:1"><b class="bd-tstv">0,0</b></div>
   <small class="is-note">${W("settings.belt_must_be_running_the_slider")}</small>
   <div class="mc-row"><button class="is-b bd-calgo">${W("settings.start_auto_calibration")}</button></div>
   <small class="is-note">${W("settings.the_board_lowers_the_deck_to")}</small>
`;
  const $=q=>box.querySelector(q);let msg='',init=false,initc=false;
  const okf=(k)=>{$(k).textContent='✓';setTimeout(()=>{$(k).textContent='';},2000);};let initp=false;
  $('.bd-psrc').onchange=async e=>{const d=ent('select','Incline Position Source');if(!d){msg=W("settings.needs_new_firmware");paint();return;}try{await post('/select/'+encodeURIComponent(d.name)+'/set?option='+encodeURIComponent(e.target.value));okf('.bd-psrcok');}catch(err){msg=err.message;paint();}};
  $('.bd-pq').onchange=async e=>{const d=ent('text','Incline Position Query');if(!d){msg=W("settings.needs_new_firmware");paint();return;}try{await post('/text/'+encodeURIComponent(d.name)+'/set?value='+encodeURIComponent(e.target.value.trim()));okf('.bd-pqok');}catch(err){msg=err.message;paint();}};
  $('.bd-comp').onchange=async e=>{const d=ent('number','Board Descent Compensation');if(!d){msg=W("settings.needs_new_firmware");paint();return;}try{await post('/number/'+encodeURIComponent(d.name)+'/set?value='+e.target.value);ST($('.bd-compok'),'✓');setTimeout(()=>{ST($('.bd-compok'),'');},2000);}catch(err){msg=err.message;paint();}};
  $('.bd-tbl').innerHTML=P.map(([n,k,l,u,f,h])=>`<div class="bd-r"><div class="bd-param"><label for="bd-service-${k}"><b>${l}</b></label><span class="bd-meta"><code>${k}</code>${u?`<span class="bd-u">${u}</span>`:''}</span>${h?`<small>${h}</small>`:''}</div><input id="bd-service-${k}" class="mc-tpl bd-n" data-n="${n}" data-k="${k}" type="number" step="${k.startsWith('SPD')?0.1:1}"><span class="bd-ack" data-k="${k}"></span></div>`).join('');
  const post=async path=>{const r=await controls.send(path);if(!r.ok)throw Error(W("settings.rejected"));};
  const press=async n=>{const b=ent('button',n);if(!b)throw Error(W("settings.needs_new_firmware"));await post('/button/'+encodeURIComponent(b.name)+'/press');};
  const ins=()=>[...box.querySelectorAll('.bd-n')];
  const ns3=box.querySelector('.bd-n[data-k="NS3"]');
  const ns3Max=()=>Math.min(1000,Number(ent('number','Board NS3')?.max_value)||1000);
  const syncNS3=()=>{
   const max=String(ns3Max());if(!ns3||ns3.max===max)return;
   ns3.min='10';ns3.max=max;ns3.step='1';
   ST(ns3.closest('.bd-r').querySelector('code'),'NS3 · 10–'+max);
  };
  syncNS3();
  let writingBoard=false;
  const boardReady=()=>controls.fresh()&&controls.state()==='stopped';
  const cmd=i=>{const v=+i.value,k=i.dataset.k;return k==='SPDMAX'?`[SPDMAX:${String(Math.round(v*10)).padStart(3,'0')}]`:k==='SPDMIN'?`[SPDMIN:${String(Math.round(v*10)).padStart(2,'0')}]`:k==='NS1'||k==='NS3'?`[${k}:${String(Math.round(v)).padStart(4,'0')}]`:k==='GC3'?`[GC3:${String(Math.round(v)).padStart(3,'0')}]`:`[${k}:${Math.round(v)}]`;};
  $('.bd-fact').onclick=()=>{for(const i of ins())i.value=P.find(p=>p[0]===i.dataset.n)[4];msg=W("settings.stock_onboard_computer_values_filled_in");paint();};
  $('.bd-write').onclick=async()=>{if(writingBoard||!boardReady())return;const v=Object.fromEntries(ins().map(i=>[i.dataset.k,i.value===''?NaN:+i.value]));
   if(!init||!(v.SPDMAX>=5&&v.SPDMAX<=40)||!(v.SPDMIN>=0.1&&v.SPDMIN<v.SPDMAX)||!(v.INCMAX>=1&&v.INCMAX<=100)||!(v.WSIZE>=150&&v.WSIZE<=350)||!(v.NS1>=10&&v.NS1<=600)||!(Number.isInteger(v.NS3)&&v.NS3>=10&&v.NS3<=ns3Max())||!(v.GC3>=10&&v.GC3<=100)){msg=W("settings.check_the_values");paint();return;}
   if(!confirm(W("settings.write_to_the_motor_board")+ins().map(cmd).join(' ')+W("settings.the_belt_must_be_stopped")))return;
   writingBoard=true;paint();
   try{
    const confirmed=()=>numv('number','Board NS3')===v.NS3;
    for(const i of ins()){
     const d=ent('number',i.dataset.n);if(!d)throw Error(W('settings.needs_new_firmware'));
     if(!boardReady())throw Error(W('settings.save_not_confirmed'));
     await post('/number/'+encodeURIComponent(d.name)+'/set?value='+v[i.dataset.k]);
    }
    // HTTP 200 only queues a number call. Never commit a rejected NS3 to the board.
    const until=Date.now()+3500;
    while(boardReady()&&!confirmed()&&Date.now()<until)await new Promise(r=>setTimeout(r,80));
    if(!boardReady()||!confirmed())throw Error(W('settings.save_not_confirmed'));
    await press('Board Write Settings');msg=W('settings.sent_waiting_for_confirmation');
   }catch(e){msg=W('settings.error')+e.message;}finally{writingBoard=false;paint();}
  };
  for(const b of box.querySelectorAll('.bd-st'))b.onclick=async()=>{const m=+b.dataset.m;if(!confirm(W("settings.incline_step_0_write_max_incline",b.textContent,m)))return;
   try{const d=ent('number','Board Max Incline');if(!d)throw Error(W("settings.needs_new_firmware"));await post('/number/'+encodeURIComponent(d.name)+'/set?value='+m);const i=box.querySelector('.bd-n[data-k="INCMAX"]');if(i)i.value=m;await press('Board Calibrate Incline');msg=W("settings.written_calibrating");}catch(e){msg=W("settings.error")+e.message;}paint();};
  {const r=$('.bd-tst'),v=$('.bd-tstv');r.onpointerdown=r.ontouchstart=()=>{r.dataset.t=Date.now()+600000;};r.oninput=()=>{r.dataset.t=Date.now()+600000;v.textContent=(+r.value).toFixed(1).replace('.',',');};
   r.onchange=async()=>{r.dataset.t=Date.now()+5000;try{await post('/number/'+encodeURIComponent('Set Incline')+'/set?value='+(+r.value).toFixed(1));}catch(e){msg=W("settings.error")+e.message;paint();}};}
  $('.bd-calgo').onclick=async()=>{if(!confirm(W("settings.start_incline_auto_calibration_belt_stopped")))return;try{await press('Board Calibrate Incline');}catch(e){msg=W("settings.error")+e.message;paint();}};
  $('.bd-readp').onclick=async()=>{try{await press('Board Read Position');}catch(e){msg=W("settings.error")+e.message;paint();}};
  $('.bd-readv').onclick=async()=>{try{await press('Board Read Version');}catch(e){msg=W("settings.error")+e.message;paint();}};
  $('.bd-reset').onclick=async()=>{if(!confirm(W("settings.reboot_the_motor_board_reset_the")))return;try{await press('Board Reset');}catch(e){msg=W("settings.error")+e.message;paint();}};
  let cLo=null,cHi=null,wasCal=false,stale=null; // cLo/cHi: raw pot extremes of the running calibration; stale: pre-calibration reading still shown when it starts
  painters.push(()=>{if(!init&&controls.fresh()){let ok=true;for(const i of ins()){const v=numv('number',i.dataset.n);if(v==null)ok=false;else i.value=v;}if(ok)init=true;}
   syncNS3();$('.bd-write').disabled=!init||writingBoard||!boardReady();
   const acks=String(val('text_sensor','Board Acks')||'');for(const a of box.querySelectorAll('.bd-ack')){const m=acks.match(new RegExp('(?:^| )'+a.dataset.k+':([^ ]+)'));a.textContent=m?'✓ '+m[1]:'';}
   const v=val('text_sensor','Board Version'),r=val('text_sensor','Board Reply'),fb=numv('sensor','Treadmill Incline Feedback');ST($('.bd-v'),W("settings.version_2")+(v||'—'));
   ST($('.bd-link'),fb!=null?W("settings.online"):'—');ST($('.bd-rep'),r||'');
   const pos=numv('sensor','Board Incline Position'),cs=String(val('text_sensor','Board Calibration Status')||''),cal=/^Калибровка(…|:)/.test(cs),mm=cs.match(/низ (\d+), верх (\d+)/);
   // during calibration the status is "Калибровка… положение …" with no bottom/top: keep the last finished calibration's values
   if(mm)try{localStorage.setItem('bdCal',mm[1]+','+mm[2]);}catch{}
   const lc=(()=>{try{return(localStorage.getItem('bdCal')||'').split(',').map(Number);}catch{return[];}})(),bot=mm?+mm[1]:lc[0]||245,top=mm?+mm[2]:lc[1]||82;
   // recorded 11.10: [ZT] during calibration is the raw pot (bottom 249 → top 95 → back to bottom 250), ~5×/s; at «Готово» it switches
   // straight to the level scale (5 = deck on the bottom). The first reading after the start is still the old level-scale one — skip it.
   if(cal&&!wasCal){wasCal=true;stale=pos;cLo=cHi=null;}else if(!cal&&wasCal){wasCal=false;msg='';} // calibration ended: drop «Записано, идёт калибровка…»
   if(cal&&pos!=null&&pos!==stale){stale=null;cLo=cLo==null?pos:Math.min(cLo,pos);cHi=cHi==null?pos:Math.max(cHi,pos);}
   const raw=cal,cp=cal&&stale==null?pos:null;
   const cb=cal&&cHi!=null?Math.max(bot,cHi):bot,ct=cal&&cLo!=null?Math.min(top,cLo):top;
   // levels count from the zero the firmware learns after each calibration (reading back at level 0); target 0 → 0,0 (the board stops ~0,6 above its bottom on purpose)
   const z0=numv('sensor','Board Incline Zero')??10,tg=numv('sensor','Treadmill Incline'),lvl=p=>Math.max(0,(p-z0)/10);  // honest deck position: at target 0 the board parks ~0,6 up (tg kept for the note)
   // outside calibration the board reports 10 + level × 10 (our levels); during calibration raw pot (larger = lower deck)
   ST($('.bd-pos'),pos==null?'—':raw?String(pos):lvl(pos).toFixed(1).replace('.',',')+W("settings.lvl_2"));$('.bd-posn').textContent=pos==null?W("settings.press_read_position"):cal?W("settings.calibrating_raw_sensor_value"):W("settings.sensor_0",pos)+(tg===0&&pos-z0>0&&pos-z0<=10?W("settings.target_0_the_board_parks_the"):'');
   ST($('.bd-rawv'),cal&&pos!=null?String(pos):'—');ST($('.bd-raw small'),cal?W("settings.potentiometer"):W("settings.potentiometer_calibration_only"));
   ST($('.bd-sl'),W("settings.bottom")+bot);ST($('.bd-sh'),W("settings.top")+top+' ⬆');ST($('.bd-sr'),W("settings.range")+(bot-top));
   const X=v2=>Math.max(0,Math.min(100,(cb-v2)/((cb-ct)||1)*100));$('.bd-lo').style.left='0%';$('.bd-hi').style.left='100%';{const p=cal?X(cp??bot):Math.max(0,Math.min(100,lvl(pos??z0)/15*100));$('.bd-dot').style.left=`calc(11px + (100% - 22px) * ${p/100})`;}$('.bd-dot').hidden=pos==null;
   {const our=numv('number','Treadmill Maximum Incline Level')??15,bm=numv('number','Board Max Incline');const d=bm&&bm>our?bm/our:1;ST($('.bd-div'),W("settings.step")+String(+(1/d).toFixed(2)).replace('.',W("settings.symbol"))+(d>1?' (×'+(+d.toFixed(2))+')':W("settings.factory")));for(const b of box.querySelectorAll('.bd-st'))b.classList.toggle('on',bm!=null&&+b.dataset.m===Math.round(bm*15/our));const r=$('.bd-tst');r.max=our;r.step=String(+(1/d).toFixed(2));if(Date.now()>+(r.dataset.t||0)){const cur=numv('sensor','Treadmill Incline');if(cur!=null){r.value=cur;ST($('.bd-tstv'),(+cur).toFixed(1).replace('.',','));}}}
   if(!initp&&controls.fresh()){const a=val('select','Incline Position Source'),q=val('text','Incline Position Query');if(a!=null){$('.bd-psrc').value=a;$('.bd-pq').value=q??'';initp=true;}}
   {const pp=numv('sensor','Treadmill Incline Position');ST($('.bd-ppos'),pp==null?'—':pp.toFixed(1).replace('.',W("settings.symbol")));}
   if(!initc&&controls.fresh()){const v=numv('number','Board Descent Compensation');if(v!=null){$('.bd-comp').value=v;initc=true;}}
   ST($('.bd-cals'),cs||W("settings.not_started_from_here_yet"));ST($('.bd-msg'),msg||'');});}
 // Engineering block (11.10): everything for other boards / research is folded away.
 // Board page tabs (11.10): the tuned board for every day; connecting another board; research (search, listen, step test).
{const c=customs.boardeng,bar=el('div','bd-tabs');c.append(bar);
  queueMicrotask(()=>{const host=customs.board?.parentElement;if(!host)return;
   // incstep (motor step test) is no longer used — kept mounted but hidden
   if(customs.incstep)customs.incstep.hidden=true;
   const T=[['PSA15H-0200',['board'],W("settings.symbol_2")],
     [W("settings.command_format"),['motorfmt'],W("settings.symbol_2")],
     [W("settings.find_commands"),['motorcmd'],W("settings.symbol_2")],
     [W("settings.listen"),['listen'],W("settings.symbol_2")]];
   host.insertBefore(c,customs.board);const card=host.closest('.ds-card');if(card){card.classList.add('ds-tabbed','bd-tabbed');card.insertBefore(bar,host);} /* browser-style tabs above the panel (12.10) */const note=el('small','is-note bd-tabn');c.append(note);
   const show=n=>{T.forEach(([,ks],k)=>{for(const x of ks)if(customs[x])customs[x].hidden=k!==n;});if(customs.incstep)customs.incstep.hidden=true;[...bar.children].forEach((b,k)=>b.classList.toggle('on',k===n));note.textContent=T[n][2];note.hidden=!T[n][2];try{localStorage.setItem('bdTab',n);}catch{}};
   T.forEach(([t],n)=>{const b=el('button','bd-tab ds-ptab');b.type='button';b.textContent=t;b.onclick=()=>show(n);bar.append(b);});
   let n0=0;try{n0=Math.min(T.length-1,+localStorage.getItem('bdTab')||0);}catch{}show(n0);});}
 // Listen mode (10.10): the ESP stays silent and logs what the original console sends (tap: 12v, GND, console TX → our RX).
 {const c=customs.listen,box=el('div','mc-box');c.append(box);
  box.innerHTML=`<div class="mc-row"><button class="is-b ls-tog"></button><button class="is-b ls-copy">${W("settings.copy_log")}</button><span class="mc-bst ls-st"></span></div><pre class="ls-log"></pre>
   <small class="is-note">${W("settings.while_listening_the_esp_sends_nothing")}</small>`;
  const $=q=>box.querySelector(q);let msg='';
  $('.ls-tog').onclick=async()=>{const d=ent('switch','Motor Listen Mode');if(!d){msg=W("settings.needs_new_firmware");paint();return;}const on=val('switch','Motor Listen Mode');const v=on===true||on==='ON';
   if(!v&&!confirm(W("settings.start_listening_the_esp_stops_sending")))return;
   try{const r=await controls.send('/switch/'+encodeURIComponent(d.name)+(v?'/turn_off':'/turn_on'));msg=r.ok?'':W("settings.rejected");}catch(e){msg=e.message;}paint();};
  $('.ls-copy').onclick=async()=>{const t=val('text_sensor','Motor Listen Log')||'';try{await navigator.clipboard.writeText(t);msg=W("settings.copied");}catch{const ta=document.createElement('textarea');ta.value=t;document.body.append(ta);ta.select();try{document.execCommand('copy');msg=W("settings.copied");}catch{msg=W("settings.failed");}ta.remove();}paint();};
  painters.push(()=>{const on=val('switch','Motor Listen Mode'),v=on===true||on==='ON';ST($('.ls-tog'),v?W("settings.stop_listening"):W("settings.start_listening"));$('.ls-tog').classList.toggle('ls-on',v);
   ST($('.ls-log'),val('text_sensor','Motor Listen Log')||W("settings.log_is_empty"));ST($('.ls-st'),msg||(v?W("settings.listening"):''));});}
 // Motor command format (10.10): template + scale the firmware uses for incline, and a raw SETINC test (15 s, belt running).
 // Command format (11.10): the WORKING templates the firmware uses for every speed/incline command — changing them changes the belt.
 {const c=customs.motorfmt,box=el('div','mc-box');c.append(box);
  box.innerHTML=`<small class="is-note">${W("settings.working_setting_the_firmware_sends_every")}</small>
   <div class="mc-row"><label>${W("settings.incline_template")}<input class="mc-tpl mc-itpl" maxlength="24" spellcheck="false"></label><label>${W("settings.scale")}<select class="mc-sc"><option value="1">×1</option><option value="10">×10</option><option value="100">×100</option></select></label></div>
   <div class="mc-prev"></div>
   <div class="mc-row"><label>${W("settings.speed_template")}<input class="mc-tpl mc-stpl" maxlength="24" spellcheck="false"></label><label>${W("settings.scale")}<select class="mc-sc mc-ssc"><option value="1">×1</option><option value="10">×10</option><option value="100">×100</option></select></label></div>
   <label class="mc-factor"><span>${W("settings.factor")}<small>SETSPD · 0.50–3.00</small></span><input class="mc-tpl mc-sf" type="text" inputmode="decimal" maxlength="6" autocomplete="off" disabled></label>
   <div class="mc-sprev"></div>
   <small class="is-note mc-factor-note"></small>
   <div class="mc-row"><button class="is-b mc-apply">${W("settings.apply")}</button><button class="is-b mc-psa">${W("settings.back_to_psa15h_0200")}</button><em class="mc-fmsg"></em></div>
   <small class="is-note">${W("settings.03d_a_3_digit_zero_padded")}</small>`;
  const $=q=>box.querySelector(q),tpl=$('.mc-itpl'),sc=$('.mc-sc'),stpl=$('.mc-stpl'),ssc=$('.mc-ssc'),sf=$('.mc-sf');
  const fields=[[tpl,'text','Motor Incline Template'],[sc,'select','Motor Incline Scale'],[stpl,'text','Motor Speed Template'],[ssc,'select','Motor Speed Scale'],[sf,'number','Motor Speed Factor']];
  const live=([,d,n])=>{const e=ent(d,n);return controls.fresh()&&e&&!e._cached?(e.value??e.state):null;};
  const parse=v=>{const s=String(v??'').trim().replace(',','.');return /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(s)&&+s>=0.5&&+s<=3?+s:NaN;};
  const decimal=(1.1).toLocaleString(lang()).includes(',')?',':'.';
  const show=v=>v.toFixed(2).replace('.',decimal);
  const fmt=(t,v)=>{const m=t.match(/%(0?)([1-6]?)d/);if(!m||!Number.isFinite(v))return '—';let x=String(Math.abs(v));if(m[2])x=x.padStart(+m[2],m[1]?'0':' ');return t.replace(m[0],(v<0?'-':'')+x);};
  // Match lroundf(tenths * factor * scale / 10) in treadmill_motor::speed_cmd.
  const speed=(v,f)=>Math.round(Math.fround(Math.fround(Math.fround(v*10*Math.fround(f))*+ssc.value)/10));
  const dirty=new Set(),say=m=>ST($('.mc-fmsg'),m);let saving=false;
  const complete=()=>fields.slice(0,4).every(a=>live(a)!=null);
  const factorOnly=()=>dirty.size===1&&dirty.has(sf)&&live(fields[4])!=null;
  const enabled=()=>controls.fresh()&&controls.state()==='stopped';
  for(const [input] of fields)input.oninput=input.onchange=()=>{dirty.add(input);say('');paint();};
  const matches=(a,b)=>a[0]===sf?Number(live(a))===b:String(live(a))===b;
  async function apply(reset){
   if(saving||!enabled()||(!complete()&&(reset||!factorOnly())))return;
   const factor=live(fields[4]),legacy=factor==null;
   if(legacy&&dirty.has(sf)){say(W('settings.save_not_confirmed'));return;}
   const values=reset?['[SETINC:%03d]','10','[SETSPD:%03d]','10',1]:[tpl.value.trim(),sc.value,stpl.value.trim(),ssc.value,legacy?1:parse(sf.value)];
   const [it,is,st,ss,k]=values;
   if(!Number.isFinite(k)){say(W('settings.check_the_values'));sf.focus();return;}
   const writes=fields.flatMap((a,i)=>!matches(a,values[i])&&(reset||dirty.has(a[0]))&&!(legacy&&i===4)?[[a,values[i]]]:[]);
   if(!writes.length&&!reset){dirty.clear();say('');paint();return;}
   const sp=reset?50:speed(5,k);
   const msg=complete()?W('settings.the_firmware_will_send_incline_4',fmt(it,Math.round(4.3*+is)),fmt(st,sp)):
    W('settings.factor')+' · SETSPD: '+show(+factor)+' → '+show(k)+'\n'+W('settings.apply')+'?';
   if(!confirm(msg))return;
   saving=true;say(W('settings.sent_waiting_for_confirmation'));paint();
   try{
    for(const [a,v] of writes){
     if(!enabled()||live(a)==null)throw Error(W('settings.save_not_confirmed'));
     const [,d,n]=a,r=await controls.send('/'+d+'/'+encodeURIComponent(ent(d,n).name)+'/set?'+(d==='select'?'option':'value')+'='+encodeURIComponent(v));
     if(!r.ok)throw Error(W('settings.rejected'));
    }
    // ESPHome acknowledges queuing with HTTP 200. Only the state stream confirms the value.
    const confirmed=()=>controls.fresh()&&writes.every(([a,v])=>matches(a,v));
    for(let i=0;i<40&&!confirmed()&&controls.fresh();i++)await new Promise(r=>setTimeout(r,100));
    if(!confirmed())throw Error(W('settings.save_not_confirmed'));
    dirty.clear();say(W(reset?'settings.psa15h_0200_format_restored':'settings.saved'));
   }catch(e){say(W('settings.error')+e.message);}finally{saving=false;paint();}
  }
  $('.mc-apply').onclick=()=>apply(false);$('.mc-psa').onclick=()=>apply(true);
  painters.push(()=>{
   const ready=complete(),hasFactor=live(fields[4])!=null;
   for(const a of fields){const input=a[0],v=live(a);input.disabled=saving||v==null;
    if(!saving&&!dirty.has(input)&&v!=null){const next=input===sf?(Number.isFinite(parse(v))?show(+v):''):String(v);if(input.value!==next)input.value=next;}
   }
   if(!hasFactor&&!dirty.has(sf))sf.value='';
   const k=hasFactor?parse(sf.value):dirty.has(sf)?NaN:1;
   sf.setAttribute('aria-invalid',String(!Number.isFinite(k)));
   ST($('.mc-factor-note'),W(!controls.fresh()?'settings.offline':hasFactor?'settings.speed_factor_command_speed_factor_normally':'settings.needs_new_firmware'));
   $('.mc-apply').disabled=saving||!enabled()||(!ready&&!factorOnly());
   $('.mc-psa').disabled=saving||!enabled()||!ready;
   const preview=(selector,items)=>{const target=$(selector);if(target.textContent===items.map(x=>x.join('')).join(''))return;
    target.replaceChildren(...items.map(([a,b])=>{const s=el('span'),strong=el('b');strong.textContent=b;s.append(a,strong);return s;}));};
   preview('.mc-prev',[0.8,4.3,15].map(v=>[String(v).replace('.',',')+' % → ',fmt(tpl.value.trim(),Math.round(v*+sc.value))]));
   preview('.mc-sprev',[1,5,18].map(v=>[v+' '+W('settings.km_h')+' → ',live(fields[2])!=null&&live(fields[3])!=null?fmt(stpl.value.trim(),speed(v,k)):'—']));
  });}
 // Find commands (11.10): send any commands as typed (or loaded from a .txt), one by one, and collect what the board answers.
 {const c=customs.motorcmd,box=el('div','mc-box');c.append(box);
  box.innerHTML=`<h4>${W("settings.board_link")}</h4>
   <div class="mc-row"><label>${W("settings.uart_speed_baud")}<select class="mc-sc mc-baud">${[1200,2400,4800,9600,19200,38400,57600,115200].map(b=>`<option value="${b}">${b}${b===4800?W("settings.psa15h"):''}</option>`).join('')}</select></label><span class="mc-bst mc-baudok"></span></div>
   <small class="is-note">${W("settings.psa15h_0200_uses_4800_applied_at")}</small>
   <h4>${W("settings.command_search")}</h4>
   <small class="is-note">${W("settings.research_commands_go_out_as_typed")}</small>
   <label>${W("settings.commands_one_per_line_as_is")}<textarea class="mc-list" rows="5" spellcheck="false" placeholder="[VER]&#10;[ZT]"></textarea></label>
   <div class="mc-row"><button class="is-b mc-load">${W("settings.load_from_txt")}</button><input type="file" class="mc-file" accept=".txt,text/plain" hidden><button class="is-b mc-batch">${W("settings.run")}</button><button class="is-b mc-copy">${W("settings.copy_replies")}</button><span class="mc-bst"></span></div>
   <div class="mc-rep"></div>
   <h4>${W("settings.test_command_for_15_s")}</h4>
   <div class="mc-row"><label>${W("settings.command")}<input class="mc-raw" maxlength="20" spellcheck="false" placeholder="[SETINC:043]"></label><button class="is-b mc-send">${W("settings.send_for_15_s")}</button></div>
   <div class="is-now mc-now"></div>
   <small class="is-note">${W("settings.belt_running_for_15_s_it")}</small>`;
  const $=q=>box.querySelector(q),raw=$('.mc-raw'),ml=$('.mc-list'),bst=$('.mc-bst'),bb=$('.mc-batch');let msg='',batch=null;const hist=[];
  const WRITE=/^\[(SPDMAX|SPDMIN|INCMAX|INCMIN|GC3|NS1|NS3|WSIZE):[^\]]+\]|^\[RESET|^\[FADJ/i;
  const post=async path=>{const r=await controls.send(path);if(!r.ok)throw Error(W("settings.rejected"));};
  const sendOnce=async p=>{const t=ent('text','Motor Raw Command'),b=ent('button','Motor Raw Send');if(!t||!b)throw Error(W("settings.needs_new_firmware"));await post('/text/'+encodeURIComponent(t.name)+'/set?value='+encodeURIComponent(p));await post('/button/'+encodeURIComponent(b.name)+'/press');};
  {let ib=false;const bd=$('.mc-baud');bd.onchange=async()=>{const d=ent('number','UART Baud Rate');if(!d){bst.textContent=W("settings.needs_new_firmware");return;}if(+bd.value!==4800&&!confirm(W("settings.change_the_board_link_speed_to")+bd.value+W("settings.if_the_board_does_not_use"))){bd.value=String(numv('number','UART Baud Rate')??4800);return;}try{await post('/number/'+encodeURIComponent(d.name)+'/set?value='+bd.value);ST($('.mc-baudok'),'✓');setTimeout(()=>{ST($('.mc-baudok'),'');},2000);}catch(e){ST($('.mc-baudok'),e.message);}};
   painters.push(()=>{if(!ib&&controls.fresh()){const v=numv('number','UART Baud Rate');if(v!=null){if(![...bd.options].some(o=>+o.value===v))bd.add(new Option(String(v),String(v)));bd.value=String(v);ib=true;}}});}
  $('.mc-load').onclick=()=>$('.mc-file').click();
  $('.mc-file').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;ml.value=(await f.text()).replace(/\r/g,'').trim();bst.textContent=ml.value.split('\n').filter(Boolean).length+W("settings.commands");e.target.value='';};
  $('.mc-send').onclick=async()=>{const p=raw.value.trim();if(WRITE.test(p)&&!confirm(W("settings.this_writes_to_the_motor_board")+p+W("settings.the_value_stays_in_the_board")))return;try{await sendOnce(p);msg='';}catch(e){msg=W("settings.error")+e.message;}paint();};
  bb.onclick=async()=>{if(batch){batch.stop=true;return;}
   const L=ml.value.split('\n').map(x=>x.trim()).filter(x=>/^\[[^\]]{1,24}\]$/.test(x));if(!L.length){bst.textContent=W("settings.no_commands_like_name_or_name");return;}
   const w=L.filter(x=>WRITE.test(x));if(w.length&&!confirm(W("settings.the_list_has_board_write_commands")+w.join(' ')+W("settings.run_them_too")))return;
   batch={stop:false};bb.textContent=W("settings.stop");
   for(let i=0;i<L.length&&!batch.stop;i++){bst.textContent=(i+1)+' / '+L.length+' · '+L[i];try{await sendOnce(L[i]);}catch(e){bst.textContent=W("settings.error")+e.message;break;}
    for(let k=0;k<10&&!batch.stop;k++)await new Promise(r=>setTimeout(r,500));
    const st=val('text_sensor','Motor Test Status')||'';if(/только|нельзя|Формат/.test(st)){bst.textContent=st;break;}}
   if(batch.stop)bst.textContent=W("settings.stopped");else if(/\//.test(bst.textContent))bst.textContent=W("settings.done_unusual_replies_highlighted");batch=null;bb.textContent=W("settings.run");};
  $('.mc-copy').onclick=async()=>{const txt=hist.slice().reverse().join('\n');try{await navigator.clipboard.writeText(txt);bst.textContent=W("settings.copied_2")+hist.length;}catch{const ta=document.createElement('textarea');ta.value=txt;document.body.append(ta);ta.select();try{document.execCommand('copy');bst.textContent=W("settings.copied_2")+hist.length;}catch{bst.textContent=W("settings.copy_failed");}ta.remove();}};
  painters.push(()=>{const a=numv('sensor','Treadmill Incline'),f=numv('sensor','Treadmill Incline Feedback'),st=val('text_sensor','Motor Test Status');
   {const rp=val('text_sensor','Motor Probe Replies');if(rp&&rp!=='…'&&hist[0]!==rp){hist.unshift(rp);hist.length=Math.min(hist.length,80);}$('.mc-rep').innerHTML=(rp==='…'?`<div class="mc-wait">${W("settings.waiting")}</div>`:'')+hist.map(h=>{const rep=h.split(' → ')[1]??'',odd=rep.replace(/\[SETINC:[^\]]*\]/g,'').replace(/нет ответа/,'').trim();return `<div class="${odd?'mc-hit':''}">${h.replace(/[<&]/g,'')}</div>`;}).join('');}
   $('.mc-now').innerHTML=`<span>${W("settings.sent_to_motor")} <b>${a==null?'—':a.toFixed(1)}</b></span><span>${W("settings.board_reply")} <b>${f==null?'—':f.toFixed(1)}</b></span><em>${msg||st||''}</em>`;});}
 // Motor step test (10.10): the motor moves only when the target differs enough from where the deck REALLY is,
 // so every check starts from a clean position: 1.0 → 3.0 (2 levels, always moves) → 3.0 + step. Nothing accumulates.
 {const c=customs.incstep,box=el('div','is-box'),now=el('div','is-now'),r1=el('div','is-row'),r2=el('div','is-row'),note=el('small','is-note');
  c.append(box);box.append(now,r1,r2,note);
  note.textContent=W("settings.the_belt_must_run_slow_a");
  let msg='',busyT=false;const PAUSE=8000,btns=[];
  const send=async v=>{const d=ent('number','Set Incline');if(!d||!controls.fresh())throw Error(W("settings.offline"));const r=await controls.send('/number/'+encodeURIComponent(d.name)+'/set?value='+v);if(!r.ok)throw Error(W("settings.rejected"));};
  const wait=async(ms,txt)=>{for(let t=Math.ceil(ms/1000);t>0;t--){msg=txt+' · '+t+W("settings.s");paint();await new Promise(r=>setTimeout(r,1000));}};
  const run=async(seq,final)=>{if(busyT)return;busyT=true;btns.forEach(b=>b.disabled=true);
   try{for(let i=0;i<seq.length;i++){const v=seq[i];await send(v);if(i<seq.length-1)await wait(PAUSE,W("settings.sent")+v.toFixed(1)+W("settings.waiting_2"));}msg=final;}catch(e){msg=W("settings.error")+e.message;}
   busyT=false;btns.forEach(b=>b.disabled=false);paint();};
  for(let i=1;i<=10;i++){const dv=i/10,t=(3+dv).toFixed(1),b=el('button','is-b');b.textContent='+'+dv.toFixed(1).replace('.',',');b.title=W("settings.1_0_3_0")+t;
   b.onclick=()=>run([1,3,3+dv],W("settings.sent")+t+W("settings.step_2")+dv.toFixed(1)+W("settings.did_the_deck_move_from_3"));r1.append(b);btns.push(b);}
  {const b=el('button','is-b is-zero');b.textContent=W("settings.tenths_check");b.onclick=()=>run([1,3,4.3,5],W("settings.sent_5_0_after_4_3"));r2.append(b);btns.push(b);}
  {const b=el('button','is-b');b.textContent=W("settings.to_0");b.onclick=()=>run([2,0],W("settings.deck_at_zero"));r2.append(b);btns.push(b);}
  painters.push(()=>{const a=numv('sensor','Treadmill Incline');now.innerHTML=`<span>${W("settings.sent_to_motor")} <b>${a==null?'—':a.toFixed(1)}</b></span><em>${msg}</em>`;});}
 {const c=customs.motortemp;painters.push(()=>{const t=numv('sensor','Motor'),lim=numv('number','Overheat Stop Temperature')??85,a=lim-20,band=t==null?-1:t<a?0:t<=lim?1:2;
  const B=[['var(--z2)',`&lt;${a}°C`,W("settings.optimal"),W("settings.light_load_large_thermal_margin")],['var(--amber-55)',`${a}–${lim}°C`,W("settings.attention"),W("settings.check_ventilation_and_load")],['var(--red-57)',`&gt;${lim}°C`,W("settings.overheat"),W("settings.reduce_load_with_protection_on_the")]];
  const html=`<div class="mt-now${band<0?' off':''}" style="--c:${band<0?'var(--gray-59)':B[band][0]}"><small>${W("settings.motor_temperature")}</small><b>${t==null?'—':Math.round(t)+'°C'}</b></div><div class="mt-scale">${B.map((b,i)=>`<div class="mt-b${i===band?' on':''}" style="--c:${b[0]}"><i>${b[1]}</i><span><b>${b[2]}</b>${b[3]}</span></div>`).join('')}</div>`;if(c.innerHTML!==html)c.innerHTML=html;});}
 // ---- Belt: front/rear zones, length, live position; zone borders draggable (send on release) ----
 {const c=customs.belt,wizard=el('section','cw cw-unified',`
<div class="cw-main"><figure class="cw-drawing"><svg viewBox="15 43 432 201" role="img" id="cw-diagram">
<defs><pattern id="cw-belt" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 8V0" stroke="#354352" stroke-width=".6" opacity=".48"/></pattern><clipPath id="cw-beltclip"><rect x="92" y="69" width="329" height="112" rx="8"/></clipPath><g id="cw-feet"><path d="M-7-6c-4-5-3-13 1-15 5-2 10 3 10 9v12c0 5-3 7-6 6-4-1-5-5-5-12Z"/><path d="M7 6c4 5 3 13-1 15-5 2-10-3-10-9V0c0-5 3-7 6-6 4 1 5 5 5 12Z" transform="translate(13 0)"/></g></defs>
<rect x="34" y="47" width="405" height="156" rx="19" fill="#232e39" stroke="#435367" stroke-width="1.4"/><rect x="75" y="61" width="354" height="128" rx="12" fill="#111820" stroke="#4a5c6e"/>
<rect x="92" y="69" width="329" height="112" rx="8" fill="#202b36"/><rect x="92" y="69" width="329" height="112" rx="8" fill="url(#cw-belt)"/>
<g clip-path="url(#cw-beltclip)"><rect id="cw-frontZone" class="zone" x="95" y="73" width="132" height="104" rx="7"/><rect id="cw-rearZone" class="zone" x="286" y="73" width="132" height="104" rx="7"/><path class="cw-center-divider" d="M256 75v100" stroke="#718397" opacity=".5" stroke-dasharray="4 6"/></g>
<rect x="33" y="49" width="48" height="152" rx="13" fill="#303e4b" stroke="#536476"/><path d="M45 56h23M45 194h23" stroke="#667789" stroke-linecap="round"/><rect x="23" y="91" width="50" height="68" rx="8" fill="#344557" stroke="#63798f"/><g transform="translate(0 13) rotate(-90 48 112)"><rect x="30" y="99" width="36" height="26" rx="4" fill="#152c3c" stroke="#6b9bb9"/><path d="M36 112h7l4-5 5 10 5-5h4" fill="none" stroke="#8bd1fa" stroke-width="1.2"/></g>
<path d="M75 53h84q8 0 8 7v4M75 197h84q8 0 8-7v-4" fill="none" stroke="#627587" stroke-width="7" stroke-linecap="round"/><path d="M85 55h74M85 195h74" stroke="#9babbc" opacity=".3" stroke-width="1.5"/>
<text id="cw-frontLabel" class="zone-text" x="161" y="96"></text><text id="cw-rearLabel" class="zone-text" x="352" y="96"></text><g id="cw-frontFeet" class="foot" transform="translate(154 135)" hidden><use href="#cw-feet"/></g><g id="cw-rearFeet" class="foot" transform="translate(345 135)" hidden><use href="#cw-feet"/></g>
<g id="cw-direction" hidden><path d="M238 133h37m-7-7 7 7-7 7" fill="none" stroke="#90b9d5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>
<path d="M94 224h322" stroke="#374656" stroke-width="1"/><circle cx="94" cy="224" r="2.5" fill="#63798d"/><circle cx="416" cy="224" r="2.5" fill="#63798d"/><text id="cw-targetLegend" x="255" y="240" text-anchor="middle" fill="#8fa0b3" font-size="12" font-weight="650"></text>
<g id="cw-markers" hidden></g><g id="cw-runfree-labels" class="cw-runfree-labels" aria-hidden="true"><text class="accel" y="125" dominant-baseline="middle"></text><text class="comfort" dominant-baseline="middle"><tspan y="119"></tspan><tspan y="131"></tspan></text><text class="decel" y="125" dominant-baseline="middle"></text></g><g id="cw-position" hidden><path d="M0 73v105"/><circle cy="124" r="4"/><text y="199" text-anchor="middle"></text></g>
</svg><div id="cw-mobile-legend" class="cw-mobile-legend"></div></figure><div class="cw-aside"><div id="cw-summary"></div><div id="cw-flow" hidden><div class="cw-steps" id="cw-steps"><div class="cw-step" id="cw-step1"><b>1</b><span></span></div><div class="cw-step" id="cw-step2"><b>2</b><span></span></div></div>
<div id="cw-stage" class="cw-stage"></div><div aria-live="polite"><h4 id="cw-title"></h4><p id="cw-detail"></p></div>
<div id="cw-timing" hidden><div class="cw-timer-row"><div id="cw-timer" class="cw-timer"></div><small id="cw-total"></small></div><div id="cw-progress" class="cw-progress" role="progressbar" aria-valuemin="0" aria-valuemax="60"><div><i></i></div><div><i></i></div></div></div>
</div></div></div>
<div class="cw-bottom" id="cw-bottom" hidden><small id="cw-safety"></small><button type="button" class="ds-ghost" id="cw-close"></button><button type="button" class="ds-go" id="cw-start"></button><button type="button" class="ds-go cw-stop" id="cw-stop" hidden></button></div>`);
  const side=wizard.querySelector('#cw-summary'),name=tx(el('h4'),"settings.belt_calibration"),
   open=tx(el('button','ds-go'),"settings.calibrate_60_s");
  open.type='button';open.setAttribute('aria-controls','cw-flow');wizard.id='cw-wizard';wizard.setAttribute('aria-labelledby','cw-title');
  side.append(name,tx(el('p'),"settings.drag_the_markers_on_the_belt"),open);c.append(wizard);
  const q=id=>wizard.querySelector('#cw-'+id);
  const beltLengthLegend=L=>W("settings.belt_length")+' · '+(Number.isFinite(L)&&L>0?L+' '+W("settings.cm"):'—');
  q('title').tabIndex=-1;
  let drag=null,deadline=0,opened=false,reopenResult=false;
  const setOpen=value=>{if(value&&drag){drag.row.dirty=false;drag=null;}opened=value;paint();(value?q('title'):open).focus();};
  open.onclick=()=>{reopenResult=false;setOpen(true);};
  q('close').onclick=()=>{if(calibrationLocked())return;reopenResult=false;setOpen(false);};
  const safety=()=>W("settings.if_you_need_to_stop_use");
  const pollPending=()=>{clearTimeout(deadline);deadline=setTimeout(()=>paint(),8100);};
  const sendCal=async kind=>{
   const start=kind==='start', d=ent('button',start?'Start Calibration':'Stop Treadmill');
   if(!d||!controls.fresh()||!beltEntity()||beltEntity()._cached)return;
   if(start){if(!canEdit()||calibrationPending||!['idle','done','stopped','failed','blocked_busy','blocked_overheat'].includes(readCal().phase))return;
    if(!confirm(W("settings.the_belt_will_move_at_4")))return;
    if(!canEdit())return;
   }else if(q('stop').disabled||q('stop').hidden)return;
   const request={kind,before:readCal().phase,until:Date.now()+8000};calibrationPending=request;pollPending();paint();
   try{await controls.send('/button/'+encodeURIComponent(d.name)+'/press');}catch{} // Only fresh board telemetry confirms an outcome.
   paint();
  };
  q('start').onclick=()=>sendCal('start');q('stop').onclick=()=>sendCal('stop');
  painters.push(()=>{
   const board=readCal(),entity=beltEntity(),fresh=!!entity&&!entity._cached&&controls.fresh();
   const phase=beltCalibrationView(board,calibrationPending,fresh,Date.now());
   if(calibrationPending&&fresh&&phase===board.phase&&phase!=='stopping'){
    calibrationPending=null;clearTimeout(deadline);queueMicrotask(paint);
   }
   if(fresh&&beltCalibrationInFlight(board.phase))reopenResult=true;
   const expanded=opened||reopenResult||!!calibrationPending;
   if(expanded&&phase!=='done'&&drag){drag.row.dirty=false;drag=null;}
   side.hidden=expanded;q('flow').hidden=q('bottom').hidden=!expanded;open.setAttribute('aria-expanded',String(expanded));
   wizard.classList.toggle('cw-show-zones',!expanded||phase==='done');q('markers').toggleAttribute('hidden',expanded&&phase!=='done');
   if(!expanded){
    wizard.dataset.phase='rest';q('direction').toggleAttribute('hidden',true);
    for(const k of ['front','rear']){q(k+'Feet').toggleAttribute('hidden',true);q(k+'Zone').setAttribute('class','zone plain');ST(q(k+'Label'),'');}
    ST(q('targetLegend'),beltLengthLegend(numv('number','TM Length')));
    q('diagram').setAttribute('aria-label',W("settings.belt_diagram_and_zone_boundaries"));return;
   }
   q('steps').hidden=q('stage').hidden=phase==='done';
   q('close').hidden=calibrationLocked();ST(q('close'),W("settings.close"));
   if(!entity&&!calibrationPending&&controls.fresh()){
    ST(q('stage'),W("settings.belt_calibration"));ST(q('title'),W("settings.the_wizard_requires_newer_firmware"));ST(q('detail'),'');
    q('timing').hidden=q('start').hidden=q('stop').hidden=true;return;
   }
   const nowActive=phase==='front'||phase==='rear', finished=phase==='done', terminal=['idle','done','stopped','failed','blocked_busy','blocked_overheat'].includes(phase);
   const progress=nowActive?(phase==='front'?30:60)-board.left:0;
   const text={
    idle:[W("settings.two_steps_60_s"),W("settings.belt_calibration"),W("settings.first_use_the_front_zone_near")],
    front:[W("settings.step_1_of_2"),W("settings.front_zone"),W("settings.stay_in_the_highlighted_zone_near")],
    rear:[W("settings.step_2_of_2"),W("settings.rear_zone"),W("settings.move_into_the_highlighted_zone_only")],
    starting:[W("settings.starting"),W("settings.waiting_for_the_controller"),''],
    finishing:[W("settings.finishing"),W("settings.checking_the_measurements"),W("settings.waiting_for_the_controller_result")],
    done:[W("settings.done"),W("settings.calibration_complete"),board.defaults?W("settings.some_measurements_were_out_of_range"):W("settings.the_controller_confirmed_the_new_values")],
    stopping:[W("settings.stopping"),W("settings.waiting_for_controller_confirmation"),safety()],
    stopped:[W("settings.interrupted"),W("settings.calibration_cancelled"),W("settings.the_controller_cancelled_the_run_incomplete")],
    failed:[W("settings.not_completed"),W("settings.not_enough_data"),W("settings.measurements_for_both_zones_could_not")],
    offline:[W("settings.offline_2"),W("settings.state_unknown"),safety()],
    uncertain:[W("settings.unconfirmed"),W("settings.state_unknown"),safety()],
    blocked_busy:[W("settings.not_started"),W("settings.stop_the_treadmill_first"),''],
    blocked_overheat:[W("settings.not_started"),W("settings.motor_protection_blocked_calibration"),''],
   }[phase]||[W("settings.waiting_3"),W("settings.no_calibration_status"),''];
   wizard.dataset.phase=phase;ST(q('stage'),text[0]);ST(q('title'),text[1]);ST(q('detail'),text[2]);
   q('diagram').setAttribute('aria-label',W("settings.belt_diagram_top_view"));
   ST(q('frontLabel'),finished?'':W("settings.front_zone_2"));ST(q('rearLabel'),finished?'':W("settings.rear_zone_2"));
   ST(q('targetLegend'),nowActive?W("settings.target_zone"):finished?beltLengthLegend(board.length):W("settings.belt"));
   for(const [key,i] of [['front',1],['rear',2]]){
    const lit=phase===key,done=finished||phase==='finishing'||i===1&&phase==='rear',step=q('step'+i);
    step.classList.toggle('active',lit);step.classList.toggle('complete',done);ST(step.firstElementChild,done?'✓':i);
    ST(step.lastElementChild,i===1?W("settings.front_zone_30_s"):W("settings.rear_zone_30_s"));
    q(key+'Zone').setAttribute('class','zone'+(lit?' active':phase==='idle'?' ready':finished?' plain':''));
    q(key+'Label').setAttribute('class','zone-text'+(lit?' active':finished?' complete':''));q(key+'Feet').toggleAttribute('hidden',!lit);
   }
   q('direction').toggleAttribute('hidden',phase!=='rear');
   q('timing').hidden=!nowActive;
   if(nowActive){ST(q('timer'),'00:'+String(board.left).padStart(2,'0'));ST(q('total'),progress+' / 60 '+W("settings.s_2"));
    q('progress').setAttribute('aria-label',W("settings.calibration_progress"));q('progress').setAttribute('aria-valuenow',progress);
    [...q('progress').children].forEach((part,i)=>{part.firstElementChild.style.width=Math.max(0,Math.min(100,(progress-i*30)/30*100))+'%';part.classList.toggle('complete',progress>=30*(i+1));});}
   ST(q('safety'),phase==='starting'?safety():phase==='idle'?W("settings.attach_the_safety_key_before_starting"):nowActive||phase==='finishing'?safety():'');
   q('start').hidden=!terminal; q('start').disabled=!terminal||!canEdit()||!ent('button','Start Calibration');ST(q('start'),phase==='idle'?W("settings.start"):W("settings.calibrate_again"));
   q('stop').hidden=!(nowActive||['finishing','stopping'].includes(phase)||phase==='uncertain'&&['front','rear','finishing'].includes(board.phase));q('stop').disabled=phase==='stopping'||!fresh||!ent('button','Stop Treadmill');ST(q('stop'),W("settings.stop"));
  });
  const svg=q('diagram'),markers=q('markers');
  const keys=[['TM Accel','a',199,"settings.belt.acceleration"],['TM Decel','d',63,"settings.belt.deceleration"]];
  const legend=q('mobile-legend');
  legend.innerHTML=keys.map(([,k])=>`<div class="${k}"><b></b><span></span></div>`).join('');
  markers.innerHTML=keys.map(([name,k,y])=>`<g class="cw-mark ${k}" data-n="${name}"><title></title><path d="M0 73v104"/><rect class="hit" x="-12" y="60" width="24" height="143"/><circle cy="${y===63?74:176}" r="3"/><text class="cw-mark-value" y="${y}" text-anchor="middle"></text></g>`).join('');
  const markX=(v,L)=>92+329*Math.max(0,Math.min(1,v/L));
  const moveMark=(h,v,L)=>{h.setAttribute('transform',`translate(${markX(v,L)} 0)`);ST(h.querySelector('.cw-mark-value'),v);h.dataset.value=v;};
  // Purely visual: zone labels follow the current marker coordinates.
  const annotateBelt=L=>{
   const marks=[...markers.children],values=marks.map(h=>h.hasAttribute('hidden')?NaN:Number(h.dataset.value));
   marks.forEach((h,i)=>{const name=W(keys[i][3]);const item=legend.children[i];ST(item.firstElementChild,Number.isFinite(values[i])?values[i]+' '+W("settings.cm"):'—');ST(item.lastElementChild,name);});
   if(!Number.isFinite(L)||L<=0||!Number.isFinite(values[0])||!Number.isFinite(values[1])||values[0]>=values[1]){q('runfree-labels').setAttribute('hidden','');return;}
   q('runfree-labels').removeAttribute('hidden');
   const limits=[92,markX(values[0],L),markX(values[1],L),421];
   const labels=[...q('runfree-labels').children];
   ST(labels[0],W("settings.acceleration"));ST(labels[2],W("settings.deceleration"));
   const centerLines=[...labels[1].children];ST(centerLines[0],W("settings.constant"));ST(centerLines[1],W("settings.speed"));
   labels.forEach((t,i)=>{const x=(limits[i]+limits[i+1])/2;t.setAttribute('x',x);t.removeAttribute('hidden');
    if(i===1)centerLines.forEach(line=>line.setAttribute('x',x));
    const width=i===1?Math.max(...centerLines.map(line=>line.getComputedTextLength())):t.getComputedTextLength();
    if(limits[i+1]-limits[i]<width+8)t.setAttribute('hidden','');});
  };
  const beltEditable=()=>['rest','done'].includes(wizard.dataset.phase)&&!calibrationLocked();
  const editMark=(h,v,L)=>{moveMark(h,v,L);annotateBelt(L);};
  svg.addEventListener('pointerdown',e=>{const h=e.target.closest('.cw-mark');if(!h||drag||!beltEditable()||e.button!==0)return;
   const row=rowOf(h.dataset.n);if(!row?.inp||!canEdit(row))return;
   svg.setPointerCapture(e.pointerId);drag={row,h,id:e.pointerId};e.preventDefault();});
  svg.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId||!beltEditable()||!canEdit(drag.row))return;
   const mat=svg.getScreenCTM(),L=numv('number','TM Length'),d=ent('number',drag.row.f[1]);if(!mat||!L||!d)return;
   const x=new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse()).x;
   const v=Math.max(+d.min_value,Math.min(+d.max_value,Math.round((x-92)/329*L)));if(!Number.isFinite(v))return;drag.v=v;editMark(drag.h,v,L);
   drag.row.inp.value=v;drag.row.dirty=true;});
  const stopDrag=(e,commit)=>{if(!drag||drag.id!==e.pointerId)return;const {row,v}=drag;drag=null;
   if(commit&&v!=null&&beltEditable()&&canEdit(row))send(row,v);else{row.dirty=false;paint();}};
  svg.addEventListener('pointerup',e=>stopDrag(e,true));svg.addEventListener('pointercancel',e=>stopDrag(e,false));svg.addEventListener('lostpointercapture',e=>stopDrag(e,false));
  painters.push(()=>{const board=readCal(),done=wizard.dataset.phase==='done',pos=q('position'),L=numv('number','TM Length')??(done?board.length:null);
   const ed=beltEditable()&&canEdit();
   [...markers.children].forEach((h,i)=>{const [n]=keys[i],row=rowOf(n);if(drag?.h===h)return;
    const confirmed=done?(i===0?board.accel:board.decel):null;
    const v=(row?.dirty&&row.inp?.value!==''?+row.inp.value:numv('number',n))??confirmed;
    h.toggleAttribute('hidden',!L||v==null);h.classList.toggle('editable',ed);
    ST(h.querySelector('title'),(row?W(row.f[2]):n)+' · '+v+' '+W("settings.cm"));if(L&&v!=null)moveMark(h,v,L);});
   if(['rest','done'].includes(wizard.dataset.phase)&&active==='belt')annotateBelt(L);
   const v=numv('sensor','My Distance'),visible=wizard.dataset.phase==='rest'&&controls.fresh()&&L&&v>0&&v<L;
   pos.toggleAttribute('hidden',!visible);if(visible){pos.setAttribute('transform',`translate(${markX(v,L)} 0)`);ST(pos.querySelector('text'),W("settings.you"));}
  });}
 // ---- HR monitor (09.10 v2): strap card left, «Find / Change» right → dialog with scan countdown + list; 30 s check below.
 const hrOn=()=>/^подключ|^connected/i.test(String(val('text_sensor','Pulse monitor')??''));
 {const c=customs.hrmon;let dlg=null,scanAt=0,msg='',sending=false;
  const go=async(path,m)=>{sending=true;msg=m;paint();try{const r=await controls.send(path);if(!r.ok)msg=W("settings.rejected_by_the_treadmill_2");}catch{msg=W("settings.no_connection");}sending=false;paint();};
  const setMac=(mac,m)=>{const d=ent('text','HR Monitor MAC');if(d)go('/text/'+encodeURIComponent(d.name)+'/set?value='+encodeURIComponent(mac),m);};
  const scan=()=>{const d=ent('button','HR Scan');if(!d)return;scanAt=Date.now();go('/button/'+encodeURIComponent(d.name)+'/press','');};
  const close=()=>{dlg?.remove();dlg=null;msg='';};
  const open=()=>{if(dlg)return;dlg=el('div','hm-ov');dlg.innerHTML=`<div class="hm-dlg" role="dialog"><div class="hm-dh"><b>${W("settings.monitors_nearby")}</b><button class="hm-x" title="${W("settings.close")}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div class="hm-scan"><div class="hm-ring"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19"/><circle class="hm-arc" cx="22" cy="22" r="19"/></svg><b></b></div><div class="hm-sc-t"><b></b><small></small></div><button class="ds-ghost hm-again"></button></div><div class="hm-list"></div><div class="hm-foot"><button class="ds-ghost hm-def">${W("settings.back_to_default")}</button><small class="hm-msg"></small></div></div>`;
   wrap.append(dlg);dlg.onclick=e=>{if(e.target===dlg)close();};dlg.querySelector('.hm-x').onclick=close;dlg.querySelector('.hm-again').onclick=scan;dlg.querySelector('.hm-def').onclick=()=>{if(confirm(W("settings.use_the_monitor_from_the_firmware")))setMac('',W("settings.switching"));};
   if(String(val('text_sensor','HR Scan Result')??'')!=='scanning')scan();paint();};
  const paint=()=>{const conn=hrOn(),hr=numv('sensor','Heart Rate'),bat=numv('sensor','Battery Level'),name=val('text_sensor','BT Model'),app=/^подключ|^connected/i.test(String(val('text_sensor','Zwift')??'')),D=typeof TMDiag!=='undefined',dg=D?TMDiag.board():{},drops=D?TMDiag.day().hrdrop:0,can=!!ent('text','HR Monitor MAC');
   const override=!!selectedProfile?.hr_monitor_mac,perProfile=!!selectedProfile&&Object.hasOwn(selectedProfile,'hr_monitor_mac');
   const since=conn&&dg.hrSince?Math.round((Date.now()-dg.hrSince)/60000):null,st=!controls.fresh()?W("settings.no_connection"):conn?W("settings.connected"):W("settings.not_connected_put_the_strap_on");
   const html=`<div class="hm-card ${conn?'on':''}"><div class="hm-heart"><span>♥</span><b>${conn&&hr?Math.round(hr):'—'}</b><small>${W("settings.bpm")}</small></div><div class="hm-info"><b class="hm-name">${conn?'':W("settings.no_monitor")}</b><span class="hm-st">${st}</span>
    <div class="hm-facts">${bat!=null&&conn?`<span><small>${W("settings.battery")}</small>${Math.round(bat)}%</span>`:''}<span><small>${W("settings.no_drops_for")}</small>${since!=null?(since<60?since+W("settings.min"):Math.floor(since/60)+W("settings.h")+since%60+W("settings.min")):'—'}</span><span><small>${W("settings.drops_while_running_24_h")}</small>${drops??0}</span></div></div>
    <div class="hm-act"><button class="ds-go hm-find" ${can&&controls.fresh()?'':'disabled'}>${perProfile?W("profiles.hr_monitor_change_shared"):conn?W("settings.change"):W("settings.find_monitor")}</button>${override?`<small>${W("profiles.hr_monitor_override")}</small>`:''}${can?'':`<small>${W("settings.needs_firmware_98_hr_select")}</small>`}</div></div>`;
   if(c.dataset.h!==html+name){c.dataset.h=html+name;c.innerHTML=html;if(conn)c.querySelector('.hm-name').textContent=name||W("settings.monitor");c.querySelector('.hm-find').onclick=open;}
   if(!dlg)return;const res=String(val('text_sensor','HR Scan Result')??''),cur=String(val('text','HR Monitor MAC')??'').toUpperCase(),left=Math.max(0,20-Math.floor((Date.now()-scanAt)/1000)),scanning=scanAt&&(left>0||res==='scanning');
   const ring=dlg.querySelector('.hm-ring');ring.classList.toggle('on',!!scanning);ring.querySelector('b').textContent=scanning?left:'✓';ring.querySelector('.hm-arc').style.strokeDashoffset=scanning?String(119.4*(1-left/20)):'0';
   dlg.querySelector('.hm-sc-t b').textContent=scanning?W("settings.searching"):W("settings.search_finished");dlg.querySelector('.hm-sc-t small').textContent=scanning?W("settings.0_s_left_wear_the_strap",left):W("settings.tap_a_monitor_to_connect");
   const ag=dlg.querySelector('.hm-again');ag.textContent=W("settings.search_again");ag.hidden=!!scanning;ag.disabled=sending;dlg.querySelector('.hm-def').hidden=!cur;dlg.querySelector('.hm-msg').textContent=msg;
   const rows=res&&res!=='scanning'&&res!=='none'?res.split(';').map(x=>x.split('|')).filter(x=>x.length>=3):[],lk=JSON.stringify([rows,cur,sending,scanning&&!rows.length,res]),list=dlg.querySelector('.hm-list');if(list.dataset.k===lk)return;list.dataset.k=lk;
   if(!rows.length){list.innerHTML=`<div class="hm-empty">${scanning?W("settings.nothing_yet"):res==='none'?W("settings.nothing_found_wear_the_strap_or"):''}</div>`;return;}
   list.replaceChildren(...rows.sort((a,b)=>+b[2]-+a[2]).map(([mac,nm,rssi])=>{const sel=mac.toUpperCase()===cur,q=+rssi>-65?3:+rssi>-80?2:1,r=el('button','hm-dev'+(sel?' on':''));r.disabled=sending||sel;
    r.innerHTML=`<span class="hm-dic">♥</span><span class="hm-dn"><b></b><small>${mac}</small></span><span class="hm-sig s${q}" title="${rssi} dBm"><i></i><i></i><i></i></span><span class="hm-dst">${sel?W("settings.selected"):W("settings.connect")}</span>`;r.querySelector('b').textContent=nm||W("settings.no_name");
    r.onclick=()=>setMac(mac,W("settings.switching_connects_in_5_15_s"));return r;}));};
  painters.push(paint);setInterval(()=>{if(dlg)paint();},1000);}
 {const c=customs.hrtest,box=el('div','ht-box'),head=el('div','ht-head'),btn=tx(el('button','ds-go'),"settings.check_for_30_s"),hint=el('span','ht-hint'),bar=el('div','ht-bar'),cv=el('canvas','ht-cv'),res=el('div','ht-res');
  head.append(btn,hint);bar.append(el('i'));box.append(head,bar,cv,res);c.append(box);cv.hidden=bar.hidden=true;cv.width=900;cv.height=140;let run=null;
  const draw=()=>{const x=cv.getContext('2d'),w=cv.width,h=cv.height;x.clearRect(0,0,w,h);x.strokeStyle='color-mix(in srgb,var(--ink) 6%,transparent)';for(let i=1;i<6;i++){x.beginPath();x.moveTo(i*w/6,0);x.lineTo(i*w/6,h);x.stroke();}if(!run||run.pts.length<2)return;const v=run.pts.map(p=>p[1]),lo=Math.min(...v)-6,hi=Math.max(...v)+6,P=([t,y])=>[(t-run.t0)/30000*w,h-(y-lo)/(hi-lo||1)*h];
   const g=x.createLinearGradient(0,0,0,h);g.addColorStop(0,'color-mix(in srgb,var(--red-68) 33%,transparent)');g.addColorStop(1,'color-mix(in srgb,var(--red-68) 0%,transparent)');x.beginPath();run.pts.forEach((p,i)=>{const [a,b]=P(p);i?x.lineTo(a,b):x.moveTo(a,b);});const [ex]=P(run.pts.at(-1)),[sx]=P(run.pts[0]);x.lineTo(ex,h);x.lineTo(sx,h);x.closePath();x.fillStyle=g;x.fill();
   x.beginPath();run.pts.forEach((p,i)=>{const [a,b]=P(p);i?x.lineTo(a,b):x.moveTo(a,b);});x.strokeStyle='var(--red-68)';x.lineWidth=3;x.lineJoin='round';x.stroke();};
  const chip=(ok,t)=>`<span class="ht-c ${ok?'ok':'bad'}">${t}</span>`;
  btn.onclick=()=>{cv.hidden=bar.hidden=false;run={t0:Date.now(),pts:[],last:null,gaps:0,jumps:0,zeros:0};btn.disabled=true;res.innerHTML='';hint.textContent=W("settings.stand_still");
   const tm=setInterval(()=>{const now=Date.now(),hr=numv('sensor','Heart Rate'),e=ent('sensor','Heart Rate');if(hr===0)run.zeros++;
    if(hr>0&&e!==run.last){const prev=run.pts.at(-1);if(prev&&now-prev[0]>3500)run.gaps++;if(prev&&Math.abs(hr-prev[1])>25)run.jumps++;run.pts.push([now,hr]);run.last=e;}
    const pc=Math.min(1,(now-run.t0)/30000);bar.firstChild.style.width=(pc*100)+'%';draw();const left=Math.ceil(30-pc*30);if(pc<1){hint.textContent=W("settings.stand_still_2")+left+W("settings.s");return;}
    clearInterval(tm);btn.disabled=false;const n=run.pts.length,v=run.pts.map(p=>p[1]),ok=n&&!run.gaps&&!run.jumps&&!run.zeros;
    hint.textContent='';SH(res,`<div class="ht-v ${ok?'ok':'bad'}">${!n?W("settings.no_heart_rate"):ok?W("settings.signal_is_good"):W("settings.signal_is_unstable")}</div><div class="ht-cs">${n?chip(true,`${Math.min(...v)}–${Math.max(...v)} ${W("settings.bpm")}`):''}${chip(!run.gaps,W("settings.gaps")+run.gaps)}${chip(!run.jumps,W("settings.jumps")+run.jumps)}${chip(!run.zeros,W("settings.zeros")+run.zeros)}</div>`+(ok?'':`<small class="ht-tip">${!n?W("settings.strap_not_connected_or_not_touching"):W("settings.wet_the_electrodes_and_tighten_the")}</small>`));},500);};
  painters.push(()=>{if(!run||!btn.disabled)btn.disabled=!controls.fresh()||!hrOn();if(!run)hint.textContent=hrOn()?W("settings.wear_the_strap_and_stand_still"):W("settings.connect_a_monitor_first");});}
 // ---- Diagnostics: live SSE cards, browser-only chart and persistent event journal ----
 // Maintenance is stored on the board; the browser only reads and edits the shared settings.
 let maintenance=null;
 const maintenanceNumber=m=>(m/1000).toLocaleString(W("settings.en_gb"),{maximumFractionDigits:1});
 const maintenanceKm=m=>maintenanceNumber(m)+W("settings.km");
 {const c=customs.maintenance,odo=el('strong','mnt-value'),state=el('p','mnt-summary'),msg=el('p','mnt-note'),form=el('form','mnt-form');
  const meter=el('div','mnt-meter'),total=el('div','mnt-metric'),lubrication=el('div','mnt-metric'),since=el('strong','mnt-value'),remaining=el('small','mnt-note');
  const service=el('section','mnt-service'),fields=el('div','mnt-fields'),heading=el('div','mnt-heading');
  total.append(tx(el('span','mnt-label'),"settings.total_treadmill_distance"),odo,tx(el('small','mnt-note'),"settings.since_tracking_began_all_users"));
  const progress=el('div','mnt-progress'),track=el('span','mnt-track'),fill=el('i'),percent=el('strong');
  progress.hidden=true;track.append(fill);progress.append(track,percent);
  lubrication.append(tx(el('span','mnt-label'),"settings.distance_since_lubrication"),since,progress,remaining,state);
  meter.append(total,lubrication);
  msg.setAttribute('role','status');
  const number=label=>{const lab=el('label'),input=el('input');input.type='number';input.min='0';input.step='1';lab.append(tx(el('span'),label),input);fields.append(lab);return input;};
  const km=number("settings.remind_me_to_lubricate_every_km");
  const save=tx(el('button','ds-ghost'),"settings.save"),mark=tx(el('button','ds-go'),"settings.record_lubrication");mark.type='button';save.type='submit';form.append(fields,save);
  const note=tx(el('p','mnt-note'),"settings.0_turns_off_the_reminder");
  const example=el('p','mnt-note'),source=tx(el('a'),"settings.horizon_fitness");
  source.href='https://help.horizonfitness.com/hc/en-us/articles/47019960556564-Running-Deck-Belt-Lubrication-for-Silicone-Surfaces-ONLY';source.target='_blank';source.rel='noopener noreferrer';
  example.append(tx(el('span'),"settings.example"),source,tx(el('span'),"settings.recommends_about_241_km_150_miles"));
  const help=el('button','mnt-help','ⓘ');help.type='button';example.id='mnt-example';example.hidden=true;
  help.setAttribute('aria-controls',example.id);help.setAttribute('aria-expanded','false');
  help.setAttribute('aria-labelledby','mnt-title');help.onclick=()=>{example.hidden=!example.hidden;help.setAttribute('aria-expanded',String(!example.hidden));};
  const title=tx(el('h4'),"settings.belt_lubrication");title.id='mnt-title';heading.append(title,help,mark);
  service.append(heading,example,form,note,msg);c.append(meter,service);
  const badge=el('button','mnt-badge',SVG('<path d="M14 6a5 5 0 0 0-6 6L3 17a2 2 0 0 0 4 4l5-5a5 5 0 0 0 6-6l-3 3-4-4 3-3z"/>'));badge.type='button';badge.hidden=true;document.querySelector('.header-tools')?.prepend(badge);
  badge.onclick=()=>{document.querySelector('.concept-host')?.shadowRoot?.querySelector('#vtabs [data-v="set"]')?.click();tabs.querySelector('[data-id="maintenance"]').click();};
  let reading=null,writing=false,dirty=false,unsupported=false,nextRead=0;
  function paintM(){const m=maintenance,used=m?.last_m==null?null:Math.max(0,m.total_m-m.last_m),limit=m?.interval_km*1000;
   const distanceDue=limit>0&&used!=null&&used>=limit;
   const fmt=t=>new Date(t*1000).toLocaleDateString(W("settings.en_gb"));
   const hint=W("settings.belt_lubrication_is_due");badge.hidden=!controls.fresh()||!distanceDue;badge.title=hint;badge.setAttribute('aria-label',hint);
   if(active!=='maintenance')return;
   ST(odo,m?maintenanceKm(m.total_m):'—');
   ST(since,used==null?'—':limit>0?maintenanceNumber(used)+W("settings.of")+maintenanceKm(limit):maintenanceKm(used));
   progress.hidden=used==null||!(limit>0);
   if(!progress.hidden){
    const pct=Math.floor(used*100/limit);
    lubrication.dataset.level=distanceDue?'due':pct>=80?'soon':'ok';
    fill.style.width=Math.min(100,used*100/limit)+'%';ST(percent,pct+'%');
   }else delete lubrication.dataset.level;
   ST(remaining,!m?'':used==null?W("settings.no_lubrication_recorded"):distanceDue?hint:limit>0?W("settings.until_reminder")+maintenanceKm(limit-used):W("settings.reminder_off"));
   ST(state,m?.last_at!=null?W("settings.last_recorded")+fmt(m.last_at):m?(used==null?'':W("settings.last_recorded_date_unknown")):unsupported?W("settings.available_after_a_firmware_update"):W("settings.waiting_for_treadmill_data"));
   if(m&&!dirty&&document.activeElement!==km&&km.value!==String(m.interval_km))km.value=m.interval_km;
   const lock=!m||!controls.fresh()||controls.state()!=='stopped'||writing;save.disabled=mark.disabled=lock;km.disabled=lock;
  }
  km.max='100000';
  async function request(url,opts){const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(4000),...opts});if(!res.ok)throw Object.assign(new Error('maintenance'),{status:res.status});return res.json();}
  async function readState(timeout=4000){const m=await request('/api/maintenance',{signal:AbortSignal.timeout(timeout)});if(!Number.isFinite(m.total_m)||m.total_m<0||!Number.isInteger(m.interval_km)||!Number.isInteger(m.interval_months))throw Error('maintenance response');return m;}
  function refresh(force=false){if(writing||reading||!controls.fresh()||(!force&&Date.now()<nextRead))return;
   nextRead=Date.now()+30000;
   reading=readState().then(m=>{maintenance=m;unsupported=false;}).catch(e=>{if([404,405,501].includes(e.status)){unsupported=true;nextRead=Date.now()+120000;}}).finally(()=>{reading=null;paintM();});
  }
  async function change(params){if(!maintenance||writing||!controls.fresh()||controls.state()!=='stopped')return;
   writing=true;ST(msg,W("settings.saving"));paintM();
   try{
    if(reading)await reading;
    if(!controls.fresh()||controls.state()!=='stopped')throw Object.assign(new Error('busy'),{status:409});
    const before=maintenance,config=params.action==='config',matches=m=>m.interval_km===Number(params.km)&&m.interval_months===0;
    let receipt;
    try{receipt=await request('/api/maintenance?'+new URLSearchParams(params),{method:'POST',headers:{'X-Treadmill-Maintenance':'1'}});}
    catch(e){if(e.status||!config||matches(before))throw e;}
    if(receipt&&(!Number.isInteger(receipt.target)||!Number.isInteger(receipt.generation)))throw Error('receipt');
    let saved=false;
    const deadline=performance.now()+5500;
    while(performance.now()<deadline){
     await new Promise(resolve=>setTimeout(resolve,300));
     const left=Math.ceil(deadline-performance.now());if(left<=0)break;
     const m=await readState(Math.min(1000,left)).catch(()=>null);if(!m)continue;
     maintenance=m;if(m.generation!==(receipt?.generation??before.generation))break;
     if(receipt&&m.completed===receipt.target){if(m.failed)throw Object.assign(new Error('save'),{status:503});saved=!config||matches(m);break;}
     if(!receipt&&config&&!m.failed&&m.completed!==before.completed&&matches(m)){saved=true;break;}
    }
    if(!saved)throw Error('unconfirmed');if(config)dirty=false;ST(msg,W("settings.saved_on_the_treadmill"));
   }catch(e){ST(msg,e.status===409?W("settings.treadmill_busy_wait_until_it_has"):e.status===503?W("settings.could_not_save_on_the_treadmill"):W("settings.save_not_confirmed"));}
   finally{writing=false;paintM();refresh(true);}
  }
  form.oninput=()=>{dirty=true;};form.onsubmit=e=>{e.preventDefault();change({action:'config',km:km.value||0,months:0});};
  mark.onclick=()=>{if(confirm(W("settings.record_that_the_belt_has_been")))change({action:'mark'});};
  painters.push(()=>{paintM();refresh();});setInterval(()=>{if(!document.hidden)refresh();},30000);
 }
 {const c=customs.diag;c.classList.add('dg-dashboard');
  const text=(tag,cls,value)=>{const n=el(tag,cls);n.textContent=value;return n;};
  const head=el('div','dg-head'),sum=el('div','dg-sum'),lower=el('div','dg-lower'),chart=el('section','dg-panel'),recent=el('section','dg-panel'),more=el('details','dg-more dg-panel'),list=el('div','dg-list'),facts=el('pre','dg-facts'),bar=el('div','dg-bar');
  head.setAttribute('aria-live','polite');more.innerHTML='<summary></summary>';more.append(facts,list);lower.append(chart,recent);c.append(head,sum,lower,more,bar);
  const copyB=tx(el('button','ds-go'),"settings.copy_report"),clrB=tx(el('button','ds-ghost'),"settings.clear_log"),msg=el('small','dg-msg');bar.append(copyB,clrB,msg);
  copyB.onclick=async()=>{const r=TMDiag.report();try{await navigator.clipboard.writeText(r);msg.textContent=W("settings.copied_paste_it_into_the_chat");}catch{let ta=c.querySelector('.dg-ta');if(!ta){ta=el('textarea','dg-ta');ta.readOnly=true;bar.after(ta);}ta.value=r;ta.select();msg.textContent=W("settings.copy_the_text_below");}};
  clrB.onclick=()=>{if(confirm(W("settings.clear_this_browser_s_diagnostics_journal")))TMDiag.clear();};
  const KB=v=>v==null?'—':Math.round(v/1024)+W("settings.kb"),up=s=>s==null?'—':s>=86400?Math.floor(s/86400)+W("settings.d")+Math.floor(s%86400/3600)+W("settings.h_2"):s>=3600?Math.floor(s/3600)+W("settings.h")+Math.floor(s%3600/60)+W("settings.min"):Math.floor(s/60)+W("settings.min"),clock=t=>new Date(t).toLocaleTimeString(lang()==='ru'?'ru-RU':'en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  // Reconcile only changed leaves. Never detach a selected row (even at the ring limit).
  const selected=n=>{const s=document.getSelection();if(!s||s.isCollapsed)return false;for(let i=0;i<s.rangeCount;i++)if(s.getRangeAt(i).intersectsNode(n))return true;return false;};
  const patch=(n,f)=>{if(n.nodeType!==f.nodeType||n.nodeName!==f.nodeName){if(!selected(n))n.replaceWith(f);return;}
   if(n.nodeType===3){if(n.data!==f.data&&!selected(n))n.data=f.data;return;}
   for(const a of [...n.attributes])if(!f.hasAttribute(a.name))n.removeAttribute(a.name);
   for(const a of f.attributes)if(n.getAttribute(a.name)!==a.value)n.setAttribute(a.name,a.value);
   sync(n,[...f.childNodes]);};
  const sync=(parent,fresh)=>{for(let i=0;i<fresh.length;i++){const f=fresh[i],n=parent.childNodes[i];if(n)patch(n,f);else parent.append(f);}while(parent.childNodes.length>fresh.length){const n=parent.lastChild;if(selected(n))break;n.remove();}};
  const safeText=(n,value)=>{if(n.textContent!==value&&!selected(n))n.textContent=value;};
  const eventKeys=new WeakMap();let eventSeq=0;
  const eventKey=e=>e.id!=null?'id:'+e.id:eventKeys.get(e)||(()=>{const k='local:'+(++eventSeq);eventKeys.set(e,k);return k;})();
  const eventRows=(parent,events,raw,names)=>{const keys=new Set(events.map(eventKey));
   for(const r of [...parent.children])if(!keys.has(r.dataset.eventKey)&&!selected(r))r.remove();
   let previous=null;
   for(const e of events){const key=eventKey(e);let r=[...parent.children].find(n=>n.dataset.eventKey===key);
    if(!r){r=el('div','dg-r');r.dataset.eventKey=key;r.append(text('span','dg-time',''),text('span','dg-m',''));const before=previous?previous.nextSibling:parent.firstChild;parent.insertBefore(r,before);}
    // A grouped event's timestamp/count may change; defer just its selected leaves.
    const f=r.cloneNode(false);f.append(text('span','dg-time',clock(e.t)),text('span','dg-m',(raw?e.m:(names[e.k]||e.k))+(e.n>1?' ×'+e.n:'')));f.title=new Date(e.t).toLocaleString();patch(r,f);previous=r;
   }};
  const recentTitle=text('h3','',''),recentNote=text('p','dg-msg',''),recentRows=el('div');recent.append(recentTitle,recentNote,recentRows);
  document.addEventListener('selectionchange',()=>{if(document.getSelection()?.isCollapsed)paintD();});
  let showHeap=true,showBlock=true;
  function paintD(){if(active!=='diag')return;const b=TMDiag.live(),d=TMDiag.day(),ev=TMDiag.events(),status=TMDiag.status();
   const verdict={ok:W("settings.all_good"),warning:W("settings.free_memory_is_decreasing"),low:W("settings.low_memory_for_over_a_minute"),disconnected:W("settings.treadmill_disconnected"),pending:W("settings.waiting_for_fresh_data")};
   head.className='dg-head '+(status==='ok'?'ok':status==='low'?'bad':'warn');safeText(head,(status==='ok'?'✓ ':status==='pending'?'◷ ':'⚠ ')+verdict[status]);
   const tile=(title,value,sub,foot,warn=false)=>{const t=el('article','dg-t'+(warn?' warn':''));t.append(text('small','',title),text('b','',value),text('span','dg-sub',sub),text('span','dg-foot',foot));return t;};
   const nextSum=el('div');nextSum.append(tile(W("settings.esp32_memory"),KB(b.heap),W("settings.largest_block")+KB(b.block),b.trend==='decreasing'?W("settings.decreasing")+(b.drop!=null?' · −'+b.drop+W("settings.kb"):''):b.trend==='stable'?W("settings.stable"):W("settings.trend_available_after_1_h"),status==='warning'||status==='low'),tile('PSRAM',b.psram==null?'—':(b.psram/1048576).toFixed(1)+W("settings.mb"),W("settings.free"),W("settings.external_memory")),tile('WI-FI',b.rssi==null?'—':b.rssi+' dBm',b.rssi==null?W("settings.no_fresh_measurement"):b.rssi>=-67?W("settings.good_signal"):b.rssi>=-80?W("settings.weak_signal"):W("settings.very_weak_signal"),W("settings.gaps_in_24_h")+d.gaps),tile(W("settings.uptime"),up(b.uptime),W("settings.since_last_board_start"),b.rr?(/web_server\.ota|ota/i.test(b.rr)?W("settings.restart_ota_update"):W("settings.restart")+b.rr):W("settings.reset_reason_awaiting_data")));
   const MB=v=>(v/1048576).toFixed(1).replace('.',lang()==='ru'?',':'.')+W("settings.mb");
   const storageReady=b.storageTotal>0&&b.storageUsed>=0&&b.storageUsed<=b.storageTotal&&b.storageFree>=0&&b.storageFree<=b.storageTotal;
   const storage=tile(W("settings.storage"),storageReady?MB(b.storageFree):'—',storageReady?W("settings.used")+MB(b.storageUsed)+W("settings.of")+MB(b.storageTotal):W("settings.waiting_for_storage_data"),W("settings.workouts_programs_and_routes"));
   if(storageReady){const meter=document.createElement('progress');meter.className='dg-storage-meter';meter.max=b.storageTotal;meter.value=b.storageUsed;meter.setAttribute('aria-label',W("settings.file_storage_usage"));storage.querySelector('.dg-sub').append(meter);storage.querySelector('b').title=W("settings.free_in_the_file_partition");}nextSum.append(storage);
   const icons=['<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 1v4m6-4v4M9 19v4m6-4v4M1 9h4m-4 6h4m14-6h4m-4 6h4"/><rect x="9" y="9" width="6" height="6"/>','<path d="M13 2 5 14h6l-1 8 9-13h-6z"/>','<path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0"/><circle cx="12" cy="20" r="1"/>','<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>','<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01M12 6.5h5m-5 11h5"/>'];
   [...nextSum.children].forEach((card,i)=>{const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('class','dg-icon');icon.setAttribute('aria-hidden','true');icon.innerHTML=icons[i];card.prepend(icon);});sync(sum,[...nextSum.children]);
   const h=TMDiag.history(),now=Date.now(),start=h[0]?.t??now,end=Math.max(now,start+1000),max=Math.max(32,...h.map(p=>p.v/1024))*1.1;
   const path=k=>{let prev=null;return h.filter(p=>p.k===k).map(p=>{const move=!prev||prev.segment!==p.segment||p.t-prev.t>150000;prev=p;return (move?'M':'L')+(44+(p.t-start)/(end-start)*590).toFixed(1)+','+(200-p.v/1024/max*170).toFixed(1);}).join(' ');};
   const nextChart=el('section');nextChart.innerHTML=`<h3>${W("settings.memory_over_time")}</h3><p class="dg-msg">${W("settings.collecting_since_page_opened")}${clock(TMDiag.started)}</p><div class="dg-legend"><label><input type="checkbox" data-line="heap" ${showHeap?'checked':''}> ${W("settings.free")} <i class="dg-cyan"></i></label><label><input type="checkbox" data-line="block" ${showBlock?'checked':''}> ${W("settings.largest_block_2")} <i class="dg-purple"></i></label></div><svg viewBox="0 0 660 240" role="img" aria-label="${W("settings.memory_history_in_this_browser")}"><text x="0" y="22">${Math.ceil(max)} ${W("settings.kb_2")}</text><line x1="44" y1="30" x2="634" y2="30"/><line x1="44" y1="200" x2="634" y2="200"/><text x="18" y="202">0</text><path class="dg-heap" d="${showHeap?path('heap'):''}"/><path class="dg-block" d="${showBlock?path('block'):''}"/></svg><div class="dg-axis-time"><time>${clock(start)}</time><time>${clock(end)}</time></div><p class="dg-msg">${h.length?W("settings.received_measurements_only_up_to_1200"):W("settings.waiting_for_memory_measurements_no_history")}</p>`;
   sync(chart,[...nextChart.childNodes]);
   chart.querySelectorAll('input').forEach(i=>i.onchange=()=>{if(i.dataset.line==='heap')showHeap=i.checked;else showBlock=i.checked;paintD();});
   const names={open:W("settings.page_opened"),boot:W("settings.board_restart_reset"),gap:W("settings.data_stream_gap"),sse:W("settings.stream_reconnection"),mem:W("settings.sustained_low_memory"),leak:W("settings.memory_decreasing"),req:W("settings.request_error"),slow:W("settings.slow_request"),js:W("settings.page_error"),long:W("settings.page_stall"),loop:W("settings.long_firmware_loop"),hr:W("settings.heart_rate_monitor_connection"),hrdrop:W("settings.heart_rate_monitor_lost")};
   safeText(recentTitle,W("settings.recent_events"));safeText(recentNote,W("settings.journal_only_in_this_browser"));
   eventRows(recentRows,ev.slice(-5).reverse(),false,names);
   if(!ev.length&&!recentRows.children.length)recentRows.append(text('p','dg-msg',W("settings.no_events")));
   safeText(more.querySelector('summary'),W("settings.technical_details_and_journal")+' ('+ev.length+')');
   const nextFacts=text('pre','dg-facts',W("settings.firmware_loop")+(b.loop==null?'—':b.loop+' ms')+'\n'+W("settings.loop_duration_is_not_cpu_usage")+'\n'+W("settings.source_treadmill_sse_old_values_are")+'\n'+W("settings.24_h_summary")+JSON.stringify(d)+'\n'+W("settings.original_messages_below_are_preserved_untranslated"));patch(facts,nextFacts);
   eventRows(list,ev.slice(-60).reverse(),true,names);
  }
  painters.push(paintD);let pending=false;TMDiag.on(()=>{if(!pending){pending=true;setTimeout(()=>{pending=false;paintD();},250);}});setInterval(paintD,5000);}
 // ---- About: firmware facts + hardware of this build ----
 // One top view; only sensor details, measurements and fields vary by mode.
 {const c=customs.geometry,zero='0 0 0 0';
  const tr=k=>W('settings.geometry.'+k),q=s=>c.querySelector(s),colors=['#ffc45c','#61daed','#9ce780','#cbabff'];
  const field=i=>`<label class="gm-field gm-optical gm-f${i}" style="--tone:${colors[i]}"><b>${i+1}</b><span data-gm="f${i}"></span><span class="gm-input"><input data-index="${i}" maxlength="6" autocomplete="off" inputmode="${i===1?'numeric':'decimal'}" placeholder="—"><small data-gm="${i===1?'pcs':'mm'}"></small></span></label>`;
  const target=(i,x,y,w,h,bx,by)=>`<g data-part="${i}" transform="translate(${x} ${y})"><rect class="gm-hit" width="${w}" height="${h}" rx="12"/><circle cx="${bx}" cy="${by}" r="19" fill="currentColor"/><text x="${bx}" y="${by+8}" text-anchor="middle" style="font:700 23px system-ui;fill:#0b1522">${i+1}</text></g>`;
  const hallField=(i,k)=>`<label class="gm-field gm-magnetic" style="--tone:${i?'#cbabff':'#ffc45c'}"><b>${i+1}</b><span data-gm="${k}"></span><span class="gm-input"><input data-hall="${i}" maxlength="${i?5:2}" autocomplete="off" inputmode="${i?'decimal':'numeric'}"><small data-gm="${i?'mm':'pcs'}"></small></span></label>`;
  c.innerHTML=`<p class="gm-help" data-gm="help"></p><div class="gm-board">
  <svg class="gm-svg" viewBox="0 90 1460 679" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="gm3-metal" x2="1" y2="0"><stop offset="0.0" stop-color="#45505d"></stop><stop offset="0.14" stop-color="#92a0ab"></stop><stop offset="0.29" stop-color="#d9e1e4"></stop><stop offset="0.43" stop-color="#f6f9fa"></stop><stop offset="0.57" stop-color="#b3c1cd"></stop><stop offset="0.71" stop-color="#7e8993"></stop><stop offset="0.86" stop-color="#414c59"></stop><stop offset="1.0" stop-color="#252c37"></stop></linearGradient><linearGradient id="gm3-motor" x2="1" y2="0"><stop offset="0.0" stop-color="#111722"></stop><stop offset="0.14" stop-color="#364251"></stop><stop offset="0.29" stop-color="#65707b"></stop><stop offset="0.43" stop-color="#495563"></stop><stop offset="0.57" stop-color="#333e4b"></stop><stop offset="0.71" stop-color="#242e39"></stop><stop offset="0.86" stop-color="#171e27"></stop><stop offset="1.0" stop-color="#0e141b"></stop></linearGradient><linearGradient id="gm3-black" x2="1" y2="0"><stop offset="0.0" stop-color="#090e15"></stop><stop offset="0.2" stop-color="#23303c"></stop><stop offset="0.4" stop-color="#414b55"></stop><stop offset="0.6" stop-color="#27303b"></stop><stop offset="0.8" stop-color="#141a24"></stop><stop offset="1.0" stop-color="#090e15"></stop></linearGradient><linearGradient id="gm3-rail" x2="0" y2="1"><stop offset="0.0" stop-color="#272e39"></stop><stop offset="0.33" stop-color="#465461"></stop><stop offset="0.67" stop-color="#303b46"></stop><stop offset="1.0" stop-color="#1b232d"></stop></linearGradient><linearGradient id="gm3-belt" x2="0" y2="1"><stop offset="0.0" stop-color="#10151d"></stop><stop offset="0.25" stop-color="#293441"></stop><stop offset="0.5" stop-color="#151c23"></stop><stop offset="0.75" stop-color="#283540"></stop><stop offset="1.0" stop-color="#0d1218"></stop></linearGradient><linearGradient id="gm3-deck" x2="1" y2="0"><stop offset="0.0" stop-color="#3b4650"></stop><stop offset="0.5" stop-color="#232d37"></stop><stop offset="1.0" stop-color="#35404b"></stop></linearGradient><linearGradient id="gm3-rub" x2="1" y2="0"><stop offset="0.0" stop-color="#0b1118"></stop><stop offset="0.33" stop-color="#343c45"></stop><stop offset="0.67" stop-color="#181f29"></stop><stop offset="1.0" stop-color="#0d1119"></stop></linearGradient><pattern id="gm3-texture" width="9" height="8" patternUnits="userSpaceOnUse"><path d="M0 0l4 4 5-4M0 4l4 4 5-4" stroke="#9fabb9" stroke-opacity=".22" fill="none" stroke-width="1.5"></path></pattern></defs>
<rect x="312" y="108" width="832" height="618" rx="22" fill="#0a0f15" stroke="#303a45" stroke-width="3" opacity="1"></rect>
<rect x="328" y="119" width="788" height="580" rx="16" fill="#202a34" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="332" y="123" width="765" height="34" rx="7" fill="url(#gm3-rail)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="335" y="651" width="790" height="54" rx="7" fill="url(#gm3-rail)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="677" y="153" width="43" height="497" rx="5" fill="url(#gm3-motor)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="337" y="584" width="762" height="17" rx="3" fill="url(#gm3-rail)" stroke="none" stroke-width="1" opacity="1"></rect>
<circle cx="355" cy="139" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle>
<circle cx="355" cy="139" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle>
<circle cx="355" cy="139" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle>
<path d="M351 142l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<circle cx="355" cy="676" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle>
<circle cx="355" cy="676" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle>
<circle cx="355" cy="676" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle>
<path d="M351 679l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<circle cx="697" cy="139" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle>
<circle cx="697" cy="139" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle>
<circle cx="697" cy="139" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle>
<path d="M693 142l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<circle cx="697" cy="676" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle>
<circle cx="697" cy="676" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle>
<circle cx="697" cy="676" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle>
<path d="M693 679l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<circle cx="1088" cy="139" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle>
<circle cx="1088" cy="139" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle>
<circle cx="1088" cy="139" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle>
<path d="M1084 142l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<circle cx="1088" cy="676" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle>
<circle cx="1088" cy="676" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle>
<circle cx="1088" cy="676" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle>
<path d="M1084 679l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<g transform="translate(519 0) scale(1 1) translate(-519 0)"><rect x="373" y="268" width="292" height="253" rx="14" fill="url(#gm3-rail)" stroke="#73808e" stroke-width="2" opacity="1"></rect><rect x="499" y="120" width="40" height="566" rx="5" fill="url(#gm3-metal)" stroke="none" stroke-width="1" opacity="1"></rect><circle cx="393" cy="288" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle><circle cx="393" cy="288" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle><circle cx="393" cy="288" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle><path d="M389 291l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path><circle cx="393" cy="504" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle><circle cx="393" cy="504" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle><circle cx="393" cy="504" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle><path d="M389 507l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path><circle cx="645" cy="288" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle><circle cx="645" cy="288" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle><circle cx="645" cy="288" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle><path d="M641 291l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path><circle cx="645" cy="504" r="13" fill="#141b25" stroke="#61707d" stroke-width="2"></circle><circle cx="645" cy="504" r="9" fill="#a7b3bf" stroke="none" stroke-width="1"></circle><circle cx="645" cy="504" r="5" fill="#3b4554" stroke="none" stroke-width="1"></circle><path d="M641 507l8 -6" fill="none" stroke="#101620" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path><rect x="423" y="216" width="192" height="42" rx="13" fill="url(#gm3-black)" stroke="none" stroke-width="1" opacity="1"></rect><rect x="409" y="240" width="220" height="268" rx="24" fill="url(#gm3-motor)" stroke="#64707e" stroke-width="2" opacity="1"></rect><rect x="399" y="273" width="240" height="201" rx="10" fill="url(#gm3-motor)" stroke="#4e5864" stroke-width="2" opacity="1"></rect><rect x="408" y="258" width="223" height="5" rx="2" fill="#10151d" stroke="none" stroke-width="1" opacity="1"></rect><rect x="408" y="266" width="223" height="5" rx="2" fill="#10151d" stroke="none" stroke-width="1" opacity="1"></rect><rect x="408" y="281" width="223" height="5" rx="2" fill="#10151d" stroke="none" stroke-width="1" opacity="1"></rect><rect x="408" y="465" width="223" height="5" rx="2" fill="#10151d" stroke="none" stroke-width="1" opacity="1"></rect><rect x="408" y="481" width="223" height="5" rx="2" fill="#10151d" stroke="none" stroke-width="1" opacity="1"></rect><rect x="408" y="490" width="223" height="5" rx="2" fill="#10151d" stroke="none" stroke-width="1" opacity="1"></rect><rect x="432" y="224" width="10" height="19" rx="4" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect><rect x="457" y="224" width="10" height="19" rx="4" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect><rect x="482" y="224" width="10" height="19" rx="4" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect><rect x="507" y="224" width="10" height="19" rx="4" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect><rect x="532" y="224" width="10" height="19" rx="4" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect><rect x="557" y="224" width="10" height="19" rx="4" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect><rect x="582" y="224" width="10" height="19" rx="4" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect><rect x="390" y="509" width="258" height="64" rx="9" fill="url(#gm3-black)" stroke="#475361" stroke-width="2" opacity="1"></rect><rect x="398" y="565" width="242" height="10" rx="3" fill="url(#gm3-black)" stroke="none" stroke-width="1" opacity="1"></rect><rect x="404" y="304" width="6" height="137" rx="3" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect><rect x="625" y="304" width="6" height="137" rx="3" fill="#101820" stroke="none" stroke-width="1" opacity="1"></rect></g>
<text x="519" y="383" font-family="system-ui" font-size="22" font-weight="600" fill="#f1f5fb" text-anchor="middle" data-gm="motor"></text>
<g class="gm-optical">
<rect x="376.5" y="182" width="285" height="15" rx="4" fill="url(#gm3-rail)" stroke="#a1afbb" stroke-width="1" opacity="1"></rect>
<rect x="480" y="174" width="78" height="32" rx="5" fill="url(#gm3-metal)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="388" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="400" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="412" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="424" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="436" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="448" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="460" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="566" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="578" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="590" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="602" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="614" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="626" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="638" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="650" y="183" width="5" height="13" rx="2" fill="#060b11" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="354" y="160" width="63" height="59" rx="7" fill="#111923" stroke="#8797a8" stroke-width="2" opacity="1"></rect>
<rect x="373" y="174" width="43" height="29" rx="4" fill="#253240" stroke="none" stroke-width="1" opacity="1"></rect>
<path d="M384 159Q382 119 422 115H477" fill="none" stroke="#d07166" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"></path>
<text x="347" y="245" font-family="DejaVu Sans" font-size="16" font-weight="700" fill="#63d6ec" text-anchor="start">FC-33</text>
</g>
<rect x="890" y="122" width="39" height="573" rx="4" fill="url(#gm3-metal)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="849" y="129" width="121" height="40" rx="6" fill="url(#gm3-black)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="846.3" y="164" width="125.4" height="397" rx="10" fill="url(#gm3-metal)" stroke="#bfc9d0" stroke-width="2" opacity="1"></rect>
<rect x="850" y="539" width="118" height="14" rx="4" fill="url(#gm3-black)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="958" y="160" width="171" height="385" rx="3" fill="url(#gm3-deck)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="846.3" y="167" width="282.7" height="352" rx="4" fill="#24303d" stroke="none" stroke-width="1" opacity="0.28"></rect>
<rect x="846.3" y="167" width="282.7" height="352" rx="4" fill="url(#gm3-texture)" stroke="none" stroke-width="1" opacity="0.45"></rect>
<path id="gm3-tread" d="M846.3 167H1129V519H1020L846.3 316Z" fill="#313a43"></path>
<path d="M846.3 167H1129V519H1020L846.3 316Z" fill="url(#gm3-texture)"></path>
<path d="M846.3 316L1020 519" fill="none" stroke="#a9b5c3" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M852 175H1125M1025 510H1125" fill="none" stroke="#596674" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<text x="982" y="238" font-family="system-ui" font-size="22" font-weight="600" fill="#f1f5fb" text-anchor="middle" data-gm="belt1"></text>
<text x="982" y="269" font-family="system-ui" font-size="22" font-weight="600" fill="#f1f5fb" text-anchor="middle" data-gm="belt2"></text>
<path d="M1048 320H1100l-11 -10m11 10-11 10" fill="none" stroke="#a5b6c8" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<rect x="472.69" y="579" width="92.625" height="76" rx="7" fill="url(#gm3-black)" stroke="#73808f" stroke-width="2" opacity="1"></rect>
<rect x="476.69" y="585" width="84.625" height="12" rx="2" fill="url(#gm3-motor)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="476.69" y="639" width="84.625" height="11" rx="2" fill="url(#gm3-motor)" stroke="none" stroke-width="1" opacity="1"></rect>
<path d="M476.69 590h84.625" fill="none" stroke="#090c12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M476.69 595h84.625" fill="none" stroke="#090c12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M476.69 641h84.625" fill="none" stroke="#090c12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M476.69 646h84.625" fill="none" stroke="#090c12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<rect x="785.025" y="579" width="247.95" height="76" rx="7" fill="url(#gm3-black)" stroke="#73808f" stroke-width="2" opacity="1"></rect>
<rect x="789.025" y="585" width="239.95" height="12" rx="2" fill="url(#gm3-motor)" stroke="none" stroke-width="1" opacity="1"></rect>
<rect x="789.025" y="639" width="239.95" height="11" rx="2" fill="url(#gm3-motor)" stroke="none" stroke-width="1" opacity="1"></rect>
<path d="M789.025 590h239.95" fill="none" stroke="#090c12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M789.025 595h239.95" fill="none" stroke="#090c12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M789.025 641h239.95" fill="none" stroke="#090c12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M789.025 646h239.95" fill="none" stroke="#090c12" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<rect x="472.69" y="598" width="560.29" height="40" rx="4" fill="url(#gm3-belt)" stroke="#536371" stroke-width="2" opacity="1"></rect>
<path d="M477 605H1029M477 630H1029" fill="none" stroke="#434e59" stroke-width="1" stroke-linejoin="round" stroke-linecap="round"></path>
<text x="710" y="624" font-family="system-ui" font-size="19" font-weight="600" fill="#f1f5fb" text-anchor="middle" data-gm="drive"></text>
<path d="M846.3 448h125.4m-10 -6 10 6-10 6M856.3 442l-10 6 10 6" fill="none" stroke="#c3a5ff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M846.3 433v30" fill="none" stroke="#c3a5ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M971.7 433v30" fill="none" stroke="#c3a5ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
<g class="gm-optical">
<path d="M472.69 677h92.625m-10 -6 10 6-10 6M482.69 671l-10 6 10 6" fill="none" stroke="#99de8b" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M472.69 662v30" fill="none" stroke="#99de8b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M565.31 662v30" fill="none" stroke="#99de8b" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M785.025 677h247.95m-10 -6 10 6-10 6M795.025 671l-10 6 10 6" fill="none" stroke="#ffc15d" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M785.025 662v30" fill="none" stroke="#ffc15d" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M1032.975 662v30" fill="none" stroke="#ffc15d" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
<circle cx="150" cy="239" r="111" fill="#16232e" stroke="#364958" stroke-width="2"></circle>
<circle cx="150" cy="239" r="92" fill="#65798a" stroke="#63d6ec" stroke-width="2"></circle>
${Array.from({length:36},(_,k)=>`<path transform="rotate(${10*k} 150 239)" d="M150 177V155" stroke="${k?'#0b1219':'#63d6ec'}" stroke-width="6" stroke-linecap="round"/>`).join('')}
<circle cx="150" cy="239" r="44" fill="#1c2a38" stroke="#9bafbf" stroke-width="3"></circle>
<circle cx="150" cy="239" r="19" fill="#0c131c" stroke="#b6c9d6" stroke-width="4"></circle>
<path d="M259 221L305 189H362" fill="none" stroke="#63d6ec" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
<circle cx="362" cy="189" r="5" fill="#63d6ec" stroke="none" stroke-width="1"></circle>
<text x="150" y="380" font-family="system-ui" font-size="19" font-weight="600" fill="#a5b6c8" text-anchor="middle" data-gm="face"></text>
<path d="M149 393V411" fill="none" stroke="#63d6ec" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>
</g>
<g class="gm-optical"><path d="M971.7 448H1151" fill="none" stroke="#c3a5ff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path></g>
<g class="gm-optical">
<path d="M519 682v43H410v29" fill="none" stroke="#99de8b" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
<path d="M909 682v43h38v29" fill="none" stroke="#ffc15d" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path>
  ${target(1,34,120,232,235,116,118)}${target(3,835,307,150,244,76,88)}${target(2,460,573,119,124,59,45)}${target(0,776,573,266,124,133,45)}
  <rect class="gm-hit" data-part="1" x="350" y="152" width="317" height="65" rx="8"/>
</g>
<g class="gm-magnetic">
  <path d="M257 402L282 427V715Q282 739 306 739H730Q751 739 766 724L812 678" fill="none" stroke="#ffc45c" stroke-width="3" stroke-dasharray="9 6"/>
  <g transform="translate(819 657)">
    <path d="M-24 31h-36m36 7h-36m36 7h-36" stroke="#75d4d0" stroke-width="3"/>
    <rect x="-28" y="18" width="62" height="42" rx="6" fill="#12645f" stroke="#72e0d1" stroke-width="2"/>
    <rect x="-12" y="3" width="24" height="20" rx="3" fill="#101923" stroke="#94dfd8" stroke-width="2"/>
    <text x="3" y="49" font-size="21" fill="#e6fffa" text-anchor="middle">Hall</text>
  </g>
  <text x="151" y="145" font-size="20" fill="#e2eaf5" text-anchor="middle" data-gm="f0"></text>
  <circle cx="151" cy="300" r="126" fill="url(#gm3-black)" stroke="#778899" stroke-width="3"/>
  <circle cx="151" cy="300" r="116" fill="#192637" stroke="#647487" stroke-width="5"/>
  <circle cx="151" cy="300" r="72" fill="#304053" stroke="#607184" stroke-width="2"/>
  <circle cx="151" cy="300" r="40" fill="url(#gm3-metal)" stroke="#94a5b4" stroke-width="2"/>
  <circle cx="151" cy="300" r="26" fill="#182331"/>
  <g data-magnets></g>
  <path d="M132 417q19 10 38 0m-34 10q15 8 30 0" fill="none" stroke="#ffc45c" stroke-width="3" stroke-linecap="round"/>
  <path d="M140 503v40m11-40v40m11-40v40" stroke="#75d4d0" stroke-width="5"/>
  <rect x="103" y="450" width="96" height="59" rx="9" fill="#12645f" stroke="#72e0d1" stroke-width="3"/>
  <rect x="132" y="438" width="38" height="24" rx="4" fill="#101923" stroke="#94dfd8" stroke-width="2"/>
  <text x="151" y="496" font-size="29" fill="#e6fffa" text-anchor="middle">Hall</text>
  ${target(0,16,167,270,377,135,133)}${target(1,835,307,150,244,76,88)}
  <rect class="gm-hit" data-part="0" x="781" y="574" width="258" height="148" rx="8"/>
</g>
  </svg>${field(1)}${field(3)}${field(2)}${field(0)}${hallField(0,'pulses')}${hallField(1,'f3')}</div>
  <div class="gm-status"></div><output class="gm-result"></output><div class="gm-actions"><button type="button" class="is-b fc-apply gm-save"></button><span role="status"></span></div>`;
  const picker=customs.sensorpick;
  picker.innerHTML=`<div class="gm-toggle" dir="ltr"><button type="button">FC-33</button><button type="button">Hall</button></div><p class="ds-note"></p><strong role="status"></strong>`;
  const tabs=[...picker.querySelectorAll('button')],names=['FC-33','Hall'];
  const board=q('.gm-board');
  board.insertAdjacentHTML('afterend',`<div class="gm-wire" dir="ltr"><b></b><span>VCC → 3.3 V</span><span>GND → GND</span><span class="gm-pin"></span></div><p class="gm-warn"></p>`);
  const fields=[[0,1,2,3].map(i=>q(`[data-index="${i}"]`)),[...c.querySelectorAll('[data-hall]')]],save=q('.gm-save');
  const state=name=>{const e=ent('text_sensor',name);return String(e?.value??e?.state??'');};
  function read(){
   const m=state('FC33 Mechanics State'),h=state('Belt Sensor State');
   if(!/^M1(\|\d{1,4}){4}$/.test(m)||!/^H1\|[01]\|\d{1,2}\|\d{1,4}\|\d{1,2}\|[01]$/.test(h))return null;
   const [,mode,n,r,pin,ok]=h.split('|').map(Number);
   return {mode,n,r,pin,ok,fc:m.slice(3).replaceAll('|',' '),key:m+';'+h};
  }
  let mode=0,base=null,pending='',note='',lastLang='',timer=0,magnets=-1;
  const edits=[false,false],fmt=(x,d)=>x.toFixed(d).replace('.',lang()==='ru'?',':'.');
  function load(s){base=s;mode=s.mode;edits.fill(false);const fc=s.fc.split(' ');
   fields[0].forEach((el,i)=>el.value=s.fc===zero?'':String(+fc[i]/(i===1?1:10)).replace('.',lang()==='ru'?',':'.'));
   fields[1][0].value=s.n;fields[1][1].value=s.r?String(s.r/10).replace('.',lang()==='ru'?',':'.'):'';
  }
  function values(){const v=fields[mode].map((n,i)=>{const s=n.value.trim(),int=i===(mode?0:1);return (int?/^\d{1,4}$/:/^\d{1,3}([.,]\d)?$/).test(s)?Math.round(+s.replace(',','.')*(int?1:10)):NaN;});
   if(mode)return v[0]>=1&&v[0]<=16&&v[1]>=150&&v[1]<=3000?v:null;
   const [a,n,b,r]=v;return a>=100&&a<=5000&&b>=50&&b<=3000&&a>=b&&r>=150&&r<=3000&&n>=1&&n<=1000?v:null;}
  function action(s,v){
   if(!s)return null;
   if(mode){if(!v)return null;const [n,r]=v;if(s.mode&&s.n===n&&s.r===r&&s.ok)return null;
    return {cmd:`h ${n} ${r} ${s.mode} ${s.n} ${s.r}`,done:t=>t.mode&&t.ok&&t.n===n&&t.r===r};}
   if(s.mode&&!v&&s.fc===zero&&fields[0].every(e=>!e.value.trim()))return {cmd:'f',done:t=>!t.mode};
   if(!v)return null;const fc=v.join(' ');if(!s.mode&&fc===s.fc)return null;
   return {cmd:(s.mode?'f ':'g ')+fc+' '+s.fc,done:t=>!t.mode&&t.fc===fc};
  }
  function draw(){
   const s=read(),cmd=ent('text','FC33 Mechanics Command');
   if(pending&&s&&pending.done(s)){clearTimeout(timer);pending='';note='settings.done';load(s);}
   if(s&&!pending&&(!base||(!edits.some(Boolean)&&mode===base.mode&&s.key!==base.key)))load(s);
   const stale=!!(s&&base&&s.key!==base.key),locked=!s||!cmd||!canEdit()||calibrationLocked()||!!pending;
   tabs.forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===mode));b.disabled=locked;});
   board.classList.toggle('gm-hall',mode===1);
   if(lastLang!==lang()){lastLang=lang();for(const n of c.querySelectorAll('[data-gm]'))ST(n,n.dataset.gm==='mm'?'Ø '+W('settings.unit.row_mm'):tr(n.dataset.gm));ST(save,W('settings.apply'));}
   const pin=s?'GPIO'+s.pin:'GPIO—';ST(q('.gm-wire b'),names[mode]);ST(q('.gm-pin'),'OUT → '+pin+' · 0–3.3 V');ST(q('.gm-warn'),W('settings.geometry.wiring',pin));
   ST(q('.gm-help'),tr(mode?'hallHelp':'help'));ST(picker.querySelector('p'),mode?tr('hallNote'):W('settings.speed.note.optical_sensor_on_the_motor_shaft'));
   ST(picker.querySelector('strong'),s&&s.mode!==mode?W('settings.geometry.pending',names[s.mode]):'');
   for(const el of fields.flat())el.disabled=!!pending;
   const count=Number(fields[1][0].value);if(count!==magnets){magnets=count;const n=Number.isInteger(count)&&count>0&&count<=16?count:0;
    q('[data-magnets]').innerHTML=Array.from({length:n},(_,i)=>`<circle transform="rotate(${i*360/n} 151 300)" cx="151" cy="393" r="12" stroke="#fff0c1" stroke-width="2" fill="#ffb632"/>`).join('');}
   const v=values();save.disabled=locked||stale||!action(s,v);
   ST(q('.gm-status'),!s||!cmd?W('settings.fc33.requires-firmware'):!s.ok?tr('inputError'):mode?(s.mode?'Hall · '+tr('enabled'):''):tr(s.fc===zero?'required':'enabled'));
   let result='';if(v){if(mode)result=tr('scale')+' '+fmt(Math.PI*v[1]/(10*v[0]),3);else{const [a,n,b,r]=v;result=tr('ratio')+' '+fmt(a/b,3)+'  ·  '+tr('scale')+' '+fmt(Math.PI*r*b/(10*a*n),3);}}
   ST(q('output'),result||(mode?'① 1–16 · ② Ø 15–300 '+W('settings.unit.row_mm'):tr('range')));
   ST(q('[role=status]'),pending?'…':stale?W('settings.unconfirmed_check_the_value'):note?W(note):controls.state()!=='stopped'?W('settings.stop_the_treadmill_to_change_settings'):'');
  }
  tabs.forEach((b,i)=>{b.onclick=()=>{if(b.disabled)return;const s=read();if(s&&s.key!==base?.key)load(s);mode=i;note='';draw();};
   fields[i].forEach((n,j)=>{if(!i)board.querySelector(`.gm-optical [data-part="${j}"]`).style.color=colors[j];n.onfocus=()=>{c.dataset.focus=j;};n.onblur=()=>delete c.dataset.focus;n.oninput=()=>{edits[i]=true;note='';draw();};});});
   board.querySelector('svg').onclick=e=>{const part=e.target.closest('[data-part]');if(part){const n=fields[mode][+part.dataset.part];n.focus();n.select();}};
  save.onclick=async()=>{draw();const s=read(),a=action(s,values());if(save.disabled||!a)return;
   if(!confirm([names[mode],q('output').textContent,q('.gm-status').textContent,W('settings.apply')+'?'].filter(Boolean).join('\n')))return;
   if(!canEdit()||s.key!==read()?.key||calibrationLocked())return;pending=a;note='';draw();
   const fail=()=>{if(pending===a){pending='';note='settings.unconfirmed_check_the_value';draw();}};timer=setTimeout(fail,6000);
   try{const res=await controls.send('/text/'+encodeURIComponent(ent('text','FC33 Mechanics Command').name)+'/set?value='+encodeURIComponent(a.cmd));if(!res.ok&&pending===a){clearTimeout(timer);fail();}}catch{ /* Wait for the echoed device state. */ }};
  painters.push(draw);}
 // Incline calibration by ruler (12.10): rear rests on a fixed support, grade = (front − rear) / L
 {const c=customs.inccalc,LK2='tm.inccal.v1';let lg='',open=false,v=(()=>{try{return JSON.parse(localStorage.getItem(LK2))||{};}catch{return {};}})();
  const send=async(n,x)=>{const r=await controls.send('/number/'+encodeURIComponent(n)+'/set?value='+x);if(!r.ok)throw Error(W("settings.rejected"));};
  const P=x=>parseFloat(String(x??'').replace(',','.')),F=x=>x.toFixed(1).replace('.',lang()==='ru'?',':'.'),mx=()=>numv('number','Treadmill Maximum Incline Level')??15;
  const calc=()=>{const L=P(v.L),r=P(v.r),f0=P(v.f0),f1=P(v.f1),o=c.querySelector('.ic-res'),ap=c.querySelector('.ic-apply'),q0=c.querySelector('.ic-r0'),q1=c.querySelector('.ic-r1');
   const g=f=>L>0&&r>=0&&f>0?Math.round((f-r)/L*1000)/10:null,g0=g(f0),g1=g(f1);q0.textContent=g0==null?'':'→ '+F(g0)+' %';q1.textContent=g1==null?'':'→ '+F(g1)+' %';
   if(g0==null||g1==null){o.textContent=W("settings.fill_in_all_four_measurements");ap.disabled=true;return null;}
   const ok=g0>=0&&g0<=10&&g1>g0;o.textContent=ok?'':W("settings.check_the_measurements_0_10_at");ap.disabled=!ok;return ok?[g0,g1]:null;};
  const build=()=>{const n=mx();c.innerHTML=`<button type="button" class="fc-tog">${W("settings.calculate_with_a_ruler")} <span>${open?'▾':'▸'}</span></button><div class="fc-help ic-box"${open?'':' hidden'}>
   <p>${W("settings.pick_two_points_on_the_side")}</p>
   <div class="ic-step"><div class="ic-h"><b>① ${W("settings.once")}</b></div>
    <div class="ic-row"><span>${W("settings.distance_between_points")}</span><input data-k="L" inputmode="decimal"><i>${W("settings.cm")}</i></div>
    <div class="ic-row"><span>${W("settings.height_at_rear_point")}</span><input data-k="r" inputmode="decimal"><i>${W("settings.cm")}</i></div></div>
   <div class="ic-step"><div class="ic-h"><b>② ${W("settings.level_0")}</b></div><p class="ic-tip">${W("settings.treadmill_stopped_the_deck_is_at")}</p>
    <div class="ic-row"><span>${W("settings.height_at_front_point")}</span><input data-k="f0" inputmode="decimal"><i>${W("settings.cm")}</i><em class="ic-r0"></em></div></div>
   <div class="ic-step"><div class="ic-h"><b>③ ${W("settings.level")}${n}</b></div><p class="ic-tip">${W("settings.start_the_belt_at_minimum_speed")}${n}${W("settings.measure_without_stepping_on_the_belt")}</p>
    <div class="ic-row"><span>${W("settings.height_at_front_point")}</span><input data-k="f1" inputmode="decimal"><i>${W("settings.cm")}</i><em class="ic-r1"></em></div></div>
   <div class="mc-row ic-foot"><span class="fc-res ic-res"></span><button class="is-b fc-apply ic-apply">${W("settings.apply")}</button><span class="mc-bst ic-msg"></span></div></div>`;
   const m=c.querySelector('.ic-msg');
   for(const i of c.querySelectorAll('input[data-k]')){i.value=v[i.dataset.k]??'';i.oninput=()=>{v[i.dataset.k]=i.value;try{localStorage.setItem(LK2,JSON.stringify(v));}catch{}calc();};}
   c.querySelector('.fc-tog').onclick=()=>{open=!open;c.querySelector('.fc-help').hidden=!open;c.querySelector('.fc-tog span').textContent=open?'▾':'▸';};
   c.querySelector('.ic-apply').onclick=async()=>{const g=calc();if(!g)return;try{await send('Treadmill Real Grade At Zero',g[0]);await send('Treadmill Real Grade At Maximum',g[1]);m.textContent='✓ '+F(g[0])+' % · '+F(g[1])+' %';}catch(e){m.textContent=e.message;}};calc();};
  painters.push(()=>{const k=lang()+'|'+mx();if(lg!==k){lg=k;build();}});}
 for(const [cn,D,description] of [['wudef',[['Warm-up Start Speed',3],['Warm-up End Speed',6],['Warm-up Target HR',60],['Warm-up Speed Step',0.1],['Warm-up Step Interval',10],['Warm-up Max Speed',10],['Warm-up Extra Step',0.5],['Warm-up No Pulse Stop',60]],"settings.pulse.wudef.note"],['cddef',[['Cool-down Target HR',60],['Cool-down Step Interval',15],['Cool-down Big Step',0.5],['Cool-down Small Step',0.1],['Cool-down Big Step Above',10],['Cool-down Min Speed',3],['Cool-down Hold At Min',30]],"settings.pulse.cddef.note"]]){const c=customs[cn];let lg='';
  painters.push(()=>{if(lg===lang())return;lg=lang();c.innerHTML=`<div class="mc-row"><button class="is-b md-def">${W("settings.defaults")}</button><span class="mc-bst md-msg"></span></div><small class="is-note">${W(description)}</small>`;
   c.querySelector('.md-def').onclick=async()=>{const m=c.querySelector('.md-msg');if(!confirm(W(description+'.confirm')))return;try{for(const [n,v] of D){const r=await controls.send('/number/'+encodeURIComponent(n)+'/set?value='+v);if(!r.ok)throw Error(W("settings.rejected"));}m.textContent='✓';}catch(e){m.textContent=e.message;}};});}
{const c=customs.mcp;let lg='';painters.push(()=>{if(lg===lang())return;lg=lang();const url=location.origin+'/mcp',cc='claude mcp add --transport http treadmill '+url,cd=JSON.stringify({mcpServers:{treadmill:{command:'npx',args:['-y','mcp-remote',url,'--allow-http']}}},null,2),tools=[['get_status',W("settings.recorder_state_and_storage")],['get_live',W("settings.live_heart_rate_speed_incline")],['list_workouts',W("settings.list_of_workouts")],['get_workout_summary',W("settings.summary_of_one_workout")],['list_programs',W("settings.list_of_programs")],['get_program',W("settings.one_full_program")],['save_program',W("settings.save_a_program_you_start_it")],['delete_program',W("settings.delete_a_program")]];
  c.innerHTML=`<p class="pj-t">${W("settings.through_mcp_an_ai_agent_reads")}</p><div class="mcp-r"><b>${W("settings.address")}</b><code></code><button class="ds-ghost" data-c="u">${W("settings.copy")}</button></div><div class="mcp-r"><b>Claude Code</b><code></code><button class="ds-ghost" data-c="a">${W("settings.copy")}</button></div><div class="mcp-r"><b>Claude Desktop</b><code class="mcp-j"></code><button class="ds-ghost" data-c="d">${W("settings.copy")}</button></div><ul class="mcp-t">${tools.map(t=>`<li><code>${t[0]}</code> — ${t[1]}</li>`).join('')}</ul><div class="mcp-r"><button class="ds-go" data-c="t">${W("settings.test_connection")}</button><small class="dg-msg"></small></div>`;
  const q=[...c.querySelectorAll('code')];q[0].textContent=url;q[1].textContent=cc;q[2].textContent=cd;const msg=c.querySelector('.dg-msg');
  c.querySelectorAll('button').forEach(b=>b.onclick=async()=>{const k=b.dataset.c;if(k==='t'){msg.textContent='…';const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),4000);try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'{"jsonrpc":"2.0","id":1,"method":"ping"}',signal:ac.signal});const j=await r.json();msg.textContent=j.result?W("settings.working"):W("settings.bad_reply");}catch{msg.textContent=W("settings.no_reply_firmware_with_mcp_needed");}clearTimeout(tm);return;}
   const tx2={u:url,a:cc,d:cd}[k];try{await navigator.clipboard.writeText(tx2);msg.textContent=W("settings.copied");}catch{msg.textContent=W("settings.select_and_copy_the_text");}});});}
 {const c=customs.proj;let lg='';painters.push(()=>{if(lg===lang())return;lg=lang();c.innerHTML=`<p class="pj-t">${W("settings.esphome_treadmill_ftms_a_custom_treadmill")}</p><div class="pj-l"><a href="https://t.me/TreadmillSmart" target="_blank" rel="noopener">✈ ${W("settings.telegram_group")}</a><a href="https://github.com/samsonovss/ESPHome-Treadmill-FTMS" target="_blank" rel="noopener">⌥ GitHub</a></div>`;});}
 {const c=customs.about;let dst='',d0=null,dt=0,fs='',f0=null,ft=0;
 const FW=()=>{const e=ent('update','Firmware Update');return e?{cur:e.current_version||(e.state==='NO UPDATE'?e.value:'')||'',lat:e.latest_version||(e.state==='UPDATE AVAILABLE'||e.state==='NO UPDATE'?e.value:'')||'',nw:e.state==='UPDATE AVAILABLE'&&!!(e.latest_version||e.value)}:null;};
 const hasNextion=()=>!!ent('button','Update Nextion')||!!ent('text_sensor','Display Version');
 const cacheKey='treadmill.nextion-release.v1',cmp=compareNextionVersions;
 const releaseCheck=makeNextionReleaseCheck({read:()=>JSON.parse(localStorage.getItem(cacheKey)),write:d=>localStorage.setItem(cacheKey,JSON.stringify(d)),
  request:()=>fetch(NEXTION_RELEASES_URL,{signal:AbortSignal.timeout(10000)}),allowed:()=>controls.state()==='stopped'&&hasNextion()});
 const chk=manual=>releaseCheck.check(manual).then(ran=>{if(ran){upd();if(active==='conn')paint();}});
 const updates=el('div','ds-updates');updates.hidden=true;banner.after(updates);
 const openUpdates=()=>{tabs.querySelector('[data-id="conn"]')?.click();};
 const updateLink=()=>{const b=el('button','ds-update-link');b.type='button';b.append(el('span','ds-ico',SVG('<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>')),el('span'),el('span','ds-update-arrow','›'));b.onclick=openUpdates;updates.append(b);return b;};
 const displayLink=updateLink(),firmwareLink=updateLink();
 const upd=()=>{const {latest:lat}=releaseCheck.status(),dv=val('text_sensor','Display Version'),dn=!!(hasNextion()&&lat&&dv&&cmp(lat,dv)>0),fw=FW(),fn=!!(fw&&fw.nw);
  const dl=dn?W("settings.new_display_firmware_v_0",lat):'',fl=fn?W("settings.new_treadmill_firmware_v_0",fw.lat):'';
  displayLink.hidden=!dn;firmwareLink.hidden=!fn;updates.hidden=!(dn||fn);ST(displayLink.children[1],dl);ST(firmwareLink.children[1],fl);
  const gear=document.querySelector('.concept-host')?.shadowRoot?.querySelector('#vtabs [data-v="set"]');
  if(gear){gear.classList.toggle('has-update',dn||fn);if(dn||fn){const text=[dl,fl].filter(Boolean).join(' · ');gear.title=text;gear.setAttribute('aria-label',W('settings')+' · '+text);}else{gear.removeAttribute('title');gear.removeAttribute('aria-label');}}
 };painters.push(upd);setInterval(()=>{upd();chk(false);},3000);upd();
c.onclick=async e=>{if(e.target.closest('.ab-dchk')){const pending=chk(true);paint();await pending;return;}if(e.target.closest('.ab-fwchk')){try{const r=await controls.send('/button/'+encodeURIComponent('Check Firmware Update')+'/press');fs=r.ok?W("settings.checking_look_again_in_20_s"):W("settings.needs_new_firmware");}catch(err){fs=err.message;}ft=Date.now();return;}if(e.target.closest('.ab-fw')){const f=FW();if(!f)return;if(val('binary_sensor','Treadmill Usage')){fs=W("settings.stop_the_belt_first");return;}if(!confirm(W("settings.update_the_treadmill_firmware_to_v",f.lat)))return;try{const r=await controls.send('/update/'+encodeURIComponent('Firmware Update')+'/install');if(r.ok){f0=f.cur;ft=Date.now();fs=W("settings.installing_the_treadmill_will_reboot");}else fs=W("settings.rejected");}catch(err){fs=err.message;}return;}if(!e.target.closest('.ab-upd'))return;const b=ent('button','Update Nextion');if(!b){dst=W("settings.needs_new_firmware");return;}if(!confirm(W("settings.update_the_display_firmware_the_treadmill")))return;try{const r=await controls.send('/button/'+encodeURIComponent(b.name)+'/press');d0=val('text_sensor','Display Version');dt=Date.now();dst=r.ok?W("settings.update_started_the_screen_will_restart"):W("settings.rejected");}catch(err){dst=err.message;}};painters.push(()=>{{const fv=FW();if(f0!==null&&fv&&fv.cur&&fv.cur!==f0){f0=null;ft=Date.now();fs=W("settings.updated_to_v_0",fv.cur);}else if(fs&&Date.now()-ft>(f0!==null?600000:20000)){fs='';f0=null;}}{const cv=val('text_sensor','Display Version');if(d0!==null&&cv&&cv!==d0){d0=null;dt=Date.now();dst=W("settings.updated_to_v_0",cv);}else if(dst&&Date.now()-dt>(d0!==null?600000:20000)){dst='';d0=null;}}const {latest:lat,busy:checking,failed}=releaseCheck.status(),v=val('text_sensor','ESPHome version'),dv=val('text_sensor','Display Version'),nw=hasNextion()&&lat&&dv&&cmp(lat,dv)>0;
   const displayStatus=checking?W("settings.checking_for_updates"):failed?W("settings.could_not_check_for_display_updates"):lat&&dv?W("settings.no_updates_available"):W("settings.not_checked");
   const displayActions=`<button class="is-b ab-dchk"${releaseCheck.canCheckManually()?'':' disabled'}>${W("settings.check")}</button> <button class="is-b ab-upd"${nw?' style="outline:2px solid var(--accent,#4caf50)"':''}>${nw?W("settings.update_to_v_0",lat):W("settings.reinstall")}</button>`;
   const rows=[['ESPHome',v?String(v).split(' (')[0]:'—'],[W("settings.processor"),'ESP32-S3'],...(hasNextion()?[[W("settings.tab.display"),'Nextion 4.3″'+(dv?' · v'+dv:'')],[W("settings.display_firmware"),`<small>${nw&&!failed?'':displayStatus}</small>${displayActions}`+(dst?` <small>${dst}</small>`:'')]]:[]),...(()=>{const f=FW();return f?[[W("settings.esp_firmware"),(f.cur?'v'+f.cur+' · ':'')+(f.nw?`<button class="is-b ab-fw" style="outline:2px solid var(--accent,#4caf50)">${W("settings.update_to_v_0",f.lat)}</button>`:`<small>${f.lat?W("settings.up_to_date"):W("settings.not_checked")}</small> <button class="is-b ab-fwchk">${W("settings.check")}</button>`)+(fs?` <small>${fs}</small>`:'')]]:[];})(),[W("settings.speed_motor"),'FC33'],[W("settings.temperature_sensor"),'DS18B20'],[W("settings.position_sensor"),'VL53L1X'],[W("settings.uart_baud_rate"),val('number','UART Baud Rate')??'—']];
  const html=rows.map(r=>{const display=r[0]===W("settings.display_firmware"),firmware=r[0]===W("settings.esp_firmware");if(!display&&!firmware)return `<div class="ab-r"><span>${r[0]}</span><b>${r[1]}</b></div>`;
   const f=FW(),version=display?dv:f?.cur,body=String(r[1]),button=(body.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)||[]).join(' '),notes=[...body.matchAll(/<small>([\s\S]*?)<\/small>/g)].map(m=>m[1]).filter(Boolean);
   let status=notes.join(' · ').replace(W("settings.up_to_date"),W("settings.no_updates_available"));if((display&&nw)||(firmware&&f?.nw))status=W("settings.version_available")+(display?lat:f.lat)+(notes.length?' · '+notes.join(' · '):'');
   return `<div class="ab-r ab-update"><div class="ab-update-info"><span>${r[0]}</span><small>${version?'v'+version+' · ':''}${status}</small></div><div class="ab-update-action">${button}</div></div>`;}).join('');if(c.innerHTML!==html)c.innerHTML=html;});}
 // ---- Zwift: how the app sees the treadmill + grade → level right now ----
 {const c=customs.zwid;if(c)painters.push(()=>{const g=numv('sensor','Zwift Requested Incline'),lv=numv('sensor','Zwift Mapped Treadmill Incline'),on=[true,'ON'].includes(val('switch','Zwift Auto Incline')),st=val('text_sensor','FTMS Status'),cn=val('text_sensor','Zwift'),f=v=>String(+(+v).toFixed(1)).replace('.',lang()==='ru'?',':'.');
  const rows=[[W("settings.zwift_sees_the_treadmill_as"),'KICKR RUN'+W("settings.wahoo_auto_incline")],[W("settings.protocols"),'FTMS + KICKR RUN'],[W("settings.entity.zwift.label"),cn??'—'],[W("settings.ftms_status"),st??'—'],[W("settings.now"),g==null?W("settings.no_grade_received"):`${f(g)}% → ${lv==null?'—':W("settings.lvl_3")+f(lv)}${on?'':W("settings.auto_incline_off")}`]];
  const html=rows.map(r=>`<div class="ab-r"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');if(c.innerHTML!==html)c.innerHTML=html;});}
 // ---- Incline: calibration preview + calculator (inputs remembered in this browser) ----
 const inc=cards.incline,prev=el('div','ds-cal');inc.insertBefore(prev,inc.querySelector('.ds-list').nextSibling);
 painters.push(()=>{const g=n=>numv('number',n);const max=g('Treadmill Maximum Incline Level')??15,g0=g('Treadmill Real Grade At Zero'),gm=g('Treadmill Real Grade At Maximum');
  if(gm==null){prev.innerHTML='';return;}const z=g0??0,step=[1,2,3,5].find(q=>max%q===0&&max/q<=8)??Math.ceil(max/6),cells=[];for(let l=0;l<=max;l+=step)cells.push(`<div><small>${W("settings.lvl")} ${l}</small><b>${(z+l/max*(gm-z)).toFixed(1)}%</b></div>`);
  const html=`<p>${W("settings.treadmill_incline_by_level")}${g0==null?` <em>${W("settings.grade_at_0_appears_after_flashing")}</em>`:''}</p><div class="ds-calrow">${cells.join('')}</div>`;if(prev.innerHTML!==html)prev.innerHTML=html;});
 const foot=tx(el('p','ds-foot'),"settings.settings_are_stored_on_the_treadmill");wrap.append(foot);foot.remove(); // 12.10: footer note removed (UI)
 function paint(){if(profileSync&&selectedProfile&&Object.entries(personal).every(([n,k])=>{const e=ent(['Gender','HR Max Mode','HR Zone Method'].includes(n)?'select':'number',n);return String(e?.value??e?.state)===String(selectedProfile[k]);}))profileSync=false;for(const [n,id,args]of TXT)ST(n,W(id,...args));
  ST(cards.hr.querySelector('.ds-head h3'),W("settings.tab.hr")+' · '+(selectedProfile?.name||'…'));ST(cards.hr.querySelector('.ds-head p'),(profileSync?W("settings.waiting_for_the_selected_user_s"):'')+W("settings.settings_for_the_selected_user_age"));
  foot.hidden=active==='look'; // appearance lives in the browser, not on the treadmill
  const fresh=controls.fresh(),st=controls.state();ST(banner,!fresh?W("settings.no_connection_to_the_treadmill_view"):st!=='stopped'?(active==='speed'?'':W("settings.stop_the_treadmill_to_change_settings")):'');banner.hidden=!banner.textContent;
  const hasYpoo=!!ent('switch','YPOO Console');
  const consoleTab=tabs.querySelector('.ds-tab[data-id="consoles"]');
  consoleTab.hidden=!hasYpoo;
  consoleTab.style.display=hasYpoo?'':'none';
  if(active==='consoles'&&!hasYpoo)active='safety';
  for(const b of tabs.querySelectorAll('.ds-tab'))b.classList.toggle('on',b.dataset.id===active);for(const [id,c]of Object.entries(cards))c.hidden=id!==active;paintSettingsDrawer();
  for(const row of rows){const [dom,name,,unitKey,ro]=row.f,unit=W(unitKey),d=ent(dom,name),ok=fresh&&!!d,v=d?val(dom,name):null,show=ok&&v!=null&&v!==''?(row.opt.dec!=null&&Number.isFinite(+v)?(+v).toFixed(row.opt.dec):String(v)):'—';
   if(ro){ST(row.val,dom==='switch'&&ok?(v==='ON'||v===true||v==='on'?W("settings.on"):W("settings.off")):show+(ok&&unit&&show!=='—'?' '+unit:''));row.box.classList.toggle('off',!ok);continue;}
   if(row.opt.hidden)continue;if(row.opt.show){row.box.hidden=!row.opt.show();}
   const hint=W(row.hintKey),range=dom==='number'&&d&&Number.isFinite(+d.min_value)?` · ${d.min_value}–${d.max_value}${unit?' '+unit:''}`:'';
   const dis=!ok||(!canEdit(row)&&row.state!=='busy');row.box.classList.toggle('off',!ok);row.box.classList.toggle('err',row.state==='err');
   ST(row.hint,row.state==='err'?row.msg:ok?hint+range:(d?hint:W("settings.appears_after_flashing_or_no_connection")));
   ST(row.stat,row.state==='busy'?'⏳':row.state==='ok'?'✓':row.state==='err'?'✕':'');row.stat.className='ds-stat '+row.state;
   if(dom==='switch'){const on=v==='ON'||v===true||v==='on';row.tg.classList.toggle('on',ok&&on);row.tg.setAttribute('aria-checked',String(!!on));row.tg.disabled=dis;if(row.paintYpoo)row.paintYpoo(ok,on,v,st);}
   else if(row.opt.slider){const cv=row.opt.cur?val(...row.opt.cur):null,x=d?.value??d?.state;if(d){row.rg.min=d.min_value;row.rg.max=d.max_value;row.rg.step=d.step;}row.rg.disabled=dis;if(!row.dirty&&document.activeElement!==row.rg){const y=cv!=null&&cv!==''?cv:x;if(y!=null&&y!==''){row.rg.value=y;ST(row.rv,Math.round(+y)+(unit?' '+unit:''));}else ST(row.rv,'—');}}
   else if(dom==='select'){const opts=d?.option??d?.options??[];const segMode=opts.length>0&&opts.length<=5;row.seg.hidden=!segMode;row.sel.hidden=segMode||!opts.length;
    if(row.seg.dataset.o!==JSON.stringify(opts)){row.seg.dataset.o=JSON.stringify(opts);row.seg.replaceChildren(...opts.map(o=>{const b=el('button');b.dataset.v=o;b.onclick=()=>{if(!b.classList.contains('on'))send(row,o);};return b;}));row.sel.replaceChildren(...opts.map(o=>{const x=el('option');x.value=o;return x;}));}
    for(const b of row.seg.children){ST(b,optLabel(b.dataset.v));b.classList.toggle('on',ok&&b.dataset.v===String(v));b.disabled=dis;}for(const x of row.sel.options)ST(x,optLabel(x.value));if(document.activeElement!==row.sel)row.sel.value=v??'';row.sel.disabled=dis;}
   else{row.inp.disabled=dis;for(const b of row.btns)b.disabled=dis;if(d){row.inp.min=d.min_value;row.inp.max=d.max_value;row.inp.step=d.step;}if(!row.dirty&&document.activeElement!==row.inp)row.inp.value=ok?(v??''):'';}}
  for(const p of painters)p();}
 let painted=false;
 return {personalBusy(){return busy||rows.some(r=>personal[r.f[1]]&&r.dirty);},setProfile(profile,ready){if(selectedProfile?.id!==profile?.id||Object.values(personal).some(k=>selectedProfile?.[k]!==profile?.[k]))profileSync=!!profile;selectedProfile=profile;profileReady=!!profile&&ready;paint();},openHR(){v40SettingsDetail();active='hr';try{localStorage.setItem(LK,active);}catch{}paint();},render(){if(painted&&!wrap.getClientRects().length)return;painted=true;paint();}};
}};
