// Network only for 3D: snapped map windows, never a GPX upload or telemetry.
const tiles=new Map(), areas=new Map();
function remember(cache,key,value,max){
    cache.delete(key);cache.set(key,value);
    if(cache.size>max) cache.delete(cache.keys().next().value);
    return value;
}
async function read(url,signal,limit,json=false){
    const r=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',
        headers:{Accept:json?'application/json':'image/png'}});
    if(!r.ok||Number(r.headers.get('Content-Length'))>limit)throw Error('HTTP '+r.status);
    const b=await r.blob();
    if(b.size>limit)throw Error('tile size');
    return json?JSON.parse(await b.text()):b;
}
async function dem(x,y,signal,zoom=13){
    const key=(zoom===13?'':zoom+'/')+x+':'+y;
    if(tiles.has(key)) return [key,tiles.get(key)];
    const blob=await read(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${x}/${y}.png`,signal,600000);
    const url=typeof Image==='undefined'?null:URL.createObjectURL(blob);
    let img;
    try{
        if(url){img=new Image();img.src=url;await img.decode();}
        else img=await createImageBitmap(blob,{colorSpaceConversion:'none'});
        if(img.width!==256||img.height!==256||signal.aborted)throw Error('DEM');
        const canvas=url?document.createElement('canvas'):new OffscreenCanvas(256,256);canvas.width=canvas.height=256;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
        const rgba=ctx.getImageData(0,0,256,256).data, h=new Float32Array(65536);
        canvas.width=canvas.height=1;
        for(let i=0;i<h.length;i++){
            const n=4*i;h[i]=rgba[n]*256+rgba[n+1]+rgba[n+2]/256-32768;
            if(!rgba[n+3]||h[i]<-12000||h[i]>9500)throw Error('DEM void');
        }
        return [key,remember(tiles,key,h,16)];
    }finally{if(url)URL.revokeObjectURL(url);img?.close?.();}
}
async function osm(box,signal,compact=false){
    const key=box.join(',');
    const hit=areas.get(key);
    if(hit&&Date.now()-hit.time<1800000)return hit.data;
    const query=`[out:json][timeout:24];(way[highway]B;way[waterway]B;nwr[natural~"^(water|tree|wood|grassland|scrub|sand|beach|bare_rock|scree|shingle|glacier|heath|fell|mud|wetland|cliff|rock)$"]B;nwr[building]B;nwr[water]B;nwr[landuse~"^(forest|grass|meadow|reservoir|basin|recreation_ground|farmland|farmyard|pasture|vineyard|orchard|plant_nursery|flowerbed|construction)$"]B;nwr[leisure~"^(park|garden|nature_reserve|pitch)$"]B;way[area=yes][surface]B;way[amenity=parking]B;node[amenity=bench]B;node[highway~"^(street_lamp|stop|give_way|traffic_sign)$"]B;node[traffic_sign]B;node[railway~"^(level_crossing|crossing)$"]B;node[waterway=waterfall]B;way[barrier~"^(fence|guard_rail|retaining_wall)$"]B;way[man_made~"^(quay|embankment)$"]B;);out body geom;`.replace(/B/g,'('+key+')');
    let data;
    try{data=await read('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query),signal,6000000,true);}
    catch(e){
        // A dense centre can exceed the normal byte limit. Crop to the visible neighbourhood once.
        if(compact||signal.aborted||!['tile size','HTTP 200'].includes(e.message))throw e;
        const [s,w,n,east]=box,dy=(n-s)*.16,dx=(east-w)*.16;
        data=await osm([s+dy,w+dx,n-dy,east-dx].map(k=>+k.toFixed(5)),signal,true);
    }
    if(data.remark||!data.elements?.length||data.elements.length>16000)throw Error('OSM');
    remember(areas,key,{time:Date.now(),data},3);return data;
}
async function windowAt(route,p,signal){
    const [lat,lon]=route.unproject(p.x,p.z);
    if(Math.abs(lat)>84||Math.abs(lon)>179.9)throw Error('bounds');
    const dy=.0057, dx=dy/Math.cos(lat*Math.PI/180);
    const box=[Math.floor((lat-dy)*1000)/1000,Math.floor((lon-dx)*1000)/1000,
        Math.ceil((lat+dy)*1000)/1000,Math.ceil((lon+dx)*1000)/1000];
    const pixel=(a,b)=>[Math.floor((b+180)/360*8192),Math.floor((1-Math.asinh(Math.tan(a*Math.PI/180))/Math.PI)*4096)];
    const [x0,y0]=pixel(box[2],box[1]),[x1,y1]=pixel(box[0],box[3]);
    if((x1-x0+1)*(y1-y0+1)>12)throw Error('coverage');
    const jobs=[];
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)jobs.push(dem(x,y,signal));
    const [data,heights]=await Promise.all([osm(box,signal),Promise.all(jobs)]);
    return {data,heights:new Map(heights),center:p};
}
