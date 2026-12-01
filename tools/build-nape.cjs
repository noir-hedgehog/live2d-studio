// The small-angle drawing shows the dark underside of the bob behind the
// jaw as it turns. The neck and its choker occlude the middle of this card.
const path=require('node:path');
const sharp=require('sharp');
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

module.exports=async function buildNape(root,entries) {
  const x=363,y=227,width=127,height=79;
  const source=await sharp(path.join(root,'artwork/turn-small-study.png')).removeAlpha().raw()
    .toBuffer({resolveWithObject:true});
  const mask='<svg xmlns="http://www.w3.org/2000/svg" width="127" height="79" viewBox="363 227 127 79"><path fill="white" d="M366 250 Q373 230 401 230 H449 Q475 233 487 251 L484 290 Q473 298 462 297 Q446 294 433 294 Q416 295 398 295 Q379 295 368 283 Z"/></svg>';
  const alpha=await sharp(Buffer.from(mask)).ensureAlpha().extractChannel(3).raw().toBuffer();
  const rgba=Buffer.alloc(width*height*4);
  for(let row=0;row<height;row++)for(let col=0;col<width;col++) {
    const index=row*width+col,px=x+col,py=y+row,nearLeft=px<424;
    // The two small-angle drawings show different parts of the underside:
    // slim diagonal black strands on the left, a violet curl on the right.
    // Trace the depth between jaw ink and lower hair edge at each donor X.
    const u=nearLeft?clamp(94+(px-365)*.93,95,128):clamp(186+(px-445)*.54,185,201);
    const top=nearLeft?268+(u-95)*.71:294.5+(u-186)*.13;
    const bottom=nearLeft?279+(u-95)*.76:302.4+(u-186)*.22;
    const depth=clamp(1-(296.5-py)/16,0,1);
    const sx=Math.round(u)+(nearLeft?0:Math.round(6*source.info.width/7));
    const sy=Math.round(140+top+(bottom-top)*depth);
    const src=(sy*source.info.width+sx)*3;
    for(let c=0;c<3;c++)rgba[index*4+c]=Math.round(source.data[src+c]*.96);
    rgba[index*4+3]=alpha[index];
  }
  const src='model/hd/nape.png';
  await sharp(rgba,{raw:{width,height,channels:4}}).png().toFile(path.join(root,src));
  const part={id:'nape',src,x,y,width,height,cols:11,rows:8,pivot:[423,292]};
  entries.splice(entries.findIndex(p=>p.id==='bodice'),0,part);
};
