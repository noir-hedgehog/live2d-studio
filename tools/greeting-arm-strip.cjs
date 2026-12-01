// Register the original and raised arm onto one continuous ribbon, travelling
// from the wrist, round the drawn elbow, and into the sleeve. A strip station
// records the outside and inside of the painted elbow at the same skin section.
const sharp=require('sharp');
const path=require('node:path');
const stations=[
 [109,523,176,523,-10],[106,554,167,554,13],[106,590,165,590,39],
 [106,626,166,626,66],[105,660,175,660,90],[104,689,177,669,110],
 [105,714,180,677,125],[108,738,184,687,139],[113,764,187,695,155],
 [120,787,189,699,168],[128,810,191,701,179],[133,823,195,697,186],
 [142,829,202,690,193],[152,832,208,684,199],[164,828,214,678,206],
 [180,820,225,676,216],[199,808,237,680,228],[220,793,249,686,241],
 [241,774,260,693,254],[262,755,270,700,267],[282,738,278,706,278],
 [302,718,298,685,295],[321,697,315,663,312],[340,676,334,641,330],[356,655,351,621,348]
];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
function sourceAt(rows,t,c) {
  const j=clamp(Math.floor(t),0,rows.length-2),v=t-j;
  const r=rows[j],s=rows[j+1];
  return [mix(mix(r[0],s[0],v),mix(r[2],s[2],v),c),
    mix(mix(r[1],s[1],v),mix(r[3],s[3],v),c)];
}
function sample(image,x,y) {
  const {info,data}=image,xx=Math.floor(x),yy=Math.floor(y),out=[0,0,0,0];
  for(let j=0;j<2;j++)for(let i=0;i<2;i++) {
    const X=xx+i,Y=yy+j;
    if(X<0||X>=info.width||Y<0||Y>=info.height)continue;
    const w=(i?x-xx:1-x+xx)*(j?y-yy:1-y+yy),k=(Y*info.width+X)*4,a=w*data[k+3]/255;
    for(let n=0;n<3;n++)out[n]+=data[k+n]*a;
    out[3]+=a;
  }
  if(out[3])for(let n=0;n<3;n++)out[n]/=out[3];
  out[3]*=255;return out;
}
function bindSection(distance) {
  const S=[322,349],E=[257,568],W=[131,714];
  const l=Math.hypot(W[0]-E[0],W[1]-E[1]),l1=Math.hypot(S[0]-E[0],S[1]-E[1]);
  const vx=(E[0]-W[0])/l,vy=(E[1]-W[1])/l,ux=(S[0]-E[0])/l1,uy=(S[1]-E[1])/l1;
  const r=46,t=clamp((distance-l+r)/(2*r),0,1);
  let x,y,dx=(1-t)*vx+t*ux,dy=(1-t)*vy+t*uy;
  if(distance<l-r){x=W[0]+vx*distance;y=W[1]+vy*distance;}
  else if(distance>l+r){x=E[0]+ux*(distance-l);y=E[1]+uy*(distance-l);}
  else {x=E[0]+r*(-((1-t)**2)*vx+t*t*ux);y=E[1]+r*(-((1-t)**2)*vy+t*t*uy);}
  const mag=Math.hypot(dx,dy);return [x,y,-dy/mag,dx/mag];
}
module.exports=async function buildArmStrip(root,arm,pixels,source) {
  const old=await sharp(path.join(root,arm.src)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const nearest=(x,y)=>sample(old,x-arm.x,y-arm.y);
  const rows=stations.map(([ox,oy,ix,iy,d])=>{
    const [cx,cy,nx,ny]=bindSection(d);
    const sides=[1,-1].map(sign=>{
      let offset=0;
      while(offset<55 && nearest(cx+sign*nx*offset,cy+sign*ny*offset)[3]>110)offset+=.25;
      return [cx+nx*sign*offset,cy+ny*sign*offset];
    });
    return [ox,oy,ix,iy,...sides[0],...sides[1]].map(v=>+v.toFixed(3));
  });
  const width=152,height=(rows.length-1)*16+8;
  const oldRows=rows.map(r=>r.slice(4));
  const raised={data:pixels,info:{width:source.width,height:source.height}};
  const peak=Buffer.alloc(width*height*4),base=Buffer.alloc(peak.length);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x+.5-10)/(width-20),t=(y+.5-4)/16;
    const R=sourceAt(rows,t,u),O=sourceAt(oldRows,t,u);
    const dst=4*(y*width+x),rr=sample(raised,R[0]-source.x,R[1]-source.y),oo=nearest(...O);
    // The top of the arm goes under the sleeve. Extend the colour of its
    // inner surface through the raster feather when the old outline is thinner.
    const fallback=sourceAt(oldRows,t,clamp(u,.06,.94));
    const original=oo[3]>112?oo:nearest(...fallback);
    for(let n=0;n<3;n++){peak[dst+n]=Math.round(rr[n]);base[dst+n]=Math.round(original[n]);}
    // The drawn palm already includes its wrist. Blend the leading edge
    // of the forearm beneath its heel instead of stamping a wrist stripe
    // across the open hand on the front draw pass.
    const wrist=clamp((y-2)/16,0,1),overlap=wrist*wrist*(3-2*wrist);
    peak[dst+3]=Math.round(rr[3]*overlap);
    // The original sleeve opening is wider during the lift. Continue the
    // ordinary painted humerus up inside that opening. The flexed drawing
    // retains the exact cut line of its own, fully raised sleeve.
    const underlap=clamp((t-15)/3,0,1);
    // Above this station the original arm continues in its own layer. Its
    // registered duplicate would stick out behind the sleeve on the return.
    const cuff=clamp((348-y)/18,0,1);
    base[dst+3]=Math.round(Math.max(rr[3],underlap*oo[3])*cuff*overlap);
  }
  const defs=[];
  for(const [id,buffer] of [['greetArm',peak],['greetArmBase',base]]){
    const src='model/garment/'+id+'.png';
    await sharp(buffer,{raw:{width,height,channels:4}}).png().toFile(path.join(root,src));
    defs.push({id,src,x:0,y:0,width,height,cols:14,rows:48,greeting:'arm',armStrip:rows});
  }
  return defs;
};
