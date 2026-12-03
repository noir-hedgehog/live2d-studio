// Register the two drawings of the braided-side elbow and its hanging sleeve
// to the existing skin UVs. The player can then interpolate on one silhouette.
const path=require('node:path');
const sharp=require('sharp');
const clamp=x=>Math.max(0,Math.min(1,x));
const mix=(a,b,t)=>a+(b-a)*t;
function smooth(a,b,x){const t=clamp((x-a)/(b-a));return t*t*(3-2*t);}
const round=x=>Math.round(x*1000)/1000;
const sourceKeys={
  up:{
    shoulder:[442,315],elbow:[766,456],wrist:[790,239],
    left:[[624,465],[658,479],[677,485],[716,493],[745,497],[764,498],[778,497],[785,493],[790,486],
      [797,460],[805,435],[810,410],[812,385],[812,330],[812,279],[814,252],[821,227],[827,212]],
    right:[[642,360],[670,375],[699,391],[718,399],[729,405],[732,391],[737,376],[745,350],
      [752,325],[757,301],[761,278],[765,250],[766,231],[769,209]]
  },
  down:{
    shoulder:[1302,317],elbow:[1635,451],wrist:[1573,619],
    left:[[1469,440],[1506,451],[1530,460],[1552,465],[1570,471],[1581,475],[1578,487],
      [1575,505],[1571,531],[1567,550],[1561,570],[1553,592],[1544,608],[1536,625],[1524,650]],
    right:[[1471,337],[1509,354],[1544,369],[1573,381],[1609,397],[1641,411],[1660,423],
      [1672,435],[1678,448],[1679,460],[1676,474],[1671,492],[1663,516],[1650,543],[1635,568],
      [1618,593],[1607,610],[1601,625],[1593,649],[1589,667]]
  }
};
function sample(data,width,height,x,y,c){
  x=Math.max(0,Math.min(width-1.001,x));y=Math.max(0,Math.min(height-1.001,y));
  const ix=Math.floor(x),iy=Math.floor(y),i=4*(iy*width+ix)+c,fx=x-ix,fy=y-iy;
  return mix(mix(data[i],data[i+4],fx),mix(data[i+4*width],data[i+4*width+4],fx),fy);
}
function axis(a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  return [dx/length,dy/length,length];
}
// Walk each ink contour in one direction. Equal cross-sections through a
// sharp flex would otherwise double back on the compressed side of the elbow.
function trace(points){
  const rail=[points[0]],lengths=[0];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],left=axis(points[Math.max(0,i-2)],b);
    const right=axis(a,points[Math.min(points.length-1,i+1)]),length=axis(a,b)[2];
    for(let j=1;j<=6;j++){
      const t=j/6,t2=t*t,t3=t2*t;
      const p=a.map((v,c)=>(2*t3-3*t2+1)*v+(t3-2*t2+t)*length*left[c]
        +(-2*t3+3*t2)*b[c]+(t3-t2)*length*right[c]);
      lengths.push(lengths.at(-1)+axis(rail.at(-1),p)[2]);rail.push(p);
    }
  }
  return {points:rail,lengths};
}
function rails(key,arm,skin) {
  const {shoulder,elbow,wrist}=key,upper=axis(shoulder,elbow),fore=axis(elbow,wrist);
  const [ax,ay]=axis([0,0],[upper[0]+fore[0],upper[1]+fore[1]]);
  function distanceOnRail({points,lengths},cx,cy,nx,ny,distal) {
    const distance=point=>(point[0]-cx)*nx+(point[1]-cy)*ny;
    let j=distal?points.length-1:1;
    for(let k=1;k<points.length;k++){
      const next=distal?points.length-k:k;
      if(distance(points[next-1])<=0&&distance(points[next])>=0){j=next;break;}
    }
    const a=points[j-1],b=points[j],u=-distance(a)/(distance(b)-distance(a));
    return mix(lengths[j-1],lengths[j],u);
  }
  function stations(points){
    const rail=trace(points),ys=[498,535,590,658,768];
    const distances=ys.map(y=>{
      const distal=y>=590,link=distal?fore:upper,along=(y-590)*link[2]/(distal?178:239);
      return distanceOnRail(rail,elbow[0]+along*link[0],elbow[1]+along*link[1],
        y===590?ax:link[0],y===590?ay:link[1],distal);
    });
    const rates=distances.slice(1).map((v,i)=>(v-distances[i])/(ys[i+1]-ys[i]));
    if(rates.some(v=>v<=0))throw Error('Elbow rail stations must advance along the painted edge');
    // Monotone Hermite interpolation preserves both the rim's tangent and
    // the registration of the sleeve, crease and wrist at their landmarks.
    const slopes=ys.map((_,i)=>!i?rates[0]:i===rates.length?rates.at(-1):2/(1/rates[i-1]+1/rates[i]));
    return y=>{
      let i=0;while(i<ys.length-2&&y>ys[i+1])i++;
      const dt=ys[i+1]-ys[i],t=(y-ys[i])/dt,t2=t*t,t3=t2*t;
      const d=distances[i]*(2*t3-3*t2+1)+distances[i+1]*(3*t2-2*t3)
        +dt*(slopes[i]*(t3-2*t2+t)+slopes[i+1]*(t3-t2));
      let j=1;while(j<rail.lengths.length-1&&rail.lengths[j]<d)j++;
      const w=(d-rail.lengths[j-1])/(rail.lengths[j]-rail.lengths[j-1]);
      return rail.points[j].map((v,c)=>mix(rail.points[j-1][c],v,w));
    };
  }
  const leftRail=stations(key.left),rightRail=stations(key.right);
  const top=498,step=5,rows=[];
  for(let y=top;y<=768;y+=step){
    let left=0,right=arm.width-1;
    const alpha=x=>skin[4*((y-arm.y)*arm.width+x)+3];
    while(left<right&&alpha(left)<96)left++;
    while(right>left&&alpha(right)<96)right--;
    const l=left+arm.x+.5+(96-alpha(left))/Math.max(1,alpha(left)-alpha(left-1));
    const r=right+arm.x+.5+(alpha(right)-96)/Math.max(1,alpha(right)-alpha(right+1));
    rows.push([l,r,...leftRail(y),...rightRail(y)].map(round));
  }
  return {top,step,rows,upper:upper.map(round),fore:fore.map(round),elbow,girth:.58};
}
async function elbowTexture(root,name,map,arm,skin,study){
  const result=Buffer.from(skin),{data,info}=study;
  for(let y=map.top;y<782;y++)for(let x=arm.x;x<arm.x+arm.width;x++){
    const i=4*((y-arm.y)*arm.width+x-arm.x);
    if(!skin[i+3])continue;
    const pos=(y-map.top)/map.step,k=Math.min(map.rows.length-2,Math.floor(pos)),a=map.rows[k],b=map.rows[k+1];
    const at=j=>mix(a[j],b[j],pos-k),left=at(0),right=at(1);
    const u=Math.max(.025,Math.min(.975,(x+.5-left)/(right-left))),sx=mix(at(2),at(4),u),sy=mix(at(3),at(5),u);
    const ink=[0,1,2].map(c=>sample(data,info.width,info.height,sx,sy,c));
    // The uppermost stations extend inside a white cuff. Borrow only skin;
    // preserve the existing antialiased ink and the exact alpha of this arm.
    const skinTone=smooth(5,13,ink[0]-ink[1]);
    const w=smooth(512,550,y)*(1-smooth(764,782,y));
    const rim=1-smooth(-.55,1.35,Math.min(x+.5-left,right-x-.5));
    for(let c=0;c<3;c++){
      const fill=mix(skin[i+c],Math.min(255,ink[c]+[1,4,6][c]),skinTone);
      result[i+c]=Math.round(mix(skin[i+c],mix(fill,[166,125,120][c],rim*.88),w));
    }
  }
  const src='model/garment/armNear'+name+'.png';
  await sharp(result,{raw:{width:arm.width,height:arm.height,channels:4}}).png().toFile(path.join(root,src));
  return src;
}
// Paths in the doubled inspection crop of the left drawing. Close the back
// wall under the illustrated forearm; only the front white lip covers skin.
const outline='M142 58 Q153 39 172 52 Q215 31 239 65 Q267 71 278 99 C350 90 401 79 427 152 Q470 162 478 185 Q485 196 488 215 C493 273 473 343 439 391 Q414 436 377 451 Q355 460 349 497 Q340 553 281 572 Q263 576 228 571 Q180 578 169 565 Q151 528 139 445 Q102 421 91 394 Q80 356 79 304 Q51 298 44 271 Q29 261 42 233 Q46 198 72 188 Q69 160 98 145 Q97 112 125 99 Q127 71 142 58Z';
const front='M0 0 H520 V170 L474 175 C453 165 421 188 400 238 C382 271 386 337 364 359 Q355 375 318 373 C283 374 268 417 272 450 C279 486 267 498 243 506 Q185 529 169 568 L165 602 H0Z';
const hidden='M427 192 L501 215 L511 402 L436 398 Q391 389 353 367 C385 335 372 287 402 234Z';
async function sleeveKey(root,entries,study) {
  const crop={left:480,top:295,width:260,height:301};
  async function mask(d){
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="260" height="301" viewBox="0 0 520 602"><path fill="white" d="'+d+'"/></svg>';
    return sharp(Buffer.from(svg)).ensureAlpha().extractChannel(3).raw().toBuffer();
  }
  const [alpha,frontAlpha,underArm]=await Promise.all([mask(outline),mask(front),mask(hidden)]);
  const nx=.438,ny=-Math.sqrt(1-nx*nx),tx=-ny,ty=nx;
  let minU=Infinity,maxU=-Infinity,minV=Infinity,maxV=-Infinity;
  for(let j=0;j<crop.height;j++)for(let i=0;i<crop.width;i++)if(alpha[j*crop.width+i]>64){
    const u=(crop.left+i)*nx+(crop.top+j)*ny,v=(crop.left+i)*tx+(crop.top+j)*ty;
    minU=Math.min(minU,u);maxU=Math.max(maxU,u);minV=Math.min(minV,v);maxV=Math.max(maxV,v);
  }
  const sleeve=entries.find(p=>p.id==='sleeveNear');
  const us=(maxU-minU)/(sleeve.width-11),vs=(maxV-minV)/(sleeve.height-14);
  const u0=minU-(sleeve.x+5)*us,v0=minV-(sleeve.y+7)*vs;
  const matrix=[us*nx,vs*tx,u0*nx+v0*tx,us*ny,vs*ty,u0*ny+v0*ty];
  for(const p of entries.filter(p=>p.id==='sleeveNear'||p.id==='sleeveNearInner')){
    const back=p.id.endsWith('Inner'),paint=Buffer.alloc(crop.width*crop.height*4);
    for(let j=0;j<crop.height;j++)for(let i=0;i<crop.width;i++){
      const index=j*crop.width+i,a=alpha[index]*(back?1:frontAlpha[index]/255);
      const x=crop.left+i,y=crop.top+j,k=4*(y*study.info.width+x);
      const lum=.25*study.data[k]+.57*study.data[k+1]+.18*study.data[k+2];
      const shade=clamp((250-lum)/75),inside=underArm[index]/255;
      const shadow=188+10*clamp((i-145)/80)+6*clamp((j-70)/130);
      for(let c=0;c<3;c++)paint[index*4+c]=Math.round(mix(Math.min(255,lum+[2,2,3][c]+shade*[0,0,5][c]),shadow+[0,0,10][c],inside));
      paint[index*4+3]=Math.round(a);
    }
    // Bilinear sampling in premultiplied colour keeps the ink clean at the
    // moving front lip; there is no skin or paper baked into its alpha.
    for(let i=0;i<paint.length;i+=4)for(let c=0;c<3;c++)paint[i+c]=Math.round(paint[i+c]*paint[i+3]/255);
    const out=Buffer.alloc(p.width*p.height*4);
    for(let j=0;j<p.height;j++)for(let i=0;i<p.width;i++){
      const x=p.x+i,y=p.y+j,u=matrix[0]*x+matrix[1]*y+matrix[2]-crop.left,v=matrix[3]*x+matrix[4]*y+matrix[5]-crop.top;
      if(u<0||u>=crop.width-1||v<0||v>=crop.height-1)continue;
      const k=4*(j*p.width+i),a=sample(paint,crop.width,crop.height,u,v,3);
      for(let c=0;c<3;c++)out[k+c]=a?Math.min(255,Math.round(255*sample(paint,crop.width,crop.height,u,v,c)/a)):0;
      out[k+3]=Math.round(a);
    }
    p.liftSrc='model/garment/'+p.id+'Lift.png';
    await sharp(out,{raw:{width:p.width,height:p.height,channels:4}}).png().toFile(path.join(root,p.liftSrc));
  }
  return matrix.map(v=>+v.toFixed(7));
}
module.exports=async function buildElbowKeys(root,entries){
  const study=await sharp(path.join(root,'artwork/near-elbow-study.png')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const arm=entries.find(p=>p.id==='armNear'),skin=await sharp(path.join(root,arm.src)).ensureAlpha().raw().toBuffer();
  const keys={};
  for(const name of ['up','down']){
    const map=rails(sourceKeys[name],arm,skin);
    arm[name==='up'?'elbowUpSrc':'elbowDownSrc']=await elbowTexture(root,name==='up'?'Fold':'Drop',map,arm,skin,study);
    keys[name]=map;
  }
  keys.sleeve=await sleeveKey(root,entries,study);
  return keys;
};
