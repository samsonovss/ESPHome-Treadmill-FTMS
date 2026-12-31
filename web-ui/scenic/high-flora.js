// Bake silhouettes and cavity shading once. No external atlas or model decoder.
const highMats=Object.create(null),highDepth=Object.create(null);
function bakePlant(type){
    const tier=typeof textureLevel==='number'?textureLevel:0;
    const grass=type==='grass',fir=type==='fir',n=(grass?128:256)<<tier;
    const c=workerMode?new OffscreenCanvas(n,n):document.createElement('canvas');c.width=c.height=n;
    const g=c.getContext('2d'),rand=rndFactory(927+type.length*765);
    g.scale(n,n);
    const shade=(v)=>{v=clamp(Math.round(v),12,255);return `rgb(${v},${v},${v})`;};
    function twig(x,y,u,v,w,l){g.strokeStyle=shade(l);g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();}
    if(grass){
        for(let i=0;i<64+tier*10;i++){
            const x=.08+.84*rand(),h=(.17+.77*rand())*(1.-Math.abs(x-.5)),b=(rand()-.47)*.33,w=.005+rand()*.01;
            const grad=g.createLinearGradient(x,1,x,1-h);grad.addColorStop(0,shade(54));grad.addColorStop(.63,shade(137+rand()*74));grad.addColorStop(1,shade(243));
            g.fillStyle=grad;g.beginPath();g.moveTo(x-w,1);g.quadraticCurveTo(x,1-h*.61,x+b,1-h);g.quadraticCurveTo(x+w*1.3,1-h*.6,x+w,1);g.fill();
        }
    }else if(fir){
        twig(.5,.96,.5,.04,.021,88);
        for(let i=0;i<74;i++){
            const f=rand(),x=.5+(i%2?1:-1)*(.034+f*.42)*(.55+rand()*.45),y=.028+f*.75;
            const b=.06+rand()*.13;twig(.5,y,x,y+b,.009,82);
            for(let j=0;j<68;j++){
                const t=rand(),u=mix(.5,x,t),v=y+b*t;
                twig(u,v,u+(rand()-.5)*.084,v+(rand()-.23)*.127,.005+rand()*.008,108+rand()*85+t*44);
            }
        }
    }else{
        // Sprays leave sky between the tips. Bake several leaf sizes and directions
        // into one mipmapped tile; layers of different scales reuse it in 3D.
        for(let i=0;i<103;i++){
            const a=i*2.39996,r=.388*Math.sqrt(rand())*(.87+.13*Math.cos(a*5));
            const x=.5+Math.cos(a)*r,y=.5+Math.sin(a)*r;
            const value=102+rand()*65+(1-y)*57+r*42,scale=.65+rand()*.78;
            if(i<30)twig(.5,.55,x,y,.004,86);
            for(let j=0;j<42+tier*5;j++){
                const angle=rand()*TAU,d=.095*Math.sqrt(rand()),u=x+Math.cos(angle)*d,v=y+Math.sin(angle)*d;
                const sz=(.009+rand()*.015)*scale*(1.-tier*.045);
                g.fillStyle=shade(value+rand()*59-29+(y-v)*164);g.beginPath();g.ellipse(u,v,sz,sz*.49,a+.8*Math.sin(angle),0,TAU);g.fill();
            }
        }
    }
    const map=new T.CanvasTexture(c);map.minFilter=T.LinearMipMapLinearFilter;return typeof filterMap==='function'?filterMap(map):map;
}
// Crossed and tilted sprays; the bent normals approximate a rounded volume,
// not the orientation of a flat billboard. All plants of each type share a draw.
function leafPlanes(count,grass=false){
    const xyz=[],uv=[],norm=[],ix=[];
    for(let i=0;i<count;i++){
        const a=i*Math.PI/count,c=Math.cos(a),s=Math.sin(a),lean=grass?.105:(i%2?.24:-.23);
        for(const y of [-1,1])for(const x of [-1,1]){
            const dx=c*x-s*y*lean,dz=s*x+c*y*lean;
            xyz.push(dx,grass?(1+y)/2:y,dz);uv.push((x+1)/2,(y+1)/2);
            const normal=new T.Vector3(dx,grass?2.45:.73+y*.87,dz).normalize();norm.push(normal.x,normal.y,normal.z);
        }
        const k=i*4;ix.push(k,k+1,k+2,k+2,k+1,k+3);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);return g;
}
function initHighPlants(){
    for(const [shape,type,n,far] of [['crown','oak',4,'farCrown'],['firFan','fir',4,'farFir'],['grassTuft','grass',2,null]]){
        const map=bakePlant(type),alphaTest=type==='grass'?.38:.344;
        const mat=new T.MeshLambertMaterial({map,alphaTest,side:T.DoubleSide});
        mat.alphaToCoverage=true;
        mat.onBeforeCompile=s=>{
          // Intersecting leaf cards receive the frozen canopy shadow. Let
          // light through the leaves instead of multiplying deep shade twice.
          if(type!=='grass')s.fragmentShader=s.fragmentShader.replace('getShadowMask()',
              'mix(.32,1.,getShadowMask())');
          if(typeof foliageCoverage!=='undefined'){
            s.uniforms.sprayAA=foliageCoverage;
            s.fragmentShader='uniform float sprayAA;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`
              #ifdef ALPHATEST
                if(sprayAA>.5){
                  float a=diffuseColor.a;
                  diffuseColor.a=smoothstep(ALPHATEST-.21,ALPHATEST+.21,a);
                  if(diffuseColor.a<.01)discard;
                }else if(diffuseColor.a<ALPHATEST)discard;
              #endif`);
          }
          s.vertexShader=s.vertexShader.replace('#include <lights_lambert_vertex>',`#include <lights_lambert_vertex>
          #ifdef DOUBLE_SIDED
            vLightBack=vLightFront; vIndirectBack=vIndirectFront;
          #endif`);};
        highMats[shape]=mat;geometryLibrary[shape]=leafPlanes(n,type==='grass');
        highDepth[shape]=new T.MeshDepthMaterial({map,alphaTest,depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
        if(far){geometryLibrary[far]=leafPlanes(2);highMats[far]=mat;highDepth[far]=highDepth[shape];}
    }
    // Local cylinder UVs stretch the same tile vertically into broken bark ridges.
    geometryLibrary.barkStem=new T.CylinderGeometry(.63,1,1,8,1,true);
    highMats.barkStem=new T.MeshLambertMaterial();
    highMats.barkStem.onBeforeCompile=s=>{
        s.uniforms.barkTile={value:highNoise};
        s.vertexShader='varying vec2 barkUV;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          barkUV=uv;`);
        s.fragmentShader='varying vec2 barkUV; uniform sampler2D barkTile;\n'+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
          vec2 b=barkUV*vec2(.31,.081);
          b.x+=.004*sin(barkUV.y*14.+barkUV.x*25.);
          float ridge=texture2D(barkTile,b).g-.5;
          float flake=texture2D(barkTile,b*vec2(2.1,4.7)).r-.5;
          diffuseColor.rgb*=(.55+.81*smoothstep(0.,.26,barkUV.y))*(1.+ridge*1.14+flake*.89);`);
    };
    // One instanced tapered fork. Its local tip (1,1,0) coincides with the spray
    // centre after scaling by the horizontal reach and vertical rise of that limb.
    const b=new T.BufferGeometry(),points=[],faces=[];
    function limb(x,y,z,X,Y,Z,r,n){
        const axis=new T.Vector3(X-x,Y-y,Z-z).normalize(),u=new T.Vector3(-axis.y,axis.x,0).normalize(),v=axis.clone().cross(u);
        const start=points.length/3;
        for(const t of [0,1])for(let i=0;i<n;i++){
            const a=TAU*i/n,k=start+i,h=start+(i+1)%n;
            const off=u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a)).multiplyScalar(r*(t?.2:1));
            points.push(mix(x,X,t)+off.x,mix(y,Y,t)+off.y,mix(z,Z,t)+off.z);
            if(t)faces.push(k,h,k+n,k+n,h,h+n);
        }
    }
    limb(0,0,0,1,1,0,.052,4);limb(.52,.52,0,.76,1.05,.26,.025,3);
    b.setAttribute('position',new T.Float32BufferAttribute(points,3));b.setIndex(faces);b.computeVertexNormals();geometryLibrary.bough=b;
}
function highTree(batch,painter,x,y,z,height,width,trunk,needle,tint,a,d,site,rand,slender,spread,air,ultra){
    const eco=quality==='eco',near=d<(eco?36:78)**2,mid=d<(eco?76:125)**2;
    // Hue belongs to the whole tree, not independently to each card. Lighter tips face the sky.
    const greens=needle?(site.cold?[0x244d47,0x356354,0x476953,0x436452,0x275947]:[0x285742,0x34684a,0x477648,0x5a803f,0x406e50]):
        site.phase==='autumn'?[0xaf5428,0xda8623,0xbb6d27,0xa38924,0x829537]:site.dry?[0x838039,0x908342,0x818245,0x8e9348,0x727c39]:
        site.tropic?[0x245e45,0x427e44,0x518838,0x739c3d,0x31774a]:site.phase==='spring'?[0x649639,0x90b23d,0x6a9345,0x97b449,0x60a24c]:
        site.cold?[0x426942,0x677e47,0x456b51,0x72874c,0x3c7251]:[0x446a38,0x678442,0x507943,0x829739,0x376b47];
    const base=greens[tint],tone=light=>{
        const c=(s,f)=>Math.min(255,Math.round(((base>>s)&255)*f));
        return (c(16,light*light**.32)<<16)|(c(8,light)<<8)|c(0,.6+.4*light);
    };
    const open=air<(site.high||site.dry?.59:site.tropic?.13:site.phase==='winter'?.36:.26);
    const bark=needle?0x665342:[0x675342,0x786757,0x645344,0x897562,0x574b3e][tint];
    const top=needle?.74:slender?.73:spread?.60:.66;
    batch.add('barkStem',x,y+height*top*.5-.09,z,trunk,height*top+.2,trunk,bark,a);
    if(mid){painter.shadow(x,z,width*2.35,width*2.12);painter.shadow(x,z,trunk*8,trunk*8);}
    if(needle){
        const n=near?(open?4:5):mid?3:1;
        const skirt=.32+.16*rand();
        for(let j=0;j<n;j++){
            const t=n===1?0:j/(n-1),r=width*(1.12-t*.58)*(.91+.17*rand()),sy=n===1?.44:(open?.203:.274)-t*(open?.081:.126);
            batch.add(mid?'firFan':'farFir',x,y+height*(n===1?.582:mix(skirt,1-sy,t)),z,r,height*sy,r,tone(.83+.39*t),a+j*2.1);
        }
        return;
    }
    const arms=open?4:5,n=near?(eco?5:open?6:ultra?10:9):mid?5:1;
    const ceiling=height*(spread?.215:slender?.325:.267),leader=height-ceiling;
    const fan=spread?1.12:slender?.82:1,depth=spread?.65:slender?1.26:.89;
    const eccentric=(rand()-.5)*.34,rotation=rand()*TAU;
    for(let j=0;j<n;j++){
        // First lobes stay at exactly the same world positions in the next LOD.
        const angle=rotation+(j-1)*TAU/arms+(rand()-.5)*.62;
        const r=j?width*fan*(.47+.34*rand()+eccentric*Math.sin(angle)):0;
        const cy=j?height*((spread?.635:.505)+rand()*(spread?.148:.245)):leader;
        const baseY=height*((spread?.29:.33)+.107*rand());
        if(j&&near&&j<=arms)batch.add('bough',x,y+baseY,z,r,cy-baseY,r,bark,-angle);
        const size=width*(j?(open?.32:.48)+.28*rand():(open?.46:.73));
        const sy=j?Math.min(height-cy,size*depth*(.83+rand()*.39)):ceiling;
        const scale=ultra?.81+rand()*.31:1;
        const color=tone((j?.89+.24*rand():1.14)*(open?1.04:1));
        batch.add(mid?'crown':'farCrown',x+Math.cos(angle)*r,y+(mid?cy:height*.70),z+Math.sin(angle)*r,
            mid?size*scale:width*1.24,mid?sy:height*.31,mid?size*(1.94-scale):width*1.19,color,angle);
    }
}
// A jittered geographic lattice, not a row on either side of the road.
// A 96 m radius leaves 40 m for staging plus space for both chase cameras.
function* understorey(cx,cz,local,batch,painter){
    const h=local.habitat,site=h.region,eco=quality==='eco';
    const pitch=eco?10:highMode?6.6:8.5,reach=96;
    const tones=site.dry?[0x988242,0x83773e]:site.cold?[0x496a43,0x5e7938]:site.tropic?[0x346d38,0x619c36]:
        site.phase==='autumn'?[0x9e6d32,0xc49538]:[0x50792c,0x78a039];
    for(let i=Math.floor((cx-reach)/pitch);i*pitch<=cx+reach;i++){
        for(let j=Math.floor((cz-reach)/pitch);j*pitch<=cz+reach;j++){
            if(j%12===0)yield;
            const rand=rndFactory(Math.imul(i,73856093)^Math.imul(j,19349663)^0x577abb);
            const x=(i+.05+rand()*.90)*pitch,z=(j+.05+rand()*.90)*pitch;
            if((x-cx)**2+(z-cz)**2>reach**2)continue;
            const land=local.cover.find(l=>insidePolygon(x,z,l)),t=land?.tags||{};
            if(t.leisure==='pitch'||land&&!['wood','scrub','grass'].includes(land.kind))continue;
            if(!land&&(h.dense||h.kind==='city'||h.alpine||h.kind==='mountain'))continue;
            const wood=land?land.kind==='wood':h.kind==='forest',scrub=land?.kind==='scrub';
            // Low frequency patches leave clearings between clustered groups.
            const patch=.64+.22*Math.sin(x*.163+z*.073)+.18*Math.cos(z*.24-x*.081);
            const chance=site.cover*patch,shrub=rand()<(scrub?.94:wood?.50:t.leisure==='park'?.16:land?.kind==='grass'?.048:.078)*chance;
            const flowers=t.landuse==='flowerbed'||(!wood&&!scrub&&land?.kind==='grass'&&patch>.69&&site.phase!=='winter'&&!site.dry);
            const grass=highMode&&rand()<(wood?1.06:scrub?.89:land?.kind==='grass'?.74:.39)*chance;
            if(!shrub&&!grass&&!flowers||!local.canPlant(x,z,shrub?1.12:.45))continue;
            const y=surfaceHeight(x,z),a=rand()*TAU;
            if(shrub&&wood&&!site.dry&&!site.high&&patch>.63&&highMode){
                rosette('fern');const w=.58+rand()*.52;
                batch.add('fern',x,y-.04,z,w,w*.86,w,site.tropic?0x4e9a39:0x729738,a);
                painter.shadow(x,z,w*1.38,w*1.21);
            }else if(shrub){
                const w=(.38+rand()*.55)*(site.dry||site.high?.72:site.tropic?1.18:1);
                const stretch=site.dry?.61:site.tropic?1.21:.91;
                const lobes=eco?1:highMode?3:2;
                for(let k=0;k<lobes;k++){
                    const u=k?a+k*2.4:a,r=w*(k?.62:.98),dx=k?Math.cos(u)*w*.67:0,dz=k?Math.sin(u)*w*.67:0;
                    if(k&&!local.canPlant(x+dx,z+dz,r))continue;
                    batch.add(highMode?'crown':'leaf',x+dx,y+r*.48,z+dz,r,r*stretch*(.79+rand()*.4),r,tones[k?0:1],u);
                }
            }
            if(flowers&&(t.landuse==='flowerbed'||grass&&rand()<.41)){
                const tint=[0xffd555,0xf2eee6,0xc086d9,0xec846b][Math.floor(rand()*4)];
                for(let k=0;k<4;k++){
                    const X=x+rand()*.75-.38,Z=z+rand()*.75-.38;
                    if(!insidePolygon(X,Z,land))continue;
                    const Y=surfaceHeight(X,Z);batch.add('pine',X,Y+.11,Z,.058,.27,.055,0x628730,a);
                    batch.add('leaf',X,Y+.25,Z,.072,.054,.072,tint,a);
                }
            }
            if(grass){
                for(let k=0;k<(eco?1:2);k++){
                    const u=a+k*2.73,d=.32+rand()*1.8,X=x+d*Math.cos(u),Z=z+d*Math.sin(u);
                    if(!local.canPlant(X,Z,.46)||land&&!insidePolygon(X,Z,land))continue;
                    const w=.34+rand()*.41,b=(.26+rand()*.47)*(site.dry?.74:site.tropic?1.24:1);
                    batch.add('grassTuft',X,surfaceHeight(X,Z)-.036,Z,w,b,w,site.grass[Math.floor(rand()*site.grass.length)],u);
                }
            }
        }
    }
}
// Keep the near blades tied to the same route bins. Spend the remaining
// budget inland, not on five parallel rows. At most 1056 near tufts.
function* addHighVerge(cx,cz,local,batch){
    const eco=quality==='eco',h=local.habitat,site=h.region;
    if(h.alpine)return;
    const end=Math.min(route.length,visualDistance+84),colors=site.grass;
    for(let i=Math.max(0,Math.floor((visualDistance-48)*2));i*.5<end;i++){
        if(i%4===0)yield;
        if(eco&&i%2)continue;
        const p=roadPoint(i*.5),q=roadPoint(i*.5+.7),dx=q.x-p.x,dz=q.z-p.z,L=Math.hypot(dx,dz);
        if(L<.01)continue;
        for(const side of [-1,1]){
            const rnd=rndFactory(Math.imul(i+15,983923)^Math.imul(side,747143));
            for(let j=0;j<2;j++){
                const d=side*(1.12+rnd()*(j?4.7:1.55)),a=rnd()*.69;
                const x=p.x+(dx*a-dz*d)/L,z=p.z+(dz*a+dx*d)/L;
                if(rnd()>site.cover*(.9+.17*Math.sin(x*.42+z*.34))||!local.canPlant(x,z,.39))continue;
                const land=local.cover.find(l=>insidePolygon(x,z,l));
                if(land?.tags.leisure==='pitch'||!land&&(h.dense||site.dry||h.kind==='city'||h.kind==='open'))continue;
                const y=surfaceHeight(x,z),r=.19+rnd()*.26,b=.21+rnd()*.32;
                const tint=colors[Math.floor(rnd()*colors.length)],angle=rnd()*TAU;
                batch.add('grassTuft',x,y-.031,z,r,b,r,tint,angle,j===0);
                if(!eco&&!site.dry&&site.phase!=='winter'&&rnd()<.031){
                    const color=rnd()<.48?0xffde55:0xfff6df;
                    for(let k=0;k<4;k++)batch.add('leaf',x+rnd()*.28-.14,y+b*(.55+rnd()*.29),z+rnd()*.21-.1,.029,.022,.03,color);
                }
            }
        }
    }
}
// Only static understorey batches, never the separately managed rolling trees.
function fadeUnderstorey(mesh,grass){
    const src=mesh.material,key=src.customProgramCacheKey(),base=src.onBeforeCompile;
    if(!mesh.userData.ownedMaterial){mesh.material=src.clone();mesh.userData.ownedMaterial=true;}
    const mat=mesh.material;
    mat.alphaToCoverage=true;
    mat.customProgramCacheKey=()=>key+(grass?'-tufts':'-shrubs');
    mat.onBeforeCompile=function(s,r){
        base.call(this,s,r);s.uniforms.plantMS=foliageCoverage;
        // r128 leaves cameraPosition at zero for Lambert without an env map.
        s.uniforms.plantEye={value:camera.position};
        s.vertexShader='uniform vec3 plantEye;varying float plantMask;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
          float plantD=distance(plantEye.xz,instanceMatrix[3].xz);
          plantMask=1.-smoothstep(${grass?'19.,34.':'24.,41.'},plantD);
          if(plantMask<=0.)gl_Position=vec4(2.,2.,2.,1.);`);
        s.fragmentShader='varying float plantMask;uniform float plantMS;\n'+s.fragmentShader.replace('#include <specularmap_fragment>',`#include <specularmap_fragment>
          if(plantMask<.999){
            if(plantMS>.5)diffuseColor.a*=plantMask;
            else {
              #ifdef ALPHATEST
                if(diffuseColor.a*plantMask<ALPHATEST)discard;
              #else
                if(plantMask<fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
              #endif
            }
          }`);
    };
}
