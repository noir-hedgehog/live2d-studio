#!/usr/bin/env node
// Run with Node and Playwright Chromium installed. Uses the real engine with
// an isolated painted scene to place a shadow on a precisely known pixel.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..');
async function probe(browser,mode) {
  const page=await browser.newPage({viewport:{width:540,height:930}});
  try {
    await page.setContent('<style>*{margin:0}canvas{width:520px;height:920px}</style><canvas id="stage"></canvas>');
    for(const script of ['leg-light.js','engine.js'])await page.addScriptTag({path:path.join(root,script)});
    return await page.evaluate(async mode=>{
      const canvas=document.getElementById('stage'),get=canvas.getContext.bind(canvas);
      canvas.getContext=(name,opt)=>(mode==='canvas'&&name.startsWith('webgl'))||(mode==='gl1'&&name==='webgl2')?null:get(name,opt);
      const state={depth:95,farX:0,hem:1,hemY:0,kneeZ:0,heel:0,puff:0};
      function plate(id,x,y,w,h,render) {
        const source=document.createElement('canvas');source.width=w;source.height=h;
        render(source.getContext('2d'));
        return {id,x,y,width:w,height:h,src:source.toDataURL(),rows:30,cols:12};
      }
      const f=plate('legFar',182,1000,157,800,c=>{
        c.fillStyle='#f7dfda';c.fillRect(12,10,117,780);
        c.fillStyle='#fdeadf';c.fillRect(12,242,117,82);
        c.fillStyle='#d29289';c.fillRect(38,260,5,25);
        c.clearRect(0,513,157,84);c.fillStyle='#ffe8e3';c.fillRect(13,521,69,68);
      });
      const n=plate('legNear',278,1000,156,800,c=>{
        c.fillStyle='#d1aca9';c.fillRect(15,10,125,780);
        // The shipped illustration paints both kneecaps almost equally
        // bright despite the quite different exposure of the two calves.
        c.fillStyle='#fdeadf';c.fillRect(15,242,125,82);
        c.clearRect(42,585,22,30);c.fillStyle='rgba(231,200,194,.48)';c.fillRect(12,30,3,745);
      });
      n.toeSrc=plate('shoe',278,1000,156,800,c=>{
        c.fillStyle='#6595c8';c.fillRect(15,630,125,161);
      }).src;
      const hem=plate('skirt',141,967,303,240,c=>{
        c.fillStyle='#f1edf3';c.fillRect(0,0,303,240);c.clearRect(0,214,131,26);
      });
      const bind={hip:[0,850,0],knee:[0,1270,0],ankle:[0,1630,0]};
      const pose=()=>({puff:state.puff,brim:state.puff,spine:{far:{bind},near:{bind},balance:{
        far:{soleZ:state.depth,hip3D:bind.hip,knee3D:[0,bind.knee[1],state.kneeZ],ankle3D:bind.ankle},
        near:{soleZ:0,heelAngle:state.heel},frontLeg:state.depth>=0?'legFar':'legNear'}}});
      const rig={
        Motion:class {constructor(){this.look={};}step(){return pose();}},
        views:{full:{cx:260,cy:1390,width:520,height:920}},
        deform(part,x,y,p,out,i){out[i]=x+(part.id==='legFar'?state.farX:0);out[i+1]=y+(part.id==='skirt'?state.hemY:0);},
        opacity:id=>id==='skirt'?state.hem:1
      };
      const e=await PortraitEngine.create(canvas,{model:{width:520,height:1800,parts:[n,f,hem]},rig});
      e.setPlaying(false);
      const out=document.createElement('canvas');out.width=520;out.height=920;
      const ctx=out.getContext('2d',{willReadFrequently:true}),images={};
      function frame(name){
        e.pose=pose();e.render();ctx.clearRect(0,0,520,920);ctx.drawImage(canvas,0,0);
        const sample=(x,y)=>Array.from(ctx.getImageData(Math.floor(x),Math.floor(y-930),1,1).data);
        images[name]={far:sample(242,1430),near:sample(378,1430),overlap:sample(303,1400),shoe:sample(376,1720),
          farKnee:sample(245,1280),nearKnee:sample(373,1280),crease:sample(222,1270),
          cast:sample(321,1415),belowHem:sample(366,1221),beyondHem:sample(365,1270),
          notch:sample(420,1270),air:sample(177,1218),shoeGap:sample(325,1593),half:sample(291,1430),
          croppedCaster:sample(321,1546),cloth:sample(372,1162)};
      }
      frame('farFront');state.heel=25;frame('toeUp');state.heel=0;
      state.puff=1;frame('raisedHem');state.hemY=-105;frame('uncoveredThigh');
      state.hemY=0;state.puff=0;frame('settledHem');
      state.kneeZ=200;frame('bent');state.kneeZ=0;state.hem=0;frame('noHem');
      state.farX=-100;frame('apart');state.farX=0;state.hem=1;state.depth=-65;frame('nearFront');
      // Isolate inversion of a partially covered target across a range of
      // depths. An overlay turning the transparent antialias edge opaque fails.
      const legParts=e.parts.filter(p=>p.id.startsWith('leg')),alphaErrors=[];
      for(const depth of [-84,-24,0,19,50,110]) {
        state.depth=depth;e.pose=pose();e.render();
        for(const part of legParts) {
          const buf=part.ctx.getImageData(0,0,part.width,part.height).data;
          let worst=0;for(let i=0;i<part.alpha.length;i++)worst=Math.max(worst,Math.abs(buf[4*i+3]-part.alpha[i]));
          alphaErrors.push(worst);
        }
      }
      const actual=e.rendererType==='Canvas 2D'?'canvas':e.renderer.mipmaps?'gl2':'gl1';
      e.destroy();return {actual,images,alphaErrors};
    },mode);
  } finally {await page.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
  try {
    let reference;
    for(const mode of ['gl2','gl1','canvas']){
      const {actual,images:v,alphaErrors}=await probe(browser,mode);
      if(process.env.LEG_LIGHT_SAMPLES)console.log(JSON.stringify({mode,images:v}));
      assert.equal(actual,mode);assert.ok(Math.max(...alphaErrors)<=1,'Shading changed the leg silhouette');
      const {farFront:a,nearFront:b,noHem:o,apart:c}=v;
      assert(a.far[1]>b.far[1]+32 && b.near[1]>a.near[1]+32,'Diffuse depth must reverse the baked lighting');
      assert(a.farKnee[1]>b.farKnee[1]+6 && b.nearKnee[1]>a.nearKnee[1]+6,
        'Matching pale kneecap paint lost the change in depth exposure');
      for(const knee of [a.farKnee,b.farKnee,a.nearKnee,b.nearKnee])
        assert(knee[0]-knee[1]>=24 && knee[1]-knee[2]>=7,'The knee highlight lost its warm skin tone');
      assert(b.farKnee[1]>b.crease[1]+30,'The rear knee lost its painted crease');
      assert(v.toeUp.shoe[2]>v.toeUp.shoe[0]+38,'Raised heel did not expose the registered shoe art');
      assert.deepEqual(a.near,v.toeUp.near,'Changing the shoe art spilled onto the upper leg');
      assert(v.bent.far[1]<a.far[1]-7,'Shin rotation must move the diffuse light even with both feet fixed');
      assert.deepEqual(v.bent.near,a.near,'One bent knee changed lighting on the other shin');
      assert(o.belowHem[1]>a.belowHem[1]+15,'Skirt must cast below its current opaque silhouette');
      assert(v.raisedHem.belowHem[1]>a.belowHem[1]+8 && v.raisedHem.belowHem[1]<o.belowHem[1],
        'An opened skirt needs a lighter penumbra while retaining contact shading');
      assert.deepEqual(v.raisedHem.far,a.far,'Opening the skirt changed the exposed calf');
      assert(v.uncoveredThigh.belowHem[1]>o.belowHem[1]+5,'Freshly uncovered skin must receive warm reflected light');
      assert.deepEqual(v.uncoveredThigh.beyondHem,a.beyondHem,'Fill leaked onto skin outside the original skirt shadow');
      assert.deepEqual(v.settledHem,a,'The skirt left a patch of stale illumination after settling');
      assert.deepEqual(o.beyondHem,a.beyondHem,'Hem shadow leaked too far');
      assert(c.cast[1]>o.cast[1]+17,'Adjacent legs must cast when their projected masks overlap');
      assert.deepEqual(c.croppedCaster,o.croppedCaster,'Empty space within the caster produced a false shadow');
      assert.deepEqual(a.cloth,b.cloth,'Lighting escaped onto the skirt');
      assert.equal(a.air[3],0);assert.equal(a.notch[3],0);assert.equal(a.shoeGap[3],0);
      assert(c.half[3]>115 && c.half[3]<130);
      if(reference)for(const tag of Object.keys(v))for(const key of Object.keys(v[tag])){
        const diff=Math.max(...v[tag][key].map((n,i)=>Math.abs(n-reference[tag][key][i])));
        assert(diff<=2,mode+' '+tag+'/'+key+' '+v[tag][key]+' versus '+reference[tag][key]);
      }
      reference=v;console.log(mode+' passed depth reversal, clipped hem/leg projections, transparent holes and edge alpha');
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
