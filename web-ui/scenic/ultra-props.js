// Reuse the runner's existing graded plane. No extra mesh or shadow pass.
let soles=null;
function resetSoles(){
    if(!soles)return;
    soles.shade.material.dispose();soles.shade.material=soles.original;soles=null;
}
function updateSoles(){
    if(!athlete?.mesh.visible)return;
    const {shade,sides}=athlete.rig;
    if(!soles){
        const original=shade.material,mat=shade.material=original.clone();
        const feet=[new T.Vector3(),new T.Vector3()];soles={original,shade,feet};
        mat.customProgramCacheKey=()=> 'ultra-soles-1';
        mat.onBeforeCompile=s=>{
            s.uniforms.soles={value:feet};
            s.fragmentShader=`uniform vec3 soles[2];
              float soleShade(vec2 p,vec3 foot){vec2 q=(p-foot.xy)*vec2(8.7,4.7);return foot.z*exp(-dot(q,q)*1.6);}
            `+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
              vec2 pos=(vUv-.5)*vec2(1.02,1.35);
              float occlusion=max(soleShade(pos,soles[0]),soleShade(pos,soles[1]));
              diffuseColor.a+=occlusion*(1.-diffuseColor.a)*.72;`);
        };
    }
    for(let i=0;i<2;i++){
        const limb=sides[i];
        soles.feet[i].set(limb.s*.083,limb.forward+.055,graphics.shadows?Math.exp(-limb.rise*16):0);
    }
}
// Mild occlusion on the ground atlas, following actual footprints (including courts).
function groundContacts(cx,cz,local,painter){
    const c=painter.canvas.getContext('2d'),scale=painter.canvas.width/CONFIG.worldSize;
    c.save();c.scale(scale,scale);c.translate(CONFIG.worldSize/2-cx,CONFIG.worldSize/2-cz);c.lineJoin='round';
    c.beginPath();
    for(const o of local.buildings){
        const b=o.bounds;if(o.tags.location==='underground'||Number(o.tags.layer)<0||Number(o.tags.min_height)>0||o.tags.building==='roof'||b.maxX<cx-105||b.minX>cx+105||b.maxZ<cz-105||b.minZ>cz+105)continue;
        for(const ring of o.rings){if(!ring.length)continue;c.moveTo(ring[0].x,ring[0].z);for(let i=1;i<ring.length;i++)c.lineTo(ring[i].x,ring[i].z);c.closePath();}
    }
    for(const w of [2.4,1.35,.58]){c.lineWidth=w;c.strokeStyle='rgba(29,25,32,.14)';c.stroke();}
    c.restore();
    local.lampContact=(x,z)=>{if(Math.hypot(x-cx,z-cz)<85)painter.shadow(x,z,1.14,1.06);};
}
function stoneShape(){
    if(geometryLibrary.shale)return;
    const geom=new T.IcosahedronGeometry(1,0),p=geom.attributes.position;
    for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        p.setXYZ(i,x+.21*y-.13*z,Math.min(.62,y)+.16*x+.11*z,z*(1+.29*x)-.18*y);
    }
    geom.computeVertexNormals();geometryLibrary.shale=geom;
}
function vergeStones(cx,cz,local,batch,painter){
    const h=local.habitat,alpine=h.alpine||h.kind==='mountain';
    stoneShape();
    if(h.dense||h.season==='winter'||h.kind==='city')return;
    let total=0;
    const tones=alpine?[0xa89b83,0x7e7973,0x867663,0xb0a697]:[0x827c65,0x9c9278,0x6b7060,0x988772];
    for(let i=Math.max(0,Math.floor(visualDistance-44));i<Math.min(route.length,visualDistance+109);i++){
        const rnd=rndFactory(Math.imul(i+71,947111)),p=roadPoint(i),q=roadPoint(i+.7),dx=q.x-p.x,dz=q.z-p.z,L=Math.hypot(dx,dz);
        if(L<.01||rnd()>(alpine?.63:h.kind==='forest'?.32:.12))continue;
        const off=(rnd()<.5?-1:1)*(1.55+rnd()*(alpine?8:3.1)),x=p.x-dz/L*off,z=p.z+dx/L*off;
        const land=local.cover.find(o=>insidePolygon(x,z,o));
        if(land?.tags.leisure==='pitch'||land&&!['grass','wood','scrub','rock','gravel'].includes(land.kind))continue;
        if(!alpine&&!land&&h.kind!=='forest')continue;
        const r=alpine?.24+rnd()**2*.69:.075+rnd()*.14;
        for(let j=0;j<3;j++){
            const rad=j?r*(.25+.37*rnd()):r,u=x+(j?(rnd()-.5)*3.3*r:0),v=z+(j?(rnd()-.5)*3.3*r:0);
            if(!local.canPlant(u,v,rad*1.35,undefined,true))continue;
            batch.add('shale',u,surfaceHeight(u,v)-.04*rad,v,rad,.51*rad+rnd()*.39*rad,.79*rad,tones[Math.floor(4*rnd())],rnd()*TAU);
            if(!j)painter.shadow(u,v,Math.max(1,rad*3.8),Math.max(.9,rad*3.2));
            if(++total>=124)return;
        }
    }
}
