// Extend each painted thigh behind the ruffle. Work in leg cross-sections:
// sampling a fixed x column would pull white fabric or knee highlights upward.
const WIDTH = 736;
const clamp = (value, lo=0, hi=1) => Math.max(lo,Math.min(hi,value));
const mix = (a,b,t) => a+(b-a)*t;
function smooth(a,b,x) {
  const u=clamp((x-a)/(b-a));
  return u*u*(3-2*u);
}

const thighs = {
  legFar: {
    top:1060, fullyVisible:1213, end:1223,
    left:y => 235.4+.326*(y-1196),
    right:y => 330.3+.062*(y-1209),
    sample:u => [247+77*u,1210+2.5*Math.sin(Math.PI*u)],
    bias:[2,1,2]
  },
  legNear: {
    top:1005, fullyVisible:1205, end:1222,
    left:y => 377.7+.112*(y-1200),
    right:y => 469.4-.155*(y-1137),
    sample:u => [400+55*u,1179+2*Math.sin(Math.PI*u)],
    bias:[1,0,1]
  }
};

function sampleChannel(rgb,x,y,c) {
  const a=Math.floor(x),b=Math.floor(y),fx=x-a,fy=y-b;
  const off=3*(b*WIDTH+a)+c;
  return mix(mix(rgb[off],rgb[off+3],fx),
    mix(rgb[off+3*WIDTH],rgb[off+3*WIDTH+3],fx),fy);
}

// Cubic splines follow the actual garment/skin contact, including the two
// folds which double back on themselves. Snap their centres to the painted ink
// before assigning the antialiased contour to the moving garment.
const contacts={
  legFar:[
    [234.5,1193.4],[253,1187.8,279,1180.3,300.5,1178.1],
    [300.4,1183,298.3,1190.1,295.9,1194.2],
    [295.2,1196.2,300,1196.3,303.8,1197.0],
    [313.3,1198.1,323.2,1204.7,330.4,1209.8]],
  legNear:[
    [377.3,1200.8],[382.8,1196.6,389.1,1189.9,391.5,1185.1],
    [392.1,1181.5,389.7,1176.8,389.1,1174.5],
    [406,1174.4,420,1168.1,430.8,1154.4],
    [439,1144.3,447,1128.7,452.6,1120.4],
    [457.1,1123.7,463.0,1129.0,465.8,1136.5],
    [467.0,1140,468.8,1140,470,1138.1],
    [468.3,1149,465.6,1162.3,463.1,1170.5]]
};
let edges;
function contactFields(rgb) {
  if (edges) return edges;
  edges={};
  for (const [id,curve] of Object.entries(contacts)) {
    const box=id==='legFar'?{x:221,y:1165,w:124,h:58}:{x:364,y:1107,w:119,h:106};
    const n=box.w*box.h, field=new Float32Array(n).fill(Infinity);
    const points=[];
    let [x,y]=curve[0];
    for (const [x1,y1,x2,y2,x3,y3] of curve.slice(1)) {
      const steps=Math.ceil((Math.hypot(x1-x,y1-y)+Math.hypot(x2-x1,y2-y1)+Math.hypot(x3-x2,y3-y2))/1.4);
      for (let j=0;j<=steps;j++) {
        const t=j/steps,u=1-t;
        const a=x*u**3+3*x1*u*u*t+3*x2*u*t*t+x3*t**3;
        const b=y*u**3+3*y1*u*u*t+3*y2*u*t*t+y3*t**3;
        const vx=(x1-x)*u*u+2*(x2-x1)*u*t+(x3-x2)*t*t;
        const vy=(y1-y)*u*u+2*(y2-y1)*u*t+(y3-y2)*t*t;
        const len=Math.hypot(vx,vy)||1,nx=-vy/len,ny=vx/len;
        let best=0,score=Infinity;
        for(let d=-2.25;d<=2.25;d+=.25) {
          const value=sampleChannel(rgb,a+nx*d,b+ny*d,1)+2.6*Math.abs(d);
          if(value<score) {score=value;best=d;}
        }
        points.push([a+nx*best,b+ny*best]);
      }
      x=x3;y=y3;
    }
    for(let j=1;j<points.length;j++){
      const [ax,ay]=points[j-1],[bx,by]=points[j],vx=bx-ax,vy=by-ay,denom=vx*vx+vy*vy;
      if(denom<.0001) continue;
      for(let py=Math.max(box.y,Math.floor(ay-11));py<Math.min(box.y+box.h,Math.ceil(ay+12));py++){
        for(let px=Math.max(box.x,Math.floor(ax-11));px<Math.min(box.x+box.w,Math.ceil(ax+12));px++){
          const t=clamp(((px-ax)*vx+(py-ay)*vy)/denom);
          const dx=px-(ax+t*vx), dy=py-(ay+t*vy), d=Math.hypot(dx,dy);
          const index=(py-box.y)*box.w+px-box.x;
          if(d<field[index]) field[index]=d;
        }
      }
    }
    // Sign the distance with the closed skin contour, including at cusps
    // where the closest curve segment is ambiguous.
    const tail=id==='legFar'?[[334,1260],[249,1260]]:[[457,1202],[472,1260],[388,1260]];
    const polygon=[...points,...tail];
    for(let y=box.y;y<box.y+box.h;y++)for(let x=box.x;x<box.x+box.w;x++) {
      let inside=false;
      for(let a=0,b=polygon.length-1;a<polygon.length;b=a++) {
        const [ax,ay]=polygon[a],[bx,by]=polygon[b];
        if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
      }
      if(!inside) field[(y-box.y)*box.w+x-box.x]*=-1;
    }
    edges[id]={...box,field};
  }
  return edges;
}
function boundary(field,x,y) {
  const cx=x-field.x,cy=y-field.y;
  return cx>=0&&cx<field.w&&cy>=0&&cy<field.h?field.field[cy*field.w+cx]:Infinity;
}

function finishHem(tex,rgb,matte) {
  for(const f of Object.values(contactFields(rgb))) {
    for(let y=f.y;y<f.y+f.h;y++) for(let x=f.x;x<f.x+f.w;x++) {
      const d=boundary(f,x,y);
      if(Math.abs(d)>10 || x<tex.x||x>=tex.x+tex.w||y<tex.y||y>=tex.y+tex.h)continue;
      const p=y*WIDTH+x,i=4*((y-tex.y)*tex.w+x-tex.x);
      const blend=1-smooth(7.5,10,Math.abs(d));
      const coverage=(1-smooth(.38,1.58,d))*matte[p];
      for(let c=0;c<3;c++)tex.rgba[i+c]=Math.round(mix(tex.rgba[i+c],rgb[p*3+c],blend));
      tex.rgba[i+3]=Math.round(mix(tex.rgba[i+3],coverage,blend));
    }
  }
}

// Only pixels near or above the original cloth/skin boundary are repainted.
// Below it the input texture, including both shoes and their fine straps, is retained.
function finishLeg(id,tex,rgb,labels,layerIndex,matte) {
  const leg=thighs[id];
  if (!leg) return;
  const {rgba,w,h,x:x0,y:y0}=tex;
  const traced=contactFields(rgb)[id];
  const hem=new Int16Array(w).fill(leg.fullyVisible+6);
  for (let col=0;col<w;col++) {
    for (let y=leg.top;y<leg.fullyVisible+6;y++) {
      const p=y*WIDTH+x0+col, k=3*p;
      if (labels[p]===layerIndex && matte[p]>190 && rgb[k]-rgb[k+1]>11 && rgb[k]-rgb[k+2]>7) {
        hem[col]=y;
        break;
      }
    }
  }
  for (let row=0;row<h;row++) {
    const y=row+y0;
    if (y>leg.end) break;
    const left=leg.left(y),right=leg.right(y);
    for (let col=0;col<w;col++) {
      const x=col+x0,p=y*WIDTH+x,i=4*(row*w+col);
      const edge=Math.min(x-left,right-x);
      const visibleSkin=labels[p]===layerIndex && matte[p]>0;
      // Keep the reference's anatomical exterior once it emerges below the hem.
      const seam=boundary(traced,x,y);
      if (visibleSkin && y>hem[col]+5 && Math.abs(seam)>9) continue;
      if (!visibleSkin && y>leg.fullyVisible+5) {
        rgba[i+3]=0;
        continue;
      }
      const u=clamp((x-left)/(right-left));
      const [sx,sy]=leg.sample(u);
      const rim=smooth(-.5,1.15,edge);
      const a=matte[p]*rim*smooth(leg.top,leg.top+8,y);
      const clean=Math.abs(seam)<10?smooth(2.6,8.8,seam):1;
      const original=visibleSkin?smooth(-.8,5,y-hem[col])*clean:0;
      const paintA=mix(a,rgba[i+3],original);
      if (paintA<.6) {rgba[i+3]=0;continue;}
      // A thin, soft contour continues the fine outer leg line in the reference.
      const ink=Math.exp(-Math.max(0,edge)*.74);
      const rolloff=6.8*Math.exp(-u*11)+4.4*Math.pow(u,6);
      for (let c=0;c<3;c++) {
        const tint=sampleChannel(rgb,sx,sy,c)+leg.bias[c]-rolloff-ink*[70,56,57][c];
        rgba[i+c]=Math.round(mix(tint,rgba[i+c],original));
      }
      rgba[i+3]=Math.round(paintA);
    }
  }

  // The reference already contains a purple skirt shadow and the extended
  // thigh was sampled from that shadow. Recover the skin under it before the
  // renderer casts the silhouette of the moving hem onto this material.
  const fadeStart=id==='legFar'?1228:1210;
  const fadeEnd=id==='legFar'?1258:1240;
  const rows=Math.min(h,fadeEnd-y0),shadow=new Float32Array(w*rows);
  for(let i=0;i<shadow.length;i++) {
    const k=4*i,r=rgba[k],g=rgba[k+1],b=rgba[k+2];
    shadow[i]=(1-smooth(181,226,g))*(.33+.67*smooth(-9,7,b-g));
  }
  for(let row=0;row<rows;row++) {
    const thigh=1-smooth(fadeStart,fadeEnd,y0+row);
    for(let col=0;col<w;col++) {
      const i=4*(row*w+col);
      if(!rgba[i+3])continue;
      const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
      // Average the illumination estimate, not the painted RGB. An isolated
      // brush mark at the kneecap must stay intact when the hem passes it.
      let total=0,weight=0;
      for(let dy=-3;dy<=3;dy+=3) for(let dx=-3;dx<=3;dx+=3) {
        const x=clamp(col+dx,0,w-1),y=clamp(row+dy,0,rows-1),k=y*w+x;
        const q=rgba[4*k+3]*(dx===0?2:1)*(dy===0?2:1);
        total+=q*shadow[k];weight+=q;
      }
      const exposure=thigh*smooth(95,174,r)*total/weight;
      rgba[i]=Math.round(r+exposure*.83*(255-r));
      rgba[i+1]=Math.round(g+exposure*.70*(249-g));
      rgba[i+2]=Math.round(b+exposure*.67*(240-b));
    }
  }
}
module.exports={finishLeg,finishHem};
