// Metre-locked micro-relief. Preserve the High atlas, OSM paint and road fit.
function coatSurface(mat,road){
    const base=mat.onBeforeCompile;
    mat.customProgramCacheKey=()=>road?'ultra-asphalt-v1':'ultra-land-v1';
    mat.onBeforeCompile=(s,r)=>{
        base(s,r);ultraShader(s);
        if(!road){
            Object.assign(s.uniforms,{uMirror:reflected,uMirrorVP:mirrorVP,uPool:pool});
            s.fragmentShader='uniform sampler2D uMirror; uniform mat4 uMirrorVP; uniform vec2 uPool;\n'+s.fragmentShader;
        }
        s.fragmentShader=s.fragmentShader.replace('#include <envmap_fragment>',`#include <envmap_fragment>
        ${road?'':waterGLSL}
        if(uFinish>.5 ${road?'':'&& water<.5'}){
          vec3 V=normalize(cameraPosition-site);
          float detail=1.-smoothstep(8.,58.,distance(cameraPosition,site));
          vec2 n=chips.gb*.58+grain.rg*.92+mottling.gb*.29;
          float rough=dot(n,keyDir.xz);
          ${road?`
          float tarMask=clamp(dark*2.,0.,1.);
          float gritMask=1.-smoothstep(.32,.68,baseTint.g);
          float wear=smoothstep(.15,.43,streaks.g+chips.b*.46+grain.r*.32);
          float polish=pow(max(0.,dot(normalize(V+keyDir),normalize(vec3(n.x*.22,1.,n.y*.22)))),18.);
          float seamNoise=texture2D(aggregate,vec2(pos.x*.0018,pos.y*.003)+mottling.r*.0005).b;
          float fissure=(1.-smoothstep(.002,.021,abs(seamNoise-.45)))*smoothstep(.06,.27,streaks.b);
          float dust=lip*(.5+.43*streaks.g+grain.b*.46);
          float verge=lip*detail*clamp(.65+streaks.r*1.85+grain.b*.83,0.,1.);
          outgoingLight*=1.-verge*.34;
          outgoingLight+=vec3(.15,.093,.037)*verge*smoothstep(-.05,.32,chips.g);
          outgoingLight*=1.+gritMask*detail*(rough*.42+wear*.22-fissure*.58+chips.r*.24);
          outgoingLight+=gritMask*detail*(vec3(.054,.039,.019)*dust+uWarm*polish*(.036+.055*track)*tarMask);
          outgoingLight+=skyTint*tarMask*pow(1.-abs(V.y),5.)*.037*(.81+track*.36);`
          :`
          float crack=1.-smoothstep(.012,.075,abs(fissure.g-.36));
          float shelf=smoothstep(.33,.63,fissure.b+strata.g*.62);
          float edgeStone=1.-smoothstep(.014,.073,abs(chips.r+.51*grain.g));
          outgoingLight*=max(.36,1.+rough*detail*.52+ledge*(shelf*.19-.14-.37*crack+strata.g*.22)-detail*edgeStone*.19*(1.-turf));
          outgoingLight+=vec3(.065,.049,.026)*max(0.,chips.g+mottling.b*.33)*detail*(1.-turf);
          outgoingLight*=mix(vec3(1.),mix(vec3(.74,.87,.79),vec3(1.13,1.025,.84),.5+streaks.g),turf);`}
        }
        ${hazeGLSL}`);
    };
}
function coatBuildings(mesh){
    const mat=mesh.material=mesh.material.clone();mesh.userData.ownedMaterial=true;
    mat.customProgramCacheKey=()=> 'ultra-facade-v1';
    mat.onBeforeCompile=s=>{
        ultraShader(s);s.uniforms.uNoise={value:highNoise};
        const v='varying vec3 site,faceDir;\n';
        s.vertexShader=v+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          site=position;faceDir=normal;`);
        s.fragmentShader=v+'uniform sampler2D uNoise;\n'+s.fragmentShader.replace('#include <envmap_fragment>',`#include <envmap_fragment>
          if(uFinish>.5){
            vec3 V=normalize(cameraPosition-site);
            vec2 wall=vec2(dot(site.xz,vec2(faceDir.z,-faceDir.x)),site.y);
            float roof=smoothstep(.35,.8,abs(faceDir.y));
            vec2 st=mix(wall,site.xz,roof);
            vec3 fleck=texture2D(uNoise,st*.098).rgb-.5;
            vec3 stain=texture2D(uNoise,st*vec2(.012,.0017)).rgb-.5;
            vec2 tile=st*mix(vec2(2.42,6.6),vec2(2.7,3.8),roof);
            // Fade subpixel grout before fract() can alias it into alternating roof bands.
            #if __VERSION__ >= 300
              float resolve=1.-smoothstep(.14,.64,max(fwidth(tile.x),fwidth(tile.y)));
            #else
              float resolve=1.-smoothstep(10.,32.,length(cameraPosition-site));
            #endif
            tile.x+=mod(floor(tile.y),2.)*.5;
            vec2 joint=abs(fract(tile)-.5);
            float mortar=mix(.17,smoothstep(.39,.5,max(joint.x,joint.y)),resolve);
            float fade=1.-smoothstep(9.,44.,length(cameraPosition-site));
            float pane=step(diffuseColor.r*1.22,diffuseColor.b)*(1.-roof);
            float brick=step(diffuseColor.g*1.58,diffuseColor.r);
            outgoingLight*=1.+stain.g*.21+fade*(fleck.r*.29-mortar*(.08+.18*roof+.15*brick));
            vec3 R=reflect(-V,normalize(faceDir));
            vec3 glass=mix(vec3(.05,.074,.067),uBlue*.46+uWarm*.105,smoothstep(-.19,.14,R.y+stain.r*.08));
            outgoingLight=mix(outgoingLight,glass,pane*(.36+.44*pow(1.-abs(dot(V,normalize(faceDir))),3.)));
          }
          ${hazeGLSL}`);
    };
}
