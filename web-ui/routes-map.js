'use strict';
// Leaflet map of the route library + route editor (draw via BRouter / import GPX).
// Leaflet and OSM tiles come from the internet; without it the list still works.
const RoutesMap=(()=>{
 const rt=(key,...args)=>UIStrings.text(RoutesLib.lang(),key,...args);
 const LJS='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',LCSS='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
 let lp=null;
 // Leaflet paints SVG attributes, which can't hold var(): resolve theme colours right before each path is styled.
 function themed(L){if(!L.__tm){L.__tm=1;const u=L.SVG.prototype._updateStyle;L.SVG.prototype._updateStyle=function(layer){const o=layer.options,c=o.color,f=o.fillColor;o.color=Theme.resolve(c);o.fillColor=Theme.resolve(f);try{return u.call(this,layer);}finally{o.color=c;o.fillColor=f;}};}return L;}
 function leaflet(root){
  if(root&&!root.querySelector?.('link[data-leaflet]')){const l=document.createElement('link');l.rel='stylesheet';l.href=LCSS;l.integrity='sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';l.crossOrigin='';l.dataset.leaflet='';(root.head??root).append(l);}
  if(window.L)return Promise.resolve(themed(window.L));
  return lp??=new Promise((ok,bad)=>{const s=document.createElement('script');s.src=LJS;s.integrity='sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';s.crossOrigin='';s.onload=()=>ok(themed(window.L));s.onerror=()=>{lp=null;bad(Error(rt('routes.error.mapOffline')));};document.head.append(s);});
 }
 const tiles=L=>L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'});
 const css=(el,k)=>getComputedStyle(el).getPropertyValue(k).trim()||'var(--blue-65)';
 const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 // ---- Grade colouring: by the level the belt will get (calibration/intensity/detail included) ----
 const GC=['var(--gray-59)','var(--z2)','var(--amber-55a)','var(--orange-55)','var(--red-57)'],CK='tm.routes.colorline';
 let colorOn=true;/* 18.10: the line is always coloured by grade — the plain option was removed */
 const setColor=v=>{colorOn=v;try{localStorage.setItem(CK,v?'1':'0');}catch{}};
 // Zwift worlds sit on fixed patches of the real map; the game's own minimap image is laid over that patch
 // (bounds + image from zwift-data, image straight from Zwift's CDN — not via the board).
 const ZWW={"watopia":[[[-11.62597,166.87747],[-11.74087,167.03255]],"MiniMap_Watopia_2.png"],"richmond":[[[37.5774,-77.48954],[37.5014,-77.394]],"MiniMap_Richmond.png"],"london":[[[51.5362,-0.1776],[51.4601,-0.0555]],"MiniMap_London.png"],"new-york":[[[40.817257,-74.022655],[40.587913,-73.922165]],"MiniMap_NewYork_2.png"],"innsbruck":[[[47.2947,11.3501],[47.2055,11.4822]],"MiniMap_Innsbruck.png"],"bologna":[[[44.5308037,11.26261748],[44.45463821,11.36991729102076]],"MiniMap_Bologna.png"],"yorkshire":[[[54.0254,-1.632],[53.9491,-1.5022]],"MiniMap_Yorkshire.png"],"crit-city":[[[-10.3657,165.7824],[-10.4038,165.8207]],"MiniMap_CritCity.png"],"makuri-islands":[[[-10.73746,165.76591],[-10.85234,165.88222]],"MiniMap_Japan.png"],"france":[[[-21.64155,166.1384],[-21.7564,166.26125]],"MiniMap_France.png"],"paris":[[[48.9058,2.2561],[48.82945,2.3722]],"MiniMap_Champs.png"],"scotland":[[[55.67595,-5.2802],[55.61845,-5.17798]],"MiniMap_Scotland.png"]},ZWIMG='https://cdn.zwift.com/static/images/maps/';
 const zwWorldOf=r=>{const p=r?.geom?.[0];if(!p)return null;for(const [k,[b,img]]of Object.entries(ZWW)){const la=[b[0][0],b[1][0]],lo=[b[0][1],b[1][1]];if(p[0]<=Math.max(...la)&&p[0]>=Math.min(...la)&&p[1]<=Math.max(...lo)&&p[1]>=Math.min(...lo))return {k,b,img:ZWIMG+img};}return null;};
 let zwMapOn=(()=>{try{return localStorage.getItem('tm.routes.zwmap')!=='0';}catch{return true;}})();
 const setZwMap=v=>{zwMapOn=v;try{localStorage.setItem('tm.routes.zwmap',v?'1':'0');}catch{}};
 // Climb labels on the map: on by default, switch remembered in this browser.
 let climbsOn=(()=>{try{return localStorage.getItem('tm.routes.climbs')!=='0';}catch{return true;}})();
 const setClimbs=v=>{climbsOn=v;try{localStorage.setItem('tm.routes.climbs',v?'1':'0');}catch{}};
 const bin=(l,max)=>l<=0?0:l>=max?4:Math.min(3,Math.ceil(l/max*3));
 function gradeLayers(L,map,r,{onHover,onPick}={}){const RL=RoutesLib,c=RL.cal(),p=r.points,out=[];if(!r.geom||!p?.length)return out;
  const casing=L.polyline(r.geom.map(q=>[q[0],q[1]]),{color:'var(--bg)',weight:10,opacity:.55}).addTo(map);out.push(casing);if(onPick)casing.on('click',onPick);
  for(let i=0;i<p.length;i++){const a=p[i][0],b=i+1<p.length?p[i+1][0]:r.endKm,l=p[i][1];if(b-a<1e-6)continue;
   const seg=L.polyline(RL.slice(r,a,b),{color:GC[bin(l,c.max)],weight:6,opacity:1}).addTo(map);seg.bindTooltip(rt('routes.map.segment',l,RL.levelPct(l).toFixed(1),a.toFixed(2),b.toFixed(2)),{sticky:true});
   if(onHover){seg.on('mousemove',e=>onHover(RL.kmNear(r,e.latlng.lat,e.latlng.lng)));seg.on('mouseout',()=>onHover(null));}if(onPick)seg.on('click',onPick);out.push(seg);}
  out.push(...decorations(L,map,r));
  if(climbsOn)for(const cl of RL.climbs(r)){const ll=RL.pointAt(r,cl.a);out.push(L.marker(ll,{interactive:false,icon:L.divIcon({className:'rm-climb',html:`<span>${rt('routes.map.climb',cl.avg.toFixed(1),Math.round((cl.b-cl.a)*1000))}</span>`,iconSize:null})}).addTo(map));}
  return out;}
 // Start/finish pins and direction arrows along the route.
 const PIN=(c,glyph)=>`<svg viewBox="0 0 30 40" width="30" height="40"><path d="M15 39C15 39 2 23 2 14a13 13 0 0 1 26 0c0 9-13 25-13 25z" fill="${Theme.resolve(c)}" style="stroke:var(--ink)" stroke-width="2"/>${glyph}</svg>`;
 const PLAY='<path d="M11 8l10 6-10 6z" style="fill:var(--ink)"/>',STOP='<rect x="10" y="9" width="10" height="10" rx="1" style="fill:var(--ink)"/>',
  FLAG='<path d="M10 8v13M10 8h10l-2.5 3.5L20 15H10" fill="none" style="stroke:var(--ink)" stroke-width="2" stroke-linejoin="round"/>';
 function decorations(L,map,r){const RL=RoutesLib,s=RL.series(r),out=[];if(!s)return out;const g=r.geom,a=[g[0][0],g[0][1]],b=[g.at(-1)[0],g.at(-1)[1]],end=s.end;
  const loop=RL.cumulative([a,b]).at(-1)<0.03;
  const icon=(html,cls)=>L.divIcon({className:'rm-pin'+(cls?' '+cls:''),html,iconSize:[30,40],iconAnchor:[15,39]});
  const step=end>12?1:end>6?0.5:end>2?0.3:0.15;
  for(let k=step;k<end-step*0.4;k+=step){const p=RL.pointAt(r,k),q=RL.pointAt(r,Math.min(end,k+0.02));if(!p||!q)continue;const ang=Math.atan2((q[1]-p[1])*Math.cos(p[0]*Math.PI/180),q[0]-p[0])*180/Math.PI;
   out.push(L.marker(p,{interactive:false,keyboard:false,icon:L.divIcon({className:'rm-arrow',html:`<i style="transform:rotate(${ang.toFixed(0)}deg)"></i>`,iconSize:[16,16],iconAnchor:[8,8]})}).addTo(map));}
  if(loop)out.push(L.marker(a,{interactive:false,keyboard:false,zIndexOffset:1000,title:rt('routes.map.loop'),icon:icon(PIN('var(--z2)',FLAG),'loop')}).addTo(map));
  else out.push(L.marker(b,{interactive:false,keyboard:false,zIndexOffset:900,title:rt('routes.map.finish'),icon:icon(PIN('var(--red-57)',STOP))}).addTo(map),L.marker(a,{interactive:false,keyboard:false,zIndexOffset:1000,title:rt('routes.map.start'),icon:icon(PIN('var(--z2)',PLAY))}).addTo(map));
  return out;}
 // Quality + detail badge (custom routes): coloured dot = track quality, number = segment length in use.
 const SM={10:20,25:20,40:40,50:60},smName=d=>rt('routes.detail',SM[d]??60);
 function qBadge(q,detail){const d=smName(detail),tip=rt('routes.quality.resolution',d);if(!q)return `<span class="qb ${detail===10?'q-excellent':'q-none'}" title="${tip}">● ${d}</span>`;
  const R={excellent:rt('routes.quality.excellent'),good:rt('routes.quality.good'),rough:rt('routes.quality.rough')}[q.rating]??rt('routes.quality.unknown'),src=q.src==='file'?(q.noise<=0.3?rt('routes.quality.barometer'):rt('routes.quality.gps')):q.src==='dem'?rt('routes.quality.terrain'):rt('routes.quality.drawn');
  return `<span class="qb q-${q.rating}" title="${rt('routes.quality.badge',R,src,q.spacing?rt('routes.quality.spacing',q.spacing<10?q.spacing.toFixed(1):Math.round(q.spacing)):'',tip)}">● ${d}</span>`;}
 function legendHTML(route){const c=RoutesLib.cal(),m=c.max,pc=l=>RoutesLib.levelPct(l).toFixed(1),t3=Math.round(m/3),t6=Math.round(m*2/3);
  const rows=[[0,rt('routes.legend.zero',pc(0))],[1,rt('routes.legend.range',1,t3,pc(t3))],[2,rt('routes.legend.range',t3+1,t6,pc(t6))],[3,rt('routes.legend.range',t6+1,m-1,pc(m-1))],[4,rt('routes.legend.max',m,pc(m))]];
  const classic=rows.map(([b,t])=>`<div class="rm-grade-classic"><i style="background:${GC[b]}"></i>${t}</div>`).join('');
  if(!route?.points?.length||!(route.endKm>0))return classic;
  const data=gradeDistance(route,m);
  const fmt=v=>new Intl.NumberFormat(RoutesLib.lang(),{maximumFractionDigits:2}).format(v);
  const pct=l=>fmt(RoutesLib.levelPct(l))+'%';
  const range=(a,b)=>pct(a).slice(0,-1)+'–'+pct(b);
  const labels=[pct(0),range(0,m/3),range(m/3,m*2/3),range(m*2/3,m),pct(m)];
  const distance=km=>km<1?rt('routes.unit.m',Math.round(km*1000)):rt('routes.unit.km',fmt(km));
  return classic+'<div class="rm-grade-summary">'+data.map((km,b)=>km>1e-6?`<div class="rm-grade-row"><i style="background:${GC[b]}"></i><span>${esc(labels[b])}</span><b>${esc(distance(km))}</b></div>`:'').join('')+'</div>';}
 // Use exactly the same calibrated level bins and segment lengths as gradeLayers; never use the raw GPX grade here.
 function gradeDistance(route,max){const out=[0,0,0,0,0],p=route.points;
  for(let i=0;i<p.length;i++){const a=p[i][0],b=i+1<p.length?p[i+1][0]:route.endKm;if(b-a<1e-6)continue;out[bin(p[i][1],max)]+=b-a;}return out;}
 // Fit a route tightly, keeping clear of the top stats strip and the bottom buttons/legend.
 const FIT={paddingTopLeft:[18,40],paddingBottomRight:[18,46],maxZoom:17};
 function portraitRouteMap(el){return el.id==='trmap'&&!!el.__v108yCamera&&matchMedia('(orientation:portrait) and (min-width:744px) and (max-width:1100px) and (not ((hover:hover) and (pointer:fine)))').matches;}
 function hudFit(el){if(el.classList.contains('history-full')){
  const top=el.querySelector('.fh-top'),zones=el.querySelector('.fh-zones');
  return {paddingTopLeft:[32,top?top.offsetTop+top.offsetHeight+22:32],paddingBottomRight:[32,zones?el.clientHeight-zones.offsetTop+18:96],maxZoom:17,animate:false};
 }if(el.id==='rmap'&&el.closest('#progdetail.v28-detail')&&matchMedia('(orientation:landscape) and (min-width:744px) and (min-height:560px) and (any-pointer:coarse), (min-width:744px) and (min-height:560px) and (hover:hover) and (pointer:fine), (orientation:portrait) and (min-width:744px) and (max-width:1100px) and (not ((hover:hover) and (pointer:fine)))').matches){return {paddingTopLeft:[20,42],paddingBottomRight:[200,18],maxZoom:17};}if(!el.classList.contains('v89-immersive')){if(portraitRouteMap(el))return {paddingTopLeft:[24,24],paddingBottomRight:[24,112],maxZoom:17};if(el.id==='trmap'&&el.closest('.wrap.v108w-route-active[data-view="train"]')&&matchMedia('(orientation:landscape) and (min-width:744px) and (min-height:560px) and (any-pointer:coarse), (min-width:744px) and (min-height:560px) and (hover:hover) and (pointer:fine)').matches)return {paddingTopLeft:[18,18],paddingBottomRight:[18,88],maxZoom:17};return FIT;}const top=parseFloat(getComputedStyle(el).getPropertyValue('--hud-map-top'))||194;return {paddingTopLeft:[24,top],paddingBottomRight:[24,104],maxZoom:17};}
 // V108-Y: compact and immersive camera preferences are independent for the active run.
 function cameraMode(el){const c=el.__v108yCamera;return c?c[el.classList.contains('v89-immersive')?'full':'compact']:null;}
 function cameraLabel(el){const P=panels.get(el);return (cameraMode(el)??(P?.follow!==false))?'Весь маршрут':'◎ За мной';}
 function updateCameraButton(el){const b=el.querySelector('.rm-open');if(el.__v108yCamera){const label=UIStrings.fragments(RoutesLib.lang(),'concept.fragment.')(cameraLabel(el));if(b)b.textContent=label;const h=el.querySelector('.v108y-hud-camera');if(h)h.textContent=label;}}
 // Adaptive preview and heading-up active camera. Look ahead along the actual route,
 // not the treadmill heading or the last noisy GPS segment. UI geometry only.
 function adaptiveFollow(el){return el.id==='trmap'&&(!!el.__v108yCamera||el.classList.contains('v89-immersive')||!!el.closest('.wrap.v103-route-idle[data-view="train"]'))&&matchMedia('(orientation:landscape) and (min-width:744px) and (min-height:560px) and (any-pointer:coarse), (min-width:744px) and (min-height:560px) and (hover:hover) and (pointer:fine), (orientation:portrait) and (min-width:744px) and (max-width:1100px) and (not ((hover:hover) and (pointer:fine)))').matches;}
 function followDirection(map,r,km,ll,z){
  if(!r?.geom?.length||!ll||!Number.isFinite(km))return {x:0,y:0};
  const end=Number(r.endKm)||RoutesLib.series(r)?.end||0,k=Math.max(0,Math.min(end,km)),p=map.project(ll,z);
  let dx=0,dy=0,w=0;
  // Weighted forward chord over 150 m, with a shorter local component for bends.
  for(const [d,weight] of [[.05,1],[.10,2],[.15,3]]){const next=Math.min(end,k+d);if(next-k<.002)continue;const q=RoutesLib.pointAt(r,next);if(!q)continue;const a=map.project(q,z);dx+=(a.x-p.x)*weight;dy+=(a.y-p.y)*weight;w+=weight;}
  // At the finish retain the incoming direction rather than flipping the camera.
  if(!w||Math.hypot(dx,dy)<.1){const prev=RoutesLib.pointAt(r,Math.max(0,k-.08));if(prev){const a=map.project(prev,z);dx=p.x-a.x;dy=p.y-a.y;}}
  const n=Math.hypot(dx,dy);return n>.1&&Number.isFinite(n)?{x:dx/n,y:dy/n}:{x:0,y:0};
 }
 function followAnchorGeometry(size,top,d,blocks){
  const W=size.x,H=size.y,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  if(W<80||H<80)return {x:W/2,y:H/2};
  const left=34,right=W-34,T=clamp(top+24,24,H-70),bottom=H-54,cx=W/2,cy=(T+bottom)/2;
  // Anchor the runner opposite the route heading. For a northbound route the
  // marker sits at the height of the bottom buttons, centered horizontally.
  let x=cx-d.x*(cx-left)*.82,y=cy-d.y*(bottom-T)/2;
  x=clamp(x,left,right);y=clamp(y,T,bottom);
  const inside=(x,y,b)=>x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom;
  if(blocks.some(b=>inside(x,y,b))){
   // Choose the closest clear alternative, keeping the marker in the map.
   const xs=[x,cx,left,right],ys=[y,cy,T,bottom];for(const b of blocks){xs.push(b.left-2,b.right+2);ys.push(b.top-2,b.bottom+2);}
   let best=null,score=Infinity;for(const ax of xs)for(const ay of ys){if(ax<left||ax>right||ay<T||ay>bottom||blocks.some(b=>inside(ax,ay,b)))continue;const cost=(ax-x)**2+(ay-y)**2;if(cost<score){score=cost;best={x:ax,y:ay};}}
   if(best)return best;
  }
  return {x,y};
 }
 function adaptiveAnchor(el,P,ll,z){
  const map=P.map,size=map.getSize(),full=el.classList.contains('v89-immersive'),box=map.getContainer().getBoundingClientRect();
  let top=full?hudFit(el).paddingTopLeft[1]:0;
  const rect=n=>{if(!n||n.hidden||!n.getClientRects().length)return null;const b=n.getBoundingClientRect();if(!b.width||!b.height)return null;return {left:b.left-box.left,right:b.right-box.left,top:b.top-box.top,bottom:b.bottom-box.top};};
  if(full)for(const sel of ['.hud-band','.hud-warning']){const b=rect(el.querySelector(sel));if(b)top=Math.max(top,b.bottom);}
  const controls=full?'.hud-close,.v108y-hud-camera,.hud-actions button':'.rm-fs,.rm-open';
  const blocks=Array.from(el.querySelectorAll(controls),rect).filter(Boolean).map(b=>({left:b.left-20,right:b.right+20,top:b.top-20,bottom:b.bottom+20}));
  const d=followDirection(map,P.followRoute,P.followKm??0,ll,z);
  return followAnchorGeometry(size,top,d,blocks);
 }
 // Rotate only the map layers. Leaflet still owns pan/zoom and screen controls.
 function resetHeading(P){
  if(!P?.rotor||P.angle==null)return;
  P.map.options.renderer.options.padding=1;
  P.rotor.style.transform='';P.rotor.style.transition='';P.angle=null;P.navSize=null;
 }
 function tallWorkout(el,P){
  if(el.id!=='trmap'||!el.__v108yCamera||el.__v108yCamera.preview||el.classList.contains('v89-immersive'))return false;
  const size=P.map.getSize();return size.y>=480&&size.y>=size.x*.44&&matchMedia('(hover:hover) and (pointer:fine), (orientation:portrait) and (min-width:744px) and (max-width:1100px) and (not ((hover:hover) and (pointer:fine)))').matches;
 }
 function navAnchor(el,P,ll,z){
  const map=P.map,size=map.getSize(),full=el.classList.contains('v89-immersive');
  const preview=el.__v108yCamera?.preview;
  const tall=tallWorkout(el,P),vertical=full||tall;
  const x=Math.round(size.x*(vertical||preview ? .5 : .28)),y=Math.round(size.y*(preview ? .5 : full ? .75 : tall ? .8 : .5));
  const d=followDirection(map,P.followRoute,P.followKm??0,ll,z);
  if(!P.rotor){
   const pane=map.getPane('mapPane'),rotor=document.createElement('div');
   rotor.style.cssText='position:absolute;inset:0;pointer-events:none';pane.style.pointerEvents='auto';
   pane.before(rotor);rotor.append(pane);P.rotor=rotor;
   // Leaflet 1.9.4 requests a north-up rectangle. Expand it to cover the rotated corners.
   const layer=P.tiles,base=layer._getTiledPixelBounds;
   layer._getTiledPixelBounds=function(center){const bounds=base.call(this,center);if(!P.navSize)return bounds;
    const c=bounds.getCenter(),r=P.navSize*map.getZoomScale(this._tileZoom,map.getZoom());
    return P.L.bounds(c.subtract([r,r]),c.add([r,r]));};
  }
  const radius=Math.ceil(Math.hypot(size.x-x,size.y-y)+Math.max(size.x/2-x,y-size.y/2));
  if(P.navSize!==radius){P.navSize=radius;const renderer=map.options.renderer;
   renderer.options.padding=Math.max(1,radius/Math.max(1,Math.min(size.x,size.y))-.45);
   if(renderer._map)renderer._update();if(P.tiles._map)P.tiles._update();}
  const target=d.x||d.y?(vertical?-90:0)-Math.atan2(d.y,d.x)*180/Math.PI:P.angle??0;
  const first=P.angle==null||P.navVertical!==vertical;P.navVertical=vertical;
  P.angle=first?target:P.angle+((target-P.angle)%360+540)%360-180;
  P.rotor.style.transformOrigin=`${x}px ${y}px`;P.rotor.style.transition=first||P.motion?'none':'transform .45s linear';
  P.rotor.style.transform=`rotate(${P.angle}deg)`;return {x,y};
 }
 function navigationZoom(el,P){
  const full=el.classList.contains('v89-immersive');
  if(full)return el.__v108yCamera?.preview?19:16+Math.log2(3);
  if(tallWorkout(el,P))return P.tallZoom??(16+Math.log2(1.5));
  return P.compactZoom??16;
 }
 function followCenter(el,P,ll,z){const map=P.map,size=map.getSize(),a=cameraMode(el)===true?navAnchor(el,P,ll,z):adaptiveAnchor(el,P,ll,z),p=map.project(ll,z);return map.unproject([p.x+size.x/2-a.x,p.y+size.y/2-a.y],z);}
 // Use the gap between the bottom controls when the route fits through it.
 function workoutOverview(el,P){
  const map=P.map,box=map.getContainer().getBoundingClientRect(),size=map.getSize();
  const band=el.querySelector('.hud-band')?.getBoundingClientRect();
  const top=el.classList.contains('v91-warning')||!band?.height?hudFit(el).paddingTopLeft[1]:Math.ceil(band.bottom-box.top)+16;
  const options={paddingTopLeft:[18,top],paddingBottomRight:[18,18],maxZoom:19,animate:false};
  const blocks=[...el.querySelectorAll('.hud-close,.v108y-hud-camera,.hud-actions button')].map(b=>b.getBoundingClientRect()).filter(b=>b.width&&b.height);
  if(!blocks.length||size.y<=top+36)return options;
  const z=Math.min(19,map.getBoundsZoom(P.fit,false,P.L.point(36,top+18)));
  const mid=map.project(P.fit.getNorthWest(),z).add(map.project(P.fit.getSouthEast(),z)).divideBy(2);
  const offset=P.L.point(size.x/2,(size.y+top-18)/2).subtract(mid);
  let prev;
  for(const ll of P.followRoute?.geom||[]){
   const q=map.project([ll[0],ll[1]],z).add(offset);prev??=q;
   if(blocks.some(b=>Math.max(prev.y,q.y)>=b.top-box.top-16&&Math.max(prev.x,q.x)>=b.left-box.left-16&&Math.min(prev.x,q.x)<=b.right-box.left+16)){
    options.paddingBottomRight[1]=Math.ceil(box.bottom-Math.min(...blocks.map(b=>b.top)))+16;break;
   }
   prev=q;
  }
  return options;
 }
 // The active compact map has controls at its edges, not a full bottom toolbar.
 function compactOverview(el,P){
  if(portraitRouteMap(el)){const status=el.querySelector('#trnext:not([hidden])');return {paddingTopLeft:[24,status?.offsetHeight?status.offsetHeight+30:24],paddingBottomRight:[24,112],maxZoom:19,animate:false};}
  const box=P.map.getContainer().getBoundingClientRect();
  let left=18,right=18;
  for(const button of el.querySelectorAll('.rm-bar button')){
   const b=button.getBoundingClientRect();
   if(!b.width||!b.height||b.bottom<=box.top||b.top>=box.bottom)continue;
   if(b.right<=box.left+box.width/2)left=Math.max(left,Math.ceil(b.right-box.left)+16);
   else if(b.left>=box.left+box.width/2)right=Math.max(right,Math.ceil(box.right-b.left)+16);
  }
  if(box.width-left-right<100)return {...hudFit(el),animate:false};
  return {paddingTopLeft:[left,18],paddingBottomRight:[right,18],maxZoom:19,animate:false};
 }
 function fitCamera(el,P){if(!P?.map||!P.fit)return;const mode=cameraMode(el),immersive=mode!==null&&!el.__v108yCamera.preview&&el.classList.contains('v89-immersive');const compact=mode===false&&!immersive&&!el.__v108yCamera.preview&&el.id==='trmap';if(el.id==='trmap')P.map.options.zoomSnap=immersive||compact||tallWorkout(el,P)?0:0.25;if(mode!==true)resetHeading(P);if(mode===true||(mode===null&&P.follow===true&&adaptiveFollow(el))){const ll=P.lastLive??P.firstPoint;if(ll){const z=mode===true?navigationZoom(el,P):Math.max(P.map.getZoom(),16);P.map.setView((mode===true||adaptiveFollow(el))?followCenter(el,P,ll,z):ll,z,{animate:false});return;}return;}P.map.fitBounds(P.fit,immersive?workoutOverview(el,P):compact?compactOverview(el,P):mode===null?hudFit(el):{...hudFit(el),animate:false});}
 function refit(el){const P=panels.get(el);if(!P?.map||!P.fit)return;if(el.__v108yCamera)P.map.invalidateSize({animate:false,pan:false});else P.map.invalidateSize();fitCamera(el,P);}
 function syncCamera(el){const P=panels.get(el),mode=cameraMode(el);if(mode===null)return;if(P){P.follow=mode;P.map?.stop();if(P.map)refit(el);}updateCameraButton(el);}
 

 // ---- Library map panel ----
 const panels=new WeakMap();
 async function panel(el,{routes,selected,onPick,onAdd,addLabel=rt('routes.map.add'),onOpen=null,openLabel='',onHover=null,stats='',onFullscreen=null}){
  let P=panels.get(el);
  if(!P){P={key:'',layers:[],onFullscreen};panels.set(el,P);el.innerHTML='<div class="rm-map"></div><div class="rm-bar"><button class="rm-add"></button><button class="rm-open" hidden></button><button class="rm-color" hidden></button><button class="rm-climbs" hidden></button><button class="rm-zwmap" hidden></button><button class="rm-fs" data-route-i18n><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button><span class="rm-note"></span></div><div class="rm-sov"></div><div class="rm-glegend" hidden></div>';
   el.querySelector('.rm-add').onclick=()=>P.onAdd?.();el.querySelector('.rm-open').onclick=()=>P.onOpen?.();el.querySelector('.rm-fs').onclick=()=>{if(P.onFullscreen){P.onFullscreen();return;}const d=el.getRootNode().fullscreenElement??document.fullscreenElement;if(d)document.exitFullscreen?.();else el.requestFullscreen?.().catch(()=>{});};el.querySelector('.rm-zwmap').onclick=()=>{setZwMap(!zwMapOn);P.key='';P.redraw?.();};el.querySelector('.rm-climbs').onclick=()=>{setClimbs(!climbsOn);P.key='';P.redraw?.();};el.querySelector('.rm-color').onclick=()=>{setColor(!colorOn);P.key='';P.redraw?.();};
   try{const L=await leaflet(el.getRootNode());P.L=L;P.map=L.map(el.querySelector('.rm-map'),{zoomSnap:0.25,zoomDelta:0.5,zoomControl:true,attributionControl:true,renderer:L.svg({padding:1})});P.tiles=tiles(L).addTo(P.map);P.map.setView([54.73,55.96],11);new ResizeObserver(()=>{const box=P.map.getContainer(),w=box.clientWidth,h=box.clientHeight;if(!w||!h||(w===P.w&&h===P.h))return;P.w=w;P.h=h;if(el.__v108yCamera)P.map.invalidateSize({animate:false,pan:false});else P.map.invalidateSize();if(P.fit)fitCamera(el,P);}).observe(P.map.getContainer());}
   catch(e){el.querySelector('.rm-map').innerHTML='<div class="rm-off">'+esc(e.message)+'</div>';}}
  el.querySelector('.rm-fs').title=rt('routes.map.fullscreen');
  P.onFullscreen=onFullscreen;P.onAdd=onAdd;P.onPick=onPick;P.onOpen=onOpen;P.onHover=onHover;el.querySelector('.rm-sov').innerHTML=stats;{const ob=el.querySelector('.rm-open');ob.hidden=!onOpen;ob.textContent=el.__v108yCamera?UIStrings.fragments(RoutesLib.lang(),'concept.fragment.')(cameraLabel(el)):openLabel;}{const ab=el.querySelector('.rm-add');ab.hidden=!addLabel;if(addLabel)ab.textContent=addLabel;}
  const geo=Object.entries(routes).filter(([,r])=>r.geom?.length>1);
  el.querySelector('.rm-note').textContent=geo.length||!addLabel?'':rt('routes.map.builtins');
  if(P.map)requestAnimationFrame(()=>el.__v108yCamera?P.map.invalidateSize({animate:false,pan:false}):P.map.invalidateSize());
  const sr=selected&&routes[selected]?.geom?routes[selected]:null,colored=!!sr&&colorOn;if(el.id==='trmap'&&sr){if(P.followRoute?.geom!==sr.geom){P.lastLive=null;P.followKm=0;}P.followRoute=sr;}
  {const cb=el.querySelector('.rm-color');cb.hidden=!sr;cb.textContent=colorOn?rt('routes.map.colorGrade'):rt('routes.map.colorPlain');{const kb=el.querySelector('.rm-climbs');kb.hidden=!sr;kb.textContent=climbsOn?rt('routes.map.climbsOn'):rt('routes.map.climbsOff');}{const zb=el.querySelector('.rm-zwmap'),zw=zwWorldOf(sr);zb.hidden=!zw;zb.textContent=zwMapOn?rt('routes.map.zwiftOn'):rt('routes.map.zwiftOff');}const lg=el.querySelector('.rm-glegend');lg.hidden=!colored;if(colored)lg.innerHTML=legendHTML(sr);}
  P.redraw=()=>panel(el,{routes,selected,onPick,onAdd,addLabel,onOpen,openLabel,onHover,stats,onFullscreen});
  const zwo=zwMapOn?zwWorldOf(sr):null,key=RoutesLib.lang()+'#'+geo.map(([n])=>n).join('|')+'#'+selected+'#'+colored+'#'+(zwo?.k??'')+(colored?JSON.stringify(RoutesLib.cal())+JSON.stringify(sr.points):'');if(!P.map||key===P.key)return;P.key=key;
  for(const l of P.layers)l.remove();P.layers=[];P.cur=null;const L=P.L,acc=css(el,'--accent'),all=[];
  if(zwo)P.layers.push(L.imageOverlay(zwo.img,zwo.b,{interactive:false,opacity:1,className:'rm-zwimg'}).addTo(P.map));
  for(const [name,r]of geo){const on=name===selected,ll=r.geom.map(p=>[p[0],p[1]]);all.push(...ll);
   if(on&&colored){P.layers.push(...gradeLayers(L,P.map,r,{onHover:k=>P.onHover?.(k),onPick:()=>P.onPick?.(name)}));continue;}
   const line=L.polyline(ll,{color:on?acc:'var(--gray-59)',weight:on?6:3,opacity:on?1:.7}).addTo(P.map);line.bindTooltip(esc(name)+' · '+rt('routes.unit.km',r.endKm.toFixed(1)),{sticky:true});line.on('click',()=>P.onPick?.(name));P.layers.push(line);
   if(on){P.layers.push(...decorations(L,P.map,r));line.bringToFront();line.on('mousemove',e=>P.onHover?.(RoutesLib.kmNear(r,e.latlng.lat,e.latlng.lng)));line.on('mouseout',()=>P.onHover?.(null));}}
  const focus=selected&&routes[selected]?.geom?routes[selected].geom.map(p=>[p[0],p[1]]):all;
  P.fit=focus.length?L.latLngBounds(focus):null;P.firstPoint=sr?.geom?.[0]?sr.geom[0].slice(0,2):null;if(P.fit&&el.offsetWidth){refit(el);const f=P.fit;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(P.fit===f&&el.offsetWidth&&!el.__v108yCamera)refit(el);}));}
 }
 // Moving dot on the route (chart hover / live position); null hides it.
 function cursor(el,ll,live=false){const P=panels.get(el);if(!P?.map)return;const k=live?'cur':'hov';if(!ll){P[k]?.remove();P[k]=null;return;}
  const prominent=live&&(el.classList.contains('v89-immersive')||(el.id==='trmap'&&el.closest('.wrap.v108w-route-active[data-view="train"]')&&matchMedia('(orientation:landscape) and (min-width:744px) and (min-height:560px) and (any-pointer:coarse), (min-width:744px) and (min-height:560px) and (hover:hover) and (pointer:fine), (orientation:portrait) and (min-width:744px) and (max-width:1100px) and (not ((hover:hover) and (pointer:fine)))').matches));
  const style={radius:prominent?12.5:live?9:6,color:prominent?'#ffffff':'var(--ink)',weight:prominent?3:2,fillColor:prominent?'#ff3b30':live?'var(--blue-65)':'var(--z3)',fillOpacity:1,interactive:false,className:live?'rm-live-position':''};
  if(!P[k]||!P.layers.includes(P[k])||!P.map.hasLayer(P[k])){P[k]=P.L.circleMarker(ll,style).addTo(P.map);P[k]._v108Prominent=prominent;P.layers.push(P[k]);}else{P[k].setLatLng(ll);if(P[k]._v108Prominent!==prominent){P[k].setStyle(style);P[k].setRadius(style.radius);P[k]._v108Prominent=prominent;}}P[k].bringToFront();}
 // Leaflet rounds pan offsets and SVG points to pixels. Move the existing
 // layers by the fractional remainder between map updates, not the whole
 // polyline/tile set every frame. Keep the runner pinned in follow mode.
 function paintMotion(el,P,now){
  const map=P.map,r=P.followRoute,s=P.motion,path=P.cur?.getElement();
  if(!s||!map||!r||!path||map._animatingZoom)return;
  const km=Math.min(r.endKm,RouteMotion.at(s,now)/1000);
  const ll=RoutesLib.pointAt(r,km);if(!ll)return;
  const z=map.getZoom(),point=map.project(ll,z).subtract(map.getPixelOrigin());
  const dot=map.latLngToLayerPoint(P.cur.getLatLng());
  path.setAttribute('transform',`translate(${point.x-dot.x} ${point.y-dot.y})`);
  if(P.follow&&cameraMode(el)===true){
   P.followKm=km;P.lastLive=ll;
   const a=navAnchor(el,P,ll,z),pos=map.layerPointToContainerPoint(point);
   P.rotor.style.transform=`rotate(${P.angle}deg) translate3d(${a.x-pos.x}px,${a.y-pos.y}px,0)`;
  }
 }
 function motion(el,s){
  const P=panels.get(el);if(!P)return;
  if(!s){
   if(!P.motion)return;
   P.motion=null;cancelAnimationFrame(P.raf);P.raf=0;
   P.cur?.getElement()?.removeAttribute('transform');
   if(P.angle!=null)P.rotor.style.transform=`rotate(${P.angle}deg)`;
   return;
  }
  P.motion=s;
  if(!P.raf&&P.map&&P.followRoute&&P.cur){
   const frame=()=>{
    P.raf=0;
    if(!P.motion||el.hidden||!el.isConnected||!P.cur)return;
    const now=RouteMotion.clock();
    if(!el.classList.contains('scenic-active'))paintMotion(el,P,now);
    if(P.motion.moving&&now<P.motion.until&& !el.classList.contains('scenic-active'))P.raf=requestAnimationFrame(frame);
   };
   P.raf=requestAnimationFrame(frame);
  }
 }
 // Live run: bright "passed" line, position dot, map follows the runner unless the user dragged it.
 function live(el,r,km,state=null){const P=panels.get(el);if(!P?.map||!r?.geom)return;const RL=RoutesLib;
  motion(el,state);
  if(state)km=Math.min(r.endKm,RouteMotion.at(state)/1000);
  if(!P.followInit){P.followInit=true;P.follow=cameraMode(el)??true;const manual=()=>{resetHeading(P);if(el.__v108yCamera){const c=el.__v108yCamera;c[el.classList.contains('v89-immersive')?'full':'compact']=false;P.follow=false;updateCameraButton(el);}else{P.follow=false;P.redraw?.();}};P.map.on('zoomend',()=>{if(cameraMode(el)===true&&!el.classList.contains('v89-immersive'))P[tallWorkout(el,P)?'tallZoom':'compactZoom']=Math.max(16,P.map.getZoom());});P.map.on('dragstart',manual);P.map.getContainer().addEventListener('touchstart',e=>{if(el.classList.contains('v89-immersive')&&e.touches.length>1)manual();},{passive:true});}const mode=cameraMode(el);if(mode!==null)P.follow=mode;
  const pts=km>0.005?RL.slice(r,0,km):[];if(!P.passed||!P.layers.includes(P.passed)){P.passed=P.L.polyline(pts,{color:'var(--blue-65)',weight:7,opacity:.95,interactive:false}).addTo(P.map);P.layers.push(P.passed);}else P.passed.setLatLngs(pts);
  const ll=RL.pointAt(r,km);P.lastLive=ll;P.followRoute=r;P.followKm=km;cursor(el,ll,true);if(mode!==true)resetHeading(P);if(P.follow&&ll){if(mode===true){const z=navigationZoom(el,P),center=followCenter(el,P,ll,z);if(P.map.getZoom()!==z||P.map.project(center,z).distanceTo(P.map.project(P.map.getCenter(),z))>=(state?24:1))P.map.setView(center,z,{animate:false});}else if(adaptiveFollow(el)){const z=Math.max(P.map.getZoom(),16);if(P.map.getZoom()<16){P.map.setView(followCenter(el,P,ll,z),z,{animate:false});}else{const p=P.map.latLngToContainerPoint(ll),a=adaptiveAnchor(el,P,ll,z);if(Math.hypot(p.x-a.x,p.y-a.y)>14&&!P.map._panAnim?._inProgress)P.map.panBy([p.x-a.x,p.y-a.y],{animate:true,duration:.45});}}else if(el.classList.contains('v89-immersive')){const opt=hudFit(el),size=P.map.getSize(),p=P.map.latLngToContainerPoint(ll),left=opt.paddingTopLeft[0]+12,top=opt.paddingTopLeft[1]+12,right=size.x-opt.paddingBottomRight[0]-12,bottom=size.y-opt.paddingBottomRight[1]-12;if(right>left&&bottom>top&&(p.x<left||p.x>right||p.y<top||p.y>bottom))P.map.panBy([p.x-(left+right)/2,p.y-(top+bottom)/2],{animate:true,duration:.6});}else{const z=Math.max(P.map.getZoom(),16);if(!P.map.getBounds().pad(-0.25).contains(ll)||P.map.getZoom()<16)P.map.setView(ll,z,{animate:true,duration:.8});}}
  if(state){paintMotion(el,P,RouteMotion.clock());motion(el,state);}
 }
 function follow(el,v){const P=panels.get(el),mode=cameraMode(el);if(mode!==null){if(v===undefined)return mode;el.__v108yCamera[el.classList.contains('v89-immersive')?'full':'compact']=!!v;syncCamera(el);return !!v;}if(!P?.map)return true;if(v===undefined)return P.follow!==false;P.follow=v;if(!v)resetHeading(P);if(!v&&P.fit)P.map.fitBounds(P.fit,hudFit(el));P.redraw?.();return v;}
 // Finished run: track coloured by heart-rate zone (segments {a,b,color} in km).
 function track(el,r,segs,key){const P=panels.get(el);if(!P?.map||!r?.geom||P.trackKey===key&&P.track?.every(l=>P.layers.includes(l)))return;P.trackKey=key;for(const l of P.track??[])l.remove();
  P.track=segs.filter(s=>s.b-s.a>0.01).map(s=>P.L.polyline(RoutesLib.slice(r,s.a,s.b),{color:s.color,weight:7,opacity:1,interactive:false}).addTo(P.map));P.layers.push(...P.track);}
 // ---- Route chart: elevation (m), grade (%), treadmill level (0–15); layers toggle ----
 const LK='tm.routes.layers.v2';let LAY;try{LAY={ele:true,grade:false,lvl:false,...JSON.parse(localStorage.getItem(LK)||'{}')};}catch{LAY={ele:true,grade:false,lvl:false};}
 const layers=()=>LAY,setLayer=(k,v)=>{LAY={...LAY,[k]:v};try{localStorage.setItem(LK,JSON.stringify(LAY));}catch{}};
 const COL={ele:'var(--blue-65a)',grade:'var(--violet-76)'};
 // 18.10: routes without a track (Zwift virtual, saved Zwift profiles, old built-ins) get a synthetic elevation —
// the grade of each level step integrated every 25 m — so every route shows the same elevation chart coloured by the belt level.
function synthSeries(route){const RL=RoutesLib,p=route.points;
 {/* Zwift catalog route before its map file loads: the index already has the real elevation every 50 m — use it, so the card does not change after a click */const zg=route.cat&&RL.zwLevelsGeom?.(route.cat);if(zg&&zg.length>1){const s2=RL.series({geom:zg,detail:route.detail??50});if(s2)return s2;}}if(!Array.isArray(p)||p.length<2)return null;const end=route.endKm||p.at(-1)[0];if(!(end>0))return null;
 const km=[],ele=[],grade=[];let e=0,j=0;for(let k=0;k<=end+1e-9;k+=0.025){while(j+1<p.length&&p[j+1][0]<=k)j++;const g=RL.levelPct(p[j][1]);if(km.length)e+=g/100*25;km.push(+k.toFixed(3));ele.push(e);grade.push(g);}
 return {km,ele,grade,end};}
 // V108-M: independent, exclusive view modes for landscape route preview only.
 const PREVIEW_MODE_KEY='tm.routes.previewMode.v1';
 let previewMode=(()=>{try{return localStorage.getItem(PREVIEW_MODE_KEY)==='incline'?'incline':'profile';}catch{return 'profile';}})();
 function setPreviewMode(mode){if(mode!=='profile'&&mode!=='incline')return;previewMode=mode;try{localStorage.setItem(PREVIEW_MODE_KEY,mode);}catch{}}
 const v108rModeWords=()=>({ru:['Рельеф','Наклон'],en:['Profile','Incline'],es:['Perfil','Pendiente'],ja:['標高','傾斜'],'pt-BR':['Perfil','Inclinação'],vi:['Địa hình','Độ dốc'],'zh-CN':['海拔','坡度']}[RoutesLib.lang()]||['Profile','Incline']);
 const previewWords=()=>({ru:['Профиль маршрута','Наклон дорожки','Условный профиль','Дорожка'],en:['Route profile','Treadmill incline','Simulated profile','Treadmill'],es:['Perfil de ruta','Inclinación de la cinta','Perfil simulado','Cinta'],ja:['ルート断面','トレッドミル傾斜','仮想標高','トレッドミル'],'pt-BR':['Perfil da rota','Inclinação da esteira','Perfil simulado','Esteira'],vi:['Biểu đồ tuyến đường','Độ dốc máy chạy','Biểu đồ mô phỏng','Máy chạy'],'zh-CN':['路线海拔','跑步机坡度','模拟海拔','跑步机']}[RoutesLib.lang()]||['Route profile','Treadmill incline','Simulated profile','Treadmill']);
 function previewSegments(route){const p=route.points||[],end=route.endKm||0,out=[];for(let i=0;i<p.length;i++){const a=Math.max(0,p[i][0]),b=Math.min(end,i+1<p.length?p[i+1][0]:end);if(b>a)out.push({a,b,level:p[i][1],pct:RoutesLib.levelPct(p[i][1]),color:GC[bin(p[i][1],RoutesLib.cal().max)]});}return out;}
 // V108-T: scale by the planned incline of this route, not the hardware maximum.
 function previewInclineAxis(vals){const min=Math.min(0,...vals),max=Math.max(4,...vals);const hi=2*Math.ceil(max/2-1e-10),step=hi/4,lo=Math.floor(min/step)*step;return {lo,hi,step};}
 function previewChart(x,W,H,route,ser,hoverKm,liveKm=null){const RL=RoutesLib,L=68,R=30,T=16,B=26,pw=W-L-R,ph=H-T-B,end=route.endKm||ser?.end||1,X=k=>L+k/end*pw,segments=previewSegments(route),words=previewWords(),isProfile=previewMode==='profile'&&!!ser?.ele?.length;
  if(pw<=0||ph<=0||!segments.length)return {L,pw,end,has:!!ser};
  const real=!!route.geom&&!route.noele,vals=isProfile?ser.ele:segments.map(s=>s.pct),mn=Math.min(...vals),mx=Math.max(...vals),c=RL.cal(),pad=isProfile?Math.max(1,(mx-mn)*.12):0;
  const rawLo=mn-pad,rawHi=mx+pad,span=rawHi-rawLo,base=10**Math.floor(Math.log10(Math.max(span/4,.01))),profileStep=[1,2,2.5,5,10].map(v=>v*base).find(v=>v>=span/4)||base*10,axis=isProfile?{lo:Math.floor(rawLo/profileStep)*profileStep,hi:Math.max((Math.floor(rawLo/profileStep)+1)*profileStep,Math.ceil(rawHi/profileStep)*profileStep),step:profileStep}:previewInclineAxis(vals),{lo,hi,step}=axis,Y=v=>T+ph-(v-lo)/(hi-lo)*ph;
  const fmt=v=>new Intl.NumberFormat(RL.lang(),{maximumFractionDigits:2}).format(Math.abs(v)<1e-8?0:v),ink='var(--text)',grid='color-mix(in srgb,var(--ink) 12%,transparent)';
  x.save();x.font='12px system-ui';x.lineWidth=1;x.textAlign='right';x.fillStyle=ink;
  for(let n=0;n<=Math.round((hi-lo)/step);n++){const v=lo+n*step,yy=Y(v);x.strokeStyle=grid;x.beginPath();x.moveTo(L,yy);x.lineTo(L+pw,yy);x.stroke();x.fillText(isProfile?rt('routes.unit.m',fmt(v)):fmt(v)+'%',L-10,yy+4);}
  const tick=end>8?2:end>3?1:.5;x.textAlign='center';for(let k=0;k<=end+1e-9;k+=tick){x.beginPath();x.moveTo(X(k),T);x.lineTo(X(k),T+ph);x.stroke();x.textAlign=k===0?'left':'center';x.fillText(rt('routes.unit.km',fmt(k)),X(k),H-8);}
  x.save();x.beginPath();x.rect(L,T,pw,ph);x.clip();
  if(isProfile){const km=ser.km,ele=ser.ele;const trace=()=>{x.moveTo(X(km[0]),Y(ele[0]));for(let i=1;i<km.length;i++)x.lineTo(X(km[i]),Y(ele[i]));if(km.at(-1)<end)x.lineTo(X(end),Y(ele.at(-1)));};
   x.save();x.beginPath();trace();x.lineTo(X(end),T+ph);x.lineTo(X(km[0]),T+ph);x.closePath();x.clip();for(const s of segments){x.fillStyle=s.color;x.globalAlpha=s.color===GC[0]?.40:.78;x.fillRect(X(s.a),T,X(s.b)-X(s.a)+.2,ph);}x.restore();x.beginPath();trace();x.strokeStyle=COL.ele;x.lineWidth=2.2;x.stroke();
  }else{const zero=Y(0);let last=null;for(const s of segments){const yy=Y(s.pct);x.fillStyle=s.color;x.globalAlpha=.55;x.fillRect(X(s.a),Math.min(yy,zero),X(s.b)-X(s.a)+.2,Math.abs(zero-yy));x.globalAlpha=1;x.strokeStyle=s.color;x.lineWidth=2.5;x.beginPath();if(last!==null){x.moveTo(X(s.a),Y(last));x.lineTo(X(s.a),yy);}else x.moveTo(X(s.a),yy);x.lineTo(X(s.b),yy);x.stroke();last=s.pct;}}
  x.restore();
  if(isProfile&&!real){x.textAlign='right';x.fillStyle=ink;x.font='11px system-ui';x.fillText(words[2],L+pw,T+12);}
  if(Number.isFinite(liveKm)){const px=X(Math.max(0,Math.min(end,liveKm)));x.save();x.strokeStyle='#ff3b30';x.lineWidth=2;x.beginPath();x.moveTo(px,T);x.lineTo(px,T+ph);x.stroke();x.restore();}
  if(hoverKm!=null&&hoverKm>=0&&hoverKm<=end){const hx=X(hoverKm),seg=segments.find(s=>hoverKm>=s.a&&hoverKm<s.b)||segments.at(-1),parts=[rt('routes.unit.km',fmt(hoverKm))];let value=seg.pct;
   if(ser?.km?.length){let i=0;while(i+1<ser.km.length&&ser.km[i+1]<=hoverKm)i++;let j=Math.min(i+1,ser.km.length-1),t=j>i?(hoverKm-ser.km[i])/(ser.km[j]-ser.km[i]):0,e=ser.ele[i]+(ser.ele[j]-ser.ele[i])*Math.max(0,Math.min(1,t));parts.push(rt('routes.unit.m',fmt(Math.round(e))));if(real&&Number.isFinite(ser.grade[i]))parts.push(rt('routes.chart.hoverGrade',fmt(ser.grade[i])));if(isProfile)value=e;}
   parts.push(words[3]+' '+fmt(seg.pct)+'%');x.strokeStyle=ink;x.lineWidth=1;x.beginPath();x.moveTo(hx,T);x.lineTo(hx,T+ph);x.stroke();x.fillStyle=seg.color;x.beginPath();x.arc(hx,Y(value),4,0,Math.PI*2);x.fill();x.strokeStyle='var(--ink)';x.stroke();const text=parts.join(' · ');x.font='600 12px system-ui';const tw=Math.min(pw,x.measureText(text).width+16),bx=Math.min(Math.max(L,hx-tw/2),L+pw-tw);x.fillStyle='var(--bg)';x.fillRect(bx,T+2,tw,23);x.fillStyle='var(--ink)';x.textAlign='left';x.fillText(text,bx+8,T+17,tw-16);}
  x.restore();return {L,pw,end,has:!!ser};}
function chart(x,W,H,{route,inc='var(--z3)',muted='var(--gray-59)',hoverKm=null,previewOverlay=false,liveKm=null}){const RL=RoutesLib,ser=route.geom?RL.series(route):synthSeries(route),L=52,R=46,T=10,B=26,pw=W-L-R,ph=H-T-B,end=route.endKm||ser?.end||1,X=k=>L+k/end*pw;
  if(previewOverlay)return previewChart(x,W,H,route,ser,hoverKm,liveKm);
  const on={ele:!!ser&&LAY.ele,grade:!!ser&&LAY.grade,lvl:LAY.lvl||!ser},lv=route.points,lmax=Math.max(...lv.map(p=>p[1]));
  const LV=v=>on.grade?RL.levelPct(v):v;let lo=0,hi=Math.max(10,LV(lmax));if(on.grade){lo=Math.max(-15,Math.min(0,Math.floor(Math.min(...ser.grade))));hi=Math.min(30,Math.max(hi,Math.ceil(Math.max(...ser.grade))));}
  const Y=v=>T+ph-(v-lo)/(hi-lo)*ph*0.92;x.font=previewOverlay?'12px system-ui':'11px system-ui';x.lineWidth=1;
  let st=Math.max(1,Math.round((hi-lo)/6));if(!on.grade){const m=RL.cal().max;hi=m;st=[1,2,3,5].find(q=>m%q===0&&m/q<=8)??Math.ceil(m/6);}x.textAlign='left';for(let v=Math.ceil(lo/st)*st;v<=hi;v+=st){x.strokeStyle=v===0?'color-mix(in srgb,var(--ink) 19%,transparent)':'color-mix(in srgb,var(--ink) 7%,transparent)';x.beginPath();x.moveTo(L,Y(v));x.lineTo(L+pw,Y(v));x.stroke();x.fillStyle=muted;x.fillText(v,L+pw+6,Y(v)+4);}
  const tk=end>8?2:end>3?1:0.5;x.textAlign='center';x.strokeStyle='color-mix(in srgb,var(--ink) 7%,transparent)';for(let k=0;k<=end+1e-9;k+=tk){x.beginPath();x.moveTo(X(k),T);x.lineTo(X(k),T+ph);x.stroke();x.fillStyle=muted;x.fillText(rt('routes.unit.km',k.toFixed(k%1?1:0)),X(k),H-8);}
  let E=null;if(on.ele){const e0=Math.min(...ser.ele),e1=Math.max(...ser.ele),pad=Math.max(5,(e1-e0)*0.15),a=e0-pad,b=e1+pad;E=v=>T+ph-(v-a)/(b-a)*ph;
   {// fill under the elevation coloured by the level the belt will get there (grey 0 · green · yellow · orange · red max), like the map line
    const cm=RL.cal().max,lk=lv.map(p=>p[0]),lvv=lv.map(p=>p[1]);let i0=0;
    const col=i=>GC[bin(RL.at(lk,lvv,ser.km[i]),cm)];
    for(let i=1;i<=ser.km.length;i++){if(i<ser.km.length&&col(i)===col(i0))continue;const j=Math.min(i,ser.km.length-1);x.beginPath();x.moveTo(X(ser.km[i0]),T+ph);for(let q=i0;q<=j;q++)x.lineTo(X(ser.km[q]),E(ser.ele[q]));x.lineTo(X(ser.km[j]),T+ph);x.closePath();x.fillStyle=col(i0)+(previewOverlay?(col(i0)===GC[0]?'55':'cc'):(col(i0)===GC[0]?'33':'99'));x.fill();i0=i;}}x.beginPath();ser.km.forEach((k,i)=>i?x.lineTo(X(k),E(ser.ele[i])):x.moveTo(X(k),E(ser.ele[i])));x.strokeStyle=COL.ele;x.lineWidth=previewOverlay?2.5:1.5;x.stroke();
   x.textAlign='left';x.fillStyle=COL.ele;const es=Math.max(1,Math.round((b-a)/5/5)*5)||1;for(let v=Math.ceil(a/es)*es;v<=b;v+=es){if(E(v)<T+8||E(v)>T+ph-4)continue;x.fillText(Math.round(v),4,E(v)+4);}}
  if(on.lvl){x.beginPath();x.moveTo(X(0),Y(Math.max(lo,0)));let l=lv[0][1];x.lineTo(X(0),Y(LV(l)));for(const [k,v]of lv){x.lineTo(X(k),Y(LV(l)));x.lineTo(X(k),Y(LV(v)));l=v;}x.lineTo(X(end),Y(LV(l)));x.lineTo(X(end),Y(Math.max(lo,0)));x.closePath();
   if(!on.ele){const g=x.createLinearGradient(0,T,0,T+ph);g.addColorStop(0,inc+'aa');g.addColorStop(1,inc+'10');x.fillStyle=g;x.fill();}x.strokeStyle=on.ele?'color-mix(in srgb,var(--ink) 82%,transparent)':inc;x.lineWidth=previewOverlay?2.5:(on.ele?1.4:1.8);x.stroke();}
  if(on.grade){x.beginPath();ser.km.forEach((k,i)=>{const yy=Y(Math.max(lo,Math.min(hi,ser.grade[i])));i?x.lineTo(X(k),yy):x.moveTo(X(k),yy);});x.strokeStyle=COL.grade;x.lineWidth=previewOverlay?2.5:1.4;x.stroke();}
  x.save();x.translate(W-6,T+ph/2);x.rotate(Math.PI/2);x.textAlign='center';x.fillStyle=muted;x.fillText(on.grade?rt('routes.chart.axisGrade'):rt('routes.chart.axisLevel'),0,0);x.restore();
  if(hoverKm!=null&&hoverKm>=0&&hoverKm<=end){const hx=X(hoverKm);x.strokeStyle='color-mix(in srgb,var(--ink) 67%,transparent)';x.lineWidth=1;x.beginPath();x.moveTo(hx,T);x.lineTo(hx,T+ph);x.stroke();
   const lvl=RL.at(lv.map(p=>p[0]),lv.map(p=>p[1]),hoverKm),parts=[rt('routes.unit.km',hoverKm.toFixed(2))];
   if(ser){const i=Math.min(ser.km.length-1,Math.round(hoverKm/ser.step)),e=ser.ele[i],gd=ser.grade[i];parts.push(rt('routes.unit.m',Math.round(e)),rt('routes.chart.hoverGrade',gd.toFixed(1)));if(E){x.fillStyle=COL.ele;x.beginPath();x.arc(hx,E(e),4,0,7);x.fill();}}
   parts.push(rt('routes.chart.hoverLevel',lvl,RL.levelPct(lvl).toFixed(1)));const t=parts.join(' · ');x.font='600 12px system-ui';const tw=x.measureText(t).width+16,bx=Math.min(Math.max(L,hx-tw/2),L+pw-tw);x.fillStyle='color-mix(in srgb,var(--bg) 90%,transparent)';x.fillRect(bx,T+2,tw,22);x.fillStyle='var(--ink)';x.textAlign='left';x.fillText(t,bx+8,T+17);}
  return {L,pw,end,has:!!ser};}
 // One line: calibration in use + how much of the route the belt cannot follow (by distance).
 function calText(route,k=1){const RL=RoutesLib,c=RL.cal(),ser=route?.geom?RL.series(route):null,def=c.g0===0&&c.gmax===15&&c.max===15;
  let t=def?rt('routes.calibration.default'):rt('routes.calibration.range',c.g0.toFixed(1),c.max,c.gmax.toFixed(1));
  if(ser&&ser.grade.length){let up=0,lo=0;const n=ser.grade.length;for(const g of ser.grade){const v=g*k;if(v>c.gmax)up++;else if(v<c.g0)lo++;}
   t+=rt('routes.calibration.clipped',Math.round(up/n*100));if(c.g0>0)t+=rt('routes.calibration.below',c.g0.toFixed(1),Math.round(lo/n*100));}
  return t;}
 // Legend chips (HTML) for the chart; onChange redraws.
 function legend(el,route,onChange,preview=false){if(preview){const ser=route.geom?RoutesLib.series(route):synthSeries(route),key='s#'+RoutesLib.lang()+'#'+previewMode+'#'+!!ser;let button=el.querySelector('.v108s-toggle');if(button&&el.dataset.rk===key)return;el.dataset.rk=key;const words=previewWords(),short=v108rModeWords(),mode=ser?previewMode:'incline',index=mode==='profile'?0:1,next=mode==='profile'?'incline':'profile';if(!button){el.innerHTML='<div class="rlays v108m-modes"><button type="button" class="rl on v108s-toggle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/></svg><span></span></button></div>';button=el.querySelector('.v108s-toggle');}button.dataset.mode=mode;button.querySelector('span').textContent=short[index];button.setAttribute('aria-label',words[index]+' → '+words[1-index]);button.title=words[1-index];button.disabled=!ser;button.onclick=()=>{setPreviewMode(next);onChange?.();};return;}const ser=!!(route.geom||synthSeries(route));if(!ser){el.innerHTML='';return;}const key=RoutesLib.lang()+'#'+JSON.stringify(LAY);if(el.querySelector('.rlays')&&el.dataset.rk===key)return;el.dataset.rk=key;const item=(k,t,c)=>`<button class="rl${LAY[k]?' on':''}" data-k="${k}"><i style="background:${c}"></i>${t}</button>`;
  el.innerHTML='<div class="rlays">'+item('ele',rt('routes.chart.elevation'),COL.ele)+item('grade',rt('routes.chart.roadGrade'),COL.grade)+item('lvl',rt('routes.chart.treadmillLevel')+(LAY.grade?'<span class="rl-extra">'+rt('routes.chart.realPercent')+'</span>':''),'var(--inc)')+'</div>';
  for(const b of el.querySelectorAll('.rl[data-k]'))b.onclick=()=>{setLayer(b.dataset.k,!LAY[b.dataset.k]);onChange?.();};}
 // Track-quality card: rating, where elevation comes from, recommended detail.
 function qualityHTML(q,cur){const R={excellent:[rt('routes.quality.excellent'),'var(--z2)'],good:[rt('routes.quality.good'),'var(--amber-55a)'],rough:[rt('routes.quality.rough'),'var(--orange-55)']}[q.rating]??[rt('routes.quality.unknown'),'var(--gray-59)'];
  const src=q.src==='zwift'?(q.noise<=0.3?rt('routes.quality.zwiftSmooth',q.noise):rt('routes.quality.zwiftNoisy',q.noise)):q.src==='file'?(q.noise<=0.3?rt('routes.quality.fileSmooth',q.noise):rt('routes.quality.fileNoisy',q.noise)):q.src==='dem'?rt('routes.quality.noFileElevation'):rt('routes.quality.drawnElevation');
  const pts=q.spacing?rt('routes.quality.spacing',q.spacing<10?q.spacing.toFixed(1):Math.round(q.spacing)):'',why=q.src==='file'&&q.spacing>10?`<span>${rt('routes.quality.sparse',Math.round(q.spacing),q.noise<=0.3?rt('routes.quality.sparseSmooth'):'')}</span>`:q.src==='file'&&q.noise>0.3?`<span>${rt('routes.quality.noisy')}</span>`:'',rec=rt('routes.quality.smoothing',smName(q.detail));
  return `<b style="color:${R[1]}">${rt('routes.quality.rating',R[0])}</b><span>${src}${pts}</span>${why}<span>${rt('routes.quality.recommend')} <b>${rec}</b>${cur!==q.detail?` · <em>${rt('routes.quality.different')}</em>`:''}</span>`;}
 // ---- Editor overlay ----
 function editor(root,{route=null,onSaved,onDeleted}={}){
  const scope=RoutesLib.scope();
  const RL=RoutesLib,ov=document.createElement('div');ov.className='rm-ov';ov.dataset.routeI18n='';
  ov.innerHTML=`<div class="rm-dlg rm33-editor" role="dialog" aria-modal="true" aria-label="${route?rt('routes.name'):rt('routes.editor.new')}">
  <header class="rm33-head"><h3>${route?rt('routes.name'):rt('routes.editor.new')}</h3><span class="rm33-pointcount"></span><button type="button" class="rm33-close" aria-label="${rt('routes.editor.cancel')}">×</button></header>
  <div class="rm33-scroll">
    <div class="rm33-meta"><label class="rm-l">${rt('routes.editor.nameLabel')}<input class="rm-name" maxlength="60" placeholder="${rt('routes.editor.nameExample')}"></label><label class="rm-l">${rt('routes.editor.place')}<input class="rm-place" maxlength="60" placeholder="${rt('routes.editor.autoPlace')}"></label></div>
    <div class="rm33-maptools"><div class="rm-find"><input class="rm-fq" placeholder="${rt('routes.editor.find')}" autocomplete="off" aria-label="${rt('routes.editor.find')}"><div class="rm-fres" hidden></div></div><div class="rm-row"><label class="rm-file" title="${rt('routes.editor.uploadGPX')}">${rt('routes.editor.gpxButton')}<input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden></label><button class="rm-undo" title="${rt('routes.editor.undo')}" aria-label="${rt('routes.editor.undo')}">↶</button><button class="rm-clear">${rt('routes.editor.clear')}</button></div></div>
    <div class="rm-emap"><div class="rm-map"></div><div class="rm-drawtools"><button type="button" class="rm-expand" aria-pressed="false" title="${rt('routes.map.fullscreen')}" aria-label="${rt('routes.map.fullscreen')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/></svg></button></div><div class="rm33-offline" hidden><div class="rm33-track"></div><span class="rm33-offmsg"></span></div><div class="rm-hint">${rt('routes.editor.hint')}</div><div class="rm-dist" hidden></div><button class="rm-ecolor"></button><div class="rm-glegend" hidden></div></div>
    <div class="rm-stats"></div>
    <div class="rm33-parameters"><label class="rm-l rm33-int"><span>${rt('routes.editor.intensity')} <b class="rm-kv"></b></span><input class="rm-k" type="range" min="0.5" max="3" step="0.1" value="1"></label><div class="rm-l"><span>${rt('routes.editor.smoothing')}</span><span class="rm-seg"><button data-d="25">${rt('routes.detail',20)}</button><button data-d="40">${rt('routes.detail',40)}</button><button data-d="50">${rt('routes.detail',60)}</button></span><small class="rm-dh"></small></div></div>
    <div class="rm33-chart"><div class="rm33-charthead"><b>${rt('routes.chart.elevation')}</b><div class="rm-leg"></div></div><canvas class="rm-prof"></canvas><div class="rm33-chartempty">${rt('routes.editor.noRoute')}</div></div>
    <details class="rm33-quality" hidden><summary>${rt('routes.editor.qualityCalibration')}</summary><div class="rm-q" hidden></div><div class="rm-cal"></div></details>
  </div>
  <footer class="rm33-footer"><div class="rm-msg" role="status" aria-live="polite"></div><div class="rm-row rm-end">${route?`<button class="rm-del">${rt('routes.editor.delete')}</button>`:''}<span class="spacer"></span><button class="rm-cancel">${rt('routes.editor.cancel')}</button><button class="rm-save go">${rt('routes.editor.save')}</button></div></footer></div>`;
  (root.body??root).append(ov);const $=s=>ov.querySelector(s);
  // Pause pulsing status indicators behind the overlay (looked like the background flickering).
  const dots=[...(root.querySelectorAll?.('.dot')??[])];for(const d of dots)d.style.animationPlayState='paused';
  const st={geom:route?.geom??null,wps:[],intensity:route?.intensity??1,detail:[25,40,50].includes(route?.detail)?route.detail:route?.detail===10?25:50,quality:route?.quality??(route?.source==='brouter'?{src:'brouter',rating:'rough',detail:50}:route?.geom?.length>2&&/^(gpx|zwift)/.test(route.source||'')?{...RL.quality(route.geom,'file'),spacing:0,src:/^zwift/.test(route.source)?'zwift':'file'}:null),busy:false};$('.rm-name').value=route?.name??'';const shownPl=RL.lang()==='en'&&route?.placeEn?route.placeEn:route?.place??'',plc=()=>{const v=$('.rm-place').value.trim();return v===shownPl?{place:route?.place??'',placeEn:route?.placeEn??''}:{place:v,placeEn:v};};$('.rm-place').value=shownPl;$('.rm-k').value=st.intensity;
  let L=null,map=null,eLines=[],marks=[],hk=null,cur=null,closed=false;const obs=[];
  const inc=()=>getComputedStyle(ov).getPropertyValue('--inc').trim()||'var(--z3)';
  function drawProf(){if(closed)return;const c=$('.rm-prof'),r=devicePixelRatio||1,w=c.clientWidth||340,h=c.clientHeight||130;c.width=w*r;c.height=h*r;const x=c.getContext('2d');x.setTransform(r,0,0,r,0,0);x.clearRect(0,0,w,h);
   const p=st.p,route=p?{geom:st.geom,points:p.points,endKm:p.endKm,detail:st.detail}:null;
   if(!route){$('.rm-leg').innerHTML='';$('.rm-cal').textContent='';return;}
   const modern=ov.clientWidth>=744;chart(x,w,h,{route,inc:inc(),hoverKm:hk,previewOverlay:modern});legend($('.rm-leg'),route,drawProf,modern);$('.rm-cal').textContent=calText(route,st.intensity);
   if(map){const ll=hk!=null?RoutesLib.pointAt(route,hk):null;if(!ll){cur?.remove();cur=null;}else if(cur)cur.setLatLng(ll);else cur=L.circleMarker(ll,{radius:6,color:'var(--ink)',weight:2,fillColor:'var(--z3)',fillOpacity:1,interactive:false}).addTo(map);}}
  const msg=(t,err)=>{$('.rm-msg').textContent=t||'';$('.rm-msg').classList.toggle('err',!!err);};
  function update(){if(closed)return;const p=st.geom?RL.profile({geom:st.geom,intensity:st.intensity,detail:st.detail}):null;for(const b of ov.querySelectorAll('.rm-seg button'))b.classList.toggle('on',+b.dataset.d===st.detail);{const qe=$('.rm-q');qe.hidden=!st.geom||!st.quality;if(!qe.hidden)qe.innerHTML=qualityHTML(st.quality,st.detail);}$('.rm-dh').textContent=({25:rt('routes.editor.fine'),40:rt('routes.editor.medium'),50:rt('routes.editor.coarse')})[st.detail]??'';$('.rm-kv').textContent='×'+(+st.intensity).toFixed(1);
   $('.rm-stats').innerHTML=p?(df=>`${df?`<span class="dif d${df.level}">${RL.lang()==='en'?df.en:df.label}</span> `:''}${rt('routes.editor.stats',`<b>${p.endKm.toFixed(2)}</b>`,`<b>${p.ascent}</b>`,`<b>${p.max}</b>`,p.points.length)}`)(RL.difficulty({points:p.points,endKm:p.endKm})):`<span class="muted">${rt('routes.editor.noRoute')}</span>`;
   st.p=p;$('.rm33-quality').hidden=!p;$('.rm33-chart').classList.toggle('empty',!p);$('.rm33-pointcount').textContent=st.wps.length?rt('routes.editor.pointCount',st.wps.length):'';$('.rm-undo').disabled=st.busy||!map||!st.wps.length;$('.rm-clear').disabled=st.busy||(!st.wps.length&&!st.geom);$('.rm-file input').disabled=st.busy;$('.rm-file').classList.toggle('disabled',st.busy);$('.rm-save').title=p&&p.points.length>1024?rt('routes.error.tooManyPoints'):'';
   if(!$('.rm33-offline').hidden){const t=$('.rm33-track');t.replaceChildren();if(st.geom?.length>1){const g=st.geom,step=Math.max(1,Math.ceil(g.length/600)),P=g.filter((_,i)=>i%step===0||i===g.length-1),k=Math.cos(P[0][0]*Math.PI/180),xs=P.map(q=>q[1]*k),ys=P.map(q=>-q[0]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),W=800,H=320,sc=Math.min((W-70)/Math.max(x1-x0,1e-9),(H-58)/Math.max(y1-y0,1e-9)),ox=(W-(x1-x0)*sc)/2,oy=(H-(y1-y0)*sc)/2,pt=P.map((_,i)=>[(xs[i]-x0)*sc+ox,(ys[i]-y0)*sc+oy]),a=pt[0],b=pt.at(-1);t.innerHTML=`<svg viewBox="0 0 ${W} ${H}" aria-label="${rt('routes.editor.routeOutline')}"><path d="M${pt.map(q=>q.map(v=>v.toFixed(2)).join(',')).join('L')}" fill="none" stroke="var(--blue-65)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><circle cx="${a[0]}" cy="${a[1]}" r="7" fill="var(--z2)"/><circle cx="${b[0]}" cy="${b[1]}" r="6" fill="var(--red-57)"/></svg>`;}}
   {const dd=$('.rm-dist');dd.hidden=!p;if(p)dd.textContent=rt('routes.unit.km',p.endKm.toFixed(2));}drawProf();$('.rm-save').disabled=!p||st.busy||p.points.length>1024;
   if(map){for(const l of eLines)l.remove();eLines=[];if(st.geom){if(colorOn&&p)eLines=gradeLayers(L,map,{geom:st.geom,points:p.points,endKm:p.endKm,detail:st.detail});else eLines=[L.polyline(st.geom.map(q=>[q[0],q[1]]),{color:css(ov,'--accent'),weight:5}).addTo(map)];}
    $('.rm-glegend').hidden=!(colorOn&&p);if(colorOn&&p)$('.rm-glegend').innerHTML=legendHTML(p);$('.rm-ecolor').textContent=colorOn?rt('routes.map.colorGrade'):rt('routes.map.colorPlain');}}
  function drawMarks(){for(const m of marks)m.remove();marks=st.wps.map((p,i)=>L.circleMarker(p,{radius:6,color:i?'var(--z3)':'var(--z2)',fillOpacity:1}).addTo(map));}
  async function reroute(){if(st.wps.length<2){st.geom=null;update();return;}st.busy=true;msg(rt('routes.editor.routing'));update();
   try{st.geom=await RL.brouter(st.wps);st.quality={src:'brouter',rating:'rough',detail:50};st.detail=50;msg('');}catch(e){msg(e.message,true);}st.busy=false;update();}
  leaflet(root).then(l=>{if(closed)return;L=l;map=L.map($('.rm-map'),{zoomControl:false,renderer:L.svg({padding:1})});const base0=tiles(L).addTo(map);
   // Place search (Nominatim) + hiking trails overlay (Waymarked Trails) — 13.10
   {const q=$('.rm-fq'),box=$('.rm-fres');let tm=0,seq=0;
    const go=r=>{if(closed||!map)return;box.hidden=true;q.value=r.display_name.split(',').slice(0,2).join(',');const b=r.boundingbox?.map(Number);if(b?.length===4)map.fitBounds([[b[0],b[2]],[b[1],b[3]]],{maxZoom:15});else map.setView([+r.lat,+r.lon],14);};
    q.oninput=()=>{clearTimeout(tm);const t=q.value.trim();if(t.length<3){box.hidden=true;return;}tm=setTimeout(async()=>{const my=++seq;try{const r=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=ru,en&q='+encodeURIComponent(t));const j=await r.json();if(closed||my!==seq)return;box.replaceChildren(...(j.length?j.map(x=>{const b=document.createElement('button');b.type='button';b.textContent=x.display_name;b.onclick=()=>go(x);return b;}):[Object.assign(document.createElement('div'),{className:'rm-fnone',textContent:rt('routes.editor.noPlaces')})]));box.hidden=false;}catch{if(!closed&&my===seq){box.replaceChildren(Object.assign(document.createElement('div'),{className:'rm-fnone',textContent:rt('routes.editor.searchOffline')}));box.hidden=false;}}},450);};
    q.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();box.querySelector('button')?.click();}if(e.key==='Escape'&&!box.hidden){e.stopPropagation();box.hidden=true;}};
    }

   if(st.geom)map.fitBounds(L.latLngBounds(st.geom.map(q=>[q[0],q[1]])),ov.clientWidth>=744?{paddingTopLeft:[24,44],paddingBottomRight:[208,26]}:{padding:[30,30]});else map.setView([54.73,55.96],12);
   {const o=new ResizeObserver(()=>{if(!closed)map.invalidateSize();});o.observe($('.rm-emap'));obs.push(o);}map.on('click',e=>{if(st.busy)return;if(route&&!st.wps.length&&st.geom){msg(rt('routes.editor.clearFirst'),true);return;}st.wps.push([e.latlng.lat,e.latlng.lng]);drawMarks();reroute();});update();})
   .catch(e=>{if(closed)return;$('.rm33-offline').hidden=false;$('.rm33-offmsg').textContent=e.message+' · '+rt('routes.editor.gpxWithoutMap');$('.rm-fq').disabled=true;$('.rm-hint').hidden=true;update();});
  $('.rm-k').oninput=e=>{st.intensity=+e.target.value;update();};
  $('.rm-ecolor').onclick=()=>{setColor(!colorOn);update();};
  for(const b of ov.querySelectorAll('.rm-seg button'))b.onclick=e=>{e.preventDefault();st.detail=+b.dataset.d;update();};
  {const c=$('.rm-prof');c.onmousemove=e=>{if(!st.p)return;const b=c.getBoundingClientRect(),mx=e.clientX-b.left,left=ov.clientWidth>=744?68:52,pw=b.width-98;hk=mx>=left&&mx<=left+pw?(mx-left)/pw*st.p.endKm:null;drawProf();};c.onmouseleave=()=>{hk=null;drawProf();};{let lw=0;const o=new ResizeObserver(()=>{const w=c.clientWidth+'x'+c.clientHeight;if(w===lw)return;lw=w;drawProf();});o.observe(c);obs.push(o);}}
  $('.rm-undo').onclick=()=>{if(!st.wps.length)return;st.wps.pop();drawMarks();reroute();};
  $('.rm-clear').onclick=()=>{st.wps=[];st.geom=null;if(map)drawMarks();msg('');update();};
  $('.rm-file input').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f||st.busy)return;st.busy=true;update();msg(rt('routes.editor.readingGPX'));try{const g=await RL.parseGPX(await f.text());st.geom=g.geom;st.quality=g.quality;st.detail=g.quality.detail;st.wps=[];if(map){drawMarks();map.fitBounds(L.latLngBounds(g.geom.map(q=>[q[0],q[1]])),{padding:[30,30]});}if(!$('.rm-name').value)$('.rm-name').value=(g.name||f.name.replace(/\.gpx$/i,'')).slice(0,60);msg('');}catch(err){msg(err.message,true);}st.busy=false;if(!closed)update();};
  const expand=$('.rm-expand'),tools=$('.rm-drawtools'),scroll=$('.rm33-scroll'),undo=$('.rm-undo'),status=$('.rm-msg');
  const undoHome=undo.parentNode,undoNext=undo.nextSibling,msgHome=status.parentNode;
  let scrollY=0;
  function toggleDraw(){
   const full=ov.classList.toggle('rm-drawing');
   if(full){scrollY=scroll.scrollTop;tools.append(undo,status);}
   else{undoHome.insertBefore(undo,undoNext);msgHome.prepend(status);scroll.scrollTop=scrollY;}
   expand.setAttribute('aria-pressed',String(full));
   expand.querySelector('path').setAttribute('d',full?'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5':'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5');
   map?.invalidateSize({animate:false});expand.focus({preventScroll:true});
  }
  expand.onclick=toggleDraw;
  const keyClose=e=>{if(e.key==='Escape'&&!$('.rm-fres').hidden)return;if(e.key==='Escape'){if(ov.classList.contains('rm-drawing'))toggleDraw();else close();}};document.addEventListener('keydown',keyClose);
  const close=()=>{if(closed)return;closed=true;document.removeEventListener('keydown',keyClose);for(const d of dots)d.style.animationPlayState='';for(const o of obs)o.disconnect();map?.remove();map=null;ov.remove();};
  $('.rm-cancel').onclick=close;$('.rm33-close').onclick=close;ov.addEventListener('click',e=>{if(e.target===ov)close();});
  $('.rm-save').onclick=async()=>{const name=$('.rm-name').value.trim();if(!name){msg(rt('routes.editor.enterName'),true);$('.rm-name').focus();return;}st.busy=true;update();msg(rt('routes.editor.saving'));
   try{const r=await RL.save({id:route?.id,created:route?.created,name,intensity:st.intensity,detail:st.detail,quality:st.quality,geom:st.geom,...plc(),source:route?.source??(st.wps.length?'brouter':'gpx')},scope);close();onSaved?.(r);}catch(e){st.busy=false;msg(e.message,true);update();}};
  if(route)$('.rm-del').onclick=async()=>{if(!confirm(rt('routes.editor.confirmDelete',route.name)))return;try{await RL.remove(route.id,scope);close();onDeleted?.();}catch(e){msg(e.message,true);}};
  update();return {close};
 }
 const STYLE=`.rwrap.on{display:grid;grid-template-columns:minmax(280px,400px) 1fr;gap:12px;align-items:start}.rwrap.on #proglist.routes{grid-template-columns:1fr;max-height:820px;overflow:auto;margin:0}.rwrap.picked .rmap{height:480px}
.rmap{position:relative;height:640px;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel)}.rmap[hidden]{display:none}.rmap .rm-map{position:absolute;inset:0}.rm-bar{position:absolute;left:10px;bottom:10px;z-index:500;display:flex;gap:8px;align-items:center}.rm-bar button{height:36px;padding:0 14px;border-radius:10px;border:0;background:var(--accent);color:var(--onaccent);font:600 13px system-ui;cursor:pointer}.rm-bar .rm-open{background:var(--panel2);color:var(--text);border:1px solid var(--accent)}.rm-bar .rm-open[hidden]{display:none}.pi.hl{outline:2px solid var(--accent);outline-offset:-2px}.rm-sov{position:absolute;right:10px;top:10px;z-index:500;background:color-mix(in srgb,var(--panel) 85%,transparent);color:var(--text);font-size:13px;padding:6px 10px;border-radius:10px}.rm-sov:empty{display:none}.rm-sov b{font-variant-numeric:tabular-nums}.rlays{grid-column:1/-1;display:flex;gap:16px;flex-wrap:wrap;padding:2px 0 0 40px}.rl{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0;border:0;background:none;color:var(--muted);font:600 12px system-ui;cursor:pointer}.rl:hover{color:var(--text)}.rl:not(.on){text-decoration:line-through;text-decoration-color:color-mix(in srgb,var(--ink) 25%,transparent)}.rl i{width:10px;height:10px;border-radius:3px;opacity:.35}.rl.on{color:var(--text)}.rl.on i{opacity:1}.rmap.trmap{height:230px;flex:none}.trmap .rm-glegend,.trmap .rm-color,.trmap .rm-climbs,.trmap .rm-zwmap,.trmap .rm-sov{display:none!important}.trmap .rm-bar{left:8px;bottom:8px;gap:6px}.trmap .rm-bar button{height:32px;padding:0 10px;font-size:12px;white-space:nowrap}.trmap .rm-bar .rm-fs{width:32px;padding:0}.rmap.trmap.big{flex:1 1 auto;min-height:300px;height:auto}.trnext{flex:none;padding:12px 14px;border-radius:14px;background:var(--panel);border:1px solid var(--line);font-size:14px;line-height:1.45}.trnext b{font-size:15px}.trnext small{display:block;color:var(--muted);font-size:12px;margin-top:2px}.trnext[hidden]{display:none}.rm-note{font-size:12px;color:var(--muted);background:color-mix(in srgb,var(--panel) 80%,transparent);padding:4px 8px;border-radius:8px}.rm-note:empty{display:none}
.rm-off{display:grid;place-items:center;height:100%;color:var(--muted);text-align:center;padding:20px;font-size:13px}.pi .star{position:absolute;right:10px;top:8px;font-size:22px;line-height:1;color:var(--muted);cursor:pointer;z-index:2}.pi .star:hover{color:var(--amber-61)}.pgrid.routes .pi>b{padding-right:30px}.pi .trash{position:absolute;right:9px;bottom:8px;display:grid;place-items:center;width:30px;height:30px;border-radius:8px;background:color-mix(in srgb,var(--panel) 69%,transparent);color:var(--red-71);cursor:pointer;z-index:2;opacity:.8;transition:opacity .15s,background .15s}.pi .trash:hover{opacity:1;background:color-mix(in srgb,var(--red-71) 15%,transparent)}.dif{display:inline-block;padding:1px 7px;border-radius:8px;font-size:11px;font-weight:700;vertical-align:1px}.dif.d0{background:color-mix(in srgb,var(--z2) 20%,transparent);color:var(--green-60)}.dif.d1{background:color-mix(in srgb,var(--amber-55a) 20%,transparent);color:var(--amber-65)}.dif.d2{background:color-mix(in srgb,var(--orange-55) 20%,transparent);color:var(--orange-65)}.dif.d3{background:color-mix(in srgb,var(--red-57) 20%,transparent);color:var(--red-72)}.difbar{display:flex;gap:4px;margin-top:8px}.difbar i{flex:1;height:6px;border-radius:3px;background:color-mix(in srgb,var(--ink) 9%,transparent)}.difbar.d0 i:nth-child(-n+1){background:var(--z2)}.difbar.d1 i:nth-child(-n+2){background:var(--amber-55a)}.difbar.d2 i:nth-child(-n+3){background:var(--orange-55)}.difbar.d3 i{background:var(--red-57)}.pi .star.on{color:var(--amber-61)}.pi .mine{color:var(--z2)}
.rm-ov{position:fixed;inset:0;z-index:2000;background:color-mix(in srgb,var(--veil) 67%,transparent);display:grid;place-items:center;padding:20px}.rm-dlg{width:min(1280px,100%);height:min(900px,100%);display:grid;grid-template-columns:1fr 380px;background:var(--panel);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.rm-emap{position:relative}.rm-find{position:absolute;top:10px;left:56px;right:120px;z-index:600;max-width:420px}.rm-fq{width:100%;height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:color-mix(in srgb,var(--panel) 90%,transparent);color:var(--text);font:14px system-ui}.rm-fres{margin-top:4px;max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:10px;background:color-mix(in srgb,var(--panel) 95%,transparent)}.rm-fres button{display:block;width:100%;text-align:left;padding:8px 12px;border:0;border-bottom:1px solid color-mix(in srgb,var(--ink) 8%,transparent);background:none;color:var(--text);font:13px system-ui;cursor:pointer}.rm-fres button:hover{background:color-mix(in srgb,var(--ink) 8%,transparent)}.rm-fnone{padding:8px 12px;color:var(--muted);font:13px system-ui}.rm-trails{position:absolute;top:10px;right:10px;z-index:600;height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:color-mix(in srgb,var(--panel) 90%,transparent);color:var(--text);font:600 13px system-ui;cursor:pointer}.rm-trails.on{background:var(--accent);color:var(--onaccent);border-color:var(--accent)}.rm-emap .rm-map{position:absolute;inset:0}.rm-hint{position:absolute;left:56px;top:54px;z-index:500;background:color-mix(in srgb,var(--panel) 85%,transparent);color:var(--text);font-size:12px;padding:6px 10px;border-radius:8px;max-width:60%}
.rm-side{display:flex;flex-direction:column;gap:12px;padding:16px;overflow-y:scroll;scrollbar-gutter:stable}.rm-side h3{margin:0}.rm-l{display:grid;gap:6px;font-size:12px;color:var(--muted)}.rm-l input[type=text],.rm-name{height:38px;border-radius:10px;border:1px solid var(--line);background:var(--panel2);color:var(--text);padding:0 10px;font:inherit}
.rm-row{display:flex;gap:8px;align-items:center}.rm-end{position:sticky;bottom:-16px;margin:auto -16px -16px;padding:12px 16px;background:var(--panel);border-top:1px solid var(--line);z-index:2}.rm-row button,.rm-file{height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--line);background:var(--panel2);color:var(--text);font:600 13px system-ui;cursor:pointer;display:inline-flex;align-items:center}.rm-row .go{background:var(--accent);color:var(--onaccent);border:0}.rm-row button:disabled{opacity:.4;cursor:default}.rm-end{margin-top:auto}.rm-del{color:var(--red-80)!important}
.rm-stats{font-size:13px}.rm-prof{width:100%;height:180px;display:block}.rm-leg .rlays{padding:0}.rm-seg{display:flex;gap:6px}.rm-seg button{flex:1;height:34px;border-radius:10px;border:1px solid var(--line);background:var(--panel2);color:var(--muted);font:600 12px system-ui;cursor:pointer}.rm-seg button.on{border-color:var(--accent);color:var(--text)}.rm-dh{font-size:11px;color:var(--muted);line-height:1.4}.rm-map.leaflet-container{background:var(--amber-93)}.rmap:fullscreen{height:100vh!important;border-radius:0;border:0}.rm-bar .rm-fs{width:36px;padding:0;display:grid;place-items:center;background:color-mix(in srgb,var(--panel) 85%,transparent);color:var(--text);border:1px solid var(--line)}.rm-color,.rm-ecolor{display:none!important}.rm-climbs,.rm-zwmap{background:color-mix(in srgb,var(--panel) 85%,transparent)!important;color:var(--text)!important;border:1px solid var(--line)!important}.rm-ecolor{position:absolute;left:10px;bottom:10px;z-index:500;height:34px;padding:0 12px;border-radius:10px;font:600 12px system-ui;cursor:pointer}.rm-dist{position:absolute;top:54px;right:10px;z-index:500;background:color-mix(in srgb,var(--panel) 88%,transparent);color:var(--text);font:700 14px system-ui;padding:6px 10px;border-radius:10px}
.rm-glegend{position:absolute;right:10px;bottom:24px;z-index:500;background:color-mix(in srgb,var(--panel) 88%,transparent);color:var(--text);font-size:11px;padding:6px 8px;border-radius:10px;display:grid;gap:3px}.rm-glegend[hidden]{display:none}.rm-glegend i{display:inline-block;width:14px;height:5px;border-radius:3px;margin-right:6px;vertical-align:middle}.rm-climb span{display:inline-block;transform:translate(-50%,-140%);white-space:nowrap;background:color-mix(in srgb,var(--panel) 90%,transparent);color:var(--text);font:600 11px system-ui;padding:3px 6px;border-radius:7px;border:1px solid color-mix(in srgb,var(--ink) 19%,transparent)}.rm-q{display:grid;gap:3px;padding:10px 12px;border-radius:10px;background:var(--panel2);font-size:12px;color:var(--muted);line-height:1.45}.rm-q[hidden]{display:none}.rm-q b{color:var(--text)}.rm-q em{font-style:normal;color:var(--accent)}.rm-pin{background:none;border:0;filter:drop-shadow(0 2px 3px color-mix(in srgb,var(--shade) 53%,transparent))}.rm-arrow{background:none;border:0}.rm-arrow i{display:block;width:16px;height:16px;background:no-repeat center/12px url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M6 1l4.5 8.5L6 7.5 1.5 9.5z' fill='white' stroke='%230b0d10' stroke-width='1'/%3E%3C/svg%3E");opacity:.9}.qb{display:inline-block;padding:1px 7px;border-radius:8px;font-size:11px;font-weight:700;vertical-align:1px;background:color-mix(in srgb,var(--ink) 7%,transparent);color:var(--text)}.qb.q-excellent{color:var(--green-60)}.qb.q-good{color:var(--amber-65)}.qb.q-rough{color:var(--orange-65)}.qb.q-none{color:var(--muted)}.rm-cal{font-size:12px;color:var(--muted);line-height:1.5}.rm-msg{font-size:13px;color:var(--muted);min-height:18px}.rm-msg.err{color:var(--red-80)}
@media(max-width:900px){.rwrap.on{grid-template-columns:1fr}.rmap{height:360px}.rm-dlg{grid-template-columns:1fr;grid-template-rows:50% 50%}}
/* V33 route editor: same single-column architecture on desktop and iPad */
.rm-ov:has(.rm33-editor){padding:12px;box-sizing:border-box;overflow:hidden}
.rm-dlg.rm33-editor{width:min(1120px,100%);height:auto;max-height:calc(100dvh - 24px);display:flex;flex-direction:column;border-radius:16px;box-shadow:0 20px 70px #0005;background:var(--panel)}
.rm33-head{display:flex;align-items:center;gap:12px;padding:12px 18px;flex-shrink:0}.rm33-head h3{margin:0;font-size:19px;font-weight:650;flex:1}.rm33-pointcount{color:var(--muted);font-size:12px}.rm33-close{height:36px;width:36px;border:0;border-radius:9px;background:transparent;color:var(--muted);font:24px/1 system-ui;cursor:pointer}.rm33-close:hover{background:var(--panel2);color:var(--text)}
.rm33-scroll{min-height:0;overflow:auto;overscroll-behavior:contain;padding:0 18px 10px;display:flex;flex-direction:column;gap:10px;scrollbar-gutter:stable}.rm33-scroll>*{flex-shrink:0;min-width:0}.rm33-meta{display:grid;grid-template-columns:1fr 1fr;gap:10px}.rm33-editor .rm-l{gap:4px;font-size:12px}.rm33-meta input{box-sizing:border-box;width:100%;min-width:0;height:40px;border:1px solid var(--line);border-radius:9px;background:var(--panel2);color:var(--text);padding:0 10px;font:14px system-ui}.rm33-editor input:focus-visible,.rm33-editor button:focus-visible,.rm33-editor summary:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.rm33-maptools{display:flex;align-items:center;gap:10px;position:relative;z-index:610}.rm33-editor .rm-find{position:relative;inset:auto;flex:1;max-width:none;min-width:0;z-index:620}.rm33-editor .rm-fq{box-sizing:border-box;height:40px;background:var(--panel2)}.rm33-editor .rm-fres{position:absolute;top:100%;left:0;right:0;margin-top:4px;box-shadow:0 8px 24px #0005}.rm33-editor .rm-fres button{min-height:44px}.rm33-editor .rm-row button,.rm33-editor .rm-file{box-sizing:border-box;height:40px;white-space:nowrap;justify-content:center}.rm33-editor .rm-file.disabled{opacity:.4;pointer-events:none}.rm33-editor .rm-undo{width:44px;font-size:21px;padding:0}.rm33-editor .rm33-maptools .rm-row{gap:6px}
.rm33-editor .rm-emap{height:clamp(170px,calc(100dvh - 735px),500px);border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--bg)}.rm33-editor .rm-map{position:absolute;inset:0}.rm33-editor .rm-hint{top:10px;left:55px;max-width:calc(100% - 180px)}.rm33-editor .rm-dist{top:10px;right:10px}.rm33-editor .rm-glegend{bottom:20px}.rm33-editor .rm33-offline{position:absolute;inset:0;display:grid;grid-template-rows:minmax(0,1fr) auto;align-items:center;justify-items:center;padding:12px;background:var(--panel2)}.rm33-editor .rm33-offline[hidden]{display:none}.rm33-track{width:100%;height:100%;min-height:0;display:grid;place-items:center}.rm33-track svg{width:100%;height:100%;max-height:100%}.rm33-offmsg{font-size:12px;line-height:1.35;color:var(--muted);text-align:center;max-width:90%}
.rm33-editor .rm-stats{padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--panel2);font-size:13px;font-variant-numeric:tabular-nums;line-height:1.5}.rm33-editor .rm-stats b{font-size:15px}.rm33-parameters{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:stretch}.rm33-parameters>div,.rm33-parameters>label{padding:9px 12px;border:1px solid var(--line);border-radius:11px;background:var(--panel2);min-width:0}.rm33-int>span{display:flex;justify-content:space-between;align-items:center;gap:8px}.rm33-editor .rm-kv{color:var(--text);font-size:15px}.rm33-editor .rm-k{width:100%;margin:7px 0;height:28px;accent-color:var(--accent);cursor:pointer}.rm33-editor .rm-seg button{min-width:0;height:36px}.rm33-editor .rm-dh{line-height:1.25;font-size:11px}.rm33-chart{position:relative;min-width:0;border:1px solid var(--line);border-radius:12px;background:var(--panel2);padding:8px 10px 5px}.rm33-charthead{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px}.rm33-chart:not(.empty) .rm33-charthead>b{display:none}.rm33-charthead .rlays{padding:0;gap:16px}.rm33-editor .rm-prof{width:100%;height:clamp(110px,calc(100dvh * .16),205px);display:block}.rm33-chartempty{display:none}.rm33-chart.empty .rm33-chartempty{display:grid;place-items:center;position:absolute;inset:30px 12px 8px;font-size:13px;color:var(--muted);text-align:center}.rm33-chart.empty canvas{opacity:.25}.rm33-quality{font-size:12px;border:1px solid var(--line);border-radius:10px;padding:7px 11px;color:var(--muted)}.rm33-quality[hidden]{display:none}.rm33-quality summary{cursor:pointer;min-height:24px;line-height:24px}.rm33-quality .rm-q{margin-top:5px}.rm33-quality .rm-cal{padding:7px 0 2px}
.rm33-footer{padding:9px 18px 12px;flex-shrink:0;background:var(--panel);border-top:1px solid var(--line)}.rm33-footer .rm-msg{min-height:0;margin-bottom:6px;overflow-wrap:anywhere}.rm33-footer .rm-msg:empty{display:none}.rm33-footer .rm-end{position:static;margin:0;padding:0;border:0;background:none}.rm33-footer .rm-end button{height:44px;min-width:108px}.rm33-footer .rm-end .go{min-width:150px}.rm33-editor .rm-fq:disabled{opacity:.45}
@media(max-height:850px) and (min-width:621px){.rm33-head{padding-block:7px}.rm33-scroll{gap:7px;padding-bottom:7px}.rm33-editor .rm-emap{height:clamp(155px,calc(100dvh - 610px),260px)}.rm33-editor .rm-prof{height:clamp(90px,calc(100dvh - 670px),148px)}.rm33-editor .rm-stats{padding-block:6px}.rm33-parameters>div,.rm33-parameters>label{padding-block:6px}.rm33-footer{padding-block:7px}.rm33-quality{padding-block:3px}}
@media(max-width:620px){.rm-ov:has(.rm33-editor){padding:6px}.rm-dlg.rm33-editor{max-height:calc(100dvh - 12px)}.rm33-head{padding:9px 12px}.rm33-scroll{padding:0 10px 8px;gap:8px}.rm33-meta,.rm33-parameters{grid-template-columns:1fr}.rm33-maptools{flex-wrap:wrap}.rm33-editor .rm-find{flex-basis:100%}.rm33-editor .rm-emap{height:250px}.rm33-editor .rm-prof{height:135px}.rm33-editor .rm-hint{max-width:calc(100% - 85px);top:10px;left:48px}.rm33-editor .rm-dist{top:auto;bottom:10px;left:10px;right:auto}.rm33-footer{padding:8px 10px}.rm33-footer .rm-end{flex-wrap:wrap;gap:6px}.rm33-footer .rm-end .spacer{display:none}.rm33-footer .rm-end button{min-width:0;flex:1;padding-inline:6px;white-space:normal;height:auto;min-height:44px;overflow-wrap:anywhere}.rm33-footer .rm-end .go{min-width:0}.rm33-charthead .rlays{gap:8px}}

 .rm-drawtools{position:absolute;left:12px;bottom:24px;z-index:650;display:flex;align-items:center;gap:10px;max-width:65%}
 .rm-drawtools button{display:grid;place-items:center;flex:none;width:50px;height:50px;border-radius:14px;background:var(--panel);color:var(--text);border:1px solid var(--line);box-shadow:0 2px 8px #0003;font:24px system-ui;cursor:pointer;padding:0}
 .rm-drawtools .rm-expand{display:none}.rm-expand svg{width:24px;height:24px}
 .rm-drawtools .rm-msg:not(:empty){background:var(--panel);padding:10px;border-radius:10px;font-size:15px}
 .rm-ov.rm-drawing{padding:0;width:100vw;box-sizing:border-box}
 .rm-drawing .rm33-editor,.rm-drawing .rm33-scroll,.rm-drawing .rm33-editor .rm-emap{width:100%;height:100%;min-height:0;max-height:none;max-width:none;padding:0;border:0;border-radius:0;overflow:hidden;scrollbar-gutter:auto;box-sizing:border-box}
 .rm-drawing .rm33-editor>:not(.rm33-scroll),.rm-drawing .rm33-scroll>:not(.rm-emap),.rm-drawing .rm-hint{display:none}
 .rm-drawing .rm-drawtools .rm-expand{display:grid}
 .rm-drawing .rm-drawtools{left:max(16px,env(safe-area-inset-left));bottom:max(24px,env(safe-area-inset-bottom))}
 .rm-drawing .rm-undo:disabled{opacity:.55}
@media(min-width:744px){
 .rm33-editor .rm-emap{height:clamp(300px,42dvh,520px);min-height:300px}
 .rm33-editor .rm-hint{left:12px;top:12px;font-size:14px;max-width:calc(100% - 180px)}
 .rm33-editor .rm-dist{font-size:17px}
 .rm33-editor .rm-glegend{right:12px;bottom:24px;padding:10px 12px;border-radius:12px}
 .rm33-editor .rm-grade-classic,.rm33-charthead>b{display:none}
 .rm33-editor .rm-grade-summary{display:grid;gap:6px}
 .rm33-editor .rm-grade-row{display:grid;grid-template-columns:16px minmax(70px,auto) minmax(60px,auto);align-items:center;gap:8px;font-size:14px;white-space:nowrap}
 .rm33-editor .rm-grade-row b{text-align:right}
 .rm33-editor .rm-l,.rm33-editor .rm-stats,.rm33-editor .rm-seg button,.rm33-editor .rm33-quality summary{font-size:15px}
 .rm33-editor .rm-stats b,.rm33-editor input:not([type=range]),.rm33-editor .rm33-footer button,.rm33-editor .rm33-maptools button,.rm33-editor .rm-file{font-size:16px}
 .rm33-editor .rm-dh,.rm33-editor .rm33-pointcount{font-size:13px}
 .rm33-editor .rm33-footer button,.rm33-editor .rm-seg button{min-height:44px}
 .rm33-editor .rm33-chart{display:grid;grid-template-columns:minmax(0,1fr) 100px;gap:8px;padding:0 12px 0 0;align-items:stretch}
 .rm33-editor .rm33-charthead{grid-column:2;grid-row:1;margin:0;padding:16px 0 27px;display:flex;align-items:stretch}
 .rm33-editor .rm-prof{grid-area:1/1;min-width:0;width:100%;height:156px}
 .rm33-editor .rm-leg,.rm33-editor .v108m-modes{width:100%;height:100%;display:flex;align-items:stretch}
 .rm33-editor .rm-expand{display:grid}

}
@media(min-width:744px){
.rm33-editor .rm-leg .v108m-modes{display:flex;width:100%;height:100%;margin:0;padding:0;gap:0;border:0;border-radius:12px;background:transparent;box-sizing:border-box;}
.rm33-editor .rm-leg .v108m-modes .v108s-toggle{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:8px;width:100%;height:100%;min-height:44px;padding:8px 5px;box-sizing:border-box;font-size:13px;font-weight:600;line-height:1.2;border-radius:12px;white-space:normal;overflow-wrap:anywhere;background:var(--panel)!important;color:var(--ink);border:1px solid var(--line);box-shadow:0 2px 6px #0005,inset 0 0 0 1px var(--line);text-shadow:none;}
.rm33-editor .rm-leg .v108s-toggle svg{width:19px;height:19px;flex:none;color:var(--muted);}
.rm33-editor .rm-leg .v108s-toggle:active{background:var(--panel)!important;}
.rm33-editor .rm-leg .v108s-toggle:disabled{opacity:.55;}
}
@media (orientation:portrait) and (min-width:744px) and (max-width:1100px) and (not ((hover:hover) and (pointer:fine))){
 .rm-ov:not(.rm-drawing) .rm33-editor .rm33-close{width:48px;height:48px}
 .rm-ov:not(.rm-drawing) .rm33-editor :is(input:not([type=range]),.rm33-maptools button,.rm33-footer button,.rm-seg button,.rm-undo,.rm-clear){min-height:48px;font-size:16px}
 .rm-ov:not(.rm-drawing) .rm33-editor .rm-undo{min-width:48px}
 .rm-ov:not(.rm-drawing) .rm33-editor .rm-emap{height:clamp(320px,39dvh,520px)}
 .rm-ov:not(.rm-drawing) .rm33-editor .rm-leg .v108s-toggle{font-size:15px}
}
`;
 // 18.10: card thumbnail — the same elevation shape coloured by the belt level as the big chart, without axes.
 function mini(x,W,H,route){const RL=RoutesLib,ser=route.geom&&!route.cat?RL.series(route):synthSeries(route);/* Zwift cards: always the index elevation — no redraw when the map file loads */if(!ser||ser.km.length<2)return false;
  const end=ser.end||route.endKm||ser.km.at(-1),e0=Math.min(...ser.ele),e1=Math.max(...ser.ele),pad=Math.max(3,(e1-e0)*0.1),a=e0-pad,b=e1+pad,X=k=>k/end*W,E=v=>H-(v-a)/(b-a)*(H-4);
  const LP=route.cat&&route.cardPoints?route.cardPoints:route.points,cm=RL.cal().max,lk=LP.map(p=>p[0]),lvv=LP.map(p=>p[1]),col=i=>GC[bin(RL.at(lk,lvv,ser.km[i]),cm)];let i0=0;
  for(let i=1;i<=ser.km.length;i++){if(i<ser.km.length&&col(i)===col(i0))continue;const j=Math.min(i,ser.km.length-1);x.beginPath();x.moveTo(X(ser.km[i0]),H);for(let q=i0;q<=j;q++)x.lineTo(X(ser.km[q]),E(ser.ele[q]));x.lineTo(X(ser.km[j]),H);x.closePath();x.fillStyle=col(i0)+(col(i0)===GC[0]?'40':'b0');x.fill();i0=i;}
  x.beginPath();ser.km.forEach((k,i)=>i?x.lineTo(X(k),E(ser.ele[i])):x.moveTo(X(k),E(ser.ele[i])));x.strokeStyle=COL.ele;x.lineWidth=2;x.stroke();return true;}
 return {qBadge,panel,cursor,live,motion,follow,track,chart,mini,legend,calText,layers,editor,leaflet,STYLE,refit,syncCamera};
})();
