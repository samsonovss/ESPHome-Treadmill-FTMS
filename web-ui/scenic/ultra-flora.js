// Reuse the mapped/high placement. Moving tips only; roots never walk over a road.
function dressPlant(mesh,shape,cx,cz,list){
    const grass=shape==='grassTuft',original=mesh.material;
    const mat=mesh.material=original.clone();mesh.userData.ownedMaterial=true;
    mat.alphaToCoverage=true;
    mat.customProgramCacheKey=()=>grass?'ultra-grass-1':'ultra-leaf-1';
    mat.onBeforeCompile=(s,r)=>{
        original.onBeforeCompile(s,r);ultraShader(s);
        s.vertexShader='uniform float uFlora,uTime; varying float spray;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          vec3 root=instanceMatrix[3].xyz;
          float gust=dot(root.xz,vec2(.52,.39));
          float tip=uv.y*uv.y;
          spray=(.64*uv.y+.13*sin(gust*3.1)+.14*position.x)*uFlora;
          float wind=sin(gust+uTime*1.52)+.36*sin(.73*gust+3.4*uTime+position.z);
          transformed.x+=tip*wind*uFlora*${grass?'.135':'.028'};
        `);
        s.fragmentShader='varying float spray;\n'+s.fragmentShader.replace('#include <envmap_fragment>',`#include <envmap_fragment>
          if(uFlora>.5){
            float coverU=clamp(spray+.42*diffuseColor.g,0.,1.);
            outgoingLight*=mix(${grass?'vec3(.42,.56,.67)':'vec3(.72,.79,.78)'},vec3(1.37,1.21,.86),coverU);
            outgoingLight+=vec3(.07,.1,.012)*smoothstep(.67,1.,coverU)*diffuseColor.g;
            outgoingLight+=uWarm*vec3(.105,.115,.018)*coverU*coverU*diffuseColor.g;
          }`);
    };
    if(!grass||quality==='eco')return;
    mesh.userData.noMirror=true;
    // Stable slots tied to route bins, not to the camera at preparation time.
    const ids=[];
    for(let i=0;i<mesh.count;i++)if(list[i].blade)ids.push(i);
    const count=Math.min(ids.length,620);if(!count)return;
    const xyz=[],rgb=[],idx=[],rnd=rndFactory(77236);
    for(let i=0;i<9;i++){
        const a=i*2.4,x=Math.cos(a),z=Math.sin(a),q=.19+rnd()*.68,h=.51+rnd()*.46,w=.017+rnd()*.023,k=xyz.length/3;
        for(const [t,b] of [[0,-1],[0,1],[.57,-.66],[.57,.66],[1,0]]){
            const r=q+t*t*.39;xyz.push(x*r-z*w*b,t*h,z*r+x*w*b);rgb.push(.25+.96*t,.38+.77*t,.19+.42*t);
        }
        idx.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);g.computeVertexNormals();
    const m=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    m.onBeforeCompile=s=>{
        s.uniforms.uTime=ultraU.uTime;s.uniforms.plantEye={value:camera.position};
        s.vertexShader='uniform vec3 plantEye;uniform float uTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          float gust=dot(instanceMatrix[3].xz,vec2(.52,.39));
          transformed*=1.-smoothstep(15.,26.,distance(plantEye.xz,instanceMatrix[3].xz));
          transformed.x+=position.y*position.y*(.17*sin(gust+uTime*1.52)+.06*sin(.73*gust+3.4*uTime+position.z));`);
    };
    const blades=grassBlades=new T.InstancedMesh(g,m,count),matrix=new T.Matrix4(),color=new T.Color();
    for(let i=0;i<count;i++){
        const id=ids[i];mesh.getMatrixAt(id,matrix);mesh.getColorAt(id,color);
        blades.setMatrixAt(i,matrix);blades.setColorAt(i,color);
    }
    Object.assign(blades.userData,{ownedGeometry:true,ownedMaterial:true,noCast:true,noMirror:true});
    blades.frustumCulled=false;blades.visible=graphics.flora;
}
