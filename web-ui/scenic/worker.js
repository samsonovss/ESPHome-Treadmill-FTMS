// Only the next OSM window goes to this short-lived parser. Reuse the
// same-origin bundle, not another renderer. Fall back to the inline parser
// when a browser lacks nested workers or the asset cannot be loaded.
const scenicSource=typeof document==='undefined'?self.location?.href:document.currentScript?.src;
function convertAhead(data,signal){
    if(!scenicSource||!self.Worker||signal.aborted)return null;
    return new Promise(resolve=>{
        let parser,timer;
        const stop=()=>finish(null);
        function finish(value){
            clearTimeout(timer);signal.removeEventListener('abort',stop);
            parser?.terminate();resolve(value);
        }
        try{
            parser=new Worker(scenicSource);
            parser.onmessage=e=>finish(e.data);
            parser.onmessageerror=stop;
            parser.onerror=e=>{e.preventDefault();stop();};
            signal.addEventListener('abort',stop);
            timer=setTimeout(stop,4000);
            parser.postMessage({type:'convert',data});
        }catch{stop();}
    });
}
// Same immutable bundle in both contexts. Capability check precedes canvas transfer.
if(typeof document==='undefined'){
    let engine=null,host=null,current=0;
    function dispose(){try{engine?.release();}finally{engine=null;host=null;}}
    self.onmessage=({data:d})=>{
        if(d.type==='convert'){
            try{postMessage(self.osmtogeojson(d.data,{flatProperties:false}));}
            catch{postMessage(null);}
            return;
        }
        const id=d.id;
        const send=(type,value)=>postMessage({id,type,value});
        const fail=e=>{if(id===current){send('error',String(e.message));dispose();}};
        try{
            if(d.type==='probe'){
                let ok=false;
                try{
                    const gl=new OffscreenCanvas(2,2).getContext('webgl2');
                    ok=!!gl&&!!self.requestAnimationFrame&&!!self.createImageBitmap&&!!new OffscreenCanvas(2,2).getContext('2d');
                    gl?.getExtension('WEBGL_lose_context')?.loseContext();
                }catch{}
                send('available',ok);return;
            }
            if(d.type==='start'){
                dispose();current=id;
                host={isConnected:true,closest:()=>true,dpr:d.dpr,clientWidth:d.width,clientHeight:d.height,canvas:d.canvas};
                engine=self.ScenicV120({...d.options,host,fail,ready:()=>send('ready'),stats:s=>send('stats',s),
                    mini:value=>postMessage({id,type:'mini',value},[value.image])});
                engine.start().catch(fail);return;
            }
            if(id!==current||!engine)return;
            if(d.type==='release')dispose();
            else if(d.type==='resize'){host.dpr=d.dpr;host.clientWidth=d.width;host.clientHeight=d.height;engine.resize();}
            else if(d.type==='update')engine.update(d.value);
            else if(d.type==='graphics')engine.configure(d.value);
            else if(d.type==='camera')engine.camera(d.value);
            else if(d.type==='quality')engine.qualityMode(d.value,true);
        }catch(e){fail(e);}
    };
}
