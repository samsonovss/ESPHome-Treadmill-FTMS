// Ultra only. Keep the DEM and the clipped OSM strips intact; rock is scenery.
function mountainSite(h,lat){
    if(!h||h.dense||['city','park','village'].includes(h.kind)||!(h.kind==='mountain'||h.alpine||h.altitude>650&&h.relief>100))return null;
    const dry=h.climate==='arid'||h.season==='dry',cold=h.climate==='cold',winter=h.season==='winter';
    const line=clamp(3550-33*Math.abs(lat)+(h.climate==='tropical'?430:cold?-520:0),450,3850);
    const green=winter?0:dry?.19:h.season==='wet'?1.1:1;
    const tawny=dry||h.season==='autumn';
    return {line,green,dry,winter,tawny,rock:dry?0xad7857:cold?0x777e84:0x958b80,
        turf:tawny?0xab8b46:cold?0x60774e:0x758844,stones:dry?[0xa56c50,0x966048,0xc89066,0x855140]:
        cold?[0x697077,0x90949a,0x565e69,0x88857e]:[0x978e84,0x776e65,0xa9a198,0x686563]};
}
// Tileable bedding and fractured faces. Pack relief gradients, albedo and seams
// in one 256 KiB tile with mips. One bake per renderer, not per sector/frame.
let strataMap=null;
function rockTile(){
    if(strataMap)return strataMap;
    const tier=typeof textureLevel==='number'?textureLevel:0,n=tier?512:256;
    const rand=rndFactory(61937),field=Float32Array.from({length:65536},rand),height=new Float32Array(n*n),data=new Uint8ClampedArray(n*n*4);
    const at=(x,y)=>(x&(n-1))+(y&(n-1))*n;
    function noise(x,y,w,h){
        x*=w;y*=h;const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;
        const f=(u,v)=>field[(u&(w-1))+((v&(h-1))<<8)];
        return mix(mix(f(i,j),f(i+1,j),a),mix(f(i,j+1),f(i+1,j+1),a),b)-.5;
    }
    for(let i=0;i<n*n;i++){
        const x=(i%n)/n,y=Math.floor(i/n)/n,grit=noise(x,y,64,64)+(tier===2?.32*noise(x,y,128,128):0),u=x+.051*noise(x,y,4,4)+.011*noise(x,y,16,16),v=y+.049*noise(x,y,4,8)+.014*noise(x,y,16,16)+grit*.003;
        const bed=noise(u,v,8,32),rift=noise(u,v,16,8),cut=Math.max(0,1-Math.abs(bed+.12)*15),split=Math.max(0,1-Math.abs(rift-.06)*22);
        const flake=noise(u,v,32,64),seam=Math.max(cut,split*.85);
        height[i]=bed*.53+Math.abs(rift)*.87+flake*.16+grit*.09-seam*.136;
        data[i*4+2]=139+bed*79+rift*63+grit*48+flake*43+field[i&65535]*28-82*seam;
        data[i*4+3]=255-167*seam;
    }
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
        const i=at(x,y)*4;data[i]=128+346*(height[at(x-1,y)]-height[at(x+1,y)]);data[i+1]=128+298*(height[at(x,y-1)]-height[at(x,y+1)]);
    }
    strataMap=new T.DataTexture(new Uint8Array(data.buffer),n,n,T.RGBAFormat);
    strataMap.wrapS=strataMap.wrapT=T.RepeatWrapping;strataMap.magFilter=T.LinearFilter;
    strataMap.minFilter=T.LinearMipMapLinearFilter;strataMap.generateMipmaps=strataMap.needsUpdate=true;
    if(typeof filterMap==='function')filterMap(strataMap);
    return strataMap;
}
function mountainMaterial(mat,site,mode){
    const base=mat.onBeforeCompile,far=mode==='ridge',rock=mode==='rock',ground=mode==='land';
    mat.customProgramCacheKey=()=> 'mountain-'+mode;
    mat.onBeforeCompile=(s,r)=>{
        base(s,r);if(!ground)ultraShader(s);
        Object.assign(s.uniforms,{bedMap:{value:rockTile()},mineral:{value:linearColor(site.rock)},meadow:{value:linearColor(site.turf)},
            highLine:{value:site.line-terrainBase},greenery:{value:site.green}});
        const v='varying vec3 ridgePos,ridgeNormal;\n';
        s.vertexShader=v+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          ${rock?`ridgePos=(instanceMatrix*vec4(position,1.)).xyz;
          ridgeNormal=normalize(mat3(instanceMatrix)*normal);`:`ridgePos=position;ridgeNormal=normal;`}`);
        s.fragmentShader=v+`uniform sampler2D bedMap; uniform vec3 mineral,meadow; uniform float highLine,greenery;\n`+s.fragmentShader;
        // Two skew projections in metres avoid stretched vertical cliffs or a planar grid.
        const surface=`
          vec3 rp=ridgePos;float rd=length(cameraPosition-rp);
          vec3 rn=normalize(ridgeNormal);float steep=1.-abs(rn.y);
          vec2 bedding=vec2(dot(rp.xz,vec2(.79,.61)),rp.y*.96+dot(rp.xz,vec2(-.28,.17)));
          vec4 block=texture2D(bedMap,bedding*${far?'.0042':rock?'.19':'.031'});
          vec4 flint=texture2D(bedMap,vec2(rp.z-.65*rp.x,rp.y+.38*rp.x+.46*rp.z)*${far?'.017':rock?'.55':'.29'});
          vec4 plates=block*.62+flint*.38;
          float bedLight=dot(plates.rg-.5,vec2(dot(uDir.xz,vec2(.79,.61)),uDir.y));
          float strataTone=clamp(.53+plates.b*.79+(plates.a-1.)*.61+bedLight*.81,.27,1.42);
          float frost=1.-smoothstep(-230.,610.,rp.y-highLine);
        `;
        if(ground)s.fragmentShader=s.fragmentShader.replace('diffuseColor.rgb=mix(land,stone,ledge);',`diffuseColor.rgb=mix(land,stone,ledge);
          if(uFinish>.5&&water<.5&&baseTint.b<.66){
            ${surface}
            float face=smoothstep(.018,.29,steep+streaks.g*.14+mottling.b*.048);
            float pocket=smoothstep(.06,.43,streaks.b+.39*mottling.g+.27*streaks.g-.1*face);
            float moss=clamp(greenery*frost*(1.-face)*pocket+(.94-.57*face)*turf,0.,1.);
            float dirt=smoothstep(1.18,1.73,baseTint.r/max(.01,baseTint.g));
            float sodEdge=smoothstep(.86,1.43,baseTint.g/max(.01,baseTint.r));
            vec3 gravel=mix(baseTint,mineral,.46+.38*face)*(.79+.42*streaks.r+.19*mottling.b+.15*fissure.b);
            vec3 grass=mix(meadow,sod,turf*.61)*(.93+grain.b*.6+chips.g*.44+streaks.r*.57);
            vec3 crag=mix(gravel,grass,moss)*strataTone;
            crag=mix(crag,baseTint*(.81+.24*grain.g+.33*mottling.g+.14*streaks.g),sodEdge*(1.-.79*face));
            crag*=mix(vec3(.69,.78,.96),vec3(1.13,1.05,.96),smoothstep(-.46,.63,dot(rn,uDir)));
            diffuseColor.rgb=mix(crag,land,dirt*.39);
          }`);
        else s.fragmentShader=s.fragmentShader.replace('#include <envmap_fragment>',`#include <envmap_fragment>
          ${surface}
          if(uFinish>.5){
            outgoingLight*=${far?'mix(1.,strataTone,.39)':'strataTone'};
            ${far?`float cliff=smoothstep(.06,.36,steep+.14*(block.b-.5));
            float pasture=greenery*frost*(1.-cliff)*.49;
            outgoingLight*=mix(vec3(1.),meadow*3.1,pasture);
            outgoingLight*=mix(vec3(.48,.62,.86),vec3(1.29,1.14,.99),smoothstep(-.26,.59,dot(rn,uDir)));`:
            `outgoingLight*=mix(vec3(.52,.61,.74),vec3(1.16,1.09,.99),smoothstep(-.35,.76,rn.y));`}
          }
          if(uAir>.5){
            float veil=(1.-exp(-rd*.0014))*(.21+.34*exp(-max(0.,rp.y-cameraPosition.y)*.006));
            outgoingLight=mix(outgoingLight,uBlue*.53+uWarm*.105,veil);
          }`);
    };
}
// Fade only loose strips. The underlying ground atlas has a narrow, soft trail,
// including at genuine OSM endpoints. No new road, GPS offset, or height change.
function weatherTrail(mat){
    const base=mat.onBeforeCompile;mat.customProgramCacheKey=()=> 'mountain-path';mat.transparent=true;
    mat.onBeforeCompile=(s,r)=>{
        base(s,r);const v='varying vec3 pathCoord;\n';
        s.vertexShader=v+'attribute vec3 pathEdge;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          pathCoord=pathEdge;`);
        s.fragmentShader=v+s.fragmentShader.replace('#include <envmap_fragment>',`#include <envmap_fragment>
          if(pathCoord.x>0.){
            float edge=min(min(pathCoord.y,pathCoord.z),(.5-abs(across-.5)/.9453)*pathCoord.x);
            float worn=smoothstep(.0,.39,edge+.155*mottling.g+.16*chips.g+.07*grain.b);
            float grit=smoothstep(.12,.51,chips.g+.55*grain.g+.33*mottling.g);
            vec3 gravel=mix(vec3(.17,.14,.12),vec3(.39,.34,.26),grit);
            outgoingLight*=mix(vec3(.42,.49,.59),vec3(.73,.81,.93),worn);
            outgoingLight*=1.+uFinish*(.48*mottling.r+.26*streaks.g+.48*chips.r-.13);
            outgoingLight+=gravel*grit*(.33-.22*worn)*uFinish*uWarm;
            diffuseColor.a*=worn;
          }`);
    };
}
// Bevelled, sheared rings: broad bedding planes and irregular shoulders, not
// single flat-shaded icosahedra. Share indexed geometry across all instances.
function mountainShape(key,lod){
    if(geometryLibrary[key])return;
    const n=lod?6:10,levels=lod?[[-1,.51],[-.07,1],[.55,.79],[.78,.31]]:
        [[-1.23,.57],[-.32,.94],[.03,1],[.31,.94],[.61,.76],[.71,.56],[.74,.26]];
    const p=[],idx=[],g=new T.BufferGeometry();
    for(let j=0;j<levels.length;j++)for(let i=0;i<n;i++){
        const [y,r]=levels[j],a=i/n*TAU+.075*Math.sin(i*7+j*.59),s=r*(.94+.08*Math.sin(3*a+1.6)+.054*Math.sin(5*a+j*.61));
        const x=s*Math.cos(a),z=s*Math.sin(a);
        p.push(x+.165*y,y+x*.21-z*.12+.066*Math.sin(a*4+j*.65),z-.15*x);
        const u=j*n+i,v=j*n+(i+1)%n;if(j)idx.push(u-n,u,v-n,v-n,u,v);
    }
    const k=(levels.length-1)*n;
    for(let i=1;i<n-1;i++)idx.push(0,i,i+1,k,k+i+1,k+i);
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();geometryLibrary[key]=g;
}
function mountainSlope(x,z){
    const dx=(surfaceHeight(x+2,z)-surfaceHeight(x-2,z))*.25,dz=(surfaceHeight(x,z+2)-surfaceHeight(x,z-2))*.25;
    return {steep:Math.hypot(dx,dz),angle:Math.atan2(-dx,-dz)};
}
function mountainClear(local,x,z,r){
    // The usual spatial index has a three-metre halo. Extend large footprints
    // and check the perimeter against area polygons as well as line features.
    if(!local.canPlant(x,z,r,undefined,true))return false;
    if(r>.23)for(let i=0;i<8;i++){
        const a=i*TAU/8;
        if(!local.canPlant(x+Math.cos(a)*r*.83,z+Math.sin(a)*r*.83,r*.46,undefined,true))return false;
    }
    return true;
}
function mountainCells(cx,cz,pitch,reach,detail=false){
    const cells=new Map();
    function include(x,z,r,penalty){
        const a=Math.floor(x/pitch),b=Math.floor(z/pitch),n=Math.ceil(r/pitch);
        for(let i=a-n;i<=a+n;i++)for(let j=b-n;j<=b+n;j++){
            const d2=((i+.5)*pitch-x)**2+((j+.5)*pitch-z)**2;
            if(d2>r*r)continue;
            const key=(i-a0)*1024+j-b0,score=d2+penalty;
            if((cells.get(key)?.[2]??Infinity)>score)cells.set(key,[i,j,score]);
        }
    }
    const a0=Math.floor(cx/pitch),b0=Math.floor(cz/pitch);
    include(cx,cz,reach,detail?160:0);
    if(detail){
        for(let s=Math.max(0,Math.floor(visualDistance/6)*6-12);s<Math.min(route.length,visualDistance+110);s+=6){
            const p=roadPoint(s);include(p.x,p.z,13,.22*Math.abs(s-visualDistance));
        }
    }
    return [...cells.values()].sort((a,b)=>a[2]-b[2]);
}
function mountainDetails(cx,cz,local,batch,painter){
    const site=local.mountain;
    const cover=(x,z)=>local.cover.find(p=>insidePolygon(x,z,p));
    const tones=site.stones,grass=site.tawny?[0xae914f,0x927336,0xb79a57]:[0x738945,0x8c9b42,0x6a8739];
    let blocks=0,scree=0,sprigs=0;
    const seed=(i,j)=>rndFactory(Math.imul(i+1177,17315543)^Math.imul(j+712,9659273));
    function place(x,z,r,sy,sz,a,tint){
        const d=Math.hypot(x-cx,z-cz),fine=r>.31&&d<84&&blocks<130;
        if(d>208||!fine&&scree>=480||!mountainClear(local,x,z,r*1.28+.09))return;
        const shape=fine?'outcrop':'talus';mountainShape(shape,!fine);
        const y=surfaceHeight(x,z);
        if(fine)blocks++;else scree++;
        batch.outer(d>111);batch.add(shape,x,y-.09*sy,z,r,sy,sz,tint,a);batch.outer(false);
        if(r>.24&&d<105)painter.shadow(x,z,3.8*r,3.1*sz);
    }
    // Small irregular stones immediately outside mapped path edges, even when
    // the selected route starts in the middle of a long OSM way.
    for(let s=Math.max(0,Math.floor(visualDistance)-14);s<Math.min(route.length,visualDistance+108);s++){
        const p=roadPoint(s),q=roadPoint(s+.6),a=Math.atan2(q.z-p.z,q.x-p.x),rand=seed(s,831);
        for(const side of [-1,1]){
            const off=side*(1.02+rand()**2*1.3),x=p.x-Math.sin(a)*off,z=p.z+Math.cos(a)*off,w=.05+rand()**3*.25;
            if(rand()<.72)place(x,z,w,w*.69,w*.81,a+rand()*3,tones[s%4]);
        }
    }
    // Keep the jitter tied to world cells, but spend the finite instance budget
    // along the next sector of the route before filling the surrounding slope.
    for(const [pitch,reach] of [[2.3,36],[6,95],[15,203]]){
        const detail=pitch===2.3;
        for(const [i,j] of mountainCells(cx,cz,pitch,reach,detail)){
            const rand=seed(i,j),x=(i+rand())*pitch,z=(j+rand())*pitch,d=Math.hypot(x-cx,z-cz);
            if(d>(detail?136:reach)||pitch===15&&d<86)continue;
            if(scree>=480&&blocks>=130&&(!detail||sprigs>=440||!site.green))break;
            const land=cover(x,z),kind=land?.kind;
            if(land&&(!['scrub','grass','gravel','rock'].includes(kind)||land.tags.leisure==='pitch'))continue;
            const {steep,angle}=mountainSlope(x,z),y=surfaceHeight(x,z),height=y+terrainBase;
            const bare=kind==='rock',loose=kind==='gravel',soft=kind==='scrub'||kind==='grass';
            const patch=Math.sin(.183*x+.072*z)+.61*Math.cos(.32*z-.132*x)+.47*Math.sin(.46*y-.17*z);
            const frost=clamp((site.line+610-height)/840,0,1);
            const leaf=seed(i+314,j-879);
            if(detail&&site.green&&sprigs<440&&steep<.92&&!bare&&patch>-.46&&leaf()<site.green*(soft?.67:loose?.19:.51)*frost){
                // Only natural scree may host tiny pockets among mapped mineral covers.
                if(!loose||land.tags.natural==='scree'){
                    const bush=leaf()<.22&&steep<.66&&height<site.line+265;
                    for(let k=0;k<(bush?3:6)&&sprigs<440;k++){
                        const u=x+(leaf()-.5)*1.13,v=z+(leaf()-.5)*1.13,w=bush?.22+.23*leaf():.11+.17*leaf();
                        const at=cover(u,v);if(at!==land||!local.canPlant(u,v,w+.15,undefined,loose))continue;
                        const size=bush?w*.78:.13+.22*leaf(),base=surfaceHeight(u,v);
                        batch.add(bush?'farCrown':'grassTuft',u,base+(bush?size*.41:-.034),v,w,size,w,bush?(site.tawny?0x816835:0x506736):grass[k%3],leaf()*TAU);
                        sprigs++;
                    }
                }
            }
            const ledge=clamp((steep-.19)*1.1,0,1),bias=bare?.31:loose?.18:soft?-.18:0;
            if(rand()>.075+bias+.38*ledge+.156*patch||pitch>2.3&&steep<.29&&!bare)continue;
            const r=pitch*(pitch===2.3?.051+.25*rand()**3:.145+rand()*.28)*(loose?.68:1);
            const a=angle+(rand()-.5)*.81,tint=tones[Math.floor(4*rand())];
            const sy=r*(.47+ledge*.65+rand()*.44);
            place(x,z,r,sy,r*(.5+.32*rand()),a,tint);
            if(r>1.3&&d<123){
                const u=x+.57*r*Math.cos(a),v=z-.57*r*Math.sin(a);
                place(u,v,r*.64,sy*.81,r*.49,a+.19,tones[1]);
            }
            if(d>45)continue;
            for(let k=0;k<(loose?6:3);k++){
                const t=rand()*TAU,b=r*(.74+rand()*1.04)+rand()*.52,w=Math.min(.35,r*(.12+rand()*.32));
                place(x+Math.cos(t)*b,z+Math.sin(t)*b,w,w*(.5+.56*rand()),w*.76,a+t,tones[k%4]);
            }
        }
    }
}
function finishMountain(group,local,cx,cz){
    mountainShelves(group,local,cx,cz);
    for(const mesh of group.children){
        if(mesh.geometry!==geometryLibrary.outcrop&&mesh.geometry!==geometryLibrary.talus)continue;
        if(!mesh.isInstancedMesh||!mesh.geometry)continue;
        mesh.material=mesh.material.clone();mesh.userData.ownedMaterial=true;
        mesh.userData.noCast=mesh.geometry===geometryLibrary.talus;
        mountainMaterial(mesh.material,local.mountain,'rock');
    }
}
// Broken shelves run across the gradient. Their bases intersect (never replace)
// the sampled ground; one indexed batch, no updates during a stride.
function mountainShelves(group,local,cx,cz){
    const pos=[],rgb=[],idx=[],site=local.mountain;
    function shelf(x,z,a,w,d,h,rand){
        if(!mountainClear(local,x,z,1.18*w+.14))return;
        const y=surfaceHeight(x,z),c=Math.cos(a),s=Math.sin(a),n=9;
        const tint=linearColor(site.stones[Math.floor(rand()*4)]),lean=(rand()-.5)*.51;
        const shift=rand()*.41,b=pos.length/3;
        for(let i=0;i<n;i++){
            const t=TAU*(i/n+shift),u=Math.cos(t)*(.84+.15*rand()),v=Math.sin(t)*(.84+.15*rand()),cap=.67+rand()*.33+u*lean;
            const j=b+i*5,k=b+((i+1)%n)*5;
            for(const [level,r,shade] of [[-1.6,.98,.18],[.16,1,.48],[.64,.94,.79],[.87,.78,1.04],[1,.55,1.14]]){
                const dx=w*(u*r+.08*level),dz=d*(v*r-.17*level);
                pos.push(x+c*dx+s*dz,y+h*(level<0?level:level*cap),z-s*dx+c*dz);
                const f=shade*(.89+.19*rand());rgb.push(tint.r*f,tint.g*f,tint.b*f);
            }
            for(let l=0;l<4;l++)idx.push(j+l,j+l+1,k+l,k+l,j+l+1,k+l+1);
        }
        for(let i=1;i<n-1;i++)idx.push(b+4,b+(i+1)*5+4,b+i*5+4);
    }
    let nearVertices=0;
    for(const [spacing,lo,hi,limit] of [[5,0,45,95],[11,45,105,159],[22,105,224,220]]){
        for(const [i,j] of mountainCells(cx,cz,spacing,hi)){
            if(pos.length>=limit*135)break;
            const rand=rndFactory(Math.imul(i+963,104729)^Math.imul(j-35,905189));
            const x=(i+rand())*spacing,z=(j+rand())*spacing,dist=Math.hypot(x-cx,z-cz);
            if(dist<lo||dist>=hi)continue;
            const {steep,angle}=mountainSlope(x,z);if(steep<.36)continue;
            const land=local.cover.find(p=>insidePolygon(x,z,p));
            if(land&&!['rock','gravel'].includes(land.kind))continue;
            const bare=land?.kind==='rock',band=Math.sin(x*.087+z*.156+surfaceHeight(x,z)*.14);
            if(rand()>(bare?.6:.19)+.6*(steep-.36)+band*.33)continue;
            const a=angle+(rand()-.5)*.5,w=Math.min(5.3,spacing*(.26+.32*rand())),h=w*(.58+.76*rand())*Math.min(1.43,steep+.46);
            const c=Math.cos(a),s=Math.sin(a);
            shelf(x,z,a,w,w*.69,h,rand);
            for(const side of [-1,1]){
                const off=side*w*(.64+.41*rand()),drop=w*(rand()-.23)*.71;
                shelf(x+off*c+drop*s,z-off*s+drop*c,a+.21*side,w*.71,w*.53,h*(.42+.47*rand()),rand);
            }
        }
        if(hi===105)nearVertices=idx.length;
    }
    if(!idx.length)return;
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);g.computeVertexNormals();
    const m=new T.MeshLambertMaterial({vertexColors:true});mountainMaterial(m,site,'bluff');
    const mesh=new T.Mesh(g,m);Object.assign(mesh.userData,{ownedMaterial:true,ownedGeometry:true,nearVertices});group.add(mesh);
}
