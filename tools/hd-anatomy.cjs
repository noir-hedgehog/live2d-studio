// Full rest silhouettes for joints that can swing beyond their original sleeve,
// handbag, or hair occlusion. Coordinates refer to the HD source illustration.
const W=736,H=1863;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=v=>{v=clamp(v,0,1);return v*v*(3-2*v);};

// A Hermite interpolation respects the tangent on either side of a contour knot.
function curve(keys,y) {
  if(y<=keys[0][0]) return keys[0][1];
  for(let i=1;i<keys.length;i++) {
    const [a,l]=keys[i-1],[b,r]=keys[i];
    if(y>b) continue;
    const [p,lp]=keys[Math.max(0,i-2)], [q,rq]=keys[Math.min(keys.length-1,i+1)];
    const d=b-a,t=(y-a)/d,tl=(r-lp)/(b-p)*d,tr=(rq-l)/(q-a)*d;
    return clamp(l+(r-l)*t*t*(3-2*t)+tl*t*(1-t)*(1-t)-tr*t*t*(1-t), Math.min(l,r)-.25,Math.max(l,r)+.25);
  }
  return keys.at(-1)[1];
}
const farOuter=[[325,333],[329,322],[336,312.5],[345,303.5],[355,299],[375,294],[393,290],[417,284],[447,276],[477,266],[500,258],[522,253],[541,248.3],[554,242.3],[570,232],[578,225],[589,211],[600,200],[615,190],[632,178.6],[655,161.7],[675,143.3],[691,131.4],[708,123.7],[723,123]];
const farInner=[[325,333],[329,339],[336,347],[349,350.1],[366,345.6],[386,339.5],[410,335],[438,327.9],[470,321],[502,314.1],[518,308.6],[541,297.1],[558,289.5],[579,280],[591,274],[600,265],[613,251],[632,231.6],[651,212.4],[674,190.4],[691,172.7],[703,163.4],[714,152.4],[724,141.6],[730,135]];
const nearOuter=[[328,526],[332,534],[339,541],[351,548.9],[365,551],[385,551],[402,550.7],[425,551.7],[450,552.4],[484,552.4],[524,550.8],[550,551.5],[562,551.6],[582,555.1],[613,567.3],[647,579.6],[681,587.5],[716,598.6],[754,614],[789,634]];
const nearInner=[[328,526],[332,517],[341,508],[354,504],[370,503.1],[395,503.8],[427,504.8],[462,504.5],[495,504.1],[529,503.6],[551,504.6],[568,506.7],[589,511.8],[610,516.5],[640,524.3],[670,535.7],[705,553.8],[739,573],[769,590],[788,601]];
const farSeam=[[82,329.2],[109,323.8],[140,317.5],[174,313.8],[198,314.3],[217,317.4],[238,322.9],[256,332.8],[270,345.5],[280,358.8],[290,379],[297,395]];
const bagFront=[[321,498.8],[327,494.7],[341,484.5],[354,475.2],[364,470.2],[390,453],[417,433.1],[447,411.1],[477,388.2],[505,365.5],[518,354.1],[530,343.4],[545,330],[563,315],[588,291],[603,276]];
const bagRear=[[458,341],[477,331.4],[503,317.7],[519,309.9],[530,305.5],[551,295.5],[582,280.4],[601,270.8]];
const strapRadius=y=>4.2+1.1*ease((y-440)/125)+4.3*(1-ease(Math.abs(y-531)/11));
const nearSeam=[[82,531],[110,536.4],[140,538.8],[179,537.5],[208,535.9],[235,528.8],[256,520.4],[270,510.3],[284,496.7],[297,482.5],[305,475.1],[315,470],[321,468]];
const trunkL=[[318,370],[327,349],[339,334],[356,329],[380,327],[403,325.6],[422,325],[450,320],[478,314],[503,314.5],[518,315.3],[530,312.7],[545,307.7],[559,301.3],[574,292.6],[590,282.7],[606,274]];
const trunkR=[[318,484],[330,509],[344,524],[367,529],[392,531],[417,535],[448,538],[481,531.4],[509,518.5],[530,507],[547,496],[563,479],[586,475]];
const skirtL=[[540,302.8],[570,284],[595,269.5],[622,252],[648,238],[685,219.8],[718,205.3],[746,193.8],[769,185],[800,173],[840,157]];
const skirtR=[[585,473],[603,477],[630,493],[660,509],[692,526],[723,547],[750,566],[776,589],[800,611],[822,646]];
const palmLeft=[[731,25.4],[737,18.7],[740.5,14.5],[744.2,11.8],[747.7,11.1],[751.5,13.4],[756,19],[761,25.4],[765,31.3],[770,36.3]];
const digitL=[[737.7,20.2],[739.5,16.4],[742,13.3],[745,11.7],[748.4,11.15],[751.5,11.5],[755,12.3],[759,13.45],[764,15.8]];
const digitR=[[737.7,20.2],[739.5,23.5],[742,25.2],[746,25.4],[750,24.3],[753,24.4],[757,25.6],[760,27.8],[764,31.3]];

function classifyAnatomy(labels,alpha,rgb,ids) {
  for(let y=86;y<302;y++) {
    const l=curve(farSeam,y),r=curve(nearSeam,y);
    for(let x=255;x<=584;x++) {
      const p=y*W+x;
      if(!alpha[p] || (labels[p]!==ids.head && labels[p]!==ids.bodice)) continue;
      if(x<l && y<298 && x<392) labels[p]=ids.bobFar;
      if(x>r && y<286) labels[p]=ids.bobNear;
    }
  }
  for(let y=325;y<=414;y++) {
    const strap=curve([[325,358],[348,349],[380,341],[407,335],[415,333]],y);
    const right=curve([[327,531],[337,527],[357,525],[380,526],[399,535],[414,540]],y);
    for(let x=279;x<=560;x++) {
      const p=y*W+x;
      if(!alpha[p] || labels[p]!==ids.bodice) continue;
      if(x<strap-3) labels[p]=ids.armFar;
      if(x>right) labels[p]=ids.armNear;
    }
  }

  for(let y=356;y<=603;y++) {
    const cx=curve(bagFront,y),rear=curve(bagRear,y),rad=strapRadius(y);
    for(let x=Math.floor(rear)-6;x<=Math.ceil(cx+12);x++) {
      const p=y*W+x;
      if(!alpha[p] || labels[p]===ids.braid || labels[p]===ids.braidTip) continue;
      if(y>=517 && y<=598 && Math.abs(x-rear)<4.1) labels[p]=ids.bagRearStrap;
      if(Math.abs(x-cx)<=rad) labels[p]=ids.bag;
    }
  }
  // The near forearm and skirt share a narrow white gap. Matte noise and
  // anti-aliased pink outline on its far side must travel with the forearm.
  for(let y=562;y<=808;y++) {
    const farBody=curve(skirtL,y),nearBody=curve(skirtR,y),armL=curve(nearInner,y);
    for(let x=126;x<660;x++) {
      const p=y*W+x;
      if(!alpha[p] || (labels[p]!==ids.skirt && labels[p]!==ids.bodice)) continue;
      if(x<farBody-4.3 && x<296) {
        if(x<161 && y>705) labels[p]=ids.handFar;
        else if(x<curve(farInner,y)-2 && y<702 && x<curve([[564,287],[591,265],[616,219],[647,198],[675,183],[698,169]],y)) labels[p]=ids.armFar;
        else if(y>=586 && y<751) labels[p]=ids.bag;
      } else if(x>nearBody+2 && x>armL-4.1 && x<curve(nearOuter,y)+5 && y>598) {
        labels[p]=y<768?ids.armNear:ids.handNear;
      }
    }
  }
}

function createAnatomyPass(rgb,alpha,labels,ids) {
  function sample(x,y) {
    x=clamp(x,0,W-2);y=clamp(y,0,H-2);
    const xi=Math.floor(x),yi=Math.floor(y),u=x-xi,v=y-yi,p=(yi*W+xi)*3;
    return [0,1,2].map(c=>mix(mix(rgb[p+c],rgb[p+c+3],u),mix(rgb[p+c+W*3],rgb[p+c+W*3+3],u),v));
  }
  function paint(tex,x,y,c,a,opacity=1) {
    const i=x-tex.x,j=y-tex.y;
    if(i<0||i>=tex.w||j<0||j>=tex.h) return;
    const k=(j*tex.w+i)*4,buffer=tex.rgba,old=buffer[k+3]/255;
    const total=mix(old,a,opacity);
    for(let n=0;n<3;n++) buffer[k+n]=total?Math.round(clamp(mix(old*buffer[k+n],a*c[n],opacity)/total,0,255)):0;
    buffer[k+3]=Math.round(total*255);
  }
  const bagEdge=[];
  for(let y=585;y<=720;y++) {
    let min=400;
    for(let x=145;x<285;x++) if(labels[y*W+x]===ids.bag && alpha[y*W+x]>160) min=Math.min(min,x);
    bagEdge[y]=min;
  }
  function toneEdge(skin,d,ink=[141,101,99]) {
    const amount=.80*Math.exp(-.5*((d-.14)/.68)**2);
    return skin.map((v,c)=>mix(v,ink[c],amount));
  }
  function arm(id,tex) {
    const far=id==='armFar',minY=far?325:328,maxY=far?730:792;
    const L=far?farOuter:nearInner,R=far?farInner:nearOuter;
    const low=far?514:543,high=far?539:563;
    for(let y=minY;y<=maxY;y++) {
      const l=curve(L,y),r=curve(R,y),w=r-l;
      for(let x=tex.x;x<tex.x+tex.w;x++) {
        const p=y*W+x,depth=Math.min(x-l,r-x),u=clamp((x-l)/Math.max(1,w),0,1);
        // Leave the wrist end in the intact scanned arm/palm join.
        if(!far&&y>=762&&labels[p]!==ids.armNear) continue;
        let a=clamp(depth+.6,0,1);
        if(y<=minY+1) a*=ease((y-minY)/1.4);
        if(x<l-2.5 || x>r+2.5) {paint(tex,x,y,[0,0,0],0);continue;}
        // Full arms live below their clothing. When rotating, an upper sleeve
        // exposes painted skin and an inked contour rather than a clipped ruffle.
        const own=labels[p]===ids[id], garment=labels[p]===ids.sleeveFar || labels[p]===ids.sleeveNear;
        if(y<high+9) {
          if(y<404) a*=alpha[p]/255;
          if(!a) {paint(tex,x,y,[0,0,0],0);continue;}
          const skinRaw=sample(x,y),sourceSkin=skinRaw[0]-skinRaw[2]>8 && skinRaw[0]-skinRaw[1]>5 && skinRaw[0]>158;
          // Preserve all painted shoulder skin/outline that was visible in the reference.
          if(y<364 && own && alpha[p]>0 && x>l+.4&&x<r-.4 && sourceSkin) continue;
          const sy=far ? 347+clamp((y-344)*.095,0,34) : 353+clamp((y-346)*.12,0,34);
          const shoulder=far?sample(mix(307,342,clamp(.12+u*.72,0,1)),sy):sample(mix(533.1,547.1,u),sy);
          const lower=far?sample(249.4+u*39.8,551+(y-452)*.045):sample(512+u*32,571+(y-470)*.055);
          const s=ease((y-(low-68))/83);
          let color=shoulder.map((v,c)=>mix(v,lower[c],s));
          color=toneEdge(color,depth);
          if(own && sourceSkin && !garment && depth>1.1) {
            const shoulderWeight=1-ease((y-363)/34);
            const forearmWeight=ease((y-(high-5))/14);
            const k=Math.max(shoulderWeight,forearmWeight);
            color=color.map((v,c)=>mix(v,skinRaw[c],k));
          }
          paint(tex,x,y,color,a);
          continue;
        }
        // An independent contour runs underneath the returning strap and purse.
        let replace=0;
        if(far) {
          const bagStart=bagEdge[y]??400;
          const occluder=y<595 ? Math.min(bagStart,r-2.2) : bagStart;
          replace=ease((x-occluder+5.5)/6.5)*ease((725-y)/18);
        } else if(y<612) {
          replace=ease((l+4-x)/3.2)*ease((614-y)/10);
        }
        if(garment) replace=1;
        if(!replace) continue;
        const safeRight=far?Math.min(r-3,(bagEdge[y]??400)-4.1):r-4;
        const donorX=mix(l+4,Math.max(l+5,safeRight),.16+u*.69);
        let c=sample(donorX,y);
        if(c[0]-c[2]<6||c[0]<158) c=far?sample(257+u*18,552):sample(518+u*19,577);
        paint(tex,x,y,toneEdge(c,depth),a,replace);
      }
    }
  }

  function palm(id,tex) {
    if(id==='fingerFarB') {
      for(let y=737;y<=761;y++) {
        const l=curve(digitL,y),r=curve(digitR,y);
        for(let x=5;x<39;x++) {
          const u=clamp((x-l)/(r-l||1),0,1), d=Math.min(x-l,r-x);
          let a=clamp(d+.65,0,1)*ease((y-737.5)/1.05);
          // Use the original vertical edge as a color donor, never the
          // horizontal line cast by the adjacent outstretched thumb.
          const donorY=757.2+u*.7;
          const c=sample(15.2+u*8,donorY);
          const ink=[115,76,72],border=.80*Math.exp(-.5*((d-.23)/.64)**2);
          const skin=c.map((v,k)=>mix(v,ink[k],border));
          paint(tex,x,y,skin,a,1-ease((y-753.7)/7.2));
        }
      }
    } else if(id==='handFar') {
      for(let y=735;y<=767;y++) for(let x=5;x<=49;x++) {
        const l=curve(palmLeft,y),d=x-l;
        if(x>37 && y>750) continue;
        const top=ease((y-735)/7);
        const blend=top*(1-ease((x-32)/15))*(1-ease((y-757)/10));
        if(!blend) continue;
        const skin=sample(62+Math.min(34,x*.46),728+(y-738)*.52);
        const ink=.67*Math.exp(-.5*((d-.4)/.68)**2);
        paint(tex,x,y,skin.map((v,i)=>mix(v,[127,85,80][i],ink)),clamp(d+.5,0,1),blend);
      }
    }
  }
  function head(tex) {
    for(let y=94;y<=324;y++) {
      const l=curve(farSeam,y),r=curve(nearSeam,y);
      const left=l-11.2-4*ease((240-y)/60),right=r+(11.5+3*ease((246-y)/68))*(1-ease((y-291)/36));
      const blend=ease((y-94)/21),end=ease((302-y)/6);
      for(let x=tex.x;x<tex.x+tex.w;x++) {
        const far=x<410, seam=far?l:r,edge=far?left:right;
        const d=far?x-edge:edge-x;
        if((far && x>seam+1.1)||(!far && x<seam-1.1)) continue;
        if(y>298&&far) {paint(tex,x,y,[0,0,0],0);continue;}
        if(y>306&&!far || d<-.5) {paint(tex,x,y,[0,0,0],0,blend);continue;}
        const p=y*W+x;
        let c=sample(x,y);
        // The rear shell cannot inherit the bright slits or the outermost
        // loose hairs that have moved with the front art mesh.
        if(alpha[p]<235||Math.max(...c)>146) {
          let sx=x;
          for(let j=0;j<28;j++) {
            sx+=far?.8:-.8;c=sample(sx,y-1.15);
            if(Math.max(...c)<132 && c[0]-c[2]<20) break;
          }
        }
        const shade=1-.19*Math.exp(-.5*((d-.45)/.8)**2);
        paint(tex,x,y,c.map(v=>v*shade),clamp(d+.65,0,1),blend);
      }
    }
    // Keep the entire painted chin stroke on the moving jaw. The rectangular
    // neck underlap owns the skin below the stroke, including its soft shadow.
    const jaw=[[418,282.4],[422,284.4],[425,285.3],[427,284.9],[436,280.5],[446,274.7],[456,268.5],[460,266.6]];
    for(let x=418;x<=460;x++) {
      const center=curve(jaw,x),mid=Math.round(center);
      let edge=mid,ink=Infinity;
      for(let y=mid-1;y<=mid+1;y++) {
        const [r,g,b]=sample(x,y),value=.25*r+.60*g+.15*b;
        if(value<ink) {ink=value;edge=y;}
      }
      for(let y=mid-5;y<=edge+1;y++) {
        const pixel=((y-tex.y)*tex.w+x-tex.x)*4;
        const a=y<=edge?1:.55;
        if(tex.rgba[pixel+3]<a*255) paint(tex,x,y,sample(x,y),a);
      }
    }
    // Recover the narrow hair/neck edge concealed by the collar mask. Its
    // soft vertical stroke should stay continuous as the neck slides past it.
    const rightHair=[[272,453.3],[282,452.8],[286,453.0],[289,454.4],[293,457.3],[297,460.5]];
    const leftHair=[[273,395.0],[283,395.6],[287,395.5],[290,393.0],[294,391.0],[297,391.5]];
    for(let y=272;y<=297;y++) for(const far of [true,false]) {
      const edge=curve(far?leftHair:rightHair,y), dir=far?-1:1;
      const strength=ease((y-271)/3)*(1-ease((y-294)/4));
      for(let x=Math.floor(edge)-9;x<=Math.ceil(edge)+9;x++) {
        const d=(x-edge)*dir;
        if(d<-.5 || d>8) continue;
        const pixel=((y-tex.y)*tex.w+x-tex.x)*4;
        const a=clamp(d+.65,0,1)*strength;
        if(tex.rgba[pixel+3]>=255*a) continue;
        const sourceY=Math.min(y,286);
        const color=sample(curve(far?leftHair:rightHair,sourceY)+dir*d,sourceY);
        paint(tex,x,y,color,a);
      }
    }
  }

  function trunk(tex) {
    // A round neck continues beneath the face. A rotated head uncovers the same
    // shaded skin on either side; its top is concealed by the jaw and rear hair.
    const nl=[[227,421],[231,405],[238,396],[249,393],[269,395.5],[288,397],[300,395]];
    const nr=[[227,421],[231,439],[238,451],[249,455.5],[269,454],[288,453],[300,454]];
    for(let y=tex.y;y<302;y++) for(let x=tex.x;x<tex.x+tex.w;x++) {
      const l=curve(nl,y),r=curve(nr,y),d=Math.min(x-l,r-x);
      if(y<227||x<l-1||x>r+1) {paint(tex,x,y,[0,0,0],0);continue;}
      const skin=sample(clamp(406+(x-397)*.56,402,445.2),291.6+.3*ease((y-258)/25));
      const a=clamp(d+.65,0,1)*ease((y-226)/2);
      paint(tex,x,y,toneEdge(skin,d,[115,75,74]),a,1-ease((y-291)/10));
    }
    // The torso underneath the two shoulder flounces is narrower than the
    // sleeves. The collar edge is retained on the central bodice.
    for(let y=320;y<595;y++) {
      const l=curve(trunkL,y),r=curve(trunkR,y);
      for(let x=tex.x;x<tex.x+tex.w;x++) {
        const p=y*W+x,id=labels[p],far=x<400,side=far?l:r,d=far?x-side:side-x;
        const overlap=far?x<367:x>518;
        if(!overlap || y>560&&!far) continue;
        const upper=far?ids.armFar:ids.armNear,sleeve=far?ids.sleeveFar:ids.sleeveNear;
        if(id!==upper && id!==sleeve && id!==ids.bodice && id!==ids.bag && id!==ids.skirt) continue;
        if(d<-1.5) {
          // Some pointed centre-ruffle tips overhang the left torso. Those
          // already-visible cloth texels are the sleeve-to-bodice overlap.
          const overhang=far&&y>=478&&y<517&&x>=293&&id===ids.bodice&&alpha[p]>190
            &&Math.abs(rgb[p*3]-rgb[p*3+2])<10;
          if(!overhang) paint(tex,x,y,[0,0,0],0);
          continue;
        }
        if((id===ids.bodice && alpha[p]>220 && d>1) || id===ids.bag) continue;
        if(y>552 && id===ids.skirt) continue;
        if(d>25 && id!==sleeve && id!==upper) continue;
        const neck=far?curve([[313,405],[328,407.8],[344,408.8],[358,411],[367,412]],x):curve([[505,413],[517,402],[527,396],[540,399],[551,400]],x);
        let c;
        if(y<neck) {
          c=far?sample(374+(x-336)*.16,clamp(y,333,401)):sample(437+(x-526)*.14,clamp(y,334,402));
          // This shoulder overlaps the upper arm's skin; keep a soft tissue seam.
          const outer=sample(far?338:536,clamp(y,339,392));
          if(outer[0]>215&&outer[0]-outer[2]>5) c=c.map((value,k)=>mix(value,outer[k],.27*(1-ease(d/12))));
        } else {
          // Sample an adjacent painted fold rather than nearest-pixel bands.
          const sx=far?clamp(373+(x-side)*.45,366,396):clamp(538+(x-side)*.33,523,554);
          const sy=clamp(y+(far?5:2),far?424:410,far?551:542);
          c=sample(sx,sy);
          if(labels[Math.round(sy)*W+Math.round(sx)]===ids.bag) c=sample(sx+(far?-10:8),sy);
          const ink=.45*Math.exp(-.5*((d-.4)/.75)**2);
          c=c.map(v=>v*(1-ink));
        }
        const skin=y<neck;
        const coverage=skin&&y<349?alpha[p]/255:1;
        paint(tex,x,y,c,clamp(d+(skin?.2:.65),0,1)*coverage);
      }
    }
  }
  function bodiceHem(tex) {
    const seam=[[264,580],[288,560],[310,548],[347,540],[388,548],[426,560],[454,561],[478,573],[504,579]];
    for(let y=540;y<tex.y+tex.h;y++) for(let x=tex.x;x<tex.x+tex.w;x++) {
      const depth=y-curve(seam,x), p=y*W+x;
      if(depth>=28 || x<curve(trunkL,y)-.65 || x>curve(trunkR,y)+1) {paint(tex,x,y,[0,0,0],0);continue;}
      if(depth<0||labels[p]!==ids.skirt||!alpha[p]) continue;
      paint(tex,x,y,sample(x,y),alpha[p]/255*(1-ease((depth-20)/8)));
    }
  }
  function armpitPanel(tex) {
    for(let y=513;y<=617;y++) {
      const l=curve(trunkL,y),belt=curve(bagRear,y);
      for(let x=220;x<=336;x++) {
        const p=y*W+x, d=x-l;
        if(d<-.7) {paint(tex,x,y,[0,0,0],0);continue;}
        if(y>curve([[275,583],[307,550],[337,542]],x)+25) {paint(tex,x,y,[0,0,0],0);continue;}
        if(x>l+18 && Math.abs(x-belt)>5) continue;
        const orig=sample(x,y),id=labels[p];
        const cloth=(id===ids.bodice||id===ids.skirt)&&alpha[p]>230 && Math.max(...orig)-Math.min(...orig)<22;
        if(cloth && d>1.5 && Math.abs(x-belt)>6) continue;
        // Continue the white gathered panel into its anatomical side, sampling
        // inside the garment instead of retaining either edge of the arm/strap.
        let sx=clamp(343+(x-l)*.31,331,355),sy=y+Math.max(0,7-(x-l)*.3);
        if(Math.abs(sx-curve(bagFront,sy))<11) sx+=20;
        const c=sample(sx,sy);
        const ink=.52*Math.exp(-.5*((d-.4)/.75)**2);
        const opacity=clamp(d+.6,0,1);
        paint(tex,x,y,c.map(v=>v*(1-ink)),opacity);
      }
    }
  }
  function straps(id,tex) {
    if(id==='bag') {
      for(let y=321;y<=396;y++) {
        const center=curve(bagFront,y),r=2.9+.85*ease((y-333)/48);
        for(let x=Math.floor(center-r-3);x<=Math.ceil(center+r+3);x++) {
          const d=x-center,a=clamp(r+.55-Math.abs(d),0,1)*ease((y-323)/4.4);
          const srcY=389.7+(y%8)*.15;
          const c=sample(curve(bagFront,srcY)+d*.74,srcY);
          const ink=.62*Math.exp(-.5*((Math.abs(d)-r+.25)/.69)**2);
          const color=c.map((v,i)=>mix(v,[129,118,100][i],ink));
          const t=1-ease((y-377)/19);
          paint(tex,x,y,color,a,t);
        }
      }
      return;
    }
    if(id==='bagRearStrap') {
      for(let y=tex.y;y<tex.y+tex.h;y++) for(let x=tex.x;x<tex.x+tex.w;x++) {
        const center=curve(bagRear,y),d=x-center,w=3.2+.75*ease((y-482)/112);
        const a=clamp(w+.5-Math.abs(d),0,1)*ease((y-459)/3)*(1-ease((y-602)/5));
        const sy=clamp(y,545,583),source=sample(curve(bagRear,sy)+d*.73,sy);
        const ink=.73*Math.exp(-.5*((Math.abs(d)-w+.5)/.55)**2);
        const c=source.map((v,i)=>mix(v,[118,109,93][i],ink));
        paint(tex,x,y,c,a);
      }
      return;
    }
    if(id!=='bodice'&&id!=='skirt') return;
    for(let y=358;y<600;y++) {
      const c=curve(bagFront,y),radius=strapRadius(y);
      if(y<tex.y||y>=tex.y+tex.h) continue;
      for(let x=Math.floor(c-radius-5);x<=Math.ceil(c+radius+7);x++) {
        if(x<tex.x||x>=tex.x+tex.w) continue;
        const k=((y-tex.y)*tex.w+x-tex.x)*4, old=tex.rgba[k+3];
        if(!old || (id==='bodice'&&y>568)) continue;
        const l=c-radius-3.5,r=c+radius+7.2,u=clamp((x-l)/(r-l||1),0,1);
        const skin=y<410 && x>417;
        function adjacent(dir) {
          const sum=[0,0,0];let total=0;
          for(let dy=-3;dy<=3;dy++) {
            const sy=y+dy, sx=curve(bagFront,sy)+dir*(radius+5.5);
            const p=Math.round(sy)*W+Math.round(sx),c=sample(sx,sy);
            if(alpha[p]<190||labels[p]===ids.bag||labels[p]===ids.braid||labels[p]===ids.braidTip) continue;
            if(skin && (Math.min(...c)<160||c[0]-c[2]<4)) continue;
            if(!skin && Math.min(...c)<105) continue;
            const w=(4-Math.abs(dy));for(let i=0;i<3;i++) sum[i]+=w*c[i]; total+=w;
          }
          if(total) return sum.map(v=>v/total);
          return skin?sample(445,clamp(y,337,400)):sample(x-16,y+4.5);
        }
        const left=adjacent(-1),right=adjacent(1),v=left.map((n,i)=>mix(n,right[i],u));
        const a=1-ease((Math.abs(x-c)-radius-1)/5.8);
        paint(tex,x,y,v,old/255,a);
      }
    }
  }
  function shoulderSeam(id,tex) {
    if(!['bodice','armFar','armNear'].includes(id)) return;
    const seamF=[[319,367],[325,350],[329,337],[334,330],[345,326.5],[368,325],[390,324],[406,323]];
    const seamN=[[325,509],[332,520],[344,526],[365,529],[391,531],[405,532]];
    const topF=[[282,396],[291,392],[300,396],[309,404.6],[318,408.3],[328,405.9],[335,402.8],[342,407.5],[350,411],[363,411]];
    const topN=[[511,409],[522,397],[531,395],[539,399],[546,402],[553,399],[563,390],[571,396]];
    for(let y=320;y<=412;y++) for(let x=280;x<565;x++) {
      if(x>367 && x<510) continue;
      const far=x<400, armId=far?'armFar':'armNear';
      if(id!=='bodice' && id!==armId) continue;
      const p=y*W+x, layer=labels[p], cutoff=curve(far?topF:topN,x);
      if(y>cutoff+.25 || (layer!==ids.bodice&&layer!==ids[armId]) || !alpha[p]) continue;
      const seam=curve(far?seamF:seamN,y), depth=far?x-seam:seam-x;
      const original=[rgb[p*3],rgb[p*3+1],rgb[p*3+2]];
      if(id==='bodice') {
        const opacity=alpha[p]/255*clamp(depth+.5,0,1);
        // Both surfaces carry the same scanned skin inside this short overlap,
        // preserving a continuous clavicle instead of printing a new seam.
        paint(tex,x,y,original,opacity);
      } else if(depth<=8) {
        // Fade the scanned colour into the complete shoulder underneath it.
        // Reducing alpha here punches a diagonal slit through the deltoid
        // when the upper arm rotates away from its overlapping chest plate.
        paint(tex,x,y,original,alpha[p]/255,clamp(8-depth,0,1));
      }
    }
  }
  function braidEdge(tex) {
    // The old sleeve crosses just outside the taper above the gold tie. Its
    // pencil line must stay off this texture when the sleeve is carried away.
    const edge=[[390,526.6],[392,525.6],[394,524.0],[396,522.7],[398,520.8],
      [400,519.0],[402,517.2],[404,516.0],[406,514.1],[408,511.8],[410,510.0]];
    for(let y=391;y<=409;y++) {
      const rim=curve(edge,y),inkX=Math.round(rim-1.3);
      const ink=rgb.subarray(3*(y*W+inkX),3*(y*W+inkX)+3);
      for(let x=Math.floor(rim);x<=Math.ceil(rim)+8;x++) {
        const k=4*((y-tex.y)*tex.w+x-tex.x);
        const coverage=clamp(rim+.65-x,0,1);
        tex.rgba[k+3]=Math.min(tex.rgba[k+3],Math.round(255*coverage));
        if(!tex.rgba[k+3]||tex.rgba[k]<102)continue;
        // The outermost antialias in the flattened scan includes some pink
        // from the shoulder. Recover its coverage before removing that matte.
        const matte=clamp((249-rgb[(y*W+x)*3])/(249-ink[0]),0,1);
        tex.rgba[k+3]=Math.min(tex.rgba[k+3],Math.round(255*matte));
        for(let c=0;c<3;c++)tex.rgba[k+c]=ink[c];
      }
    }
  }
  function ruffleOverlap(tex) {
    // This central white fold drapes over the arm. Its curled underside is
    // visible between the two adjacent sleeve flaps even in the original.
    const side=[[425,342],[437,325],[453,305],[463,292],[477,281],[483,278],[496,276],[508,278],[519,292]];
    const hem=[[281,512],[287,514.7],[296,516.7],[304,517.7],[312,517.5],[318,515.8],[322.5,511.8],[328,503.5],[342,501.5]];
    for(let y=425;y<=519;y++) for(let x=275;x<=345;x++) {
      const p=y*W+x,left=curve(side,y),bottom=curve(hem,x);
      if(x<left-1 || y>bottom+.2 || labels[p]===ids.bag||labels[p]===ids.bagRearStrap) continue;
      // Keep the complete antialiased pencil line but never sample peach skin
      // from below the true painted sleeve hem.
      if(y>502 && rgb[p*3]-rgb[p*3+1]>13 && rgb[p*3]-rgb[p*3+2]>13) continue;
      const a=clamp(x-left+.6,0,1)*clamp(bottom-y+.65,0,1)*alpha[p]/255;
      paint(tex,x,y,[rgb[p*3],rgb[p*3+1],rgb[p*3+2]],a);
    }
  }
  function removeIslands(tex,minSize) {
    const {rgba,w,h}=tex,seen=new Uint8Array(w*h);
    for(let p=0;p<seen.length;p++) {
      if(seen[p]||rgba[p*4+3]<3) continue;
      const queue=[p];seen[p]=1;
      for(let j=0;j<queue.length;j++) {
        const q=queue[j],x=q%w,y=Math.floor(q/w);
        for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
          if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h) continue;
          const z=q+dy*w+dx;
          if(!seen[z]&&rgba[z*4+3]>=3) {seen[z]=1;queue.push(z);}
        }
      }
      if(queue.length<minSize) for(const q of queue) rgba[q*4+3]=0;
    }
  }
  function skirtEdges(tex) {
    for(let y=565;y<=804;y++) {
      const l=curve(skirtL,y),r=curve(skirtR,y);
      for(let x=126;x<646;x++) {
        const p=y*W+x, k=((y-tex.y)*tex.w+x-tex.x)*4;
        if(k<0||k>=tex.rgba.length) continue;
        if(x>r+1.8 && x>=curve(nearInner,y)-4 && labels[p]!==ids.fingerNearA &&
           labels[p]!==ids.handNear && y>600) {paint(tex,x,y,[0,0,0],0);continue;}
        if(x>296||y>752) continue;
        if(x<l-1.5) {paint(tex,x,y,[0,0,0],0);continue;}
        if(labels[p]!==ids.bag || x>l+51) continue;
        const sy=y+184;
        let sx=50;
        while(sx<280 && (alpha[sy*W+sx]<100 || alpha[sy*W+sx+2]<100)) sx++;
        const c=sample(sx+x-l,sy);
        paint(tex,x,y,c,clamp(x-l+.75,0,1));
      }
    }
  }
  return (id,tex)=>{
    if(id==='armFar'||id==='armNear') arm(id,tex);
    else if(id==='fingerFarB'||id==='handFar') palm(id,tex);
    else if(id==='head') head(tex);
    else if(id==='bodice') {trunk(tex);armpitPanel(tex);bodiceHem(tex);}
    else if(id==='skirt') skirtEdges(tex);
    shoulderSeam(id,tex);
    if(id==='braid')braidEdge(tex);
    if(id==='bodice') ruffleOverlap(tex);
    straps(id,tex);
    if(['head','bobFar','bobNear','armFar','armNear','bodice','skirt','bag'].includes(id)) removeIslands(tex,18);
  };
}
module.exports={classifyAnatomy,createAnatomyPass};
