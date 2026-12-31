// Sport Scenic World V120 · roads
function widthMetres(v){
    if(v==null)return null;
    const text=String(v).trim().toLowerCase().replace(',','.');
    const m=text.match(/^(\d+(?:\.\d+)?)\s*(m|metres?|meters?|ft|feet|'|cm)?(?:\s*(\d+(?:\.\d+)?)\s*")?$/);
    if(!m)return null;
    const value=Number(m[1]),unit=m[2];
    const w=unit==='cm'?value/100:['ft','feet',"'"].includes(unit)?value*.3048+Number(m[3]||0)*.0254:value;
    return w>=.3&&w<=60?w:null;
}
function roadWidth(tags){
    const explicit=widthMetres(tags.width)??widthMetres(tags['width:carriageway'])??widthMetres(tags.est_width);
    if(explicit!=null)return explicit;
    const widths=String(tags['width:lanes']||'').split('|').map(widthMetres);
    if(widths.every(Boolean))return Math.min(60,widths.reduce((a,b)=>a+b,0));
    if(!isWalking(tags)&&/^[1-9]$/.test(tags.lanes||''))return Number(tags.lanes)*(/^(motorway|trunk|primary)/.test(tags.highway)?3.5:3.1);
    if(tags.segregated==='yes'&&isWalking(tags))return 4.2;
    const width={motorway:12,trunk:10,primary:9,secondary:8,tertiary:7,residential:6,living_street:5,unclassified:5,
        service:3.8,track:3,pedestrian:4,cycleway:2.8,footway:2.3,path:1.8,steps:1.8}[tags.highway]??3.4;
    return tags.oneway==='yes'&&!isWalking(tags)?Math.min(width,5):width;
}

// The vegetation sampler is seeded and order-dependent. Keep its original
// exclusion radii so rendering new kerbs cannot reshuffle unrelated trees.
function vegetationRoadWidth(tags){
    const w=parseFloat(tags.width);
    if(Number.isFinite(w))return clamp(w,1,30);
    return {motorway:16,trunk:14,primary:12,secondary:10,tertiary:8,residential:6,living_street:5,
        service:4,pedestrian:4,cycleway:2.8,footway:2.3,path:1.8}[tags.highway]??3;
}
function showRoad(tags){
    return !['construction','proposed','abandoned'].includes(tags.highway)&&tags.tunnel!=='yes'&&
        tags.location!=='underground'&&!(Number(tags.layer)<0);
}
function isWalking(tags){
    return [
        "footway",
        "path",
        "pedestrian",
        "cycleway",
        "steps"
    ].includes(tags.highway);
}

function visibleRouteSegments(cx,cz,r){
    return route.segments.filter(seg=>
        Math.max(seg.a.x,seg.b.x)>=cx-r&&
        Math.min(seg.a.x,seg.b.x)<=cx+r&&
        Math.max(seg.a.z,seg.b.z)>=cz-r&&
        Math.min(seg.a.z,seg.b.z)<=cz+r
    );
}

function routeDistanceSquared(x,z,segments){
    let result=Infinity;
    for(const seg of segments){
        const a=seg.a;
        const b=seg.b;
        const dx=b.x-a.x;
        const dz=b.z-a.z;
        const t=clamp(
            ((x-a.x)*dx+(z-a.z)*dz)/
            (dx*dx+dz*dz),
            0,
            1
        );
        const d=
            (x-a.x-dx*t)**2+
            (z-a.z-dz*t)**2;
        if(d<result) result=d;
        if(result<.01) break;
    }
    return result;
}

function groundPainter(cx,cz,local){
    const eco=quality==="eco";
    const resolution=eco?1024:2048;
    const size=CONFIG.worldSize;
    const half=size/2;
    const scale=resolution/size;
    const left=cx-half;
    const top=cz-half;
    const canvas=workerMode?new OffscreenCanvas(resolution,resolution):document.createElement("canvas");
    canvas.width=resolution;
    canvas.height=resolution;
    const c=canvas.getContext("2d",{
        alpha:false,willReadFrequently:true
    });
    const x=p=>(p.x-left)*scale;
    const y=p=>(p.z-top)*scale;
    function polygonPath(poly){
        c.beginPath();
        for(const ring of poly.rings){
            if(ring.length<3) continue;
            c.moveTo(x(ring[0]),y(ring[0]));
            for(let i=1;i<ring.length;i++){
                c.lineTo(x(ring[i]),y(ring[i]));
            }
            c.closePath();
        }
    }
    function strokeLine(points,width,color,dash=null){
        if(points.length<2) return;
        c.beginPath();
        c.moveTo(x(points[0]),y(points[0]));
        for(let i=1;i<points.length;i++){
            c.lineTo(x(points[i]),y(points[i]));
        }
        c.lineJoin="round";
        c.lineCap="round";
        c.lineWidth=width*scale;
        c.strokeStyle=color;
        if(dash){
            c.setLineDash(
                dash.map(d=>d*scale)
            );
        }
        c.stroke();
        if(dash) c.setLineDash([]);
    }
    c.fillStyle="#94b773";
    c.fillRect(0,0,resolution,resolution);
    for(const green of local.green){
        polygonPath(green);
        const forest=
            green.tags.natural==="wood"||
            green.tags.landuse==="forest";
        c.fillStyle=forest
            ?"#60954c"
            :"#82ad57";
        c.fill("evenodd");
    }
    if(enhanced)paintCover(c,local,polygonPath,resolution,scale,left,top);
    // Ground grain without an additional high-resolution texture.
    const random=rndFactory(593);
    const dots=enhanced?0:eco?9000:18500;
    for(let i=0;i<dots;i++){
        c.fillStyle=random()>.48
            ?"rgba(255,255,190,.085)"
            :"rgba(24,65,23,.085)";
        c.fillRect(
            random()*resolution,
            random()*resolution,
            1+random()*2,
            1+random()*2
        );
    }
    // Water polygons with original holes and coastlines.
    for(const water of local.water){
        polygonPath(water);
        c.strokeStyle=enhanced?"#829a80":"#d6d09b";
        c.lineWidth=(enhanced?.85:3)*scale;
        c.stroke();
        const gradient=c.createLinearGradient(
            0,0,
            resolution,resolution
        );
        gradient.addColorStop(0,"#57b8ce");
        gradient.addColorStop(.5,"#359fbd");
        gradient.addColorStop(1,"#267fa7");
        c.fillStyle=gradient;
        c.fill("evenodd");
        if(!eco){
            c.save();
            c.clip("evenodd");
            c.strokeStyle="rgba(206,241,244,.28)";
            c.lineWidth=.7;
            for(let i=0;i<480;i++){
                const px=random()*resolution;
                const py=random()*resolution;
                c.beginPath();
                c.moveTo(px,py);
                c.lineTo(
                    px+3+random()*13,
                    py+random()*1.4
                );
                c.stroke();
            }
            c.restore();
        }
    }
    for(const river of local.rivers){
        if(enhanced&&!visibleStream(river.tags))continue;
        const width=enhanced?streamWidth(river.tags):
            parseFloat(river.tags.width)||
            (river.tags.waterway==="river"?14:3);
        strokeLine(
            river.points,
            clamp(width,1,80),
            "#4caec5"
        );
    }
    // Distant roads: identical footprints and palette; details are batched nearby.
    const sorted=local.roads.filter(r=>showRoad(r.tags)).sort((a,b)=>Number(!!b.rings)-Number(!!a.rings)||roadWidth(a.tags)-roadWidth(b.tags));
    local.curves=roadCurves(local.roads,cx,cz);
    for(const road of sorted){
        if(road.rings){
            // An OSM plaza is a filled area with holes, not an extra loop of road.
            polygonPath(road);c.save();c.clip('evenodd');
            c.fillStyle=road.tags.surface?paving(road.tags):'#aa9d8a';
            c.fillRect(0,0,resolution,resolution);
            if(!looseSurface(road.tags)&&road.tags.surface!=='asphalt'){
                const b=road.bounds,unit=2;
                const xmax=Math.min(b.maxX,left+size),zmax=Math.min(b.maxZ,top+size);
                c.lineWidth=.32;c.strokeStyle='rgba(62,51,43,.4)';c.beginPath();
                for(let X=Math.floor(Math.max(b.minX,left)/unit)*unit;X<xmax;X+=unit){
                    const u=(X-left)*scale;c.moveTo(u,0);c.lineTo(u,resolution);
                }
                for(let Z=Math.floor(Math.max(b.minZ,top)/unit)*unit;Z<zmax;Z+=unit){
                    const v=(Z-top)*scale;c.moveTo(0,v);c.lineTo(resolution,v);
                }
                c.stroke();
            }
            c.restore();continue;
        }
        const w=roadWidth(road.tags);
        if(local.mountain&&looseSurface(road.tags)){
            c.save();c.globalAlpha=.15;strokeLine(road.points,w+.41,'#705a42');
            c.globalAlpha=.22;strokeLine(road.points,w+.06,'#8e7962');
            c.globalAlpha=.74;strokeLine(road.points,w*.69,paving(road.tags));c.restore();continue;
        }
        const line=local.curves.get(road)||road.points;
        strokeLine(line,w+.24,looseSurface(road.tags)?'#998462':'#85847c');
        strokeLine(line,w,paving(road.tags));
    }
    // Shadows painted into the same terrain texture.
    function shadow(px,pz,width,depth){
        if(eco||(enhanced&&!highMode)) return;
        const sx=(px-left)*scale;
        const sy=(pz-top)*scale;
        c.save();
        if(highMode)c.translate(sx,sy);else c.translate(sx+scale*.6,sy+scale*.5);
        c.scale(width*scale,depth*scale);
        const gradient=c.createRadialGradient(
            0,0,.04,
            0,0,.52
        );
        gradient.addColorStop(
            0,
            "rgba(22,47,20,.26)"
        );
        gradient.addColorStop(
            1,
            "rgba(22,47,20,0)"
        );
        c.fillStyle=gradient;
        c.fillRect(-.55,-.55,1.1,1.1);
        c.restore();
    }
    if(!enhanced)for(const building of local.buildings){
        c.save();
        c.translate(scale*1.5,scale*1.3);
        polygonPath(building);
        c.fillStyle="rgba(30,48,35,.18)";
        c.fill("evenodd");
        c.restore();
    }
    return {
        canvas,
        shadow
    };
}
function pointLineDistanceSquared(x,z,a,b){
    const dx=b.x-a.x;
    const dz=b.z-a.z;
    const q=dx*dx+dz*dz;
    const t=q>0
        ?clamp(((x-a.x)*dx+(z-a.z)*dz)/q,0,1)
        :0;
    return (
        (x-a.x-dx*t)**2+
        (z-a.z-dz*t)**2
    );
}

function makeRoadIndex(roads){
    const cells=new Map();
    const step=12;
    for(const road of roads){
        const margin=vegetationRoadWidth(road.tags)/2+.7;
        for(let i=1;i<road.points.length;i++){
            const a=road.points[i-1];
            const b=road.points[i];
            const minX=Math.floor(
                (Math.min(a.x,b.x)-margin)/step
            );
            const maxX=Math.floor(
                (Math.max(a.x,b.x)+margin)/step
            );
            const minZ=Math.floor(
                (Math.min(a.z,b.z)-margin)/step
            );
            const maxZ=Math.floor(
                (Math.max(a.z,b.z)+margin)/step
            );
            if((maxX-minX+1)*(maxZ-minZ+1)>3000){
                continue;
            }
            const entry={a,b,margin};
            for(let x=minX;x<=maxX;x++){
                for(let z=minZ;z<=maxZ;z++){
                    const key=x+":"+z;
                    if(!cells.has(key)){
                        cells.set(key,[]);
                    }
                    cells.get(key).push(entry);
                }
            }
        }
    }
    return (x,z)=>{
        const key=
            Math.floor(x/step)+":"+
            Math.floor(z/step);
        const list=cells.get(key);
        if(!list) return false;
        for(const item of list){
            if(
                pointLineDistanceSquared(
                    x,z,
                    item.a,
                    item.b
                )<item.margin**2
            ) return true;
        }
        return false;
    };
}

function pavement(t){
    const kind={asphalt:'asphalt',paved:'paved',concrete:'concrete','concrete:plates':'concrete','concrete:lanes':'concrete',
        paving_stones:'tiles',bricks:'tiles',sett:'stone',cobblestone:'stone',unhewn_cobblestone:'stone',
        dirt:'dirt',earth:'dirt',mud:'dirt',ground:'dirt',unpaved:'dirt',sand:'sand',grass:'grass',grass_paver:'grass',
        gravel:'gravel',pebblestone:'gravel',fine_gravel:'fine',compacted:'fine',wood:'wood',metal:'metal'}[t.surface];
    if(typeof kind==='string')return kind;
    if(t.highway==='track')return t.tracktype==='grade1'?'paved':t.tracktype==='grade2'?'fine':'dirt';
    return t.highway==='path'?'dirt':isWalking(t)?'paved':'asphalt';
}
function looseSurface(t){return ['gravel','fine','dirt','sand','grass'].includes(pavement(t));}
function paving(t){return {asphalt:'#535960',paved:'#777a7b',concrete:'#a39f95',tiles:'#af8e77',stone:'#938c84',
    gravel:'#a1937e',fine:'#b1a388',dirt:'#a47951',sand:'#ceb58a',grass:'#849957',wood:'#926e50',metal:'#81888b'}[pavement(t)];}
