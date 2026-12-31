// Local context, not a geographical lookup table. Never modify the source GPS.
function coverKind(t){
    const named=({sand:'sand',beach:'sand',bare_rock:'rock',scree:'gravel',shingle:'gravel',glacier:'snow',
        grassland:'grass',heath:'scrub',scrub:'scrub',wood:'wood',fell:'rock',mud:'dirt',wetland:'scrub'})[t.natural];
    const use=({forest:'wood',meadow:'grass',grass:'grass',farmland:'farm',farmyard:'dirt',pasture:'farm',plant_nursery:'farm',
        recreation_ground:'grass',orchard:'farm',vineyard:'farm',flowerbed:'grass',construction:'dirt'})[t.landuse];
    const material=({dirt:'dirt',mud:'dirt',earth:'dirt',ground:'dirt',grass:'grass',sand:'sand',gravel:'gravel',fine_gravel:'gravel',
        concrete:'paving',sett:'paving',paving_stones:'paving',paved:'paving',asphalt:'asphalt',rock:'rock',pebblestone:'gravel'})[t.surface];
    const kind=(t.landuse==='meadow'&&/pasture|grazing/.test(t.meadow||'')?'farm':null)||material||named||use||(['park','garden','pitch'].includes(t.leisure)?'grass':t.amenity==='parking'?'asphalt':null);
    return typeof kind==='string'?kind:null;
}
function streamWidth(t){return widthMetres(t.width)??({river:14,canal:7,stream:1.75,ditch:.8,drain:1.1}[t.waterway]||2);}
function visibleStream(t){return !['yes','culvert','building_passage'].includes(t.tunnel)&&t.location!=='underground'&&!(Number(t.layer)<0);}
function habitatAt(local,cx,cz){
    const area=b=>Math.max(0,Math.min(cx+205,b.maxX)-Math.max(cx-205,b.minX))*Math.max(0,Math.min(cz+205,b.maxZ)-Math.max(cz-205,b.minZ));
    const built=local.buildings.filter(b=>area(b.bounds)>16&&!/^(garage|garages|shed|roof|carport|hut)$/.test(b.tags.building));
    const tall=built.filter(b=>+b.tags['building:levels']>=4||parseFloat(b.tags.height)>12||['apartments','commercial','office','hotel','retail'].includes(b.tags.building));
    const urbanWay=local.roads.filter(w=>/^(primary|secondary|tertiary|pedestrian|residential|living_street)$/.test(w.tags.highway)).length;
    const streets=local.roads.filter(w=>w.tags.highway==='residential').length;
    const covers=local.cover;
    const weight=p=>area(p.bounds);
    const park=local.green.some(p=>{
        if(!['garden','park'].includes(p.tags.leisure))return false;
        if(insidePolygon(cx,cz,p))return true;
        if(weight(p)<5000)return false;
        let hits=0;
        for(const offset of [-36,0,36,72]){
            const q=route.at(visualDistance+offset);
            for(const [x,z] of [[0,0],[12,0],[-12,0],[0,12],[0,-12]])if(insidePolygon(q.x+x,q.z+z,p))hits++;
        }
        return hits>=3||p.tags.leisure==='park'&&weight(p)>42000&&built.length<30&&local.roads.filter(w=>isWalking(w.tags)).length>urbanWay*2;
    });
    let min=Infinity,max=-Infinity,forest=0,rock=0,fields=0,grass=0;
    // Area by sampling, not by sum of overlapping bounding boxes. Includes holes.
    for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
        const x=cx+i*46,z=cz+j*46,h=rawHeight(x,z);min=Math.min(min,h);max=Math.max(max,h);
        const ground=covers.find(p=>insidePolygon(x,z,p));
        if(ground?.kind==='wood')forest++;
        if(ground?.kind==='grass')grass++;
        if(ground?.kind==='farm')fields++;
        if(['snow','rock','gravel'].includes(ground?.kind))rock++;
    }
    let climate='unknown',season='neutral',needle=0,broad=0;
    for(const p of [...covers,...local.green,...local.roads].sort((a,b)=>weight(a)-weight(b))){
        const t=p.tags;
        if(['cold','temperate','tropical','arid'].includes(t.climate))climate=t.climate;
        if(['summer','autumn','winter','spring','wet','dry'].includes(t.season))season=t.season;
        if(t.leaf_type==='needleleaved'||t.wood==='coniferous')needle+=weight(p);
        if(t.leaf_type==='broadleaved'||t.wood==='deciduous')broad+=weight(p);
    }
    const relief=max-min,altitude=rawHeight(cx,cz),lat=Math.abs(route.unproject(cx,cz)[0]);
    const skyline=built.filter(b=>+b.tags['building:levels']>=4||parseFloat(b.tags.height)>12).length;
    const dense=skyline>=8||tall.length>=Math.max(6,built.length*.19)||built.length>85&&urbanWay>36&&streets<urbanWay*.52;
    const kind=park?'park':forest>35?'forest':dense?'city':built.length>7?'village':relief>82||rock>23&&altitude>900?'mountain':
        forest>10||local.trees.length>20&&grass>12?'forest':grass>33&&local.benches.length>2?'park':'open';
    const alpine=altitude>Math.max(650,3450-lat*33)&&relief>45;
    const conifer=needle+broad>0?needle/(needle+broad):climate==='tropical'?.015:climate==='cold'||alpine?.85:clamp(.05+Math.max(0,lat-41)*.01+Math.max(0,altitude-350)*.0004,.05,.83);
    const canopy=clamp(kind==='forest'?.9:alpine||climate==='arid'?.025:kind==='park'?.58:kind==='city'?.08:fields>25?.09:kind==='village'?.34:.24,0,1);
    return {kind,dense,season,climate,conifer,canopy,relief,altitude,alpine,forest,fields};
}
function indexGround(local,cx,cz){
    const bins=new Map(),cell=16;
    const key=(x,z)=>Math.floor(x/cell)*65536+Math.floor(z/cell);
    function index(item,b,r){
        const left=Math.max(b.minX-r,cx-275),right=Math.min(b.maxX+r,cx+275),top=Math.max(b.minZ-r,cz-275),bottom=Math.min(b.maxZ+r,cz+275);
        for(let x=Math.floor(left/cell);x<=Math.floor(right/cell);x++)for(let z=Math.floor(top/cell);z<=Math.floor(bottom/cell);z++){
            const k=x*65536+z;if(!bins.has(k))bins.set(k,[]);bins.get(k).push(item);
        }
    }
    for(const p of [...local.buildings,...local.water])index({p},p.bounds,0);
    for(const p of local.cover)if(!['wood','grass','scrub'].includes(p.kind))index({p,mineral:p.kind==='rock'||p.kind==='gravel'},p.bounds,0);
    function line(a,b,r,owner){index({a,b,r,owner},boundsOf([a,b]),r+3);}
    for(const w of [...local.roads,...local.rivers]){
        if(w.tags.highway?!showRoad(w.tags):!visibleStream(w.tags))continue;
        if(w.rings){index({p:w,owner:w},w.bounds,0);continue;}
        const width=w.tags.highway?roadWidth(w.tags):streamWidth(w.tags);
        for(let i=1;i<w.points.length;i++)line(w.points[i-1],w.points[i],width/2,w);
    }
    for(const s of local.routeSegments)line(s.a,s.b,.78,null);
    return (x,z,r=0,except=undefined,stone=false)=>{
        const items=bins.get(key(x,z));if(!items)return true;
        for(const v of items){
            if((except&&(v.owner===except||v.p===except))||(stone&&v.mineral))continue;
            if(v.p?insidePolygon(x,z,v.p):pointLineDistanceSquared(x,z,v.a,v.b)<(v.r+r)**2)return false;
        }
        return true;
    };
}
// Local approximation for missing tags, not a weather report. Use route
// coordinates (including hemisphere) and DEM. Never infer snow from a date.
const regionMonth=new Date().getUTCMonth();
function regionAt(lat,lon,height,climate,season,month=regionMonth){
    const a=Math.abs(lat),belt=a+Math.max(0,height-450)*.006;
    const desert=(lat>18&&lat<29&&lon>-15&&lon<55)||(lat< -21&&lat> -30&&lon>118&&lon<140)||
        (lat>31&&lat<36&&lon> -116&&lon< -110)||(lat< -19&&lat> -26&&lon> -71&&lon< -68);
    const zone=climate&&climate!=='unknown'?climate:belt>59?'cold':desert&&height<1600?'arid':belt<22?'tropical':'temperate';
    const explicit=season&&season!=='neutral';
    const phase=explicit?season:zone==='tropical'||zone==='arid'?'neutral':['winter','spring','summer','autumn'][Math.floor(((month+(lat<0?7:1))%12)/3)];
    const high=height>clamp(3950-a*40,450,3900),dry=zone==='arid'||phase==='dry',cold=zone==='cold'||high,tropic=zone==='tropical'&&!high;
    const cover=high?.18:dry?.44:cold?.72:tropic?1.18:1;
    const grass=dry?[0xb3a455,0xc0ad57,0xa89851]:cold?[0x728451,0x82934f,0x749461]:tropic?[0x53832c,0x81b636,0x43894b]:
        phase==='autumn'?[0x98833c,0xb39743,0x838437]:phase==='winter'?[0x758644,0x92a354,0x6a873e]:phase==='spring'?[0x7baa32,0x9abe47,0x6a9c29]:[0x759c31,0x94b637,0x65942c,0x94af43,0x729535];
    return {zone,phase,high,cold,dry,tropic,grass,cover:cover*(phase==='winter'?(explicit?.26:.82):phase==='wet'?1.1:1)};
}
function prepareHabitat(local,cx,cz){
    local.cover=environment.cover.filter(p=>visibleBounds(p.bounds,cx,cz,265)).sort((a,b)=>{
        const area=p=>(p.bounds.maxX-p.bounds.minX)*(p.bounds.maxZ-p.bounds.minZ);
        return area(a)-area(b);
    });
    local.habitat=habitatAt(local,cx,cz);
    const h=local.habitat;
    h.region=regionAt(...route.unproject(cx,cz),h.altitude,h.climate,h.season);
    h.climate=h.region.zone;
    if(h.region.high||h.region.dry)h.canopy*=h.region.high?.1:.28;
    local.canPlant=indexGround(local,cx,cz);
}
