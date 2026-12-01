// One painted surface from the acromion across the armpit to the bodice.
// The original illustration supplies the outer line, highlight and axillary
// crease. The short hidden strip beneath the elastic continues that same skin.
const path=require('node:path');
const sharp=require('sharp');
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
function along(rows,x) {
  for(let i=1;i<rows.length;i++)if(x<=rows[i][0]){
    const [a,y]=rows[i-1],[b,z]=rows[i];return mix(y,z,clamp((x-a)/(b-a)));
  }
  return rows.at(-1)[1];
}
const originalHem=[[267,424],[281,402],[287,396],[294,393.6],[300,396],[308,403.5],[316,407.9],
  [320,407.8],[327,404.4],[332,403.3],[335,404.1],[341,408.4],[347,411],[358,409],[376,411]];
const skinTop=[[267,444],[287,402],[290,393],[293,379],[297,361],[301,350],[307,340],[314,334],[321,331],
  [330,330],[339,329],[349,326],[359,324],[369,321],[380,315],[387,310]];
const outside=[[348,303.4],[357,299.3],[367,296.4],[376,294.1],[384,292.1],[394,289],[407,285.7],[425,281.5],[449,275.5],[459,273]];
const notch=[[292,458],[299,440],[307.5,421.5],[312,411.1],[316,401.5],[319.7,400.35],[322.8,400.45],[325,401.9],[327.1,405.4],[329.2,410.1],[331.1,417.7],[334.3,432],[340.8,451]];
const seam=[[310,375],[325,355],[340,347],[355,341],[376,334],[390,330],[406,326],[423,331],[450,340]];
const strapX=[[382,343.0],[390,340.75],[399,339],[406,337.65],[418,335.05]];
module.exports=async function buildShoulder(root,entries,p,bodice,cloth,photo) {
  const x=263,y=304,width=120,height=154,id='axillaFar',src='model/garment/'+id+'.png';
  const shape='M265 458 Q275 419 286 392 C290 371 293 353 304 339 Q313 326 328 326 '
    +'Q359 325 383 310 V458 H343 Q335 434 330 411 C327.7 405.7 325.2 400 321 400.3 '
    +'C317.5 401.1 312.1 410.2 307.5 421.5 Q300.1 441.4 293 458Z';
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+[x,y,width,height].join(' ')+'"><path d="'+shape+'" fill="white"/></svg>';
  const mask=await sharp(Buffer.from(svg)).ensureAlpha().extractChannel(3).raw().toBuffer();
  const rgba=Buffer.alloc(width*height*4);
  for(let row=0;row<height;row++)for(let col=0;col<width;col++){
    const sx=x+col,sy=y+row,k=4*(row*width+col);
    const hem=along(originalHem,sx),edge=along(skinTop,sx),join=along(seam,sy);
    let a=mask[row*width+col]/255;
    if(!a)continue;
    const old=3*(sy*736+sx),yr=Math.min(sy,Math.floor(hem-6)),sample=3*(yr*736+sx);
    const amt=smooth(hem-5,hem-1.4,sy);
    const outlineX=along(outside,sy),outerDist=sx-outlineX;
    const donorY=Math.min(380,sy),donorX=sx+along(outside,donorY)-outlineX;
    const under=3*(donorY*736+Math.floor(donorX)),fraction=donorX-Math.floor(donorX);
    const cap=smooth(377,392,sy)*(1-smooth(7,23,outerDist));
    const pigment=[0,1,2].map(c=>mix(mix(photo[old+c],photo[sample+c],amt),mix(photo[under+c],photo[under+c+3],fraction),cap));
    const edgeZone=cap>.02?outerDist<3.5:sy<edge+4.8 && sy<hem-2;
    const paper=edgeZone?clamp((255-Math.min(...pigment))/95):1;
    a*=paper;
    if(cap>.5 && outerDist < -2)a=0;
    // The silhouette continues below the hidden elastic using its own
    // painted outer edge sampled upstream along the upper-arm axis.
    const ny=along(notch,sx),slope=along(notch,sx+.5)-along(notch,sx-.5);
    const rim=(ny-sy)/Math.hypot(1,slope);
    const inFold=smooth(291,303,sx)*(1-smooth(333,341,sx))*smooth(376,398,sy);
    const penumbra=.36*Math.exp(-.5*((rim-1.2)/3.4)**2)*inFold;
    const edgeInk=.52*Math.exp(-.5*((rim-.25)/.72)**2)*inFold;
    for(let c=0;c<3;c++){
      const rgb=paper>0 && paper<1?(pigment[c]-255*(1-paper))/paper:pigment[c];
      const shade=mix(rgb-amt*[.3,1.3,1][c],[234,191,184][c],penumbra);
      rgba[k+c]=clamp(Math.round(mix(shade,[148,105,96][c],edgeInk)),0,255);
    }
    const fade=(1-smooth(join+5,join+14,sx))*(1-smooth(430,450,sy));
    rgba[k+3]=Math.round(255*a*fade);
  }
  // Keep the central bodice and the chest-side edge of the strap stationary.
  // Extend the two ink edges to their seam before drawing the flounce over it.
  for(let row=0;row<p.height;row++)for(let col=0;col<p.width;col++){
    const sx=p.x+col,sy=p.y+row,k=4*(row*p.width+col);
    if(sx<x||sx>x+width||sy<y||sy>y+height)continue;
    const clothA=cloth[row*p.width+col]/255;
    const fade=smooth(along(seam,sy)-3,along(seam,sy)+3,sx);
    bodice[k+3]=Math.round(mix(bodice[k+3]*fade,bodice[k+3],clothA));
    if(sy<396||sy>421)continue;
    const center=along(strapX,sy),offset=sx-center;
    if(Math.abs(offset)>5.1)continue;
    const gain=smooth(396,402,sy)*(1-clothA)*(1-smooth(3.8,5.1,Math.abs(offset)));
    const donorY=388,donorX=along(strapX,donorY)+offset;
    const k0=3*(donorY*736+Math.floor(donorX)),f=donorX-Math.floor(donorX);
    for(let c=0;c<3;c++)bodice[k+c]=Math.round(mix(bodice[k+c],mix(photo[k0+c],photo[k0+c+3],f),gain));
    bodice[k+3]=Math.max(bodice[k+3],Math.round(255*gain));
  }
  const arm=entries.find(q=>q.id==='armFar');
  const armFile=path.join(root,arm.src),skin=await sharp(armFile).ensureAlpha().raw().toBuffer();
  for(let row=0;row<arm.height;row++){
    const a=smooth(405,427,arm.y+row);
    if(a===1)break;
    for(let c=0;c<arm.width;c++){const i=4*(row*arm.width+c)+3;skin[i]=Math.round(skin[i]*a);}
  }
  await sharp(skin,{raw:{width:arm.width,height:arm.height,channels:4}}).png().toFile(armFile);
  await sharp(rgba,{raw:{width,height,channels:4}}).png().toFile(path.join(root,src));
  entries.splice(entries.indexOf(p),0,{id,src,x,y,width,height,cols:24,rows:31,pivot:[322,349],shoulderSkin:true});
};
