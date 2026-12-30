// Screen budget is independent of geometry, textures and CSS layout. The worker
// has no reliable devicePixelRatio. The view sends it at mount and on resize.
let displayPlan=null,displayCaps=null,textureLevel=0;
function detectDisplay(){
    const gl=renderer.getContext(),web2=renderer.capabilities.isWebGL2;
    const hdr=web2&&renderer.extensions.has('EXT_color_buffer_float');
    const samples=format=>web2?Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES)||[]):[];
    const depth=samples(gl.DEPTH_COMPONENT16);
    const count=format=>Math.max(0,...samples(format).filter(n=>n>1&&n<=4&&depth.includes(n)));
    return {hdr,ldrMS:count(gl.RGBA8),hdrMS:hdr?count(gl.RGBA16F):0,
        limit:Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),renderer.capabilities.maxTextureSize),
        aniso:renderer.capabilities.getMaxAnisotropy()||1};
}
function planDisplay(w,h,dpr,settings,adaptive,caps){
    const r=settings.resolution??1,aa=settings.aa||'off';
    const hdr=!!(caps.hdr&&settings.ultra&&(settings.aces||settings.bloom));
    const ms=aa==='msaa'?(hdr?caps.hdrMS:caps.ldrMS):0;
    const edge=aa==='edge'||(aa==='msaa'&&!ms);
    const ratio=Math.max(1,Math.min(3,dpr||1));
    const target=[.8,1,Math.min(1.5,ratio),Math.min(2,ratio)][r];
    // Include the resolve texture, depth, canvas, two quarter-size bloom targets
    // and multisampled colour/depth. Budget is for screen buffers, not scene assets.
    const bpp=8+(ms||edge||settings.ultra?((hdr?8:4)+4)*(1+ms)+1:0);
    const ceiling=Math.min(3200000,112*1048576/bpp);
    const pixels=[530000,900000,Math.min(1600000,ceiling*.79),ceiling][r];
    const scale=Math.min(target,Math.sqrt(pixels/(w*h)),caps.limit/Math.max(w,h))*adaptive;
    return {scale,ms,edge,hdr,aa:ms?'MSAA ×'+ms:edge?'Edge':'Off',width:Math.floor(w*scale),height:Math.floor(h*scale),bpp};
}
function filterMap(map,level=textureLevel){
    map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
    map.anisotropy=Math.min(displayCaps?.aniso||1,[2,4,8][level]);map.needsUpdate=true;
    return map;
}

const foliageCoverage={value:0};
// Keep the shared map identities used by the sky, bark and shadow casters.
// Local material clones and the ground atlas are released on the next rebuild.
function refreshTextures(){
    roadPixels.clear();fineNoise?.dispose();fineNoise=null;
    strataMap?.dispose();strataMap=null;
    if(!highNoise)return;
    updateAggregate();
    for(const [shape,type] of [['crown','oak'],['firFan','fir'],['grassTuft','grass']]){
        const map=highMats[shape].map;
        map.dispose();map.image.width=map.image.height=1;
        map.image=bakePlant(type).image;filterMap(map);
    }
}
