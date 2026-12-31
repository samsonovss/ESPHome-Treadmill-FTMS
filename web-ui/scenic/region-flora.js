// A single instanced fan per palm. Tapered, folded fronds, no overlapping cards.
function palmFan(){
    if(geometryLibrary.palmFan)return;
    const pos=[],rgb=[];
    for(let i=0;i<11;i++){
        const a=i*2.39996,l=i<7?1:.74,peak=i<7?.23:.47,tip=i<7?-.37:.26;
        const point=(r,w,y)=>[Math.cos(a)*r*l-Math.sin(a)*w,y,Math.sin(a)*r*l+Math.cos(a)*w];
        const root=point(0,0,0),spine=point(.47,0,peak),end=point(1,0,tip);
        for(const sign of [-1,1]){
            const wing=point(.44,.133*sign,peak-.098),tail=point(.79,.089*sign,mix(peak,tip,.45)-.035);
            for(const tri of [[root,spine,wing],[wing,spine,tail],[tail,spine,end]]){
                const k=(i<7?.74:1)*(sign>0?1:.81);
                for(const v of sign>0?tri:tri.reverse()){pos.push(...v);rgb.push(k,k,k*.87);}
            }
        }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.computeVertexNormals();geometryLibrary.palmFan=g;
}
function treeHabit(t,site,x,z){
    const name=[t.species,t.genus,t.taxon,t['species:en'],t.trees].filter(Boolean).join(' ').toLowerCase();
    if(/palm|arecaceae|cocos|phoenix|washingtonia|roystonea|elaeis/.test(name))return 'palm';
    if(/picea|abies|spruce|fir\b|ель|пихта/.test(name))return 'fir';
    if(/pinus|pine\b|сосн/.test(name))return 'pine';
    if(/betula|populus|birch|poplar|бер[её]з/.test(name))return 'slim';
    if(/salix|quercus|willow|oak|дуб/.test(name))return 'wide';
    if(name||t.leaf_type==='needleleaved'||t.wood==='coniferous')return '';
    if(site.tropic&&!site.high){
        const grove=.5+.24*Math.cos(x*.033+z*.051)+.25*Math.sin(z*.023-x*.041);
        const wild=t.natural==='wood'||t.landuse==='forest';
        const dice=rndFactory(Math.imul(Math.round(x*11),2654435761)^Math.imul(Math.round(z*11),1597334677));
        if(dice()<(wild?.08:site.dry?.12:.35)+grove*(wild?.09:.47))return 'palm';
    }
    return '';
}
