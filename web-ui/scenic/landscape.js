// Field rows use a fixed, per-polygon basis, independent of the current window.
const fieldPlans=new WeakMap();
function fieldPlan(p){
    let plan=fieldPlans.get(p);if(plan)return plan;
    const t=p.tags,raw=[t.crop,t.produce,t.trees,t.plant,t.farmland,t.irrigation,t.landuse,t.meadow].join(' ').toLowerCase();
    const [lat,lon]=route.unproject(p.bounds.minX,p.bounds.minZ);
    const alt=Number.parseFloat(t.ele),site=regionAt(lat,lon,Number.isFinite(alt)?alt:0,t.climate,t.season);
    let longest=0,angle=0;const r=p.rings[0];
    for(let i=1;i<r.length;i++){
        const x=r[i].x-r[i-1].x,z=r[i].z-r[i-1].z,d=x*x+z*z;
        if(d>longest){angle=Math.atan2(z,x);longest=d;}
    }
    const kind=/vineyard|grape/.test(raw)?'vine':/\btea\b|camellia/.test(raw)?'tea':/rice|paddy/.test(raw)?'rice':
        /maize|corn\b/.test(raw)?'corn':/orchard|nursery|olive|apple|citrus|almond/.test(raw)?'orchard':
        /pasture|grazing|hay|fodder/.test(raw)?'pasture':/wheat|rye|barley|cereal|oats/.test(raw)?'grain':
        /fallow|bare/.test(raw)?'fallow':site.dry?'dry':'rows';
    const dormant=site.phase==='winter'||site.phase==='dry',ripe=site.phase==='autumn'||site.phase==='summer'||site.dry;
    const [gap,ground,green]=({vine:[3.15,'#99a05c',dormant?0x94723e:0x608238],tea:[2.4,'#78983f',0x467c29],
        orchard:[6.5,'#91a552',0x608335],rice:[3.6,'#80a988',0x98b636],corn:[2.1,dormant?'#b69960':'#a1a64a',ripe?0xb7ae41:0x679536],
        grain:[2,ripe?'#c7a049':'#9ea14f',ripe?0xe5c35f:0xacc451],pasture:[0,'#83a353',0x95ac47],
        rows:[3.1,dormant?'#b99b6b':'#9b9e53',0x8eaa4c],dry:[3.6,'#c7a773',0xbca05d],fallow:[0,'#af875e',0x947039]})[kind];
    plan={kind,gap,ground,green,dormant,season:t.season,climate:t.climate,dx:Math.cos(angle),dz:Math.sin(angle)};fieldPlans.set(p,plan);return plan;
}
function paintRows(c,p,scale,left,top,size){
    const {gap,kind,dx,dz,dormant}=fieldPlan(p);if(!gap)return;
    const u=left+size/2,v=top+size/2,offset=v*dx-u*dz;
    c.save();c.clip('evenodd');c.translate(size*scale/2,size*scale/2);c.rotate(Math.atan2(dz,dx));c.scale(scale,scale);
    c.beginPath();for(let j=Math.floor((offset-size*.72)/gap);j*gap<offset+size*.72;j++){
        const y=j*gap-offset;c.moveTo(-size*.72,y);c.lineTo(size*.72,y);
    }
    c.lineWidth=gap*(kind==='rice'?.74:kind==='vine'?.37:.55);c.strokeStyle=kind==='rice'?'#99bb54ac':dormant?'#70492774':'#36591b77';c.stroke();
    c.lineWidth=Math.min(.46,gap*.16);c.strokeStyle=kind==='rice'?'#b0d166':'#e5d47c68';c.stroke();c.restore();
}
// Bake foliage, stakes and branches into one small reusable cutout per crop.
// Two slanted sides meet at the ridge; there are no coincident cards.
const cropTiles=new Map();
function hedgeModel(kind){
    const key=kind==='tea'?'teaRow':'vineRow';if(geometryLibrary[key])return key;
    const tea=key==='teaRow',c=workerMode?new OffscreenCanvas(512,128):document.createElement('canvas');c.width=512;c.height=128;
    const pen=c.getContext('2d'),rand=rndFactory(70119);
    function stroke(x,y,X,Y,w,color){pen.strokeStyle=color;pen.lineWidth=w;pen.beginPath();pen.moveTo(x,y);pen.lineTo(X,Y);pen.stroke();}
    if(!tea){
        for(const y of [41,77])stroke(0,y,512,y,1.3,'#9b8b7b');
        for(const x of [25,281])stroke(x,129,x+2,3,7,'#ad957d');
    }
    for(let i=0;i<6;i++){
        const x=i*86+36,y=tea?83:79;
        if(!tea){stroke(x,128,x-6,y,6,'#806656');stroke(x-6,y,x+22,48,3,'#ac8c75');}
        for(let j=0;j<20;j++){
            const X=x+(rand()-.5)*99,Y=(tea?28:17)+rand()*28;
            if(!tea)stroke(x-6,y,X,Y,1.85,'#ac8e6e');
            for(let k=0;k<8;k++){
                const u=X+rand()*22-11,v=Y+rand()*(tea?98:51)-9;
                const light=Math.floor(119+rand()*87+42*(1-v/128));
                pen.fillStyle='rgb('+light+','+light+','+light+')';pen.beginPath();pen.ellipse(u,v,4+rand()*6,3+rand()*3,rand()*3,0,TAU);pen.fill();
            }
        }
    }
    const map=new T.CanvasTexture(c);map.minFilter=T.LinearMipMapLinearFilter;filterMap(map);cropTiles.set(key,map);
    const g=new T.BufferGeometry(),pos=[],uv=[];
    for(const k of [-1,1])for(const [x,y] of [[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]]){
        pos.push(x,y,k*(1-y));uv.push((x+1)*.5,y);
    }
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();geometryLibrary[key]=g;return key;
}
function* growFields(cx,cz,local,batch,painter){
    const eco=quality==='eco',range=eco?58:88,sites=[];
    for(const p of local.cover){
        if(p.kind!=='farm'||!visibleBounds(p.bounds,cx,cz,range))continue;
        const plan=fieldPlan(p),{kind,gap,dx,dz}=plan;if(kind==='fallow')continue;
        const orchard=kind==='orchard',hedge=kind==='tea'||kind==='vine';
        if(!orchard&&!hedge&&(!highMode||eco))continue;
        const pitch=gap||5.5,step=orchard?6.6:hedge?6.2:3.9,u=cx*dx+cz*dz,v=cz*dx-cx*dz;
        const reach=range*(orchard||hedge?1:.85);
        for(let j=Math.ceil((v-reach)/pitch);j*pitch<=v+reach;j++){
            yield;
            for(let i=Math.ceil((u-reach)/step);i*step<=u+reach;i++){
                const x=i*step*dx-j*pitch*dz,z=i*step*dz+j*pitch*dx,d=(x-cx)**2+(z-cz)**2;
                if(d>reach*reach||!insidePolygon(x,z,p)||!local.canPlant(x,z,orchard?1.55:hedge?.75:.42,p))continue;
                if(hedge&&[-3.1,-1.55,1.55,3.1].some(o=>!insidePolygon(x+dx*o,z+dz*o,p)||!local.canPlant(x+dx*o,z+dz*o,.63,p)))continue;
                const road=routeDistanceSquared(x,z,local.routeSegments);
                if(road>(orchard?39:hedge?25:17)**2)continue;
                sites.push({x,z,plan,rank:d+1.6*road});
            }
        }
    }
    sites.sort((a,b)=>a.rank-b.rank);const used=Math.min(sites.length,eco?148:highMode?450:260);
    for(let i=0;i<used;i++){
        if(i%36===0)yield;
        const {x,z,plan:{kind,dx,dz,dormant,green,climate,season}}=sites[i],rand=siteRandom(x,z),y=surfaceHeight(x,z),a=Math.atan2(-dz,dx);
        const zone=regionAt(...route.unproject(x,z),rawHeight(x,z),climate,season);
        const dry=zone.high||zone.dry||dormant&&!zone.tropic;
        if(kind==='orchard'){
            const h=2.1+rand()*.95;
            batch.add('trunk',x,y+h*.33,z,.13,h*.78,.13,0x76513b,a);
            batch.add('leaf',x,y+h*.86,z,1.52,h*.46,1.46,dry?0x79824c:rand()<.5?green:0x7d9835,rand()*TAU);
            painter.shadow(x,z,3.8,3.5);
        }else if(kind==='vine'||kind==='tea'){
            const tea=kind==='tea',h=tea?1.06:dry?1.42:1.58,shade=rand()>.49?green:tea?0x609237:dry?0x98884c:0x748e31;
            const low=surfaceHeight(x-dx*3.1,z-dz*3.1),high=surfaceHeight(x+dx*3.1,z+dz*3.1);
            batch.add(hedgeModel(kind),x,(low+high)*.5-.09,z,3.1,h*(.95+rand()*.1),tea?.78:.39,shade,a,false,(high-low)*.5);
            painter.shadow(x,z,3.7,1.93);
        }else{
            const h=kind==='corn'&&!dry?1.83:kind==='grain'&&!dry?.88:kind==='rice'?.59:.31;
            batch.add('grassTuft',x,y-.05,z,kind==='pasture'?.53:1.75,h*(.78+rand()*.47),.78,dry?0xb79851:green,a);
        }
    }
    local.detailCounts.crops=used;
}
// Simple, folded blades. Shared by ferns and sedges; no planes laid on the ground.
function rosette(key){
    if(geometryLibrary[key])return;
    const pos=[],fern=key==='fern';
    for(let i=0;i<(fern?6:5);i++){
        const a=i*2.39996,r=.54+.44*Math.cos(i*1.7),v=(x,h,w)=>[x*Math.cos(a)-w*Math.sin(a),h,x*Math.sin(a)+w*Math.cos(a)];
        const root=v(.05,0,0),tip=v(fern?.92:.2+r*.46,fern?.38+r*.32:.6+r*.45,0),ridge=v(fern?.45:.14,.58+r*.24,0);
        for(const k of [-1,1]){
            const edge=v(fern?.45:.14,.48+r*.24,k*(fern?.119:.046));
            for(const tri of [[root,ridge,edge],[edge,ridge,tip]]){
                if(k<0)tri.reverse();for(const p of tri)pos.push(...p);
            }
        }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();geometryLibrary[key]=g;
}
// Walk the original way at metre intervals, clipping work (not the phase) to the patch.
function* waySamples(points,cx,cz,reach,step){
    let chain=0;
    for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],L=Math.hypot(b.x-a.x,b.z-a.z);if(L<.01)continue;
        const dx=(b.x-a.x)/L,dz=(b.z-a.z)/L,along=(cx-a.x)*dx+(cz-a.z)*dz;
        const lo=Math.max(0,along-reach),hi=Math.min(L,along+reach);
        for(let j=Math.ceil((chain+lo)/step);j*step<chain+hi;j++){
            const s=j*step-chain,x=a.x+dx*s,z=a.z+dz*s;
            if((x-cx)**2+(z-cz)**2<reach**2)yield {x,z,dx,dz};
        }
        chain+=L;
    }
}
function siteRandom(x,z){return rndFactory(Math.imul(Math.round(31*x),73856093)^Math.imul(Math.round(31*z),19349663)^0x34ac571);}
function* bankDetails(cx,cz,local,batch,painter){
    const region=local.habitat.region,eco=quality==='eco',stony=region.high||region.dry||local.habitat.kind==='mountain';
    const near=eco?70:85;let count=0;
    const sources=[];
    for(const p of local.water)if(visibleBounds(p.bounds,cx,cz,near))for(const points of p.rings)sources.push({points,p,r:0});
    for(const p of local.rivers)if(visibleStream(p.tags)&&visibleBounds(p.bounds,cx,cz,near))sources.push({points:p.points,p,r:streamWidth(p.tags)*.5});
    const pen=painter.canvas.getContext('2d'),scale=painter.canvas.width/CONFIG.worldSize;
    for(const {points,p,r} of sources){
        if(['basin','pool','swimming_pool','fountain'].includes(p.tags.water)||p.tags.covered==='yes')continue;
        let sample=0;
        for(const v of waySamples(points,cx,cz,near+r,eco?3:1.55)){
            if((sample++&15)===0)yield;
            const {dx,dz}=v,rand=siteRandom(v.x,v.z),a=rand()*TAU;
            const sign=r?(rand()<.5?1:-1):insidePolygon(v.x-dz*.28,v.z+dx*.28,p)?-1:1;
            const nx=-dz*sign,nz=dx*sign,x=v.x+nx*r,z=v.z+nz*r;
            if(r&&local.water.some(w=>insidePolygon(x,z,w)))continue;
            if(!r&&local.rivers.some(w=>!visibleStream(w.tags)?false:visibleBounds(w.bounds,x,z,2)&&w.points.some((b,i)=>i&&pointLineDistanceSquared(x,z,w.points[i-1],b)<2.25)))continue;
            if(!r&&!insidePolygon(x-nx*.45,z-nz*.45,p))continue;
            const bare=local.cover.some(w=>['sand','asphalt','paving'].includes(w.kind)&&insidePolygon(x+nx,z+nz,w));
            if(local.habitat.dense&&p.tags.water==='river'&&rand()<.75)continue;
            const patch=Math.sin(.21*x-.31*z)+Math.cos(.16*z+.073*x);
            const rocky=stony||patch<-.31||local.habitat.dense;
            const garden=!rocky&&!bare&&patch>.15&&(!region.cold||region.phase!=='winter');
            // Pads are ink in the water mask. No second coincident water plane.
            if(!r&&garden&&region.phase!=='winter'&&['lake','pond','oxbow'].includes(p.tags.water)&&rand()<.62){
                pen.save();for(let i=0;i<8;i++){
                    const u=x-nx*(1+rand()*2)+dx*(rand()-.5)*1.5,w=z-nz*(1+rand()*2)+dz*(rand()-.5)*1.5;
                    if(!insidePolygon(u,w,p)||!local.canPlant(u,w,.14,p))continue;
                    pen.fillStyle=i===0?'#edf1b0':i%2?'#659343':'#477e47';pen.beginPath();pen.arc((u-cx)*scale+pen.canvas.width/2,(w-cz)*scale+pen.canvas.height/2,(.1+.14*rand())*scale,0,5.6);pen.fill();
                }pen.restore();
            }
            if(bare||rand()>(rocky?.71:.88))continue;
            for(let i=0;i<(garden?2:1);i++){
                const along=(rand()-.5)*1.42,off=.11+rand()*.63,u=x+nx*off+dx*along,w=z+nz*off+dz*along;
                if(!local.canPlant(u,w,.42))continue;
                const y=surfaceHeight(u,w);
                if(rocky||!garden&&i===0){
                    const size=(.19+rand()**2*.55)*(stony?1.18:1);stoneShape();
                    batch.add('shale',u,y-size*.13,w,size,size*(.54+rand()*.54),size*.75,rand()<.5?0x797764:0x938577,a+i);
                }else{
                    rosette('sedge');const h=.62+rand()*.62;
                    batch.add('sedge',u,y-.07,w,.67,h,.73,region.phase==='winter'||region.dry?0xb5a253:i?0x819735:0x557a36,a+i);
                }
                count++;if(count>=(eco?70:260))break;
            }
            if(count>=(eco?70:260))break;
        }
        if(count>=(eco?70:260))break;
    }
    local.detailCounts.bank=count;
}
// Do not displace terrain vertices or GPS samples. Read the actual grade and
// cover on both sides; a near slope gets ridges, sand gets low wind ripples.
function* groundRelief(cx,cz,local,batch,painter){
    const eco=quality==='eco',mount=local.mountain,step=mount?3.35:6.5,reach=eco?66:90;
    let n=0,iter=0;
    // Limit the costly 3D clusters to a stable corridor; retain the
    // existing far geology. Chainage, not the current patch, seeds each ledge.
    if(mount){
        const start=Math.max(0,Math.floor((visualDistance-58)/3.2)),end=Math.min(route.length,visualDistance+96);
        for(let i=start;i*3.2<end;i++){
            if(i%6===0)yield;
            const a=route.at(i*3.2),b=route.at(i*3.2+.65),len=Math.hypot(a.x-b.x,a.z-b.z);if(len<.01)continue;
            const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
            for(const sign of [-1,1]){
                const rand=siteRandom(i,sign*611);if(rand()>.74)continue;
                const off=sign*(3+rand()*5.6),x=a.x-dz*off,z=a.z+dx*off;
                const cover=local.cover.find(p=>insidePolygon(x,z,p));
                if(cover&&cover.kind!=='rock'&&cover.tags.natural!=='scree')continue;
                if(!cover&&!local.habitat.alpine&&rawHeight(x,z)<mount.line-440)continue;
                const {steep,angle}=mountainSlope(x,z);if(steep<.31)continue;
                const r=Math.min(Math.abs(off)*.33,.58+rand()*1.23),h=r*clamp(steep*1.35,.49,1.32);
                if(!mountainClear(local,x,z,r*1.54))continue;
                const y=surfaceHeight(x,z);mountainShape('talus',true);
                batch.add('talus',x,y-.08*h,z,1.24*r,h,r*.73,mount.stones[i%4],angle);n++;
                painter.shadow(x,z,3.8*r,2.4*r);
            }
        }
    }
    const cells=mountainCells(cx,cz,step,reach,false);
    for(const [i,j] of cells){
            if((iter++&31)===0)yield;
            const rand=siteRandom(i,j),x=(i+rand())*step,z=(j+rand())*step;
            if((x-cx)**2+(z-cz)**2>reach**2)continue;
            const land=local.cover.find(p=>insidePolygon(x,z,p)),kind=land?.kind;
            const stone=kind==='rock'||kind==='gravel'&&land.tags.natural==='scree';
            if(!stone&&kind!=='wood'&&kind!=='sand'&&!(mount&&!land))continue;
            const y=surfaceHeight(x,z),dx=surfaceHeight(x+1,z)-surfaceHeight(x-1,z),dz=surfaceHeight(x,z+1)-surfaceHeight(x,z-1),grade=Math.hypot(dx,dz)*.5;
            const band=Math.sin(.33*y+.078*x-.18*z)+.48*Math.sin(.28*z+.09*x);
            if(kind==='sand'||kind==='wood'){
                if(band<.2||rand()>.48||!local.canPlant(x,z,.67,land))continue;
                if(routeDistanceSquared(x,z,local.routeSegments)>19**2)continue;
                const moss=kind==='wood';if(moss&&(local.habitat.region.dry||grade>.59))continue;
                stoneShape();const size=.42+rand()*.62;
                batch.add('shale',x,y-.025,z,size,moss?.18:.12,size*.54,moss?0x657437:0xd9b57a,Math.atan2(dx,dz));
            }else{
                if(grade<(stone?.17:.48)||band<(stone?-.51:.52))continue;
                if(routeDistanceSquared(x,z,local.routeSegments)>23**2)continue;
                if(mount&&routeDistanceSquared(x,z,local.routeSegments)<10**2)continue;
                const r=(.54+rand()*1.12)*(kind==='gravel'?.87:1.36),h=r*(.56+.94*grade);
                if(!local.canPlant(x,z,r*1.52,undefined,true)||routeDistanceSquared(x,z,local.routeSegments)<(r*1.55+1.1)**2)continue;
                if(local.water.some(p=>insidePolygon(x,z,p))||local.buildings.some(p=>insidePolygon(x,z,p)))continue;
                const shade=mount?.stones||[0x978777,0x776659,0xa99889,0x837467];
                stoneShape();const seam=Math.atan2(dx,dz),c=shade[Math.floor(rand()*4)];
                batch.add('shale',x,y-h*.09,z,r*1.39,h,r*.73,c,seam);
                if(mount&&r>.91&&grade>.51){
                    const u=x+.53*r*Math.cos(seam),v=z-.53*r*Math.sin(seam);
                    batch.add('shale',u,surfaceHeight(u,v)+h*.21,v,r*.87,h*.95,r*.49,shade[1],seam+.22);
                }
                painter.shadow(x,z,3.8*r,2.4*r);
            }
            if(++n>=(eco?36:mount?90:64))break;

    }
    local.detailCounts.relief=n;
}
function* landscapeDetails(group,cx,cz,local,batch,painter){
    local.detailCounts={};
    yield* growFields(cx,cz,local,batch,painter);
    yield* bankDetails(cx,cz,local,batch,painter);
    yield* groundRelief(cx,cz,local,batch,painter);
    yield* mappedStructures(group,cx,cz,local,batch,painter);
}
