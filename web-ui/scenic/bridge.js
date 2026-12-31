// Only the view-model crosses the boundary. No controls, recorder or command API.
const ScenicView=(()=>{
    const src='__SCENIC_ASSET__';
    const views=new WeakMap();let loading;
    function load(){
        if(window.ScenicV120)return Promise.resolve();
        if(loading)return loading;
        loading=new Promise((resolve,reject)=>{
            const s=document.createElement('script');
            const end=ok=>{clearTimeout(timer);s.onload=s.onerror=null;s.remove();ok?resolve():reject(Error('3D module'));};
            const timer=setTimeout(()=>end(false),20000);
            s.src=src;s.onload=()=>end(!!window.ScenicV120);s.onerror=()=>end(false);
            document.head.append(s);
        }).finally(()=>{loading=null;});
        return loading;
    }
    // Reuse a single idle worker briefly for its bounded geographic caches only.
    let worker,serial=0,idle;
    async function threaded(options){
        if(new URL(src,location.href).origin!==location.origin||!window.Worker||!window.OffscreenCanvas||!HTMLCanvasElement.prototype.transferControlToOffscreen)return null;
        const id=++serial;
        clearTimeout(idle);
        const w=worker||new Worker(src);worker=w;
        const terminate=()=>{w.terminate();if(worker===w)worker=null;};
        const ok=await new Promise(resolve=>{
            const timer=setTimeout(()=>resolve(false),15000);
            w.onerror=e=>{e.preventDefault();clearTimeout(timer);resolve(false);};
            w.onmessage=e=>{if(e.data.id===id){clearTimeout(timer);resolve(e.data.value===true);}};
            w.postMessage({id,type:'probe'});
        });
        if(!ok){terminate();return null;}
        const {host,ready,stats,fail,mini,...args}=options;
        const canvas=document.createElement('canvas');
        const offscreen=canvas.transferControlToOffscreen();
        const send=(type,value)=>w.postMessage({type,id,value});
        const size=()=>({width:host.clientWidth,height:host.clientHeight,dpr:window.devicePixelRatio||1});
        let watch;
        const resize=()=>w.postMessage({id,type:'resize',...size()});
        return {
            configure(settings){send('graphics',settings);},
            update(s){send('update',s);},qualityMode(eco){send('quality',eco);},
            camera(mode){send('camera',mode);},
            start(){
                host.append(canvas);window.addEventListener('resize',resize);
                watch=setTimeout(()=>{terminate();fail(Error('WebGL timeout'));},40000);
                w.onerror=e=>{e.preventDefault();terminate();fail(Error('Worker'));};
                w.onmessage=({data:d})=>{
                    if(d.id!==id)return;
                    if(d.type==='ready'){clearTimeout(watch);ready();}
                    else if(d.type==='error')fail(Error(d.value));
                    else if(d.type==='stats')stats(d.value);
                    else if(d.type==='mini')mini(d.value);
                };
                w.postMessage({id,type:'start',canvas:offscreen,options:args,...size()},[offscreen]);
            },
            release(){
                clearTimeout(watch);window.removeEventListener('resize',resize);
                if(worker!==w)return;
                w.onmessage=w.onerror=null;send('release');idle=setTimeout(terminate,90000);
            }
        };
    }
    // The mini-map is a read-only view. Keep the route clock, level profile
    // and current calibrated hardware level separate, including during ramps.
    function routeInset(el,h){
        const rail=document.createElement('div'),pulse=document.createElement('div');
        rail.className='scenic-rail';pulse.className='scenic-heart';
        rail.innerHTML=`<div class="scenic-mini"><canvas aria-hidden="true"></canvas><strong></strong><span></span></div>
            <div class="scenic-near" hidden><button type="button" aria-expanded="true"></button><div><span></span><span></span><span></span></div></div>`;
        pulse.innerHTML='<div><span></span><span></span></div><div><strong></strong>BPM</div><div><strong></strong><span></span></div>';
        const map=rail.firstElementChild,canvas=map.firstElementChild,grade=canvas.nextSibling,eta=map.lastElementChild;
        const near=rail.lastElementChild,fold=near.firstElementChild,row=near.lastElementChild;
        const [title,reading,kcal]=pulse.children;
        fold.onclick=()=>{row.hidden=!row.hidden;fold.setAttribute('aria-expanded',String(!row.hidden));};
        const words={ru:['Рядом','Вы','До смены наклона'],en:['Nearby','You','Next incline change'],es:['Cerca','Tú','Próximo cambio de inclinación'],
            'pt-BR':['Por perto','Você','Próxima mudança de inclinação'],ja:['付近','自分','次の傾斜変化'],vi:['Gần đây','Bạn','Lần đổi độ dốc tiếp theo'],'zh-CN':['附近','你','下次坡度变化']};
        const colors=['#208ed7','#259849','#dfa123','#ef7029','#ca324b'];
        let sheet,model,curve,paths,deadline,timer,active=false,last,watch;
        const ctx=canvas.getContext('2d');
        function trace(r,levels,cap){
            // Merge GPS vertices with calibrated level boundaries in distance order.
            const all=new Path2D(),bands=colors.map(()=>new Path2D()),changes=[];
            const lat=r.geom[0][0],lon=r.geom[0][1],sx=111320*Math.cos(lat*Math.PI/180);
            const xy=ll=>[(ll[1]-lon)*sx,(lat-ll[0])*111320];
            const pos=k=>xy(RoutesLib.pointAt(r,k));
            const cum=RoutesLib.series(r).cum;
            const bin=v=>v<=0?0:v>=cap?4:Math.min(3,Math.ceil(v/cap*3));
            for(const [km,level] of levels){
                if(!Number.isFinite(km)||!Number.isFinite(level)||km<0||km>=r.endKm)continue;
                if(changes.length&&changes.at(-1)[0]===km)changes.pop();
                if(!changes.length||changes.at(-1)[1]!==level)changes.push([km,level]);
            }
            if(!changes.length||changes[0][0]>0)changes.unshift([0,0]);
            let vertex=1;all.moveTo(...pos(0));
            for(let i=0;i<changes.length;i++){
                const [start,level]=changes[i],end=changes[i+1]?.[0]??r.endKm,line=bands[bin(level)];
                line.moveTo(...pos(start));
                while(vertex<cum.length&&cum[vertex]<end){
                    const p=xy(r.geom[vertex++]);line.lineTo(...p);all.lineTo(...p);
                }
                const p=pos(end);line.lineTo(...p);all.lineTo(...p);
            }
            return {all,bands,changes,pos,geom:r.geom,key:JSON.stringify(levels),cap};
        }
        function draw(){
            clearTimeout(timer);if(!active||!model||!curve||!paths)return;
            const now=RouteMotion.clock(),end=model.r.endKm;
            const km=Math.min(end,Math.max(0,(curve.at==null?curve.m:RouteMotion.at(curve,now))/1000));
            if(curve.moving&&now<curve.until&&km<end)timer=setTimeout(draw,125);
            const {pos,all,bands,changes}=paths;
            if(last===km)return;
            last=km;
            let lo=0,hi=changes.length;
            while(lo<hi){const i=(lo+hi)>>1;if(changes[i][0]<=km)lo=i+1;else hi=i;}
            const next=changes[lo]?.[0];
            const {valid,phase,unit,finish,language}=model;
            const label=phase||((next==null?'⚑ ':'')+Math.ceil(Math.max(0,(next??end)-km)*1000-1e-7)+' '+unit);
            eta.textContent=valid?label:'—';eta.title=phase||(next==null?finish:(words[language]||words.en)[2]);
            eta.setAttribute('aria-label',eta.title+' '+eta.textContent);
            if(!ctx||!canvas.width||!canvas.height)return;
            const [x,z]=pos(km),a=pos(Math.max(0,km-.004)),b=pos(Math.min(end,km+.007));
            const W=canvas.width,H=canvas.height,d=W/Math.max(1,canvas.clientWidth),s=W/Math.min(280,Math.max(155,canvas.clientWidth));
            ctx.setTransform(s,0,0,s,W*.5-s*x,H*.5-s*z);ctx.fillStyle='#d5dfd1';ctx.fillRect(x-W/s,z-H/s,2*W/s,2*H/s);
            if(sheet)ctx.drawImage(sheet.image,sheet.x-512,sheet.z-512);
            ctx.lineJoin=ctx.lineCap='round';ctx.lineWidth=10*d/s;ctx.strokeStyle='#25465b59';ctx.stroke(all);
            ctx.lineWidth=8*d/s;ctx.strokeStyle='#fff';ctx.stroke(all);ctx.lineWidth=5*d/s;
            bands.forEach((path,i)=>{ctx.strokeStyle=colors[i];ctx.stroke(path);});
            ctx.setTransform(d,0,0,d,W*.5,H*.5);ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0])+Math.PI/2);
            ctx.beginPath();ctx.arc(0,0,11,0,2*Math.PI);ctx.fillStyle='#147ad4';ctx.fill();ctx.lineWidth=2.5;ctx.strokeStyle='#fff';ctx.stroke();
            ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(6,5);ctx.lineTo(0,2);ctx.lineTo(-6,5);ctx.closePath();ctx.fillStyle='white';ctx.fill();
        }
        function fit(){
            const d=Math.min(2,window.devicePixelRatio||1);
            canvas.width=Math.round(canvas.clientWidth*d);canvas.height=Math.round(canvas.clientHeight*d);
            last=null;draw();
        }
        function update(data){
            model=data;if(!active||!model)return;
            const {r,language,valid,inc,phase,name,pace,hr,cal,zone,pulseLabel,calLabel}=model;
            const [around,you]=words[language]||words.en;
            title.firstChild.textContent='♥ '+pulseLabel;title.lastChild.textContent=zone>=0?'Z'+(zone+1):hr!=='—'&&data.bounds?'‹Z1':'';
            reading.firstChild.textContent=hr;kcal.firstChild.textContent=cal;kcal.lastChild.textContent=calLabel;
            pulse.dataset.zone=String(zone);
            grade.textContent=valid&&Number.isFinite(inc)?RoutesLib.levelPct(inc).toFixed(1)+'%':'—';
            eta.classList.toggle('scenic-phase',!!phase);
            near.hidden=!name;fold.textContent=around;row.firstChild.textContent=name;row.children[1].textContent=pace;row.lastChild.textContent=you;
            const cap=RoutesLib.cal().max,levels=r.points||[];
            if(paths?.geom!==r.geom||paths.cap!==cap||paths.key!==JSON.stringify(levels))paths=trace(r,levels,cap);
            last=null;draw();
        }
        return {update,move(s){curve=s;if(active)draw();},
            base(layer){sheet?.image.close?.();sheet=layer;last=null;if(active)draw();},
            show(){active=true;h.append(pulse,rail);update(model);fit();watch=new ResizeObserver(fit);watch.observe(map);},
            hide(){active=false;clearTimeout(timer);watch?.disconnect();sheet?.image.close?.();sheet=paths=last=null;rail.remove();pulse.remove();}
        };
    }
    function mount(el,h){
        const inset=routeInset(el,h);
        const ipad=/iPad/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
        const box=document.createElement('div');box.className=ipad?'scenic-tools scenic-ipad':'scenic-tools';
        box.innerHTML='<button type="button" class="scenic-toggle">3D</button><button type="button" class="scenic-pov" hidden></button><button type="button" class="scenic-camera" hidden>↑</button><output hidden></output>';
        const [toggle,pov,camera]=box.querySelectorAll('button'),info=box.querySelector('output');
        const graphics=document.createElement('div');graphics.className='scenic-graphics';graphics.hidden=true;
        graphics.innerHTML=`<button type="button" class="scenic-settings" aria-expanded="false"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="11" cy="18" r="2"/></svg><span></span></button><div class="scenic-panel" hidden></div>`;
        const gear=graphics.firstElementChild,panel=graphics.lastElementChild;
        const effects=[['shadows','Тени','Shadows'],['steps','Шаги','Steps'],['water','Вода','Water'],['flora','Растения','Plants'],['finish','Материалы','Materials'],['sun','Мягкий свет','Soft light'],['air','Атмосфера','Atmosphere'],['range','Дальность','Distance'],['aces','ACES','ACES'],['bloom','Bloom','Bloom']];
        const names=['Lite','Standard','Medium','High','Ultra'];
        function preset(index){
            const opts={preset:String(index),eco:index===0,plus:index>=2,high:index>=3,ultra:index===4,
                resolution:[0,1,1,2,2][index],adaptive:true,aa:['off','off','edge','msaa','msaa'][index],textures:[0,0,0,1,1][index],light:0};
            for(const [k] of effects)opts[k]=k==='steps'?!matchMedia('(prefers-reduced-motion: reduce)').matches:k==='shadows'?opts.plus:opts.ultra;
            return opts;
        }
        let settings=preset(1),custom=null;
        const selectors=[];
        function select(key,ru,en,values,rus,eng){
            const row=document.createElement('label'),label=document.createElement('span'),input=document.createElement('select');
            input.className='scenic-'+key;
            for(const v of values)input.add(new Option('',String(v)));
            row.append(label,input);panel.append(row);selectors.push({key,ru,en,label,input,rus,eng});
            input.onchange=()=>{
                const value=values[input.selectedIndex];
                if(key==='preset')apply(value==='custom'?{...(custom||settings),preset:'custom'}:preset(+value));
                else change({[key]:value});
            };
        }
        select('preset','Пресет','Preset',['0','1','2','3','4','custom'],[...names,'Настраиваемая'],[...names,'Custom']);
        select('resolution','Разрешение','Resolution',[0,1,2,3],['0,8×','1×','1,5×','Retina · 2×'],['0.8×','1×','1.5×','Retina · 2×']);
        select('aa','Сглаживание','Anti-aliasing',['off','edge','msaa'],['Выкл','Краевое','MSAA до 4×'],['Off','Edge','MSAA up to 4×']);
        select('textures','Текстуры','Textures',[0,1,2],['Обычные','Высокие','Максимум'],['Standard','High','Maximum']);
        select('light','Свет','Lighting',[0,1,2],['День','Закат','Вечер'],['Day','Sunset','Evening']);
        const pixels=document.createElement('small');pixels.className='scenic-pixels';panel.append(pixels);
        const switches=document.createElement('div');switches.className='scenic-switches';panel.append(switches);
        effects.unshift(['adaptive','Адаптивное разрешение','Adaptive resolution']);
        for(const row of effects){
            const key=row[0],b=document.createElement('button');b.type='button';b.className='scenic-fx scenic-'+key;b.dataset.fx=key;
            b.onclick=()=>change({[key]:!settings[key]});switches.append(b);row.push(b);
        }
        function apply(next){
            settings=next;if(next.preset==='custom')custom={...next};
            labels();engine?.configure(next);
        }
        function change(patch){
            const next={...settings,...patch,preset:'custom'};
            // Promote only when a feature needs the enhanced materials. Never
            // switch on unrelated Ultra effects just to make a toggle usable.
            if(patch.light!==undefined||patch.shadows)next.plus=true;
            if(effects.slice(3).some(([k])=>patch[k])){
                next.plus=next.high=next.ultra=true;next.eco=false;
            }
            apply(next);
        }
        let view='third',previous='third';
        function viewLabel(){
            const ru=lang==='ru',first=view==='first',above=view==='drone';
            const icon=first?'<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>':'<circle cx="15" cy="4" r="2"/><path d="m5 10 4-3 5 2 3 4 4-1M13 9l-3 6 5 2-1 5M10 15l-3 4H2"/>';
            pov.innerHTML='<svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">'+icon+'</svg>';
            pov.title=first||above?(ru?'За бегуном':'Follow runner'):(ru?'От первого лица':'First person');
            camera.title=above?(ru?'Вернуться':'Return'):(ru?'Сверху':'Overhead');camera.textContent=above?'↘':'↑';
            for(const b of [camera,pov])b.setAttribute('aria-label',b.title);
            pov.dataset.view=view;pov.setAttribute('aria-pressed',String(view==='third'));
        }
        function labels(){
            viewLabel();
            const ru=lang==='ru';
            gear.lastElementChild.textContent=ru?'Графика':'Graphics';
            gear.setAttribute('aria-label',gear.lastElementChild.textContent);
            gear.setAttribute('aria-expanded',String(!panel.hidden));
            for(const {key,ru:r,en,label,input,rus,eng} of selectors){
                label.textContent=ru?r:en;
                Array.from(input.options).forEach((o,i)=>o.textContent=(ru?rus:eng)[i]);
                input.value=String(settings[key]);
            }
            for(const [k,r,e,b] of effects){b.textContent=ru?r:e;b.setAttribute('aria-pressed',String(settings[k]));}
        }
        gear.onclick=()=>{panel.hidden=!panel.hidden;labels();};
        panel.onkeydown=e=>{if(e.key==='Escape'){panel.hidden=true;labels();gear.focus();}};
        for(const k of ['wheel','touchstart','touchmove','pointerdown','dblclick'])panel.addEventListener(k,e=>e.stopPropagation(),{passive:true});
        h.append(box,graphics);
        const world=document.createElement('div');world.className='scenic-world';
        world.innerHTML='<div></div><small>© OpenStreetMap contributors · AWS Terrain Tiles</small>';
        const v={set,stop,motion,details:inset.update};let state,geometry,series,engine,op=0,mode=false,note,lang;
        function stop(error){
            ++op;mode=false;el.classList.remove('scenic-active');inset.hide();clearTimeout(note);
            world.classList.remove('shown');world.remove();
            if(state&&el.classList.contains('v89-immersive'))RoutesMap.motion(el,state);
            toggle.textContent='3D';toggle.setAttribute('aria-pressed','false');
            if(info.parentNode!==box)box.append(info);
            graphics.hidden=panel.hidden=true;pov.hidden=camera.hidden=info.hidden=true;
            const old=engine;engine=null;
            if(!old&&worker){worker.terminate();worker=null;}
            try{old?.release();}catch(e){console.warn('V120 release',e);}
            world.firstChild.replaceChildren();
            if(error){
                console.warn('V120 → 2D:',error.message);info.hidden=false;
                info.textContent=lang==='ru'?'3D недоступно · 2D':'3D unavailable · 2D';
                note=setTimeout(()=>info.hidden=true,4500);
            }
        }
        async function start(){
            clearTimeout(note);const id=++op;mode=true;toggle.textContent='2D';
            toggle.setAttribute('aria-pressed','true');info.title='';info.hidden=false;info.textContent='3D …';
            const fail=e=>{if(id===op)stop(e);};
            try{
                if(id!==op)return;
                if(!el.classList.contains('v89-immersive')){stop();return;}
                el.insertBefore(world,h);info.textContent='OSM · DEM …';
                const options={host:world.firstChild,geom:geometry,profile:series,state,lite:settings.eco,settings,reduceMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,fail,
                    mini(layer){if(id===op)inset.base(layer);else layer.image.close?.();},
                    ready(){if(id!==op)return;el.classList.add('scenic-active');world.classList.add('shown');graphics.hidden=pov.hidden=camera.hidden=false;engine.camera(view);labels();
                        gear.after(info);inset.show();
                        pixels.textContent='…';info.textContent='… FPS';},
                    stats(s){if(id!==op)return;pixels.textContent=`${s.pixels} · ${s.aa} · AF ×${s.aniso}${s.quality==='eco'?' · Lite':''}`;
                        info.dataset.speed=s.speed;info.dataset.pixels=s.pixels;info.dataset.aa=s.aa;
                        info.textContent=s.fps+' FPS'+(s.busy?' · ↓':'')+' · '+s.generationMs+' ms';
                        info.title=`DEM ×${s.tiles} · ${s.roads} 🛣 · ${s.buildings} ▥ · ${s.trees} ♧ · ${s.instances} inst.`;
                        info.dataset.habitat=s.habitat;info.dataset.lights=s.lights;info.dataset.kerbs=s.kerbs;info.dataset.cover=s.cover;
                        info.dataset.builds=s.builds;info.dataset.m=s.m.toFixed(2);info.dataset.water=s.water;}
                };
                const candidate=await threaded(options);
                if(id!==op){candidate?.release();return;}
                if(!candidate){await load();if(id!==op)return;}
                options.state=state;
                engine=candidate||window.ScenicV120(options);
                await engine.start();
                if(id===op)engine.update(state);
            }catch(e){fail(e);}
        }
        toggle.onclick=()=>mode?stop():start();
        function selectView(next){view=next;engine?.camera(view);viewLabel();}
        pov.onclick=()=>selectView(view==='third'?'first':'third');
        camera.onclick=()=>{if(view==='drone')selectView(previous);else{previous=view;selectView('drone');}};
        function motion(current){
            if(state===current)return;
            state=current;engine?.update(state);inset.move(current);
        }
        function set(g,profile,current,language){
            if((geometry!==g||series!==profile)&&mode)stop();
            geometry=g;series=profile;if(lang!==language){lang=language;labels();}
            box.hidden=!g;
            toggle.title=language==='ru'?'2D / 3D · Карта OSM и высоты AWS':'2D / 3D · OSM map and AWS elevations';
            motion(current);
        }
        return v;
    }
    return {details(el,data){views.get(el)?.details(data);},motion(el,s){views.get(el)?.motion(s);},close(el){views.get(el)?.stop();},sync(el,h,g,profile,current,language){
        if(!views.has(el))views.set(el,mount(el,h));
        views.get(el).set(g,profile,current,language);
    }};
})();
