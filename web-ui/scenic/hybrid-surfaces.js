// A detail tile in metre coordinates: no texture swimming at a chunk boundary.
function finishSurface(mat){
    if(!fineNoise){
        const n=128<<textureLevel,bytes=new Uint8Array(n*n*4),rand=rndFactory(48023);
        for(let i=0;i<bytes.length;i+=4){
            bytes[i]=rand()*255;bytes[i+1]=rand()*255;bytes[i+2]=rand()*255;bytes[i+3]=255;
        }
        fineNoise=new T.DataTexture(bytes,n,n,T.RGBAFormat);
        fineNoise.wrapS=fineNoise.wrapT=T.RepeatWrapping;
        fineNoise.minFilter=T.LinearMipMapLinearFilter;fineNoise.magFilter=T.LinearFilter;
        filterMap(fineNoise);
    }
    mat.onBeforeCompile=shader=>{
        shader.uniforms.grit={value:fineNoise};
        shader.vertexShader='varying vec2 landXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            landXZ=position.xz;`);
        shader.fragmentShader='varying vec2 landXZ; uniform sampler2D grit;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
            vec3 c=diffuseColor.rgb;
            vec3 detail=texture2D(grit,landXZ*.336).rgb-.5;
            vec3 fleck=texture2D(grit,landXZ*.0043).rgb-.5;
            float lawn=step(c.r*1.27,c.g)*step(c.b*1.18,c.g);
            float lake=step(c.r*2.0,c.b)*step(c.g*1.05,c.b);
            float rough=step(c.g*1.26,c.r);
            diffuseColor.rgb*=1.+detail.r*(.32+lawn*.34+rough*.2)+fleck.r*(.09+lawn*.34+rough*.12);
            diffuseColor.rgb+=lawn*vec3(.034,.024,.004)*fleck.g;
            if(lake>.5){
                float ripple=texture2D(grit,landXZ*vec2(.014,.093)).g;
                diffuseColor.rgb+=vec3(.24,.34,.39)*smoothstep(.72,.96,ripple);
            }`);
    };
    return mat;
}
function paintCover(c,local,path,resolution,scale,left,top){
    const h=local.habitat;
    const colors={grass:h.season==='dry'?'#b3a568':h.season==='autumn'?'#989849':'#7ca456',wood:'#527443',scrub:'#74854c',sand:'#e1c389',gravel:'#ac9f8c',dirt:'#a47956',rock:'#918679',paving:'#b9ad9a',asphalt:'#68696c',farm:'#b4aa60',snow:'#e2eaeb'};
    const base=h.kind==='city'?'#bbb4a5':h.kind==='forest'?colors.wood:h.alpine?colors.rock:h.climate==='arid'?colors.sand:h.kind==='mountain'?'#8f965f':'#8baa62';
    c.fillStyle=base;c.fillRect(0,0,resolution,resolution);
    for(let i=local.cover.length-1;i>=0;i--){
        const p=local.cover[i];path(p);
        const tint=p.kind==='farm'?fieldPlan(p).ground:colors[p.kind];
        if(['wood','scrub','sand','grass','gravel'].includes(p.kind)){
            c.save();c.strokeStyle=tint;c.lineJoin='round';
            for(const m of [5,2.4,1]){c.globalAlpha=.21;c.lineWidth=m*scale;c.stroke();}c.restore();
        }
        c.fillStyle=tint;c.fill('evenodd');
        if(p.kind==='farm')paintRows(c,p,scale,left,top,resolution/scale);
        if(p.kind==='paving'){
            c.save();c.clip('evenodd');c.strokeStyle='#67534243';c.lineWidth=.48;
            const gap=1.75;
            c.beginPath();
            for(let x=Math.floor(Math.max(left,p.bounds.minX)/gap)*gap;x<Math.min(p.bounds.maxX,left+resolution/scale);x+=gap){const u=(x-left)*scale;c.moveTo(u,0);c.lineTo(u,resolution);}
            for(let z=Math.floor(Math.max(top,p.bounds.minZ)/gap)*gap;z<Math.min(p.bounds.maxZ,top+resolution/scale);z+=gap){const v=(z-top)*scale;c.moveTo(0,v);c.lineTo(resolution,v);}
            c.stroke();c.restore();
        }
    }
}
// Details use road joins and local terrain. Do not add a pavement through a
// crossing, facade, water or a separately mapped sidewalk.
function addStreetLayer(group,pieces,local,batch,cx,cz){
    const eco=quality==='eco',h=local.habitat,edge=[],colors=[],ix=[],lanterns=[];
    const shade=[0xd5d1c3,0xbfbbae,0x928777,0xbfb5a4,0xafa391].map(linearColor);
    const radius=eco?65:99,limit=eco?850:1800;
    function face(a,b,c,d,idx){
        const off=edge.length/3,co=shade[idx];
        for(const v of [a,b,c,d]){edge.push(v.x,v.y,v.z);colors.push(co.r,co.g,co.b);}
        ix.push(off,off+1,off+2,off+2,off+1,off+3);
    }
    const lit=[];
    function lamp(x,z,dx,dz){
        if(lit.length>=(eco?24:56)||lit.some(a=>(a.x-x)**2+(a.z-z)**2<12**2))return;
        local.lampContact?.(x,z);
        const y=surfaceHeight(x,z),a=Math.atan2(-dz,dx),high=h.kind==='park'?3.8:5.1;
        const add=(shape,d,v,sx,sy,sz,col)=>batch.add(shape,x+dx*d,y+v,z+dz*d,sx,sy,sz,col,a);
        add('trunk',0,high/2,.065,high,.065,0x344351);add('trunk',0,.32,.136,.64,.136,0x394857);
        add('box',.44,high,.99,.085,.098,0x374858);add('box',.81,high-.07,.63,.127,.37,0x263645);
        add('glow',.81,high-.155,.55,.069,.29,0xffefcb);lit.push({x,z,y:y+high-.24,dx,dz});
    }
    for(const p of local.lamps)if(Math.hypot(p.x-cx,p.z-cz)<150&&routeDistanceSquared(p.x,p.z,local.routeSegments)>1)lamp(p.x,p.z,.8,-.6);
    let blocks=0;
    for(const p of pieces.slice().sort((a,b)=>a.dist-b.dist)){
        if(p.dist>radius*radius||blocks>=limit)break;
        const {a,d,left,right,start,lo,hi,style,road}=p,t=road.tags;
        if(!local.mountain&&h.kind==='mountain'&&style.loose&&p.dist<70**2){
            // Low outcrops only on suitable alpine/scree verges, never on a GPS line.
            const rnd=rndFactory(Math.imul(Math.round(a.x*10),73856093)^Math.round(a.z*10));
            for(let s=lo;s<hi;s+=eco?5:1.55){
                const offset=(rnd()>.5?1:-1)*(style.w/2+.63+rnd()*11),x=a.x+d.x*s-d.z*offset,z=a.z+d.z*s+d.x*offset;
                if(Math.hypot(x-cx,z-cz)>86||routeDistanceSquared(x,z,local.routeSegments)<2.1||local.water.some(v=>insidePolygon(x,z,v))||local.buildings.some(v=>insidePolygon(x,z,v)))continue;
                const land=local.cover.find(v=>insidePolygon(x,z,v));
                if(land&&!['gravel','rock'].includes(land.kind))continue;
                if(local.roads.some(r=>r!==road&&r.points.some((v,i)=>i>0&&pointLineDistanceSquared(x,z,r.points[i-1],v)<(roadWidth(r.tags)/2+.4)**2)))continue;
                const rad=.12+rnd()**3*.83;
                batch.add(local.ultraFar?'shale':'leaf',x,surfaceHeight(x,z)-rad*.04,z,rad,rad*(.44+rnd()*.81),rad*.8,rnd()>.5?0x81796f:0x9b8e7c,rnd()*TAU);
            }
        }
        if(style.loose||['metal','wood'].includes(style.kind)||['steps','path','track','motorway','trunk'].includes(t.highway)||t.bridge==='yes')continue;
        const urban=['city','village'].includes(h.kind),park=h.kind==='park'||style.divided;
        const curb=t.kerb!=='no'&&t.kerb!=='flush'&&(urban||park||t.kerb==='raised'||t.sidewalk==='both');
        const lights=t.lit==='yes'||t.lit!=='no'&&(urban&&!isWalking(t)&&t.highway!=='service'||park&&style.w>=3.2);
        if(!curb&&!lights)continue;
        const L=hi-lo,w=style.w/2;
        for(const side of [-1,1]){
            const sideTag=side===1?'right':'left';
            const walk=!isWalking(t)&&(t['sidewalk:'+sideTag]==='yes'||['both',sideTag,'yes'].includes(t.sidewalk))&&t['sidewalk:'+sideTag]!=='separate';
            const position=(s,r)=>{
                const f=(s-lo)/L,off=(w+r)*side,x=a.x+d.x*s+mix(left.x,right.x,f)*off,z=a.z+d.z*s+mix(left.z,right.z,f)*off;
                return {x,z};
            };
            const free=(s,r)=>{const u=position(s,r);return local.canPlant(u.x,u.z,.09,road);};
            if(lights&&(side===1||park)){
                const gap=park?32:34;
                for(let s=Math.ceil((start+lo-9)/gap)*gap+9-start;s<hi;s+=gap){
                    const u=position(s,.73);
                    if(Math.hypot(u.x-cx,u.z-cz)<radius&&local.canPlant(u.x,u.z,.16,road)&&!local.lamps.some(v=>Math.hypot(v.x-u.x,v.z-u.z)<20))lanterns.push([u.x,u.z,d.z*side,-d.x*side]);
                }
            }
            if(!curb)continue;
            const n=Math.ceil(L/(eco?2.8:1.48)),height=park||isWalking(t)?.065:.125;
            for(let j=0;j<n&&blocks<limit;j++){
                const s=lo+L*j/n,e=lo+L*(j+1)/n-.014;
                if(e<=s||!free((s+e)/2,.115)||!free(s,.14)||!free(e,.14))continue;
                const A=position(s,-.045),B=position(e,-.045),C=position(s,.135),D=position(e,.135);
                A.y=C.y=surfaceHeight(A.x,A.z)+height;B.y=D.y=surfaceHeight(B.x,B.z)+height;
                const base=v=>({...v,y:v.y-height-.12});
                face(A,B,C,D,j%3===0?1:0);face(A,base(A),B,base(B),2);face(C,D,base(C),base(D),1);
                if(walk&&free(s,1.66)&&free(e,1.66)&&free((s+e)/2,.9)){
                    const U=position(s,1.78),V=position(e,1.78);U.y=surfaceHeight(U.x,U.z)+height;V.y=surfaceHeight(V.x,V.z)+height;
                    face(C,D,U,V,3+j%2);face(U,V,base(U),base(V),2);
                }
                blocks++;
            }
        }
    }
    for(const p of lanterns)lamp(...p);
    local.streetLights=lit.length;local.kerbs=blocks;
    addLampHalos(group,lit);
    if(!ix.length)return;
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(edge,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(ix);g.computeVertexNormals();
    const m=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));m.userData.ownedGeometry=m.userData.ownedMaterial=true;group.add(m);
}
// A single transparent batch, not a dynamic light or a shadow map per lamp.
function addLampHalos(group,lit){
    if(!lit.length)return;
    const g=new T.BufferGeometry(),pos=[];
    for(const v of lit)pos.push(v.x+v.dx*.81,v.y,v.z+v.dz*.81);
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        uniforms:{power:haloPower},vertexShader:`void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
            gl_PointSize=clamp(940./max(1.,-p.z),3.,110.);}`,
        fragmentShader:`uniform float power;void main(){float f=max(0.,1.-length(gl_PointCoord-.5)*2.);
            gl_FragColor=vec4(1.,.65,.24,power*f*f*f);}`});
    const halos=new T.Points(g,m);halos.userData.ownedGeometry=halos.userData.ownedMaterial=true;group.add(halos);
}
