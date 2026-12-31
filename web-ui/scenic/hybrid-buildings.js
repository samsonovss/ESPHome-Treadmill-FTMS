// Footprint extrusion, courtyard-aware roofs, and a single vertex-colour facade batch.
function createHybridBuildings(cx,cz,local,batch){
    const eco=quality==='eco',city=local.habitat.kind==='city';
    const region=local.habitat.region;
    const pos=[],rgb=[],palette=region?.dry?[0xedd9af,0xe5c79a,0xd7b585,0xf5ebca]:region?.cold?[0xb4babb,0xd6c6ab,0xc09373,0xa57656]:region?.tropic?[0xf5ede0,0xf2deb3,0xa4c5bc,0xcddbc0]:[0xead6b6,0xe7d8c7,0xf2e5ca,0xd1dad9,0xc3b7aa,0xe3bda1,0xd7d6ba],cache=new Map();
    let count=0,windows=0,details=0,nearVertices=null,extraVertices=0;
    function tri(a,b,c,col){
        if(!cache.has(col))cache.set(col,linearColor(col));const v=cache.get(col);
        for(const p of [a,b,c]){pos.push(p.x,p.y,p.z);rgb.push(v.r,v.g,v.b);}
    }
    function quad(a,b,c,d,col){tri(a,b,c,col);tri(a,c,d,col);}
    let roofBudget=quality==='eco'?240:1650;
    const level=(p,y)=>({x:p.x,y,z:p.z});
    const dist=({bounds:b})=>Math.max(0,b.minX-cx,cx-b.maxX)**2+Math.max(0,b.minZ-cz,cz-b.maxZ)**2;
    const list=local.buildings.slice().sort((a,b)=>dist(a)-dist(b));
    // Keep former box instances outside the original facade LOD budget.
    if(local.ultraFar)local.drawn=new Set();
    for(const building of list){
        if(count>=(local.ultraFar?255:eco?100:195)||pos.length-extraVertices*3>(local.ultraFar?375000:300000))break;
        if(local.ultraFar&&nearVertices===null&&(count>=195||pos.length-extraVertices*3>300000||dist(building)>216**2)){
            nearVertices=pos.length/3;batch.outer(true);
        }
        const {tags:t,bounds:b,id}=building;
        if(Math.max(b.maxX-cx,cx-b.minX,b.maxZ-cz,cz-b.minZ)>322||t.location==='underground'||Number(t.layer)<0)continue;
        const rings=building.rings.map(r=>Math.hypot(r[0].x-r.at(-1).x,r[0].z-r.at(-1).z)<.01?r.slice(0,-1):r.slice());
        const outer=rings[0];if(outer.length>450||rings.some(r=>r.length<3))continue;
        if(insidePolygon(cx,cz,building)&&routeDistanceSquared(cx,cz,local.routeSegments)<1)continue;
        const rand=rndFactory(Array.from(String(id)).reduce((h,ch)=>Math.imul(h,31)+ch.charCodeAt(0)|0,197));
        const kind=t.building,shed=/^(garage|garages|shed|barn|farm_auxiliary|stable|cowshed|roof|carport|hut)$/.test(kind);
        const house=/^(house|residential|detached|semidetached_house|cabin|farm|farmhouse|bungalow|terrace)$/.test(kind);
        const levels=clamp(parseFloat(t['building:levels'])|| (shed?1:house||!city&&kind==='yes'?1+Math.floor(rand()*2):city?4+Math.floor(rand()*3):kind==='apartments'?4:2),1,80);
        const fac=t['building:material']==='brick'?0xb57254:t['building:material']==='wood'?0x946548:palette[Math.floor(rand()*palette.length)];
        const variant=local.ultraFar?Math.abs(Math.imul(Math.round(b.minX*7),15731)^Math.round(b.maxZ*11))%6:-1;
        const fallback=variant<0||t['building:material']||region?.dry||region?.cold||region?.tropic?fac:[0xe6bf91,0x98afb2,0xeab8a3,0xc0c7ac,0xe4ddca,0xc6835c][variant];
        const roofs=region?.cold?[0x5c6065,0x42545b,0x704637,0x747d81]:region?.dry?[0xc7ac89,0xb59a78,0xc89971,0xd2c3ad]:[0x9b5038,0x854438,0x664a41,0x515e6b];
        const roofMat=t['roof:material'];
        const arch=regionalBuilding(t,region,String(id),fallback,roofs[Math.floor(rand()*4)]),{wall,roof}=arch;
        const samples=outer.map(p=>surfaceHeight(p.x,p.z)),base=samples.reduce((a,b)=>a+b)/outer.length;
        const H=clamp(parseFloat(t.height)||levels*(shed?2.75:3.18),2.3,280),top=base+H;
        const bottom=Number(t.min_height)>0?base+Number(t.min_height):Math.min(...samples)-.38;
        if(bottom>=top)continue;
        const shape=t['roof:shape'],pitched=outer.length===4&&rings.length===1&&(shape?/^(gabled|hipped|pyramidal|half-hipped)$/.test(shape):!shed&&H<10&&(house||arch.rural||arch.attic||!city)&&(!region?.dry||!!t['roof:height']||!!roofMat));
        const shaped=!pitched&&rings.length===1&&outer.length>=3&&outer.length<=22&&roofBudget>0&&dist(building)<100**2&&
            (shape?/^(gabled|hipped|pyramidal|half-hipped)$/.test(shape):arch.attic||arch.rural&&kind!=='shed'&&H<10);
        const pitch=pitched||shaped?clamp(parseFloat(t['roof:height'])||Math.min(H*(region?.cold?.38:.31),region?.cold?3.1:2.4),.6,Math.min(5,H*.42)):0;
        const eaves=top-(t.height?pitch:0),peak=eaves+pitch;
        if(pitched){
            const p=outer.map(v=>level(v,eaves));const len=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
            if(len(p[0],p[1])>len(p[1],p[2]))p.push(p.shift());
            const mid=(a,b,t=.5)=>({x:mix(a.x,b.x,t),y:peak,z:mix(a.z,b.z,t)});
            const l=mid(p[0],p[1]),r=mid(p[3],p[2]),hip=shape==='pyramidal'?.5:shape==='hipped'?.23:0;
            const a=mid(l,r,hip),b=mid(r,l,hip);
            quad(p[1],p[2],b,a,roof);quad(p[3],p[0],a,b,roof);
            if(hip){tri(p[0],p[1],a,roof);tri(p[2],p[3],b,roof);}
            else{
                // Face both gables outwards regardless of OSM winding. Signed green
                // marks these six vertices only; the rear gable can tie the slope in Z16.
                const end=(u,v,peak,inside)=>{
                    if((v.x-u.x)*(inside.z-u.z)>(v.z-u.z)*(inside.x-u.x))tri(v,u,peak,wall);
                    else tri(u,v,peak,wall);
                };
                end(p[0],p[1],a,b);end(p[2],p[3],b,a);
                for(let k=rgb.length-17;k<rgb.length;k+=3)rgb[k]=-1-rgb[k];
            }
            if(!eco&&dist(building)<70**2&&H>4)batch.add('box',mix(l.x,r.x,.73),peak-.18,mix(l.z,r.z,.73),.52,1.58,.65,0x945c46);
        }else{
            const flat=rings.map(r=>r.map(p=>new T.Vector2(p.x,p.z))),all=flat.flat().map(p=>({x:p.x,z:p.y,y:top}));
            try{
                const faces=T.ShapeUtils.triangulateShape(flat[0],flat.slice(1));
                if(shaped){
                    const added=shapedRoof(tri,outer,faces,eaves,pitch,roof);extraVertices+=added*3;roofBudget-=added;
                }else for(const [a,b,c] of faces)tri(all[a],all[c],all[b],(shape==='flat'||H>10)&&!t['roof:colour']&&!roofMat&&!region?.dry?0x777e81:roof);
            }catch{/* Invalid roof: retain its mapped walls. */}
        }
        const paneBudget=local.ultraFar?4100:eco?1050:3400;
        let door=false;
        // Prioritise walls facing the road. Spend the pane budget on visible fronts, not courtyards.
        const entrance=outer.map((a,i)=>{const b=outer[(i+1)%outer.length],x=(a.x+b.x)/2,z=(a.z+b.z)/2;
            return Math.hypot(a.x-b.x,a.z-b.z)<3.8?Infinity:routeDistanceSquared(x,z,local.routeSegments);});
        const front=entrance.indexOf(Math.min(...entrance));
        for(const ring of rings){
            const winding=Math.sign(ring.reduce((sum,v,i)=>{const u=ring[(i+1)%ring.length];return sum+v.x*u.z-u.x*v.z;},0))*(ring===outer?1:-1);
            // Miter the eave at the footprint corners, without intersecting box ends.
            const nearLimit=(local.ultraFar?95:eco?36:78)**2;
            const rim=pitched&&kind!=='roof'&&bottom<eaves-.205&&dist(building)<nearLimit?ring.map((v,i)=>{
                const normal=(a,b)=>{const x=b.x-a.x,z=b.z-a.z,k=winding/(Math.hypot(x,z)||1);return {x:z*k,z:-x*k};};
                const u=normal(ring[(i+3)%4],v),w=normal(v,ring[(i+1)%4]);
                const k=.19/Math.max(.5,1+u.x*w.x+u.z*w.z);
                const next=ring[(i+1)%4];
                const trim=Math.hypot(next.x-v.x,next.z-v.z)>=1.6&&pointLineDistanceSquared(cx,cz,v,next)<nearLimit;
                return {x:v.x+(u.x+w.x)*k,z:v.z+(u.z+w.z)*k,trim};
            }):null;
            for(let i=0;i<ring.length;i++){
                const a=ring[i],b=ring[(i+1)%ring.length],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
                if(len<.08)continue;
                const d=pointLineDistanceSquared(cx,cz,a,b),near=d<nearLimit;
                const trim=rim?.[i].trim;
                const cap=trim?eaves-.205:eaves;
                // Reuse the signed-green gable flag on outward-oriented walls
                // and windows. A rear wall must never win a depth tie at a corner.
                const oneSided=H>=10&&kind!=='roof'&&winding!==0;
                const frontQuad=(p,q,r,s,c)=>{
                    if(!oneSided){quad(p,q,r,s,c);return;}
                    if(winding>0)quad(q,p,s,r,c);else quad(p,q,r,s,c);
                    for(let k=rgb.length-17;k<rgb.length;k+=3)rgb[k]=-1-rgb[k];
                };
                // Tall, flat facades: tile the wall itself. Offset full-height
                // panels and intersecting eave boxes trade depth at grazing angles.
                const tower=H>=10&&near&&!pitched&&!shaped&&!arch.rural&&!arch.attic&&!shed&&
                    ring===outer&&kind!=='roof'&&len>=1.6&&cap-bottom>1;
                const decorated=variant>=0&&!shed&&!arch.attic&&!arch.rural&&d<58**2&&len>3.1;
                const accent=decorated?[0x724939,0x345467,0x855045,0x3e615b,0x5e5e60,0x663c35][variant]:0;
                if(tower){
                    const first=pos.length;
                    const point=(s,y)=>s===0?level(a,y):s===len?level(b,y):{x:a.x+dx*s/len,y,z:a.z+dz*s/len};
                    const tile=(l,r,lo,hi,c)=>frontQuad(point(l,lo),point(r,lo),point(r,hi),point(l,hi),c);
                    const stripes=decorated&&variant%2===0;
                    let cursor=bottom;
                    function band(to,color,vertical=false){
                        const end=Math.min(to,cap);if(end<=cursor)return;
                        if(stripes){
                            const edge=vertical?accent:color;
                            tile(0,.29,cursor,end,edge);tile(.29,len-.29,cursor,end,color);tile(len-.29,len,cursor,end,edge);
                        }else tile(0,len,cursor,end,color);
                        cursor=end;
                    }
                    if(bottom<base+.1)band(base+.42,0x978779,true);
                    if(decorated){
                        band(base+2.94,wall,true);band(base+3.18,accent);
                        band(cap-.5,wall,true);band(cap-.26,0x695a4d);
                    }
                    band(cap-.19,wall,true);band(cap,0xd9ccb4);
                    extraVertices+=(pos.length-first)/3-6;
                }else if(near&&(arch.attic||arch.rural)&&cap-bottom>2.65){
                    const head=cap-.26;
                    frontQuad(level(a,bottom),level(b,bottom),level(b,head),level(a,head),wall);
                    frontQuad(level(a,head),level(b,head),level(b,cap),level(a,cap),arch.trim);extraVertices+=6;
                }else frontQuad(level(a,bottom),level(b,bottom),level(b,cap),level(a,cap),wall);
                if(trim){
                    // A continuous return, fascia and lip instead of a box across a full wall.
                    // Shared edges cannot trade places when 16-bit depth rounds to a tie.
                    const u=rim[i],v=rim[(i+1)%4],c=0x67463b;
                    quad(level(a,cap),level(b,cap),level(v,cap),level(u,cap),c);
                    quad(level(u,cap),level(v,cap),level(v,eaves),level(u,eaves),c);
                    quad(level(u,eaves),level(v,eaves),level(b,eaves),level(a,eaves),c);
                    extraVertices+=18;
                    // Close the exposed return if the adjacent side is outside the detail radius.
                    if(!rim[(i+3)%4].trim){quad(level(a,cap),level(u,cap),level(u,eaves),level(a,eaves),c);extraVertices+=6;}
                    if(!v.trim){quad(level(v,cap),level(b,cap),level(b,eaves),level(v,eaves),c);extraVertices+=6;}
                }
                if(len<1.6||d>(local.ultraFar?182:eco?89:144)**2||ring!==outer||kind==='roof')continue;
                const nx=dz/len*winding,nz=-dx/len*winding,angle=Math.atan2(-dz,dx);
                const at=(s,y,r)=>({x:a.x+dx*s/len+nx*r,y,z:a.z+dz*s/len+nz*r});
                const panel=(s,y,w,h,r,c)=>frontQuad(at(s-w/2,y-h/2,r),at(s+w/2,y-h/2,r),at(s+w/2,y+h/2,r),at(s-w/2,y+h/2,r),c);
                const box=(s,y,w,h,r,z,c,key='box')=>{const p=at(s,y,r);batch.add(key,p.x,p.y,p.z,w,h,z,c,angle);};
                if(near&&!tower){
                    if(bottom<base+.1)panel(len/2,(bottom+base+.42)/2,len,base+.42-bottom,.035,0x978779);
                    if(!trim&&!shaped)box(len/2,eaves-.11,len+.11,.19,.04,.3,pitched?0x67463b:0xd9ccb4);
                }
                if(decorated&&!tower){
                    if(variant%2===0){
                        const h=cap-bottom;
                        for(const x of [.16,len-.16])panel(x,bottom+h/2,.27,h,.048,accent);
                    }
                    if(H>5.9)panel(len/2,base+3.06,len,.24,.051,accent);
                    panel(len/2,eaves-.38,len,.24,.048,0x695a4d);
                }
                if(shed||len<2.35||windows>=paneBudget)continue;
                if((cx-a.x)*nx+(cz-a.z)*nz< -25&&d>48**2)continue;
                const cols=clamp(Math.floor(len/(near?3.05:4.15)),1,24),rows=clamp(t['building:levels']?Math.round(levels):Math.floor((eaves-base+.5)/3),1,eco?6:15);
                const floorH=Math.min(4.5,(eaves-base)/rows),width=Math.min(1.48,len/cols*.62);
                for(let row=0;row<rows&&windows<paneBudget;row++)for(let j=0;j<cols;j++){
                    const s=(j+.5)*len/cols,y=base+(row+.55)*floorH;
                    if(y-.78<bottom||y+.81>eaves)continue;
                    if(!door&&near&&!row&&i===front&&len>=3.8&&j===Math.floor(cols/2)){
                        const p=at(s,0,.2),v=surfaceHeight(p.x,p.z);
                        if(v+2.42<eaves){
                            // Keep the entrance after the wall and plinth in the same draw:
                            // separate instances can lose equal-depth ties on 16-bit targets.
                            const leaf=0x624536,hood=0x837063,head=v+2.23,top=v+2.39;
                            const side=(x,lo,hi,r,c,back=0)=>quad(at(x,lo,back),at(x,lo,r),at(x,hi,r),at(x,hi,back),c);
                            for(const k of [-1,1]){
                                side(s+k*.73,v,head,.11,leaf);
                                side(s+k*.94,head,top,.83,hood,.11);
                            }
                            panel(s,v+1.115,1.46,2.23,.11,leaf);
                            panel(s,v+1.58,1.04,.84,.13,0x466476);
                            // Support the canopy on the leaf, clear of the wall.
                            panel(s,v+2.31,1.88,.16,.11,hood);
                            for(const y of [head,top])quad(at(s-.94,y,.11),at(s+.94,y,.11),at(s+.94,y,.83),at(s-.94,y,.83),hood);
                            panel(s,v+2.31,1.88,.16,.83,hood);
                            extraVertices+=54; // nine former box faces; glass already counted
                            door=true;continue;
                        }
                    }
                    const bright=rand()<.31;
                    if(near)panel(s,y,width+.21,1.68,.041,variant===1||variant===4?0x384353:0xf3ebd7);
                    if(arch.shutters&&near&&len/cols>width+1.12&&row<3&&t.shutters!=='no'){
                        for(const side of [-1,1]){
                            const u=s+side*(width/2+.372);
                            panel(u,y,.46,1.58,.073,arch.trim);
                        }
                        extraVertices+=12;
                    }else if(variant>=0&&d<39**2&&row<4&&len/cols>2.65){
                        if(house&&variant%2===0)for(const side of [-1,1])panel(s+side*(width/2+.24),y,.245,1.62,.069,variant===2?0x803635:0x295749);
                        else if(!house&&row>0&&(j+variant)%3===0){
                            box(s,y-.79,width+.62,.14,.41,.83,0xdedacc);
                            box(s,y-.49,width+.6,.49,.79,.055,variant%2?0x476879:0x755548);
                        }
                    }
                    // DEPTH_COMPONENT16 can tie frame and glass at distance. Keep backing,
                    // glass and muntins in this order in ONE draw, including lit windows.
                    if(bright&&near){
                        panel(s,y,width,1.45,.0905,0x587184); // former box front: .073 + .035/2
                        // Only the facade uses signed red as an emission flag; no extra buffer.
                        for(let k=rgb.length-18;k<rgb.length;k+=3)rgb[k]=-rgb[k];
                        extraVertices+=6;
                    }else panel(s,y,width,1.45,.078,bright?0x82a1ae:0x42637a);
                    if(near&&details++<(eco?110:520)){
                        panel(s,y,.067,1.46,.107,0xe9e5d7);panel(s,y+.29,width,.074,.11,0xe9e5d7);
                        box(s,y-.836,width+.29,.115,.145,.32,0xd9d3be);
                    }
                    windows++;
                }
            }
        }
        local.drawn?.add(building);count++;
    }
    if(local.ultraFar)batch.outer(false);
    if(!pos.length)return {mesh:null,count,windows};
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.computeVertexNormals();
    const mesh=new T.Mesh(g,materials.building);mesh.userData.ownedGeometry=true;
    if(nearVertices!==null)mesh.userData.nearVertices=nearVertices;
    return {mesh,count,windows};
}

// Same night light as before, independent of opaque material sorting in Ultra.
const facadeEmission={value:null};
// Material.clone copies userData, but not onBeforeCompile.
const facadeMaterials=new WeakSet();
function lightFacadePanes(mat){
    if(facadeMaterials.has(mat))return;
    facadeMaterials.add(mat);
    const base=mat.onBeforeCompile,key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'-lit-panes';
    mat.onBeforeCompile=function(s,r){
        base.call(this,s,r);
        // Cull back-facing gables and tower panels in the vertex stage, not via a
        // fragment discard or a depth bias on the rest of the double-sided batch.
        s.vertexShader=s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
            if(color.g<0.){
                vColor.g=-1.-color.g;
                if(dot(normalMatrix*normal,mvPosition.xyz)>0.)gl_Position=vec4(2.,2.,2.,1.);
            }`);
        s.uniforms.uPaneEmission=facadeEmission;
        s.fragmentShader='uniform vec3 uPaneEmission;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            totalEmissiveRadiance+=uPaneEmission*(1.-step(0.,diffuseColor.r));
            diffuseColor.r=abs(diffuseColor.r);`);
    };
}
