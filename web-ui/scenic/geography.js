// Sport Scenic World V120 · geography
function emptyEnvironment(center){
    return {
        center,
        water:[],
        green:[],
        cover:[],
        buildings:[],
        roads:[],
        rivers:[],
        trees:[],
        benches:[],
        lamps:[],
        structures:[],markers:[],
        real:false
    };
}

function boundsOf(ring){
    let minX=Infinity;
    let minZ=Infinity;
    let maxX=-Infinity;
    let maxZ=-Infinity;
    for(const p of ring){
        minX=Math.min(minX,p.x);
        minZ=Math.min(minZ,p.z);
        maxX=Math.max(maxX,p.x);
        maxZ=Math.max(maxZ,p.z);
    }
    return {minX,minZ,maxX,maxZ};
}

function visibleBounds(bounds,cx,cz,radius){
    return !(
        bounds.maxX<cx-radius||
        bounds.minX>cx+radius||
        bounds.maxZ<cz-radius||
        bounds.minZ>cz+radius
    );
}

// Exact same crossing test. Reuse only edges spanning this 16 m row of a
// large OSM polygon, including the closing edge and interior rings.
const edgeRows=new WeakMap();
function insideRing(x,z,ring){
    if(ring.length>96){
        let rows=edgeRows.get(ring);
        if(rows===undefined){
            rows=new Map();let entries=0;
            for(let i=0,j=ring.length-1;i<ring.length;j=i++){
                const a=ring[i],b=ring[j],lo=Math.floor(Math.min(a.z,b.z)/16),hi=Math.floor(Math.max(a.z,b.z)/16);
                if((entries+=hi-lo+1)>ring.length*6){rows=null;break;}
                for(let k=lo;k<=hi;k++){
                    if(!rows.has(k))rows.set(k,[]);
                    rows.get(k).push(i);
                }
            }
            edgeRows.set(ring,rows||false);
        }
        if(rows){
            let hit=false;
            for(const i of rows.get(Math.floor(z/16))||[]){
                const a=ring[i],b=ring[i?i-1:ring.length-1];
                if((a.z>z)!==(b.z>z)&&x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x)hit=!hit;
            }
            return hit;
        }
    }
    let inside=false;
    for(
        let i=0,j=ring.length-1;
        i<ring.length;
        j=i++
    ){
        const a=ring[i];
        const b=ring[j];
        if(
            ((a.z>z)!==(b.z>z))&&
            x<(b.x-a.x)*(z-a.z)/
                (b.z-a.z)+a.x
        ){
            inside=!inside;
        }
    }
    return inside;
}

function insidePolygon(x,z,polygon){
    const b=polygon.bounds;
    if(
        x<b.minX||x>b.maxX||
        z<b.minZ||z>b.maxZ
    ) return false;
    if(!insideRing(x,z,polygon.rings[0])){
        return false;
    }
    for(let i=1;i<polygon.rings.length;i++){
        if(insideRing(x,z,polygon.rings[i])){
            return false;
        }
    }
    return true;
}
function parseEnvironment(data,center,currentRoute,converted){
    if(typeof window.osmtogeojson!=="function"){
        throw new Error(
            "Модуль обработки OSM недоступен"
        );
    }
    const geo=converted||window.osmtogeojson(data,{
        flatProperties:false
    });
    const env=emptyEnvironment(center);
    const local=coordinate=>
        currentRoute.project(
            coordinate[1],
            coordinate[0]
        );
    const seen=new Set();
    function addLine(coords,tags){
        const points=coords.map(local);
        if(points.length<2) return;
        const item={
            points,
            tags,
            bounds:boundsOf(points)
        };
        if(tags.barrier||tags.man_made||tags.natural==='cliff'||tags.waterway==='waterfall')env.structures.push(item);
        if(tags.highway){
            env.roads.push(item);
        }
        if(
            tags.waterway&&
            !["dam","weir","waterfall"].includes(tags.waterway)
        ){
            env.rivers.push(item);
        }
    }
    function addPolygon(coords,tags,id){
        const rings=coords
            .map(r=>r.map(local))
            .filter(r=>r.length>=3);
        if(!rings.length) return;
        const item={
            rings,
            tags,
            id,
            bounds:boundsOf(rings[0])
        };
        if(
            tags.natural==="water"||
            tags.water||
            tags.waterway==="riverbank"||
            ["reservoir","basin"].includes(tags.landuse)
        ){
            env.water.push(item);
        }else if(tags.building&&tags.building!=="no"){
            env.buildings.push(item);
        }else if(
            ["wood","grassland","scrub"].includes(
                tags.natural
            )||
            ["forest","grass","meadow","recreation_ground"]
                .includes(tags.landuse)||
            ["park","garden","nature_reserve"]
                .includes(tags.leisure)
        ){
            env.green.push(item);
        }
        if(!tags.highway&&!tags.building&&!tags.water&&tags.natural!=='water'&&!tags.waterway){
            const kind=coverKind(tags);if(kind)env.cover.push({...item,kind});
        }
        if(tags.highway){
            if(tags.area==='yes'||tags.highway==='pedestrian')env.roads.push({...item,points:rings[0]});
            else addLine(coords[0],tags);
        }
    }
    for(const feature of geo.features){
        const geometry=feature.geometry;
        if(!geometry) continue;
        const tags=
            feature.properties?.tags||
            feature.properties||
            {};
        const id=String(
            feature.id||
            feature.properties?.id||
            seen.size
        );
        if(seen.has(id)) continue;
        seen.add(id);
        const coords=geometry.coordinates;
        switch(geometry.type){
            case "Point":{
                const p=local(coords);
                if(tags.waterway==='waterfall'||tags.natural==='rock'||tags.traffic_sign||['traffic_sign','give_way','stop'].includes(tags.highway)||['level_crossing','crossing'].includes(tags.railway))env.markers.push({...p,tags,id});
                if(tags.natural==="tree"){
                    env.trees.push({...p,tags,id});
                }
                if(tags.amenity==="bench"){
                    env.benches.push(p);
                }
                if(tags.highway==="street_lamp"){
                    env.lamps.push(p);
                }
                break;
            }
            case "LineString":
                addLine(coords,tags);
                break;
            case "MultiLineString":
                for(const line of coords){
                    addLine(line,tags);
                }
                break;
            case "Polygon":
                addPolygon(coords,tags,id);
                break;
            case "MultiPolygon":
                for(let i=0;i<coords.length;i++){
                    addPolygon(
                        coords[i],
                        tags,
                        id+":"+i
                    );
                }
                break;
        }
    }
    env.real=true;
    return env;
}
