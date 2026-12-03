// Register the three separately illustrated garment pieces to the original dress.
// The opening has its own back wall so a moving upper arm passes inside the tube.
const path=require('node:path');
const fs=require('node:fs/promises');
const sharp=require('sharp');

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const mix=(a,b,t)=>a+(b-a)*t;
function interpolate(keys,t){
  for(let i=1;i<keys.length;i++)if(t<=keys[i][0]){
    const [x,a]=keys[i-1],[y,b]=keys[i];return mix(a,b,clamp((t-x)/(y-x)));
  }
  return keys.at(-1)[1];
}
// Traces are in 75% inspection coordinates of each crop. Folds double back
// at several lips. A row-wise height cutoff would lose those overhangs.
const sleeves=[
  {side:'Far',x:194,y:389,w:161,h:161,crop:[70,82,510,612],
    lip:'M-8 272 L24 275 Q33 270 49 283 Q87 315 105 320 Q76 299 73 274 Q70 257 86 262 Q104 263 129 288 C156 322 185 346 217 345 Q225 345 227 341 Q208 327 214 319 Q218 310 235 315 C256 316 294 329 292 349 Q293 362 260 367 C239 372 252 391 280 390 Q332 380 338 399 L355 465 H-8 Z'},
  {side:'Near',x:468,y:385,w:159,h:179,crop:[1500,82,610,612],
    lip:'M-8 396 L15 391 Q20 373 44 381 Q75 387 97 399 Q132 412 153 410 Q153 408 146 406 Q91 401 96 380 Q96 371 118 362 C153 349 174 335 197 324 Q231 307 259 310 Q279 310 273 323 Q266 338 224 351 Q203 359 218 363 Q246 369 266 360 Q301 349 322 305 Q345 255 390 257 Q427 253 432 271 L468 281 V470 H-8 Z'}
];
// The undersides of the folds meet the bare upper arm in the original. Keep
// that narrow ink edge for the bind drawing, including the cap behind the braid.
async function bindDrawing(root,entry,photo,alpha){
  const {x,y,width,height,id}=entry;
  if(id==='sleeveNear')return entry.src;
  const pixels=await sharp(path.join(root,entry.src)).ensureAlpha().raw().toBuffer();
  const farLip=[[210,544],[244,544],[248,541],[254,529],[263,532],[270,530],
    [280,529],[282,527],[288,512],[304,515],[312,516],[320,514],[324,510]];
  const strapSeam=[[321,410],[325,408],[330,405.6],[333,405.1],[336,406.1],
    [340,408.2],[344,412.5],[347,414.3],[351,413],[356,410],[361,410]];
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const sx=x+i,sy=y+j,p=sy*736+sx,k=(j*width+i)*4;
    const r=photo[p*3],g=photo[p*3+1],b=photo[p*3+2];
    const shoulder=id==='bodice'&&sx>=508&&sx<=557&&sy>=318&&sy<=413;
    const lip=sx>=210&&sx<=324&&sy>=475&&sy<=interpolate(farLip,sx)
      &&(id==='sleeveFar'?sx<=289:sx>=288);
    // The lower end of the thin strap used to be scattered over the cut
    // sleeve and chest images. Keep its stitch and the adjacent skin on
    // the torso, so rolling the cuff exposes the complete inked join.
    const strap=id==='bodice'&&sx>=321&&sx<=361&&sy>=391&&sy<=interpolate(strapSeam,sx)+1.5;
    if(!(shoulder&&r>112&&r-g>5&&r-b>4)&&!lip&&!strap)continue;
    pixels[k]=r;pixels[k+1]=g;pixels[k+2]=b;pixels[k+3]=alpha[p];
  }
  const src='model/garment/'+id+'Bind.png';
  await sharp(pixels,{raw:{width,height,channels:4}}).png().toFile(path.join(root,src));
  return src;
}
async function buildGarment(root,entries,rawPhoto,axilla,alpha){
  const dir=path.join(root,'model','garment');
  await fs.mkdir(dir,{recursive:true});
  const source=path.join(root,'artwork','garment-source.png');
  for(const {side,x,y,w,h,crop,lip} of sleeves){
    const [left,top,width,height]=crop;
    const pixels=await sharp(source).extract({left,top,width,height}).resize(w,h,{fit:'fill'}).ensureAlpha().raw().toBuffer();
    const mask=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+width*.75+' '+height*.75+'" preserveAspectRatio="none"><path fill="white" d="'+lip+'"/></svg>')).ensureAlpha().extractChannel(3).raw().toBuffer();
    const entry=entries.find(p=>p.id==='sleeve'+side);
    const bindSrc=await bindDrawing(root,entry,rawPhoto,alpha);
    const bindOffset=[entry.x-x,entry.y-y];
    for(const isInner of [false,true]){
      const id='sleeve'+side+(isInner?'Inner':''); const rgba=Buffer.from(pixels);
      for(let k=0;k<w*h;k++){
        const a=rgba[k*4+3];
        // The complete backing overlaps the lip, avoiding a pale seam at the cut.
        const keep=isInner?1:1-mask[k]/255;
        rgba[k*4+3]=a<12?0:Math.round(a*keep);
      }
      const src='model/garment/'+id+'.png';
      await sharp(rgba,{raw:{width:w,height:h,channels:4}}).png().toFile(path.join(root,src));
      const p={...entry,id,x,y,width:w,height:h,src,bindSrc,bindOffset,cols:17,rows:19};
      if(isInner)entries.splice(entries.findIndex(p=>p.id==='bodice'),0,p);
      else Object.assign(entry,p);
    }
  }
  const p=entries.find(p=>p.id==='bodice'), original=await sharp(path.join(root,p.src)).ensureAlpha().raw().toBuffer();
  const {data:atlas,info}=await sharp(source).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const out=Buffer.from(original);
  const clothMask=new Uint8Array(p.width*p.height);
  function colorAt(x,y,c) {
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
    return mix(mix(atlas[4*(j*info.width+i)+c],atlas[4*(j*info.width+i+1)+c],u),
      mix(atlas[4*((j+1)*info.width+i)+c],atlas[4*((j+1)*info.width+i+1)+c],u),v);
  }
  for(let j=0;j<p.height;j++)for(let i=0;i<p.width;i++){
    const x=p.x+i,y=p.y+j,k=4*(j*p.width+i);
    if(y<388){axilla.nearChest(out,k,x,y);continue;}
    // Extend the skin to the actual armhole. Both original sleeve wings
    // belong exclusively to their moving upper arms.
    const l=interpolate([[386,324],[402,327],[419,333],[435,340],[455,340]],y);
    const r=interpolate([[386,531],[402,527],[419,519],[435,508],[455,507]],y);
    const skin=clamp(Math.min(x-l,r-x)+.5)*clamp(455-y);
    const leftSkin=clamp((x-l)/28),rightSkin=clamp((r-x)/25);
    const u=clamp((x-l)/(r-l));
    const sx=Math.round(334+u*173),sy=Math.round(382+Math.min(8,Math.max(0,(y-389)*.13)));
    const pixel=(sy*736+sx)*3;
    const warmth=(1-leftSkin)*.55+(1-rightSkin)*.45;
    // Recover the collarbone/strap ink from the original skin plate.
    const originalSkin=original[k+3]>16 && (original[k]>original[k+1]+5 || y<397);
    for(let c=0;c<3;c++)out[k+c]=originalSkin?original[k+c]:clamp(rawPhoto[pixel+c]-warmth*[7,21,20][c],0,255);
    out[k+3]=Math.round(255*skin);
    axilla.nearChest(out,k,x,y);
    // Map waist, upper gathering and flounce hem as separate landmarks.
    const ty=interpolate([[388,30],[403,95],[415,148],[477,304],[502,374],[541,509],[591,670],[605,724]],y);
    if(ty<85||ty>684)continue;
    const scale=interpolate([[394,.308],[475,.294],[507,.30],[550,.365],[602,.41]],y);
    const mid=interpolate([[394,418],[465,411],[510,406],[550,399],[602,395]],y);
    const tx=1061+(x-mid)/scale;
    if(tx<670||tx>1448)continue;
    const a=colorAt(tx,ty,3)/255;
    if(a<.035)continue;
    clothMask[j*p.width+i]=Math.round(255*a);
    const under=out[k+3]/255,alpha=a+under*(1-a);
    for(let c=0;c<3;c++)out[k+c]=(colorAt(tx,ty,c)*a+out[k+c]*under*(1-a))/alpha;
    out[k+3]=Math.round(255*alpha);
  }
  await require('./build-shoulder.cjs')(root,entries,p,out,clothMask,rawPhoto);
  p.bindSrc=await bindDrawing(root,p,rawPhoto,alpha);
  await require('./build-near-shoulder.cjs')(root,entries,p,out,clothMask);
  p.src='model/garment/bodice.png';
  await sharp(out,{raw:{width:p.width,height:p.height,channels:4}}).png().toFile(path.join(root,p.src));
}
module.exports=buildGarment;
