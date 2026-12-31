// Named OSM colours and construction materials; explicit colour always wins.
function mappedTone(name,otherwise){
    const value=String(name||'').trim().toLowerCase().replace(/[- ]/g,'_');
    const colors={white:0xf7f4e9,black:0x35373b,red:0xa94e3d,brown:0x845d45,beige:0xead8b9,cream:0xf6e6c6,yellow:0xe9c476,ochre:0xd19c4f,orange:0xc6784c,pink:0xe0afa4,blue:0x6891ae,green:0x658778,grey:0x939594,gray:0x939594,dark_grey:0x54575b,light_grey:0xc7cac8,silver:0xb4bdc4,ivory:0xf6f1db,terracotta:0xba6145};
    return /^#[0-9a-f]{6}$/.test(value)?parseInt(value.slice(1),16):Object.prototype.hasOwnProperty.call(colors,value)?colors[value]:otherwise;
}
function regionalBuilding(t,region,id,wall,roof){
    const kind=t.building,rural=/^(barn|farm|farm_auxiliary|stable|cowshed|cabin|hut|shed|farmhouse|chalet|bungalow)$/.test(kind);
    const seed=Array.from(id).reduce((a,c)=>Math.imul(a,31)+c.charCodeAt(0)|0,53)>>>0;
    const timber=(!t['building:material']&&rural&&kind!=='farmhouse')||['wood','timber','wood_panels','planks'].includes(t['building:material']);
    const material={stone:0xb9ac93,sandstone:0xdaba89,limestone:0xd9cfaf,concrete:0xb2b3ad,plaster:0xeedbc1,glass:0x7895a2,metal:0x97a4a8,steel:0x8c979b,adobe:0xd1a777,mud:0xc29d72,brick:0xb36a4c};
    const tiles={slate:0x505762,tiles:0xad5940,roof_tiles:0xb25b3d,clay:0xb56246,thatched:0xa99059,thatch:0xa48b52,wood:0x795b43,shingle:0x6a6158,metal:0x89969a,copper:0x57867e,grass:0x70863d};
    const wallMat=t['building:material'],roofMat=t['roof:material'];
    const base=timber?[0x8d5d3c,0x936948,0x7d5842][seed%3]:Object.prototype.hasOwnProperty.call(material,wallMat)?material[wallMat]:wall;
    const cover=Object.prototype.hasOwnProperty.call(tiles,roofMat)?tiles[roofMat]:rural?region?.cold?0x645853:0x924e38:roof;
    const attic=parseFloat(t['roof:levels'])>0;
    return {wall:mappedTone(t['building:colour'],base),roof:mappedTone(t['roof:colour'],cover),timber,rural,attic,
        trim:timber?0x533d32:[0x35615a,0x814331,0x486076,0x635140][seed%4],shutters:rural||attic||t.shutter==='yes'||t.shutters==='yes'};
}
// Replace (never overlay) the flat cap on small irregular pitched footprints.
// Sample the same edge distance on both sides of each interior diagonal.
function shapedRoof(tri,points,faces,eaves,rise,color){
    const mid=(a,b)=>({x:(a.x+b.x)*.5,z:(a.z+b.z)*.5});
    const samples=new Set();let highest=0;
    function height(p){
        if(p.y!==undefined)return p;
        let d=Infinity;for(let i=0;i<points.length;i++)d=Math.min(d,pointLineDistanceSquared(p.x,p.z,points[i],points[(i+1)%points.length]));
        p.y=Math.sqrt(d);highest=Math.max(highest,p.y);return p;
    }
    function split(a,b,c,n){
        if(!n){const center=height({x:(a.x+b.x+c.x)/3,z:(a.z+b.z+c.z)/3});pieces.push([a,b,center],[b,c,center],[c,a,center]);return;}
        const ab=height(mid(a,b)),bc=height(mid(b,c)),ca=height(mid(c,a));
        split(a,ab,ca,n-1);split(ab,b,bc,n-1);split(ca,bc,c,n-1);split(ab,bc,ca,n-1);
    }
    const pieces=[],boundary=points.map(p=>({x:p.x,z:p.z,y:0}));
    for(const [a,b,c] of faces)split(boundary[a],boundary[c],boundary[b],1);
    const scale=Math.min(1.05,rise/Math.max(.01,highest));
    for(const f of pieces)for(const p of f)if(!samples.has(p)){samples.add(p);p.y=eaves+p.y*scale;}
    for(const [a,b,c] of pieces)tri(a,b,c,color);
    return pieces.length-faces.length;
}
