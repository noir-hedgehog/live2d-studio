// Trace the sleeve opening and the flexed arm in the full greeting drawing.
// Coordinates below are pixels of that drawing, before fitting to the model.
const sharp=require('sharp');
const path=require('node:path');

module.exports=async function buildGreeting(root,arm) {
  const file=path.join(root,'artwork/greeting-study.png');
  const forearm='M110 525 Q138 535 175 525 Q168 538 167 551 C164 598 167 643 178 671 L190 701 Q204 690 214 678 Q219 673 229 677 Q252 681 271 701 Q261 709 266 720 Q268 728 282 738 C247 775 210 804 164 828 Q152 834 138 829 Q132 827 130 818 C121 786 108 754 106 728 C102 697 108 636 106 602 Q104 572 110 525 Z';
  const sleeve='M178 672 Q181 666 190 660 C183 652 180 641 185 632 Q188 624 201 619 C224 608 251 598 278 589 Q292 580 304 573 Q314 570 324 568 Q330 566 339 571 C351 569 363 581 364 591 Q379 598 378 608 C382 616 390 629 390 650 Q398 670 391 691 C392 724 390 757 383 778 Q382 791 347 793 L340 805 Q336 818 290 819 Q282 826 264 821 Q240 818 221 797 L221 793 Q250 771 281 739 Q265 727 265 718 Q262 710 270 702 C257 688 235 677 219 677 Q213 677 207 685 L190 704 Q183 693 178 672 Z';
  const defs=[
    {id:'greetArm',kind:'arm',x:100,y:522,width:186,height:315,cols:20,rows:32,d:forearm},
    {id:'greetSleeve',kind:'sleeve',x:175,y:563,width:228,height:268,cols:18,rows:24,d:sleeve}
  ];
  const result=[];
  for(const part of defs) {
    const {id,x,y,width,height,d}=part;
    const pixels=await sharp(file).extract({left:x,top:y,width,height}).ensureAlpha().raw().toBuffer();
    const mask=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+[x,y,width,height].join(' ')+'"><path fill="white" d="'+d+'"/></svg>'))
      .ensureAlpha().extractChannel(3).raw().toBuffer();
    for(let row=0;row<height;row++)for(let col=0;col<width;col++){
      const k=4*(row*width+col),sx=x+col,sy=y+row;
      pixels[k+3]=mask[k/4];
      if(id!=='greetArm'||sy>655||!pixels[k+3])continue;
      // The moving bracelet has its own illustrated side and clasp. Recover
      // the continuous cylinder under the ink from the bare lower forearm.
      const l=106.1+(sy<565?(565-sy)*.10:0),r=166.3+Math.max(0,sy-615)*.11;
      const u=Math.max(0,Math.min(1,(sx-l)/(r-l)));
      const idx=4*((661-y)*width+Math.round(108+u*66)-x);
      const dark=Math.min(1,Math.max(0,1.5-Math.min(sx-l,r-sx)))*.58;
      const w=Math.min(1,(656-sy)/9);
      for(let c=0;c<3;c++)pixels[k+c]=Math.round(pixels[k+c]*(1-w)+w*(pixels[idx+c]*(1-dark)+[144,93,89][c]*dark));
    }
    if(id==='greetArm') {result.push(...await require('./greeting-arm-strip.cjs')(root,arm,pixels,part));continue;}
    const src='model/garment/'+id+'.png';
    await sharp(pixels,{raw:{width,height,channels:4}}).png().toFile(path.join(root,src));
    delete part.d;part.src=src;part.greeting=part.kind;delete part.kind;result.push(part);
  }
  return result;
};
