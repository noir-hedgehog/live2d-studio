// Reconstruct the exposed far shoulder from the matching raised-arm study.
// Keep the small axillary fold on the chest. The turning humerus carries only
// the round arm shading, so the same fold never opens into two dark streaks.
const path=require('node:path');
const sharp=require('sharp');
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const mix=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,x) {
  const t=clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}
async function axillaStudy(root) {
  const {data,info}=await sharp(path.join(root,'artwork','greeting-study.png')).removeAlpha().raw().toBuffer({resolveWithObject:true});
  function sample(x,y) {
    // Bilinear colour from the skin plate, sliding into the tissue when a
    // subpixel on a boundary would sample the white background or the blouse.
    x=clamp(x,370,468);y=clamp(y,507,651);
    let k=0;
    for(let attempt=0;attempt<12;attempt++) {
      k=(Math.round(y)*info.width+Math.round(x))*3;
      if(data[k]>161 && data[k]-data[k+1]>11 && data[k]-data[k+2]>15) break;
      y-=1.5;
    }
    const xx=Math.floor(x),yy=Math.floor(y),u=x-xx,v=y-yy,index=(yy*info.width+xx)*3;
    const base=[251,221,216],paint=[254,235,231];
    return paint.map((n,c)=>{
      const a=mix(data[index+c],data[index+3+c],u);
      const b=mix(data[index+info.width*3+c],data[index+info.width*3+3+c],u);
      return clamp(n+(mix(a,b,v)-base[c])*.62,0,255);
    });
  }
  function upperArm(id,{rgba:raw,w:width,x:x0,y:y0}) {
    if(id==='armNear') {
      // The near shoulder was covered by the black braid in the illustration.
      // Its old grey-purple antialias belongs to hair, not to the turning arm.
      for(let y=349;y<=409;y++) for(let x=507;x<=546;x++) {
        const k=4*((y-y0)*width+x-x0);
        if(!raw[k+3])continue;
        const t=smooth(349,364,y)*(1-smooth(398,409,y))*smooth(507,518,x)*(1-smooth(537,546,x));
        const col=sample(392+(540-x)*.69,548+(y-355)*.74);
        for(let c=0;c<3;c++)raw[k+c]=Math.round(mix(raw[k+c],col[c],t));
      }
      return;
    }
    for(let y=357;y<=423;y++) {
      let edge=x0+width-1;
      while(edge>280 && raw[4*((y-y0)*width+edge-x0)+3]<92)edge--;
      for(let x=299;x<=edge;x++) {
        const k=4*((y-y0)*width+x-x0),opacity=raw[k+3]/255;
        if(!opacity)continue;
        const t=smooth(357,378,y)*(1-smooth(406,423,y))*smooth(299,317,x);
        if(!t)continue;
        const sx=388+(x-310)*.68,sy=549+(y-357)*.75;
        const color=sample(sx,sy),d=edge-x;
        const contour=.39*Math.exp(-.5*((d-.10)/.70)**2);
        for(let c=0;c<3;c++) raw[k+c]=Math.round(mix(raw[k+c],mix(color[c],[146,101,98][c],contour),t));
      }
    }
  }
  function nearChest(rgba,k,x,y) {
    if(x<499||x>544||y<350||y>430||!rgba[k+3])return;
    const t=smooth(349,366,y)*smooth(499,515,x)*(1-smooth(536,544,x))*(1-smooth(417,430,y));
    const color=sample(399+(535-x)*.63,548+(y-356)*.76);
    for(let c=0;c<3;c++)rgba[k+c]=Math.round(mix(rgba[k+c],color[c],t));
  }
  return {upperArm,nearChest};
}
module.exports=axillaStudy;
