// Restore the hidden garment in texture space. The neckline, ruffle edge, waist,
// and arm are four distinct boundaries; a lifted lock can reveal all four.
const W=736,H=1863;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
function line(keys,v) {
  for(let i=1;i<keys.length;i++) if(v<=keys[i][0]) {
    const [a,x]=keys[i-1],[b,y]=keys[i];
    return mix(x,y,clamp((v-a)/(b-a),0,1));
  }
  return keys.at(-1)[1];
}
const top=[[415,420],[435,416],[451,412],[465,414],[479,412],[493,415],[503,417],[516,404],[526,395],[535,396.8],[545,402],[552,399],[562,391],[576,404],[588,427]];
const cuff=[[407,498],[426,504],[445,505],[459,507],[471,511],[483,519],[494,532],[505,540],[515,546],[522,551],[531,555.3],[540,558.1],[550,559.4],[558,554.3],[574,544],[587,544],[603,533]];
const side=[[495,458],[513,462.8],[530,467.6],[545,473.6],[557,478],[568,481],[575,479],[585,473.2],[592,469.8],[599,472.7],[606,479],[625,488]];
const arm=[[535,504],[550,504.8],[565,507.4],[580,510.6],[595,513.6],[606,516.3],[625,521],[660,533],[692,548]];
const shoulder=[[453,301],[463,310],[478,320],[494,325],[511,328],[529,331],[541,336],[550,346]];

function createOverlapPass(rgb,alpha,labels,byId) {
  const hair=p=>labels[p]===byId.braid||labels[p]===byId.braidTip;
  const bounds=[];
  for(let y=300;y<=610;y++) {
    let left=738,right=-1;
    for(let x=430;x<557;x++) if(hair(y*W+x) && alpha[y*W+x]>10) {left=Math.min(left,x);right=x;}
    if(right>0) bounds[y]=[left,right];
  }
  const waistEdge=[],forearmEdge=[];
  for(let y=614;y<=740;y++) {
    let x=430;
    while(x<629 && (alpha[y*W+x]>100||alpha[y*W+x+1]>100||alpha[y*W+x+2]>100)) x++;
    waistEdge[y]=x-.55;
    while(x<630 && (alpha[y*W+x]<140||alpha[y*W+x+1]<140)) x++;
    forearmEdge[y]=x-.2;
  }
  function sample(x,y) {
    x=clamp(x,0,W-2);y=clamp(y,0,H-2);
    const xi=Math.floor(x),yi=Math.floor(y),s=x-xi,t=y-yi,q=(yi*W+xi)*3;
    return [0,1,2].map(c=>mix(mix(rgb[q+c],rgb[q+c+3],s),mix(rgb[q+c+W*3],rgb[q+c+W*3+3],s),t));
  }
  function donor(x,y,dir) {
    // Preserve the painted fold on each side; skip braid or diagonal bag strap
    // if a change in projected y would otherwise pick up an occluder.
    x=clamp(x,408,594);
    for(let i=0;i<60;i++) {
      const p=Math.round(y)*W+Math.round(x);
      if(!hair(p) && labels[p]!==byId.bag && Math.max(rgb[p*3],rgb[p*3+1],rgb[p*3+2])>120) break;
      x+=dir*.8;
    }
    return sample(x,y);
  }
  function garment(x,y,left,right) {
    const neck=line(top,x),hem=line(cuff,x);
    const s=clamp((x-left)/(right-left||1),0,1);
    if(y<neck-.85) {
      const a=clamp(y-line(shoulder,x)+.9,0,1);
      const sy=clamp(y+(x-483)*.035,328,402.5);
      const skin=sample(384-(x-469)*.38,sy);
      const nearL=x-left, nearR=right-x;
      const edgeColor=sample(nearL<nearR?left-4:right+4,y);
      const peach=edgeColor[0]>218 && edgeColor[1]>174 && edgeColor[0]-edgeColor[2]>6 && edgeColor[1]-edgeColor[2]<21;
      const seam=peach?.78*clamp(1-Math.min(nearL,nearR)/7,0,1):0;
      for(let c=0;c<3;c++) skin[c]=mix(skin[c],edgeColor[c],seam);
      return {color:skin,a,layer:'skin'};
    }
    if(y<=hem+.65) {
      const t=clamp((y-neck)/(hem-neck),0,1);
      const sx=clamp(528+(x-441)*.52,529,576);
      const sy=mix(line(top,sx)+1.1,line(cuff,sx)-1.8,t);
      const c=donor(sx,sy,1);
      const nearL=x-left,nearR=right-x;
      const seam=clamp(1-Math.min(nearL,nearR)/8,0,1)*.65;
      const edgeColor=sample(nearL<nearR?left-3.5:right+3.5,y);
      if(Math.min(...edgeColor)>155 && Math.max(...edgeColor)-Math.min(...edgeColor)<30) {
        for(let k=0;k<3;k++) c[k]=mix(c[k],edgeColor[k],seam);
      }
      const hemInk=.25*Math.exp(-Math.pow((y-hem+.45)/.9,2));
      const topInk=.16*Math.exp(-Math.pow((y-neck-.15)/.85,2));
      for(let i=0;i<3;i++) c[i]*=1-hemInk-topInk;
      return {color:c,a:1,layer:'ruffle'};
    }
    const edge=line(side,y);
    if(x<edge+1.2) {
      // Continue the outer contour from just below the original hair tips.
      const sy=clamp(Math.round(y+78),621,736);
      const sx=waistEdge[sy]+x-edge;
      const depth=clamp(x-left,0,75);
      const cloth=donor(left-2-depth*.67, y+depth*.28,-1);
      const border=sample(sx,sy), ink=clamp((3.8-edge+x)/3.1,0,1);
      const color=cloth.map((v,c)=>mix(v,border[c],ink));
      return {color,a:clamp(edge+1-x,0,1),layer:'waist'};
    }
    if(x>=line(arm,y)-.6 && y>534) {
      const refY=clamp(y+57,625,706), edge=line(arm,y);
      return {color:sample(forearmEdge[refY]+Math.max(.95,x-edge),refY),a:clamp(x-edge+.85,0,1),layer:'arm'};
    }
    return {color:[0,0,0],a:0,layer:'paper'};
  }
  function accepts(id,layer,x,y) {
    if(layer==='arm') return id==='armNear';
    if(layer==='skin') return id==='bodice';
    if(layer==='ruffle') return id==='bodice'||(id==='sleeveNear'&&x>499);
    return layer==='waist'&&((id==='bodice'&&y<558)||(id==='skirt'&&y>=544));
  }
  function applyPlate(id,tex) {
    if(!['bodice','armNear','sleeveNear','skirt'].includes(id)) return;
    const {rgba,w,h,x:ox,y:oy}=tex;
    for(let y=315;y<=606;y++) {
      if(!bounds[y] || y<oy || y>=oy+h) continue;
      const [L,R]=bounds[y];
      for(let x=L-4;x<=R+4;x++) {
        if(x<ox||x>=ox+w) continue;
        const p=y*W+x, q=((y-oy)*w+x-ox)*4;
        // Existing foreground on either side belongs to the same paper drawing.
        // A two-pixel transition avoids hard patches along the former hairline.
        const t=hair(p)?1:clamp(1-Math.max(L-x,x-R,0)/4.1,0,1);
        if(!t) continue;
        const surface=garment(x,y,L,R);
        const keep=accepts(id,surface.layer,x,y);
        const a1=rgba[q+3]/255, a2=keep?surface.a:0, a=mix(a1,a2,t);
        for(let c=0;c<3;c++) rgba[q+c]=a>0 ? Math.round(mix(rgba[q+c]*a1,surface.color[c]*a2,t)/a) : 0;
        rgba[q+3]=Math.round(a*255);
      }
    }
  }
  function restoreNeck(id,tex) {
    if(id!=='bodice') return;
    const {rgba,w,x:ox,y:oy}=tex;
    const clip=(x,y)=>clamp(Math.min(x-line([[279,397],[293,397],[300,395],[307,389],[315,377],[325,361]],y)+.7,
      line([[275,452],[293,453],[301,454],[308,458],[316,469],[325,479]],y)-x+.7),0,1);
    for(let y=281;y<=375;y++) for(let x=378;x<=467;x++) {
      const p=y*W+x,k=((y-oy)*w+x-ox)*4;
      if(k<0 || k>=rgba.length) continue;
      let color,weight=0,opacity=1;
      if(y<326) {
        let nearest=99;
        for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++) {
          if(labels[p+dx+dy*W]===byId.choker) nearest=Math.min(nearest,Math.hypot(dx,dy));
        }
        weight=clamp(1-(nearest-1.3)/3.1,0,1);
        if(weight>0) {
          const neck=sample(413+(x-415)*.25,clamp(y-8,286,292));
          const chest=sample(438+(x-420)*.16,333+(y-310)*.12);
          let u=clamp((y-294-.06*(x-420))/16,0,1);u=u*u*(3-2*u);
          color=neck.map((v,c)=>mix(v,chest[c],u));opacity=clip(x,y);
        }
      }
      if(y>=318) {
        const f=line([[318,412],[326,412],[346,405],[363,400],[371,399]],y);
        const n=line([[318,422],[326,424],[346,427],[371,429]],y);
        const left=Math.abs(x-f)<Math.abs(x-n),center=left?f:n,d=Math.abs(x-center);
        const a=clamp((8.3-d)/3.3,0,1)*clamp((375-y)/3.2,0,1);
        if(a>weight) {
          const slope=left?.12:-.14;
          let c0=sample(center-9,y+(center-9-x)*slope);
          let c1=sample(center+9,y+(center+9-x)*slope);
          if(y<330 && Math.min(...c0)<175) c0=sample(439,y+8.3);
          if(y<330 && Math.min(...c1)<175) c1=sample(437,y+8.7);
          color=c0.map((v,c)=>mix(v,c1[c],clamp((x-center+9)/18,0,1)));
          weight=a;opacity=1;
        }
      }
      if(weight<=0) continue;
      const old=rgba[k+3]/255,a=mix(old,opacity,weight);
      for(let c=0;c<3;c++) rgba[k+c]=a?Math.round(mix(old*rgba[k+c],color[c]*opacity,weight)/a):0;
      rgba[k+3]=Math.round(a*255);
    }
  }
  function removeFringe(id,tex) {
    if(!['ribbonFar','ribbonNear','choker','braid','braidTip'].includes(id)) return;
    const {rgba,w,h,x:ox,y:oy}=tex,own=byId[id];
    const cord=id.startsWith('ribbon')||id==='choker';
    for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
      const x=ox+i,y=oy+j,p=y*W+x,q=(j*w+i)*4;
      if(labels[p]!==own || !rgba[q+3] || !alpha[p] || y<287) continue;
      // Gold tie is painted independently of the dark hair contour.
      if(id==='braidTip' && y>412 && y<424 && x>493 && x<512) continue;
      let peak=1000,near=false;
      for(let dy=-2;dy<=2;dy++) for(let dx=-2;dx<=2;dx++) {
        if(!dx&&!dy||Math.abs(dx)+Math.abs(dy)>3) continue;
        const n=p+dy*W+dx;
        if(labels[n]===own) peak=Math.min(peak,(rgb[3*n]+rgb[3*n+1]*2+rgb[3*n+2])/4);
        else if(Math.abs(dx)+Math.abs(dy)<=2) near=true;
      }
      if(!near || peak>150 || alpha[p]<245) continue;
      let bg;
      if(cord) {
        if(id==='choker') bg=sample(clamp(x,400,449),y<301?288:329);
        else bg=sample(x+(id==='ribbonFar'?-8:8),y);
      } else {
        const [l,r]=bounds[y]||[x-10,x+10];
        const surface=garment(x,y,l,r);
        bg=surface.a>.5?surface.color:[255,255,255];
      }
      const b=(bg[0]+2*bg[1]+bg[2])/4,o=(rgb[3*p]+2*rgb[3*p+1]+rgb[3*p+2])/4;
      if(b<peak+30) continue;
      const a=clamp((b-o)/(b-peak),0,1);
      if(a>.96) continue;
      for(let c=0;c<3;c++) rgba[q+c]=a>.01?clamp(Math.round((rgb[3*p+c]-(1-a)*bg[c])/a),0,255):0;
      rgba[q+3]=Math.round(a*255);
    }
  }
  return (id,tex)=>{applyPlate(id,tex);restoreNeck(id,tex);removeFringe(id,tex);};
}
module.exports={createOverlapPass};
