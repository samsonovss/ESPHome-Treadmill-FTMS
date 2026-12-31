// Fixed world cells, explicit OSM trees first, additional planting on eligible land.
function* createHybridFlora(cx,cz,local,painter,batch){
    const eco=quality==='eco',h=local.habitat,forest=h.kind==='forest',park=h.kind==='park';
    const cap=local.ultraFar?(forest?488:405):eco?185:forest?365:310,range=local.ultraFar?249:eco?155:216,cells=new Set(),trees=[];
    const seed=(x,z)=>Math.imul(Math.round(x*13),73856093)^Math.imul(Math.round(z*13),19349663)^9876543;
    const cover=(x,z)=>local.cover.find(p=>insidePolygon(x,z,p));
    function plant(x,z,tags,real=false){
        const d=(x-cx)**2+(z-cz)**2,k=Math.round(x/2.5)*65536+Math.round(z/2.5);
        if(cells.has(k)||d>range**2||!local.canPlant(x,z,real?.18:.92))return;
        cells.add(k);trees.push({x,z,tags,d,real});
    }
    for(const p of local.trees)plant(p.x,p.z,p.tags,true);
    // Do not re-seed all trees when a moving patch changes habitat class.
    const grid=6.6;
    for(let i=Math.floor((cx-range)/grid);i<=(cx+range)/grid;i++)for(let j=Math.floor((cz-range)/grid);j<=(cz+range)/grid;j++){
        if(j%32===0)yield;
        const rand=rndFactory(seed(i,j)),x=(i+.08+rand()*.84)*grid,z=(j+.08+rand()*.84)*grid;
        const land=cover(x,z),tags=land?.tags||{};
        if(tags.leisure==='pitch'||tags.landuse==='flowerbed')continue;
        const density=land?.kind==='wood'?.97:land?.kind==='scrub'?.34:land?.kind==='grass'?(tags.leisure==='park'?.52:tags.landuse==='meadow'?.037:.12):
            land||h.dense||h.alpine?0:h.canopy*(park?.37:forest?.92:.45);
        const factor=land?.kind==='wood'?1:h.region.high?.08:h.region.dry?.38:1;
        const spacing=land?.kind==='wood'?1:tags.leisure==='park'?.68:land?.kind==='scrub'?.72:.54;
        if(rand()<density*factor*spacing)plant(x,z,tags);
    }
    const green=h.season==='autumn'?[0xb4442b,0xe59432,0xc69b37,0x9a6928,0x9e953a]:h.season==='dry'?[0x717838,0x80873e,0x999148,0x6a7640,0x889749]:[0x407936,0x568b3c,0x689b43,0x77aa49,0x498839];
    const pine=[0x174d40,0x256046,0x30714d,0x438058];
    function emit(p,batch,painter){
        const {x,z,d,tags:t}=p,rand=rndFactory(seed(x,z)),y=surfaceHeight(x,z),near=d<(eco?32:55)**2,mid=d<(eco?61:102)**2;
        // A neighbouring polygon entering the 512 m patch must not turn a
        // standing oak into a spruce. Use this cell's own tags and DEM only.
        const [latitude,lon]=route.unproject(x,z),lat=Math.abs(latitude),elevation=rawHeight(x,z);
        // Use the tree's own cell, not a newly entering neighbouring polygon.
        const site=regionAt(latitude,lon,elevation,t.climate,t.season);
        const odds=site.high?.91:site.tropic?.015:site.cold?.81:site.dry?.055:
            clamp(.05+Math.max(0,lat-41)*.01+Math.max(0,elevation-350)*.0004,.05,.83);
        const species=treeHabit(t,site,x,z);
        const needle=species==='pine'||species==='fir'||!species&&(t.leaf_type==='needleleaved'||t.wood==='coniferous'||
            (t.leaf_type!=='broadleaved'&&t.wood!=='deciduous'&&rand()<odds));
        const woodland=t.natural==='wood'||t.landuse==='forest';
        const stature=site.high?.55:site.dry?.72:site.cold?.88:site.tropic?1.19:1;
        // A separate stream keeps morphology independent from placement, LOD and patch order.
        const habit=rndFactory(seed(x,z)^0x37bea911),age=habit(),shape=habit(),air=habit();
        const slender=species==='slim'||species==='fir'||!species&&shape<.23&&!site.dry,spread=species==='wide'||species==='pine'||!species&&(shape>.72||site.dry);
        const scale=highMode?(.78+.36*age)*(slender?1.13:spread?.92:1):1;
        const height=clamp(p.real&&parseFloat(t.height)||((woodland?7.2:5.1)+rand()*(woodland?6.4:4.7))*(needle?1.19:1)*stature*scale*(species==='slim'?1.26:species==='palm'?1.14:woodland&&age>.91&&!site.high?1.18:1),2.7,30);
        const girth=highMode?(needle?.76+.43*shape:slender?.61:spread?1.18:.85+.25*age):1;
        const width=clamp(p.real&&parseFloat(t['diameter_crown'])/2||height*(needle?.228:site.dry?.48:site.tropic?.36:.325)*girth,.72,6.1);
        const trunk=clamp(height*(highMode?.014+.011*age:.024),.095,.42);
        const tint=Math.floor(rand()*green.length),a=rand()*TAU;
        if(!batch){
            if(highMode){painter.shadow(x,z,width*2.35,width*2.12);painter.shadow(x,z,trunk*8,trunk*8);}
            return;
        }
        if(species==='palm'){
            palmFan();const r=clamp(width*.93,1.3,4.1),top=height-r*.4,w=clamp(height*.016,.105,.25);
            batch.add('trunk',x,y+top/2-.08,z,w,top+.16,w,0x846442,a);
            batch.add('palmFan',x,y+top,z,r,r,r,site.dry?0x9ca645:[0x569537,0x7ab53c,0x418339][tint%3],a);
            return;
        }
        if(highMode){highTree(batch,painter,x,y,z,height,width,trunk,needle,tint,a,local.ultraFar?d*.69:d,site,habit,slender,spread,air,local.ultraFar);return;}
        batch.add('trunk',x,y+height*.269-.1,z,trunk,height*.555+.28,trunk,0x72503a,a);
        if(needle){
            const n=near?4:mid?3:1;
            for(let j=0;j<n;j++){
                const f=n===1?0:j/(n-1),r=width*(1-.5*f),top=n===1?1:.63+.37*f;
                const size=height*(n===1?.79:.46-.108*f);
                batch.add(near?'spruce':'pine',x,y+height*top-size/2,z,r,size,r,pine[n===1?1:Math.round(f*3)],a+j*.84);
            }
        }else{
            const n=near?eco?3:6:mid?3:1;
            for(let j=0;j<n;j++){
                const alpha=a+j*2.39996,rr=j?width*(.36+rand()*.27):0;
                const q=n===1?1:j===0?.74:.46+rand()*.27;
                const size=width*q,v=j?height*(.52+rand()*.295):height*.73;
                const color=green[j&&j%3===0?(tint+2)%green.length:tint];
                batch.add(near&&!eco&&d<28**2&&j<3?'foliage':near?'round':'leaf',x+Math.cos(alpha)*rr,y+v,z+Math.sin(alpha)*rr,size,size*(.85+rand()*.32),size*.94,color,alpha);
            }
        }
    }
    local.canopy={points:trees,cap,standard:forest?365:310,emit};
    if(highMode&&!eco)yield* treeContacts(local.canopy,painter);
    // Understorey is independent of route chainage; no second shrub strip.
    yield* understorey(cx,cz,local,batch,painter);
    if(highMode)return Math.min(trees.length,cap);
    const end=Math.min(route.length,visualDistance+(eco?90:155));
    for(let i=Math.max(0,Math.floor((visualDistance-72)/2));i*2<end;i++){
        const s=i*2,p=roadPoint(s),q=roadPoint(s+.6),dx=q.x-p.x,dz=q.z-p.z,L=Math.hypot(dx,dz)||1;
        const rand=rndFactory(Math.imul(i+3,1743953)^0x3f815);
        for(const side of [-1,1]){
            const offset=side*(1.55+rand()*3.8),x=p.x-dz/L*offset,z=p.z+dx/L*offset;
            if(!local.canPlant(x,z,.58))continue;
            const land=cover(x,z);
            if(land?.tags.leisure==='pitch'||!land&&(h.alpine||h.dense||h.kind==='open'))continue;
            const y=surfaceHeight(x,z),a=rand()*TAU;

            if((park||h.kind==='village')&&rand()<.13&&Math.abs(offset)>3.3&&land?.tags.landuse!=='meadow'){
                batch.add('trunk',x,y+1.64,z,.125,3.55,.125,0x75513c);
                for(let j=0;j<(eco?2:5);j++){
                    const ang=j*2.399+a,r=j?.89:0;
                    batch.add('round',x+Math.cos(ang)*r,y+3.46+rand()*1.14,z+Math.sin(ang)*r,1.26,1.44,1.21,green[Math.floor(rand()*5)],ang);
                }
            }else if(!eco&&h.season!=='winter'&&rand()<.52){
                for(let j=0;j<6;j++){
                    const u=x+rand()*.64-.32,v=z+rand()*.64-.32,size=.09+rand()*.15;
                    batch.add('pine',u,y+size*.4,v,.049,size,.047,0x679436,a);
                    if(!forest&&j%2)batch.add('leaf',u,y+size*.88,v,.061,.041,.067,[0xffce44,0xffeee0,0xf18a71][j%3]);
                }
            }
        }
    }
    return Math.min(trees.length,cap);
}
