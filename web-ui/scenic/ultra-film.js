// Ultra: one scene render. Linear half float where supported, sRGB8 elsewhere.
// The two small blur buffers are reused; no copies of the DOM/HUD or mirror.
let film=null;
function filmPlan(ultra,aces,bloom,eco,scale){
    const glow=ultra&&bloom&&!eco&&scale>=.84;
    return {pass:ultra&&(aces||glow),glow};
}
function releaseFilm(){
    if(!film)return;
    for(const o of film.resources)o.dispose();
    film=null;
}
function createFilm(){
    const {hdr,ms}=displayPlan;
    const Target=ms?T.WebGLMultisampleRenderTarget:T.WebGLRenderTarget;
    const source=new Target(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType,encoding:hdr?T.LinearEncoding:T.sRGBEncoding,stencilBuffer:false});
    if(ms)source.samples=ms;
    const tiny=()=>new T.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false});
    const a=tiny(),b=tiny(),size=new T.Vector2(),eye=new T.OrthographicCamera(-1,1,1,-1,0,1);
    const uniforms={edgeAA:{value:0},pixel:{value:new T.Vector2()},frame:{value:source.texture},lightMap:{value:a.texture},dx:{value:new T.Vector2()},cut:{value:1},strength:{value:0},grade:{value:0},exposureFilm:{value:1},tint:{value:new T.Vector3()}};
    const shader=code=>new T.ShaderMaterial({toneMapped:false,depthTest:false,depthWrite:false,uniforms,
        vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
        fragmentShader:`varying vec2 v; uniform sampler2D frame,lightMap;uniform vec2 dx,pixel;uniform float edgeAA;uniform float strength,cut,grade;uniform vec3 tint;
        vec3 readRGB(vec2 p){vec4 f=texture2D(frame,p);return ${hdr?'f':'sRGBToLinear(f)'}.rgb;}
        `+code});
    // Average four bilinear footprints after thresholding; keep coloured lamps.
    const bright=shader(`vec3 pick(vec2 p){vec3 c=min(readRGB(p),vec3(4.));float l=dot(c,vec3(.27,.62,.11));
        return c*smoothstep(cut*.72,cut*1.17,l);}
        void main(){vec2 e=dx*vec2(-1.,1.);gl_FragColor=vec4((pick(v+dx)+pick(v-dx)+pick(v+e)+pick(v-e))*.125,1.);}`);
    const blur=shader(`void main(){vec2 d=dx*1.385,e=dx*3.231;
        vec3 c=texture2D(lightMap,v).rgb*.227+(texture2D(lightMap,v+d).rgb+texture2D(lightMap,v-d).rgb)*.3162
          +(texture2D(lightMap,v+e).rgb+texture2D(lightMap,v-e).rgb)*.0703;
        gl_FragColor=vec4(c,1.);}`);
    // Use this bundled Three revision's ACES input/output matrices and fit.
    const finish=shader(T.ShaderChunk.tonemapping_pars_fragment.replaceAll('toneMappingExposure','exposureFilm')+`
        // Short directional edge filter. Leave flat areas and fine grain untouched.
        float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
        vec3 edgeResolve(vec3 c){
          float n=lum(readRGB(v+vec2(0.,pixel.y))),s=lum(readRGB(v-vec2(0.,pixel.y)));
          float e=lum(readRGB(v+vec2(pixel.x,0.))),w=lum(readRGB(v-vec2(pixel.x,0.)));
          float hi=max(max(n,s),max(e,w)),lo=min(min(n,s),min(e,w));
          vec2 dir=vec2(n-s,w-e);float span=max(abs(dir.x),abs(dir.y));
          if(span<max(.025,hi*.14))return c;
          vec2 d=.68*pixel*dir/span;
          vec3 a=.5*(readRGB(v+d)+readRGB(v-d));
          float k=smoothstep(.12,.6,span/max(.05,hi));
          return mix(c,a,.58*k*step(lo-.01,lum(a))*step(lum(a),hi+.01));
        }
        void main(){vec3 c=readRGB(v);
          if(edgeAA>.5)c=edgeResolve(c);
          if(strength>0.)c+=texture2D(lightMap,v).rgb*strength;
          if(grade>.5){
            float y=dot(c,vec3(.2126,.7152,.0722));
            c*=mix(vec3(.92,.98,1.105),tint,smoothstep(.03,.46,y));
            c=ACESFilmicToneMapping(max(c,vec3(0.)));
            c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.035);
            c+=vec3(.006,.009,.013)*(1.-smoothstep(.0,.115,y));
            vec2 p=v-.5;c*=1.-.44*dot(p,p);
          }
          gl_FragColor=vec4(clamp(c,0.,1.),1.);
          #include <encodings_fragment>
        }`);
    const quad=new T.Mesh(new T.PlaneGeometry(2,2),finish);quad.frustumCulled=false;
    const screen=new T.Scene();screen.add(quad);screen.name='Ultra colour';
    return {source,a,b,eye,size,uniforms,quad,screen,bright,blur,finish,hdr,resources:[source,a,b,bright,blur,finish,quad.geometry]};
}
function renderUltra(){
    const plan=filmPlan(graphics.ultra,graphics.aces,graphics.bloom,quality==='eco',highScale);
    if(!plan.pass&&!displayPlan.ms&&!displayPlan.edge){releaseFilm();renderer.render(scene,camera);return;}
    if(!film)film=createFilm();
    const {source,a,b,eye,size,uniforms:u,quad,screen,bright,blur,finish,hdr}=film;
    renderer.getDrawingBufferSize(size);source.setSize(size.x,size.y);
    const light=graphics.light,pass=(mat,target)=>{quad.material=mat;renderer.setRenderTarget(target);renderer.render(screen,eye);};
    try{
        renderer.setRenderTarget(source);renderer.render(scene,camera);
        u.edgeAA.value=Number(displayPlan.edge);u.pixel.value.set(1/size.x,1/size.y);
        u.grade.value=Number(!!(graphics.ultra&&graphics.aces));u.exposureFilm.value=[1.035,.99,1.33][light];
        u.tint.value.set(1.064,1.005,.982);if(light===2)u.tint.value.set(1.025,1.,1.08);
        u.strength.value=plan.glow?[.21,.31,.52][light]:0;
        if(plan.glow){
            const w=Math.ceil(size.x/4),h=Math.ceil(size.y/4);a.setSize(w,h);b.setSize(w,h);
            u.cut.value=hdr?[1.21,.94,.52][light]:[.93,.84,.48][light];
            u.dx.value.set(1/size.x,1/size.y);pass(bright,a);
            u.dx.value.set(1.2/w,0);u.lightMap.value=a.texture;pass(blur,b);
            u.dx.value.set(0,1.2/h);u.lightMap.value=b.texture;pass(blur,a);
        }
        u.lightMap.value=plan.glow?a.texture:source.texture;pass(finish,null);
    }finally{renderer.setRenderTarget(null);}
}
