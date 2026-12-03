// Screen X points right, screen Y down, and positive Z faces the viewer.
// Rotation controls are normalized. Positive yaw looks right, positive pitch
// looks down / bows forward, and positive roll tilts clockwise on screen.
(() => {
  'use strict';
  const deg=Math.PI/180;
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const mix=(a,b,t)=>a+(b-a)*t;
  function smooth(a,b,x) {
    const t=clamp((x-a)/(b-a));
    return t*t*(3-2*t);
  }
  const number=(v)=>Number.isFinite(v)?v:0;
  const manualDegrees=Object.freeze({headYaw:18,headPitch:10,headRoll:13,chestYaw:10,waistYaw:18,waistPitch:22,waistRoll:12,hipYawFar:14,hipYawNear:14});
  const group={
    farTurn:'farArm',nearTurn:'nearArm',farRelax:'farArm',farWave:'farArm',farCuff:'farArm',farWaveCuff:'farArm',nearRelax:'nearArm',nearOffer:'nearArm',nearWave:'nearArm',nearCuff:'nearArm',
    head:'head',bobFar:'head',bobNear:'head',braid:'plait',braidTip:'plait',
    choker:'band',ribbonFar:'cord',ribbonNear:'cord',bodice:'torso',neckline:'torso',axillaFar:'torso',axillaNear:'torso',
    armFar:'farArm',handFar:'farArm',fingerFarA:'farArm',fingerFarB:'farArm',wristCharm:'farArm',
    armNear:'nearArm',handNear:'nearArm',fingerNearA:'nearArm',fingerNearB:'nearArm',
    skirt:'skirt',legFar:'farLeg',legNear:'nearLeg'
  };

  // Precompute a 3x3 intrinsic yaw, pitch, and roll matrix once per pose.
  function joint(pivot,yaw,pitch,roll,focal) {
    const cy=Math.cos(yaw*deg),sy=Math.sin(yaw*deg);
    const cp=Math.cos(pitch*deg),sp=Math.sin(pitch*deg);
    const cr=Math.cos(roll*deg),sr=Math.sin(roll*deg);
    return {pivot,focal,active:Math.abs(yaw)+Math.abs(pitch)+Math.abs(roll)>.00001,m:[
      cr*cy+sr*sp*sy,-sr*cp,cr*sy-sr*sp*cy,
      sr*cy-cr*sp*sy,cr*cp,sr*sy+cr*sp*cy,
      -cp*sy,-sp,cp*cy
    ]};
  }
  function rotate(v,j,w) {
    if(!j.active||w<=0) return;
    const [px,py,pz]=j.pivot, x=v[0]-px,y=v[1]-py,z=v[2]-pz,m=j.m;
    const xx=m[0]*x+m[1]*y+m[2]*z;
    const yy=m[3]*x+m[4]*y+m[5]*z;
    const zz=m[6]*x+m[7]*y+m[8]*z;
    // Relative perspective is exactly unity in the original pose. Its small
    // range suits the narrow field of view used for a full-body illustration.
    const scale=clamp(1+(zz-z)/j.focal,.935,1.065);
    v[0]+=(xx*scale-x)*w;v[1]+=(yy*scale-y)*w;v[2]+=(zz-z)*w;
  }
  function shell(x,y,cx,cy,rx,ry) {
    const u=(x-cx)/rx,v=(y-cy)/ry,q=u*u+v*v;
    return q>=1 ? 0 : (1-q)*(1+.48*q);
  }
  function headDepth(x,y) {
    // A smooth convex relief avoids folding the 2D mesh when pitch and yaw
    // are combined. The nose projects ahead of the cheeks and crown.
    const ax=(x-423)/145,ay=(y-151)/154;
    const nx=(x-422)/29,ny=(y-208)/32;
    const jx=(x-422)/69,jy=(y-246)/53;
    return -24+82*Math.exp(-.92*(ax*ax+ay*ay))+13.5*Math.exp(-nx*nx-ny*ny)
      +7*Math.exp(-jx*jx-jy*jy);
  }
  function neckDepth(x) {
    const u=(x-422)/43;
    return 2+21*Math.exp(-.82*u*u);
  }
  function armDepth(x,y,near) {
    const shoulder=4+33*shell(x,y,406,434,194,248);
    return mix(shoulder,near?37:27,smooth(426,755,y));
  }
  function torsoDepth(x,y) {
    return 4+37*shell(x,y,407,457,189,259);
  }
  const cranial=[0,0,0], attachment=[0,0,0];
  function headFrame(v,s,headWeight,neckWeight) {
    rotate(v,s.skull,headWeight);
    rotate(v,s.cervical,neckWeight);
  }
  function collarFrame(v,x,y,s) {
    const central=1-smooth(44,89,Math.abs(x-422));
    headFrame(v,s,(1-smooth(271,309,y))*.90*central,(1-smooth(312,356,y))*central);
  }

  // Homologous strands, irises, nose, lips, chin and the exterior contour
  // were tracked through the seven drawings in artwork/turn-small-study.png.
  // Rows and columns are in the original portrait. Each pair gives the
  // horizontal displacement at the left and right end of the study in pixels.
  // Eye height and chin height in the art are constant to about one pixel.
  const keyRows=[0,55,112,166,209,251,285,320];
  const turnStudy=[
    [13,-44, 9,-26, 5,-10, 2,2, 10,0, 20,-5, 29,-11],
    [10,-37, 1,-13, -8,10, -13,22, -7,17, 9,4, 26,-11],
    [7,-28, -6,3, -18,30, -25,38, -20,31, -2,12, 22,-9],
    [4,-14, -11,20, -22,42, -28,45, -25,35, -9,16, 17,-7],
    [3,-2, -11,24, -22,41, -28,46, -24,34, -10,15, 11,-6],
    [3,0, -8,16, -17,30, -22,37, -17,28, -8,12, 5,-5],
    [2,-1, -5,6, -9,15, -12,22, -8,17, -4,7, 1,-3],
    [0,0, 0,0, 0,0, 0,0, 0,0, 0,0, 0,0],
  ];
  function cubic(a,b,c,d,t) {
    // Shape-preserving Hermite interpolation keeps every strand continuous
    // across the grid without overshooting the measured silhouette.
    const before=b-a,between=c-b,after=d-c;
    const m=before*between>0?2*before*between/(before+between):0;
    const n=between*after>0?2*between*after/(between+after):0;
    return b+t*(m+t*(3*between-2*m-n+t*(m+n-2*between)));
  }
  function studyRow(row,col,axis,t) {
    const a=turnStudy[row],i=2*col+axis;
    return cubic(a[Math.max(axis,i-2)],a[i],a[i+2],a[Math.min(12+axis,i+4)],t);
  }
  function paintedTurn(x,y,s) {
    if(!s.keyWeight||y>=320)return 0;
    const column=clamp((x-270)/50,0,6),col=Math.min(5,Math.floor(column));
    let j=0;
    while(j<6&&y>keyRows[j+1])j++;
    const t=column-col,k=s.turnSide>0?1:0;
    const surface=cubic(studyRow(Math.max(0,j-1),col,k,t),studyRow(j,col,k,t),
      studyRow(j+1,col,k,t),studyRow(Math.min(7,j+2),col,k,t),clamp((y-keyRows[j])/(keyRows[j+1]-keyRows[j])));
    // The two eye corners move together before the far lash foreshortens.
    // Their four measured endpoint slopes differ because the two drawings
    // have deliberately different turn amplitudes.
    const left=x<424,centre=left?377:473,du=x-centre;
    const orbit=(1-smooth(27,48,Math.abs(du)))*(1-smooth(13,38,Math.abs(y-185)));
    const eye=k===0?(left?-22-.07*du:-23+.03*du):(left?42+.055*du:32-.28*du);
    return s.keyWeight*mix(surface,eye,orbit);
  }
  function studyOffset(x,y,side) {
    return paintedTurn(x,y,{turnSide:side,keyWeight:1});
  }

  // The front of the rib cage makes a longer arc around the spinal axis
  // than either acromion. The fabric and the bag strap cross that same arc.
  // Using one continuous surface keeps both sleeve layers and the arms under
  // them registered, even where the shoulder ring cuts across the bodice.
  function chestFrame(v,x,y,s) {
    if((!s.chestSin&&!s.arch&&!s.fold) || y<=297 || y>=781) return;
    const upper=smooth(297,347,y), lower=1-smooth(534,781,y);
    const weight=upper*lower;
    const axis=423-22*smooth(335,514,y)-33*smooth(491,711,y);
    const radius=100+24*smooth(325,431,y)-25*smooth(492,677,y);
    const u=(x-axis)/radius, u2=u*u;
    const front=1/(1+.23*u2+1.03*u2*u2);
    const depth=57+63*smooth(322,418,y)-27*smooth(498,651,y);
    // The strap starts at the top of the sloping shoulder and arrives on
    // the anterior chest. Keep that changing tangent visible when turning.
    const clavicle=17*shell(Math.abs(u),y,.68,401,.57,56)-
      11*smooth(.18,.78,Math.abs(u))*(1-smooth(328,377,y));
    // The rear half of the sleeve curves away from the breastbone as its
    // shoulder recedes. Viewing slightly from above lowers the near clavicle.
    const side=u/Math.sqrt(1+.40*u2);
    const leftFar=s.chestSin<0 ? .79+.21*smooth(-.34,.17,u) : 1;
    v[0]+=weight*(s.chestSin*(depth*(front-.31)+clavicle)*leftFar+s.chestCosDelta*(x-axis));
    v[1]+=weight*(-s.chestSin*23*side+s.chestSin*s.chestSin*4*front);
    // The exposed deltoid is a rounded cap in front of the back plane.
    // Carry the near cap out and let the far one retreat into the rib cage.
    const shoulderBand=smooth(309,352,y)*(1-smooth(456,536,y));
    const cap=shoulderBand*shell(Math.abs(u),y,1.03,385,.56,109);
    v[0]-=19*s.chestSin*cap;
    v[1]+=3.5*Math.abs(s.chestSin)*cap;
    // A bow exposes the shoulder shelf and brings the breastbone down in
    // front of the side ribs. Extension lifts the sternum and opens the
    // clavicles. Both signed shapes meet the neck and waist at the same rest seam.
    const collar=1-smooth(456,605,y),rib=1-smooth(504,675,y);
    const bendWeight=weight*smooth(335,394,y);
    v[1]+=bendWeight*(s.fold*(15.6*front*collar-4.4*(1-front)*rib)-
      s.arch*(12.4*front*collar+1.7*(1-front)*rib));
    const shoulderShelf=smooth(311,359,y)*(1-smooth(458,655,y));
    v[0]+=shoulderShelf*(x-axis)*(s.fold*(.024+.048*(1-front))-s.arch*(.012+.029*(1-front)));
    // The picture-left shoulder carries the bag and the right side carries
    // the braid. Receding left, the cap and its elastic retain a rounded flank.
    if(s.chestSin<0) v[0]+=weight*s.chestSin*7.2*shell(u,y,-1.16,415,.58,89);
  }

  function shoulderJoint(side,input,load,lift) {
    // The clavicle elevates around the sternum. The near/load shoulder settles
    // as the opposite hip releases, while lifting an arm recruits the scapula.
    const a=-side*((input>=0?11:6)*input-2.2*load*side+2.5*lift)*deg;
    const x=side*94,y=15,co=Math.cos(a)-1,sn=Math.sin(a);
    return {x:co*x-sn*y,y:sn*x+co*y,bindY:side<0?349:351};
  }
  function shoulderFrame(s) {
    const project=(x,y)=>{
      const v=[x,y,torsoDepth(x,y)];
      chestFrame(v,x,y,s);rotate(v,s.thoracic,1);rotate(v,s.waist,1);rotate(v,s.pelvis,1);
      return v;
    };
    const origin=project(422,337);
    for(const [joint,x] of [[s.farClavicle,322],[s.nearClavicle,523]]) {
      const tip=project(x,joint.bindY),dx=tip[0]-origin[0],dy=tip[1]-origin[1],len=Math.hypot(dx,dy);
      joint.shelfX=dx/len;joint.shelfY=dy/len;joint.span=len;
    }
    return origin;
  }
  function shoulderWeight(j,dx,dy) {
    const lateral=(dx*j.shelfX+dy*j.shelfY)/j.span;
    const below=(dx*j.shelfY-dy*j.shelfX)*(j.shelfX<0?1:-1);
    return smooth(0,1,lateral)*smooth(-87,-31,below)*(1-smooth(72,209,below));
  }
  function trunkTravel(y,s) {
    const lumbar=smooth(392,618,y)*(1-smooth(618,853,y));
    return (s.stanceCurve||0)*(1-smooth(344,866,y))+(s.counterCurve||0)*(1-smooth(237,522,y))+
      (s.lumbarBend||0)*lumbar+(s.chestOffset?.x||0)*(1-smooth(485,858,y));
  }
  function upper(id,x,y,posedX,posedY,s,out,i) {
    const g=group[id];
    let z=torsoDepth(x,y),weight=1,pin=0;
    if(g==='head'||g==='plait') z=headDepth(x,Math.min(y,286));
    else if(g==='band'||g==='cord'||id==='nape') z=neckDepth(x);
    else if(g==='torso'&&y<352) z=mix(neckDepth(x),z,smooth(297,352,y));
    else if(g==='farArm'||g==='nearArm') z=armDepth(x,y,g==='nearArm');
    else if(g==='skirt') {
      pin=(1-s.release)*(1-smooth(35,176,Math.hypot((x-644)*.94,(y-823)*1.08)));
      const shellDepth=9+42*shell(x,y,369,925,379,540);
      z=mix(mix(torsoDepth(x,y),shellDepth,smooth(570,770,y)),armDepth(x,y,true),pin);
      weight=mix(1-.84*smooth(601,1146,y),1,pin);
    }
    const v=cranial;v[0]=posedX;v[1]=posedY;v[2]=z;
    if(g==='head'||g==='plait') {
      // The turn study already gives the complete projected silhouette.
      // Use pitch/roll alone on its painted plane. A second yaw projection of
      // the same head would squeeze the far cheek and bow the outer hair.
      v[0]+=paintedTurn(x,y,s);
      if(id==='bobFar'||id==='bobNear') {
        // Near the temple the front lock moves over a deeper surface.
        // The lifted near curtain parts to reveal the ear and inner violet
        // strands. The far curtain turns in towards the cheek.
        const near=(id==='bobFar')===(s.turnSide>0);
        const plaitRoot=id==='bobNear'?1-smooth(218,267,y):1;
        const free=smooth(84,179,y)*(1-smooth(249,303,y))*plaitRoot;
        const looseTip=smooth(137,246,y)*(1-smooth(279,316,y))*plaitRoot;
        const spread=near?8.3:4.6;
        v[0]-=s.turnSide*s.keyWeight*free*spread;
        v[1]-=s.keyWeight*looseTip*(near?1.2:4.5);
      }
      if(g==='head'&&y<152 && s.crownPitch) {
        // The whorl sits on the dome, not on its silhouette. Pitch carries
        // the one original inked root across the crown, tapering continuously
        // into the fringe; the outermost tangent keeps its contour.
        const u=clamp((x-420)/144,-1,1);
        const roof=1+147*(1-Math.sqrt(1-u*u)),inset=y-roof;
        const crown=(1-u*u)*smooth(0,24,inset)*(1-smooth(46,137,inset));
        v[1]+=s.crownPitch*crown;
      }
      rotate(v,s.shapeSkull,1);
      rotate(v,s.shapeCervical,1);
      if(g==='plait') {
        // The root follows the skull. A hanging braid keeps more of its
        // original vertical direction than a rigid extension of the head.
        const hang=.72*smooth(303,581,y);
        v[0]=mix(v[0],posedX+s.braidDelta[0],hang);
        v[1]=mix(v[1],posedY+s.braidDelta[1],hang);
        v[2]=mix(v[2],z+s.braidDelta[2],hang);
      }
    } else if(id==='nape') {
      collarFrame(v,x,y,s);
      v[0]+=.52*paintedTurn(x,y,s);
    } else if(g==='band'||g==='torso') {
      if(y<358) collarFrame(v,x,y,s);
      if(g==='torso'&&y>=232&&y<306) {
        // The side of the neck rolls under the jaw and the rear of the collar.
        // Overlap the two cut surfaces as their different depths become visible.
        const side=(x-424)/31, edge=clamp(Math.abs(side));
        const band=smooth(232,255,y)*(1-smooth(293,306,y));
        const revealed=clamp(Math.sign(side)*s.angles.headYaw/24);
        v[0]+=Math.sign(side)*edge*band*(2.3+5.6*revealed);
      }
    } else if(g==='cord') {
      // Carry both cord tips with the collar; secondary swing is already in posedX/Y.
      const ay=Math.min(y,320);
      attachment[0]=x;attachment[1]=ay;attachment[2]=z;
      collarFrame(attachment,x,ay,s);
      v[0]+=attachment[0]-x;v[1]+=attachment[1]-ay;v[2]+=attachment[2]-z;
    }
    // Cervical extension carries the occiput upwards. Stretch the contiguous
    // throat underlay to meet the lifted jaw, tapering to the fixed neck band.
    if(s.neckRise) {
      if(g==='head'||g==='plait') v[1]-=s.neckRise;
      else if(g==='torso'||g==='band') v[1]-=s.neckRise*(1-smooth(252,314,y))*
        (1-smooth(52,86,Math.abs(x-423)));
    }
    if(g!=='head'&&g!=='plait') {
      // Once an upper arm rotates, its cap meets a different point on the
      // curved shoulder. Sample that partly articulated position instead of
      // shearing the humerus against a fixed tangent during a bow.
      const humerus=g==='nearArm'||g==='farArm'||id.startsWith('sleeve');
      const capTravel=humerus?.90*(1-smooth(361,440,y)):0;
      const beforeX=v[0],beforeY=v[1];
      chestFrame(v,mix(x,posedX,capTravel),mix(y,posedY,capTravel),s);
      if(humerus) {
        // A twisting humerus revolves inside the socket. Carry its shaft
        // with the cap instead of crushing it against the turning front rib.
        const arm=g==='nearArm'||id.startsWith('sleeveNear')?s.nearClavicle:s.farClavicle;
        // A tracked elbow already has a camera-plane position. Transfer the
        // movement of its socket along the shaft instead of sampling the rib
        // cage a second time at each bent vertex.
        const tracked=arm.captureWeight*smooth(388,485,y);
        const shell=mix(arm.jointTurn*smooth(310,389,y)*(1-smooth(486,568,y)),1,tracked);
        v[0]=mix(v[0],beforeX+arm.ribX,shell);v[1]=mix(v[1],beforeY+arm.ribY,shell);
        v[2]=mix(v[2],arm.socketDepth,tracked);
      }
    }
    const onHead=g==='head'||g==='plait';
    // Chest rotation has its own thoracic pivot. The arms travel with the
    // shoulder, and the held skirt corner travels with the hand.
    let chestWeight=1-smooth(511,744,y);
    if(g==='farArm'||g==='nearArm'||id.startsWith('sleeve'))chestWeight=1;
    if(g==='skirt')chestWeight=mix(chestWeight,1,pin);
    if(!onHead)rotate(v,s.thoracic,chestWeight);
    rotate(v,onHead?s.shapeWaist:s.waist,weight);
    // Hip orientation belongs to the supporting side, independently of a
    // turn of the chest and a larger look back over the shoulder.
    rotate(v,onHead?s.shapePelvis:s.pelvis,1);
    if(onHead) {
      v[0]+=s.headCarry[0];v[1]+=s.headCarry[1];

    }
    const armFar=g==='farArm'||id.startsWith('sleeveFar');
    const armNear=g==='nearArm'||id.startsWith('sleeveNear');
    const joint=armFar?s.farClavicle:armNear||pin?s.nearClavicle:x<422?s.farClavicle:s.nearClavicle;
    const cuff=armFar||armNear;
    let shiftX=0,shiftY=0;
    if(cuff||pin) {
      const w=cuff?1:pin;shiftX=joint.x*w;shiftY=joint.y*w;
    } else if(g==='torso'||id==='bag'||id==='bagRearStrap') {
      // Work on the already projected collar. Its far half narrows on a
      // turn, so a fixed bind-image gradient would pinch its triangles shut.
      const dx=v[0]-s.sternum[0],dy=v[1]-s.sternum[1];
      const far=shoulderWeight(s.farClavicle,dx,dy),near=shoulderWeight(s.nearClavicle,dx,dy);
      shiftX=s.farClavicle.x*far+s.nearClavicle.x*near;
      shiftY=s.farClavicle.y*far+s.nearClavicle.y*near;
    }
    // The free arm attaches at the shoulder throughout its length. Sampling
    // the lumbar shift independently at each painted wrist or elbow corner
    // would shear both arms when the pelvis travels under the rib cage.
    // Lateral counterbalance can move a gripped hem by more than a hundred
    // pixels. Let that tension travel into several pleats; constraining it to
    // the small fingertip depth patch would turn the fabric inside out.
    const hemCarry=g==='skirt'?(1-s.release)*smooth(553,797,y)*(1-smooth(35,520,Math.hypot((x-644)*.94,(y-823)*1.08))):0;
    // The exposed deltoid and the cloth around it hang from one acromion.
    // Shearing a large hip correction through the cap squares off its top.
    const outerCap=g==='torso'&&x<361?s.capCounter*(1-smooth(317,361,x))*smooth(296,331,y)*(1-smooth(436,509,y)):0;
    const carry=Math.max(outerCap,cuff?1:hemCarry*smooth(354,466,y));
    const shoulder=cuff||outerCap?joint:s.nearClavicle;
    const travel=carry?mix(trunkTravel(y,s),trunkTravel(shoulder.bindY,s),carry):trunkTravel(y,s);
    out[i]=v[0]+s.hipX+travel+shiftX;
    const chestY=s.chestOffset?.y||0;
    const chestCarry=chestY?mix(1-smooth(485,858,y),1,carry):0;
    out[i+1]=v[1]+s.hipY+shiftY+chestY*chestCarry;
  }

  const bind={
    far:{hip:[306,851,-15],knee:[290,1281,44],ankle:[349,1642,49],
      sole:[390,1862],soleEdge:[[-9,-2],[-6,-1],[-2,0],[1,0],[5,-1],[10,-2],[12,-3]],heel:[356,1788],soleRange:[339,426],outside:-1,
      insideEdge:[[391,1706],[395,1719],[404,1732],[405,1745],[408,1758],[412,1771],[417,1784],[421,1797],[425,1810],[422,1836],[416,1849],[391,1862]]},
    near:{hip:[428,839,5],knee:[421,1234,64],ankle:[461,1569,-46],
      sole:[446,1788],soleEdge:[[-5,-2],[-3,-1],[0,0],[9,0],[13,-1],[15,-2]],heel:[468,1727],soleRange:[418,496],outside:1,
      insideEdge:[[434,1635],[432,1648],[429,1661],[423,1674],[424,1687],[422,1700],[423,1713],[418,1726],[420,1739],[424,1752],[430,1765],[433,1778],[446,1788]]}
  };
  const norm=(v)=>Math.hypot(v[0],v[1],v[2]);
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const subtract=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const unit=v=>{const length=Math.max(.000001,norm(v));return v.map(n=>n/length);};
  for(const leg of Object.values(bind)) {
    const u=unit(subtract(leg.ankle,leg.hip)), first=subtract(leg.knee,leg.hip);
    const along=dot(first,u);
    leg.pole=unit(first.map((n,k)=>n-along*u[k]));
    leg.l1=norm(first);leg.l2=norm(subtract(leg.ankle,leg.knee));
  }

  function segment(a,b,c,d) {
    const ax=b[0]-a[0],ay=b[1]-a[1],cx=d[0]-c[0],cy=d[1]-c[1];
    const len=Math.hypot(ax,ay), destLen=Math.max(.01,Math.hypot(cx,cy));
    return {from:a,to:c,ex:ax/len,ey:ay/len,fx:cx/destLen,fy:cy/destLen,lengthRatio:destLen/len};
  }
  function skinSegment(x,y,seg,out) {
    const dx=x-seg.from[0],dy=y-seg.from[1];
    const along=(dx*seg.ex+dy*seg.ey)*seg.lengthRatio, across=-dx*seg.ey+dy*seg.ex;
    out[0]=seg.to[0]+seg.fx*along-seg.fy*across;
    out[1]=seg.to[1]+seg.fy*along+seg.fx*across;
  }
  function footOffset(x,y,leg,result) {
    const dy=y-leg.bind.ankle[1];
    const heelHeight=leg.bind.heel[1]-leg.bind.ankle[1];
    const heelProfile=smooth(18,heelHeight-13,dy)*(1-smooth(heelHeight-9,heelHeight+45,dy));
    const dx=x-leg.bind.ankle[0]+leg.bind.outside*50*leg.pitchGain*heelProfile;
    // The hindfoot pitches around the ball; the last section under the toes
    // flexes and remains nearly flat on the floor during a toe touch.
    const ballDistance=leg.bind.sole[1]-leg.bind.ankle[1]-30;
    // The rear contact of this heeled sandal sits behind the ankle. Once the
    // heel reaches its stop, dorsiflexion lifts the forefoot around that
    // contact. The ankle, straps, platform and toe share one sagittal rotation.
    const soleHeight=leg.bind.sole[1]-leg.bind.ankle[1];
    const soleDepth=dy<=heelHeight ? -36*dy/heelHeight :
      -36+leg.shoeLength*(dy-heelHeight)/(soleHeight-heelHeight);
    const flexed=dy+leg.pitchGain*(Math.min(dy,ballDistance)+.13*Math.max(0,dy-ballDistance))-leg.backSin*soleDepth;
    result[0]=leg.shoeScale*(leg.cos*dx-leg.sin*flexed);
    result[1]=leg.shoeScale*(leg.sin*dx+leg.cos*flexed);
  }
  function footPoint(x,y,leg,result) {
    footOffset(x,y,leg,result);
    result[0]+=leg.ankle[0];result[1]+=leg.ankle[1];
  }
  function shoeGap(far,near) {
    // A sandal's widest point and the opposite sandal's toe lie at
    // different floor depths. Measure the painted edges on matching rows.
    const edge=leg=>leg.bind.insideEdge.map(([x,y])=>{
      const p=[];footPoint(x,y,leg,p);return p;
    });
    const a=edge(far),b=edge(near);
    let gap=Infinity;
    for(let i=1,j=1;i<a.length&&j<b.length;) {
      const a0=a[i-1],a1=a[i],b0=b[j-1],b1=b[j];
      const lo=Math.max(a0[1],b0[1]),hi=Math.min(a1[1],b1[1]);
      if(lo<=hi) {
        const xAt=(l,r,y)=>mix(l[0],r[0],(y-l[1])/(r[1]-l[1]));
        gap=Math.min(gap,xAt(b0,b1,lo)-xAt(a0,a1,lo),xAt(b0,b1,hi)-xAt(a0,a1,hi));
      }
      if(a1[1]<=b1[1]) i++;
      if(b1[1]<=a1[1]) j++;
    }
    if(Number.isFinite(gap)) return gap;
    const vertical=Math.max(a[0][1]-b[b.length-1][1],b[0][1]-a[a.length-1][1]);
    const lateral=Math.max(0,Math.min(...b.map(p=>p[0]))-Math.max(...a.map(p=>p[0])));
    return Math.hypot(vertical,lateral);
  }
  function solveLeg(b,hipX,hipY,support,kneeInput,toeInput,pelvis,explicitLoad=0,tap={}) {
    const outward=b.outside;
    const touch=smooth(.78,.998,tap.touch||0)*(1-smooth(.015,.14,tap.lift||0));
    const reachForward=mix(tap.reach||0,1,touch);
    const manualLift=clamp(toeInput),lift=Math.max(manualLift,(tap.lift||0)*(1-touch));
    const flex=Math.max(clamp(kneeInput),lift,.48*(tap.heel||0));
    const stance=smooth(.47,.985,-outward*explicitLoad);
    const stanceTravel=clamp((stance-.006)/.988);
    const unweighted=Math.max(stance,lift,reachForward,tap.heel||0,Math.max(0,tap.bend||0,tap.pitch||0));
    const hip=b.hip.slice();
    if(pelvis) rotate(hip,pelvis,1);
    hip[0]+=hipX;hip[1]+=hipY;
    // Both planted contact points are defined in the same perspective floor
    // plane. IK works backward from the toe, through the pitched shoe, to the
    // ankle. Changing heel angle cannot drag a toe that is already touching.
    // Both feet touch in the standing keys. On the second exposure the
    // unloaded shoe reaches farther outside its hip and pivots on the toe.
    const freeFar=outward<0,restWidth=freeFar?205:207;
    const stride=mix(40,freeFar?34:66,stance);
    const freeKneeControl=smooth(.58,.91,-outward*support);
    const manualSwing=freeKneeControl*Math.max(0,tap.bend||0);
    const draggedY=tap.dragY||0;
    const dragLift=freeKneeControl*Math.max(0,-draggedY);
    // An unloaded ankle can leave the ground. For the supporting ankle the
    // same vertical edit locates a new footprint on the perspective floor.
    const depthTravel=(freeFar?-118:75)*stanceTravel+(freeFar?-16:15)*manualLift+
      mix(53,freeFar?-17:12,stance)*reachForward+(freeFar?135:48)*manualSwing+(draggedY+dragLift)/.71;
    const toeX=b.sole[0]+outward*(restWidth*stanceTravel+16*manualLift+stride*reachForward+
      60*manualSwing*(1-stanceTravel))+(tap.dragX||0);
    const groundY=b.sole[1]+.71*depthTravel;
    let clearance=Math.max(0,34*Math.sin(Math.PI*stance)+(freeFar?71:63)*lift-.12)+dragLift;
    const loaded=smooth(.05,.95,outward*support);
    const kneeDial=tap.bend||0,ankleDial=tap.pitch||0;
    const gestureHeel=(tap.heel||0)*mix(1.045,freeFar?.92:1.06,stance);
    const naturalHeel=Math.max(stance*(freeFar?.52:.32),.59*manualLift,.28*touch,gestureHeel);
    const heelRise=naturalHeel*(1+.94*Math.min(0,kneeDial)*(1-loaded));
    const lowered=Math.max(0,-ankleDial);
    const neutralPitch=heelRise*.52;
    const pitch=clamp(neutralPitch+Math.max(0,ankleDial)*mix(24,8,loaded)*deg-lowered*30*deg,0,30*deg);
    const toFloor=clamp(neutralPitch/(30*deg));
    const back=clamp((lowered-toFloor)/Math.max(.02,1-toFloor))*mix(13,7,loaded)*deg;
    // The weight-bearing shoe stays planted. The free shoe turns outward
    // on its way to contact; the heel and toe are distinct floor landmarks.
    const swingAngle=.12*heelRise+.085*reachForward+.036*lift;
    const turnout=(freeFar?.21:.16)+(freeFar?.10:.17)*reachForward+.04*lift;
    const hipTurn=outward*(tap.twist||0)*14*deg;
    const footFreedom=smooth(.12,.96,Math.max(stance,manualSwing,lift,reachForward));
    const angle=outward*mix(swingAngle,-turnout,stance)-hipTurn*(.19+.66*footFreedom*(1-loaded));
    const leg={bind:b,cos:Math.cos(angle),sin:Math.sin(angle),shoeScale:clamp(1+depthTravel/1450,.88,1.08),
      backSin:Math.sin(back),shoeLength:freeFar?151:142,
      pitchGain:Math.cos(pitch)+1.04*Math.sin(pitch)-1};
    const toeOffset=[0,0];footOffset(...b.sole,leg,toeOffset);
    // When a turned shoe touches down, a different point of the actual
    // outsole leads. Use its painted convex edge, including the thin outside
    // corner, to settle the ankle against the plane without sliding the toes.
    const soleDrop=smooth(.013,.036,Math.max(pitch,Math.abs(angle),Math.abs(hipTurn)))*leg.shoeScale*Math.max(...b.soleEdge.map(([dx,dy])=>
      leg.sin*dx+leg.cos*(1+.13*leg.pitchGain)*dy));
    toeOffset[1]+=soleDrop;
    const perspective=clamp(1+depthTravel/1900,.89,1.08);
    const forefootRise=leg.shoeScale*leg.shoeLength*leg.backSin;
    const ankle=[400+(toeX+leg.sin*forefootRise-toeOffset[0]-400)/perspective,
      groundY-clearance-leg.cos*forefootRise-toeOffset[1]-.39*depthTravel,b.ankle[2]+depthTravel];
    if(kneeDial && freeKneeControl) {
      // Flexing an unloaded knee shortens the hip-to-ankle span and lifts
      // the foot. Extending it brings the shoe down only as far as the floor.
      const span=subtract(ankle,hip),restAngle=Math.acos(clamp((dot(span,span)-b.l1*b.l1-b.l2*b.l2)/(2*b.l1*b.l2),-1,1));
      // Advancing the ankle in depth can momentarily lengthen the projected
      // span; keep the relaxed standing knee as the origin of a manual bend.
      const relaxed=Math.max(restAngle,(freeFar?13:15)*deg*stance);
      const desired=Math.max(3.9*deg,mix(restAngle,kneeDial>0?Math.min(100*deg,relaxed+(freeFar?45:47)*deg):6*deg,
        Math.abs(kneeDial)*freeKneeControl));
      const lengthSquared=b.l1*b.l1+b.l2*b.l2+2*b.l1*b.l2*Math.cos(desired);
      const dy=clamp(span[1]-Math.sqrt(Math.max(1,lengthSquared-span[0]*span[0]-span[2]*span[2])),
        -clearance,185);
      ankle[1]-=dy;clearance+=dy;
    }
    const axisVector=subtract(ankle,hip),axis=unit(axisVector);
    // When several manual controls coincide, the planted ankle must remain
    // reachable. Report the required pelvic settling before solving both legs.
    leg.pelvicDrop=Math.max(0,axisVector[1]-Math.sqrt(Math.max(1,(b.l1+b.l2-.30)**2-axisVector[0]**2-axisVector[2]**2)));
    const reach=clamp(norm(axisVector),Math.abs(b.l1-b.l2)+.05,b.l1+b.l2-.05);
    const length=(b.l1*b.l1-b.l2*b.l2+reach*reach)/(2*reach);
    const bend=Math.sqrt(Math.max(0,b.l1*b.l1-length*length));
    const pole=b.pole.slice();
    // Most new flexion points towards the viewer (Z), not sideways across the other knee.
    pole[0]=mix(pole[0],outward*.18,clamp(.44*unweighted+.49*flex));
    pole[2]+=.22*flex;
    const component=dot(pole,axis);
    let normal=unit(pole.map((v,i)=>v-component*axis[i]));
    const freePose=smooth(.10,.96,unweighted);
    if((loaded>.001||freePose>.001) && bend>1) {
      // Aim the bearing knee at the ankle / forefoot line. Solve for the
      // bending plane in 3D; translating a painted knee sideways on its own
      // would stretch both thigh and shin and shorten the planted leg.
      const side=unit([1-axis[0]*axis[0],-axis[0]*axis[1],-axis[0]*axis[2]]);
      const forward=unit([0,-axis[2],axis[1]]);
      const upright=ankle[0]+outward;
      const freeKnee=freeFar?40+4*lift-9*reachForward:36+9*lift+12*reachForward;
      const relaxed=mix(hip[0],ankle[0],.50)+outward*freeKnee;
      const desired=mix(relaxed,upright,loaded);
      const lateral=clamp((desired-hip[0]-axis[0]*length)/(bend*side[0]),-.88,.88);
      const towards=Math.sqrt(1-lateral*lateral);
      normal=unit(normal.map((v,k)=>mix(v,side[k]*lateral+forward[k]*towards,Math.max(loaded,freePose))));
    }
    if(hipTurn) {
      // Rotate the bend plane around the hip-ankle line. In flat support the
      // ankle absorbs most of this twist; the patella still turns with the hip.
      const c=Math.cos(hipTurn),s=Math.sin(hipTurn),[nx,ny,nz]=normal,[ax,ay,az]=axis;
      normal=[nx*c+(ay*nz-az*ny)*s,ny*c+(az*nx-ax*nz)*s,nz*c+(ax*ny-ay*nx)*s];
    }
    const knee=hip.map((v,i)=>v+axis[i]*length+normal[i]*bend);
    const screen=(pt,rest,slope)=>{
      const depth=pt[2]-rest[2], perspective=clamp(1+depth/1900,.89,1.08);
      return [400+(pt[0]-400)*perspective,pt[1]+slope*depth];
    };
    const projectedHip=screen(hip,b.hip,.08),projectedKnee=screen(knee,b.knee,.13);
    const projectedAnkle=screen(ankle,b.ankle,.39);
    Object.assign(leg,{hip:projectedHip,knee:projectedKnee,ankle:projectedAnkle,
      hip3D:hip,knee3D:knee,ankle3D:ankle,soleZ:ankle[2]+9,
      thigh:segment(b.hip,b.knee,projectedHip,projectedKnee),shin:segment(b.knee,b.ankle,projectedKnee,projectedAnkle)});
    const sole=[0,0];footPoint(...b.sole,leg,sole);sole[1]+=soleDrop;
    const heel=[0,0],toe=[0,0];
    footPoint(b.soleRange[0],b.ankle[1]+135,leg,heel);
    footPoint(b.soleRange[1],b.ankle[1]+175,leg,toe);
    leg.sole=sole;leg.range=[Math.min(heel[0],toe[0]),Math.max(heel[0],toe[0])];
    leg.heel=[0,0];footPoint(...b.heel,leg,leg.heel);
    leg.heelGroundY=groundY+leg.shoeScale*(leg.sin*(b.heel[0]-b.sole[0])+leg.cos*(b.heel[1]-b.sole[1]))-soleDrop;
    leg.kneeFlex=clamp(Math.acos(clamp((reach*reach-b.l1*b.l1-b.l2*b.l2)/(2*b.l1*b.l2),-1,1))/deg,0,180);
    leg.lift=lift;leg.unweighted=unweighted;leg.groundY=groundY;leg.clearance=clearance;leg.heelAngle=(pitch-back)/deg;
    leg.toeClearance=clearance+leg.cos*forefootRise;
    leg.contactMode=clearance>.0001?'air':pitch>.013?'toe':back>.013?'heel':'sole';
    leg.contact=leg.contactMode!=='air';
    leg.contactRange=leg.contactMode==='toe'?[sole[0]-10*leg.shoeScale,sole[0]+10*leg.shoeScale]:
      leg.contactMode==='heel'?[leg.heel[0]-12*leg.shoeScale,leg.heel[0]+12*leg.shoeScale]:leg.range;
    return leg;
  }
  const first=[0,0], second=[0,0];
  function applyLeg(x,y,posedX,posedY,leg,out,i) {
    const kneeBlend=smooth(leg.bind.knee[1]-75,leg.bind.knee[1]+80,y);
    const shoe=smooth(leg.bind.ankle[1]-46,leg.bind.ankle[1]+39,y);
    if(shoe>=1) {
      footPoint(x,y,leg,first);
      out[i]=first[0];out[i+1]=first[1];return;
    }
    skinSegment(posedX,posedY,leg.thigh,first);
    skinSegment(posedX,posedY,leg.shin,second);
    const xx=mix(first[0],second[0],kneeBlend),yy=mix(first[1],second[1],kneeBlend);
    footPoint(x,y,leg,second);
    out[i]=mix(xx,second[0],shoe);out[i+1]=mix(yy,second[1],shoe);
  }

  // Segment weights sum to one. This is a projected, character-specific
  // balance estimate. Shoes lie on two different depth lines in the painting.
  const masses=[
    ['head',422,167,.08],['bodice',403,457,.34],['skirt',369,831,.18],
    ['armFar',211,569,.05],['armNear',559,573,.05]
  ];
  function com(s,far,near,action) {
    let x=0;
    for(const [id,px,py,weight] of masses) {
      const arm=id==='armFar'?action.arms?.far:id==='armNear'?action.arms?.near:null;
      // Upper arm, forearm and hand have different masses. Use the articulated
      // elbow and wrist displacements to follow a reaching or raised limb.
      const ox=arm ? px+.46*(arm.elbowX-arm.cx)+.31*(arm.wristX-arm.wx) : px;
      const oy=arm ? py+.46*(arm.elbowY-arm.cy)+.31*(arm.wristY-arm.wy) : py;
      upper(id,px,py,ox,oy,s,first,0);
      const breath=(1.15*number(action.sway)+(px-410)*.0038*number(action.breath))*(1-smooth(518,806,py));
      x+=weight*(first[0]+breath);
    }
    return x+legMass(far)+legMass(near);
  }

  const legMass=leg=>.10*mix(leg.hip[0],leg.knee[0],.45)+.045*mix(leg.knee[0],leg.ankle[0],.44)
    +.005*mix(leg.ankle[0],leg.sole[0],.65);
  const neutralX=masses.reduce((sum,m)=>sum+m[1]*m[3],0)+legMass(solveLeg(bind.far,0,0,0,0,0))
    +legMass(solveLeg(bind.near,0,0,0,0,0));
  function prepare(joints={},posture={},action={}) {
    const j=k=>clamp(number(joints[k]),-1,1), a=k=>number(action[k]);
    const handles=action.handles||{};
    const edit=(key,x,yMin,yMax)=>({x:clamp(number(handles[key]?.x),-x,x),
      y:clamp(number(handles[key]?.y),yMin,yMax)});
    const hipEdit=edit('pelvis',90,-48,90),chestEdit=edit('chest',80,-60,60);
    const footFar=edit('ankleFar',120,-120,55),footNear=edit('ankleNear',120,-120,55);
    const userSupport=clamp(number(posture.support),-1,1);
    const step=clamp(a('stepLoad')), manualFar=clamp(a('legFar')),manualNear=clamp(a('legNear'));
    const choreographed=step>0 && (a('stepReach')>0 || a('heelRise')>0 || a('stepTouch')>0 || Object.hasOwn(action,'stepLift'));
    const toe=choreographed?0:clamp(a('toe')),knee=choreographed?0:clamp(a('knee'));
    // In automatic mode shift mass before either sole leaves the ground.
    // A final input of zero keeps both contact patches fixed through small noise.
    const kneeFar=j('kneeFlexFar'),kneeNear=j('kneeFlexNear');
    const legDriveFar=Math.max(manualFar,kneeFar,-kneeNear,clamp(-footFar.y/58));
    const legDriveNear=Math.max(manualNear,kneeNear,-kneeFar,clamp(-footNear.y/58));
    const manual=smooth(.025,.53,Math.max(legDriveFar,legDriveNear));
    const idleLoad=step<.01 ? .88*smooth(.045,.18,Math.min(toe,knee)) : 0;
    const transfer=Math.max(step,manual,idleLoad);
    const baseSide=step>.001 || idleLoad>.001 ? -1 : legDriveFar>legDriveNear ? 1 : -1;
    const direction=baseSide<0 ? -1+2*smooth(0,.78,userSupport) : 1-2*smooth(0,.78,-userSupport);
    const requested=userSupport+(1-Math.abs(userSupport))*transfer*direction;
    // A lateral incline shifts standing pressure and the pelvis towards the
    // same foot. Both soles keep their anchors until a step releases one.
    const leanLoad=clamp(.54*j('waistRoll')+.36*j('waist')+.055*j('headRoll'),-.59,.59);
    const support=clamp(requested+(1-Math.abs(requested))*leanLoad,-1,1);
    const farFree=support>0;
    const farGate=smooth(.66,.91,support),nearGate=smooth(.66,.91,-support);
    const yaw=clamp(manualDegrees.headYaw*j('headYaw')+2.2*a('lookX'),-19,19);
    const pitch=clamp(manualDegrees.headPitch*j('headPitch')+1.5*a('lookY'),-11,11);
    const headInput=clamp(manualDegrees.headRoll*j('headRoll')+13*j('head')+6*j('neck')+1.6*a('neck'),-15,15);
    const waistYaw=manualDegrees.waistYaw*j('waistYaw'),waistPitch=manualDegrees.waistPitch*j('waistPitch');
    const stanceWeight=smooth(0,1,Math.abs(requested));
    const stanceSide=Math.sign(requested);
    const roll=headInput+11.8*stanceSide*stanceWeight;
    // The iliac line of the drawing already slopes 5.6 degrees. Account
    // for it when matching the opposite obliquities of the two stance keys.
    const pelvicRoll=(5.6+6.9*stanceSide)*stanceWeight-1.45*(support-requested);
    const waistRoll=clamp(manualDegrees.waistRoll*j('waistRoll')+14*j('waist')+
      (stanceSide<0?15.6:-28)*stanceWeight-2.3*(support-requested),-38,38);
    const bodyYaw=waistYaw+4.6*support;
    // Couple the visible ranges gently on a diagonal. At neutral torso and
    // zero tracking bias a single manual axis still reaches its labelled value.
    const chestJoint=manualDegrees.chestYaw*j('chestYaw');
    const totalYaw=clamp(yaw+bodyYaw+chestJoint,-22,22),totalPitch=clamp(pitch+waistPitch,-13,14);
    const faceYaw=totalYaw*(1-.16*(totalPitch/14)**2);
    const facePitch=totalPitch*(1-.16*(totalYaw/22)**2);
    const localYaw=faceYaw-bodyYaw-chestJoint,localPitch=facePitch-waistPitch;
    const chestYaw=1.46*waistYaw+4.6*support+chestJoint;
    // The turns share one curved rib surface. At an already side-facing
    // shoulder, another thoracic rotation shows its flank by rotating the
    // joint; it cannot expose the same front-surface depth a second time.
    const waistSurface=1.46*waistYaw+4.6*support;
    const sameDirection=waistSurface*chestJoint>0;
    const remaining=sameDirection?1-smooth(8,24,Math.abs(waistSurface)):1;
    const ribAngle=waistSurface+.76*remaining*chestJoint;
    const angles={headYaw:yaw,headPitch:pitch,headRoll:roll,waistYaw,waistPitch,waistRoll,
      hipYaw:4.6*support,faceYaw,facePitch,chestYaw,chestJoint};
    const azimuth=Math.abs(faceYaw)/22;
    const spine={angles,turnSide:Math.sign(faceYaw),keyWeight:Math.sin(azimuth*.9)/Math.sin(.9),
      crownPitch:10.5*smooth(1,14,facePitch)-2.6*smooth(1,13,-facePitch),
      chestSin:Math.sin(ribAngle*deg),chestCosDelta:Math.cos(ribAngle*deg)-Math.cos(bodyYaw*deg),
      neckRise:7*smooth(1,13,-facePitch)-5.5*smooth(1,14,facePitch),
      fold:smooth(.5,22,waistPitch),arch:smooth(.5,22,-waistPitch),
      skull:joint([422,287,-12],localYaw*.69,localPitch*.71,roll*.70,1750),
      cervical:joint([423,332,-12],localYaw*.31,localPitch*.29,roll*.30,2000),
      thoracic:joint([414,596,-14],chestJoint,0,0,2600),
      waist:joint([385,624,-14],waistYaw,waistPitch,waistRoll,3400),
      pelvis:joint([366,852,-20],4.6*support,0,pelvicRoll,5200),
      shapeSkull:joint([422,287,-12],0,localPitch*.71,roll*.70,1750),
      shapeCervical:joint([423,332,-12],0,localPitch*.29,roll*.30,2000),
      shapeWaist:joint([385,624,-14],0,waistPitch,waistRoll,3400),
      shapePelvis:joint([366,852,-20],0,0,pelvicRoll,5200),
      hipX:0,hipY:5.5*Math.abs(support)+2.4*Math.abs(waistRoll/17)+4.8*step*(1-clamp(a('stepLift'))),chestOffset:chestEdit,
      release:clamp(number(posture.release)),braidDelta:[0,0,0],headCarry:[0,0]
    };
    // Anchor the illustrated head to the very same neck that the torso and
    // choker rotate. Tangential image motion comes from the registered study.
    const bindNeck=[423,299,neckDepth(423)],physical=bindNeck.slice(),shape=bindNeck.slice();
    headFrame(physical,spine,1,1);rotate(physical,spine.thoracic,1);
    rotate(physical,spine.waist,1);rotate(physical,spine.pelvis,1);
    rotate(shape,spine.shapeSkull,1);rotate(shape,spine.shapeCervical,1);
    rotate(shape,spine.shapeWaist,1);rotate(shape,spine.shapePelvis,1);
    spine.headCarry=[physical[0]-shape[0],physical[1]-shape[1]];
    spine.farClavicle=shoulderJoint(-1,j('clavicleFar'),requested,a('raise'));
    spine.nearClavicle=shoulderJoint(1,j('clavicleNear'),requested,0);
    spine.sternum=shoulderFrame(spine);
    for(const [k,x,c] of [['Far',322,spine.farClavicle],['Near',523,spine.nearClavicle]]) {
      const surface=[x,c.bindY];
      chestFrame(surface,x,c.bindY,spine);
      c.ribX=surface[0]-x;c.ribY=surface[1]-c.bindY;
      c.jointTurn=.43*smooth(.20,.90,Math.abs(j('shoulderTwist'+k)));
      c.captureWeight=action.arms?.[k==='Far'?'far':'near']?.captureWeight||0;
      c.socketDepth=armDepth(x,c.bindY,k==='Near');
    }
    const root=[505+paintedTurn(505,283,spine),283,headDepth(505,283)];
    rotate(root,spine.shapeSkull,1);rotate(root,spine.shapeCervical,1);
    spine.braidDelta=[root[0]-505,root[1]-283,root[2]-headDepth(505,283)];
    function legs() {
      const tap=(side,gate,foot)=>({lift:gate*clamp(a('stepLift')),reach:gate*clamp(a('stepReach')),
        heel:gate*clamp(a('heelRise')),touch:gate*clamp(a('stepTouch')),twist:j('hipYaw'+side),
        bend:j('kneeFlex'+side),pitch:j('anklePitch'+side),dragX:foot.x,dragY:foot.y});
      const solve=()=>{
        spine.far=solveLeg(bind.far,spine.hipX,spine.hipY,support,
          farGate*clamp(manualFar+knee),farGate*clamp(manualFar+toe),spine.pelvis,userSupport,tap('Far',farGate,footFar));
        spine.near=solveLeg(bind.near,spine.hipX,spine.hipY,support,
          nearGate*clamp(manualNear+knee),nearGate*clamp(manualNear+toe),spine.pelvis,userSupport,tap('Near',nearGate,footNear));
      };
      solve();
      const inwardFar=Math.max(0,footFar.x),inwardNear=Math.max(0,-footNear.x),inward=inwardFar+inwardNear;
      if(inward) {
        const overlap=Math.min(inward,Math.max(0,9-shoeGap(spine.far,spine.near)));
        if(overlap>.001) {
          footFar.x-=overlap*inwardFar/inward;footNear.x+=overlap*inwardNear/inward;solve();
        }
      }
      // During weight transfer, long toe boxes can meet before the ankle
      // targets do. Move only the free footprint out of the loaded shoe.
      const shoeOverlap=9-shoeGap(spine.far,spine.near);
      if(shoeOverlap>.001) {
        if(support>0)footFar.x-=shoeOverlap;else footNear.x+=shoeOverlap;
        solve();
      }
      const settle=Math.max(spine.far.pelvicDrop,spine.near.pelvicDrop);
      if(settle>.0001) {spine.hipY+=settle;solve();}
    }
    // Fix the load-bearing hip relative to its planted ankle before solving
    // balance. Moving this hip again to correct an arm swing would buckle the
    // support knee. The gently counterinclined trunk absorbs that correction.
    const bearing=farFree?bind.near:bind.far,hipRest=bearing.hip.slice();
    rotate(hipRest,spine.pelvis,1);
    const bearingFoot=farFree?footNear:footFar;
    const footX=bearing.ankle[0]+bearingFoot.x;
    const cushion=step*(1.1+2.4*clamp(a('stepLift')));
    const hipTarget=footX+bearing.outside*(6-.5*cushion);
    const uprightReach=bearing.l1+bearing.l2-1.8-.40*cushion;
    let legReach=uprightReach;
    const stanceBend=farFree?kneeNear:kneeFar;
    const stancePitch=j(farFree?'anklePitchNear':'anklePitchFar');
    if(stanceBend) {
      const flex=Math.acos(clamp((uprightReach**2-bearing.l1**2-bearing.l2**2)/(2*bearing.l1*bearing.l2),-1,1));
      const desired=mix(flex,stanceBend>0?flex+15*deg:6*deg,Math.abs(stanceBend));
      legReach=Math.sqrt(bearing.l1**2+bearing.l2**2+2*bearing.l1*bearing.l2*Math.cos(desired));
    }
    const depthSpan=bearing.ankle[2]-hipRest[2];
    const heelElevation=(bearing.sole[1]-bearing.ankle[1]-26)*Math.sin(Math.max(0,stancePitch)*8*deg);
    const riseTarget=bearing.ankle[1]-heelElevation-Math.sqrt(Math.max(0,legReach**2-(footX-hipTarget)**2-depthSpan**2))
      -hipRest[1];
    spine.hipX=stanceWeight*(hipTarget-hipRest[0])+hipEdit.x;
    spine.hipY=mix(spine.hipY,riseTarget,stanceWeight)+hipEdit.y;
    spine.stanceCurve=0;
    // The thoracic curve brings the shoulder line and head back above the
    // ankle. The underlying reference figure has an asymmetric rib cage.
    // A deep bow projects the curve into depth. Keeping its upright
    // lateral displacement as well would pinch the compressed front ribs.
    const folded=smooth(7,18,Math.abs(waistPitch));
    spine.counterCurve=stanceWeight*(farFree?mix(-170,-120,folded):62);
    spine.lumbarBend=stanceWeight*(farFree?mix(-91,-81,folded):47);
    spine.capCounter=smooth(3,55,-spine.counterCurve)*(1-.8*smooth(11,26,Math.abs(chestYaw)));
    legs();
    let centroid=com(spine,spine.far,spine.near,action);
    const dual=[spine.far.range[0],spine.near.range[1]];
    const bearingLeg=farFree ? spine.near : spine.far;
    const loaded=bearingLeg.contactRange;
    // Pressure crosses onto the receiving sole while both heels can still
    // touch. After liftoff the new support interval therefore stays continuous.
    const loadProgress=smooth(.02,.48,Math.abs(requested));
    const strength=Math.max(Math.abs(support),loadProgress);
    const doubleSupport=spine.far.contact&&spine.near.contact &&
      (!stanceWeight || (stanceWeight<.95&&spine.far.contactMode==='sole'&&spine.near.contactMode==='sole'));
    const range=doubleSupport?dual:loaded.slice();
    const balanced=clamp(neutralX+.26*(centroid-neutralX),dual[0]+8,dual[1]-8);
    const freeLeg=farFree?spine.far:spine.near;
    const brush=(1-smooth(.02,.86,step))*.031+.011*smooth(.15,.98,a('stepTouch'));
    const lightLoad=brush*(1-smooth(0,.8,freeLeg.clearance))*stanceWeight;
    const plantar=mix(bearingLeg.heel[0],bearingLeg.sole[0],farFree?.67:.36)-(farFree?7:0);
    const pressure=bearingLeg.contactMode==='toe'?bearingLeg.sole[0]:
      bearingLeg.contactMode==='heel'?bearingLeg.heel[0]:plantar;
    const stanceCentre=clamp(mix(pressure,freeLeg.sole[0],lightLoad),loaded[0]+8,loaded[1]-8);
    const goal=mix(balanced,mix(mix(loaded[0],loaded[1],farFree?.40:.53),stanceCentre,loadProgress),strength)
      +(leanLoad<0?31:23)*leanLoad*(1-Math.abs(requested));
    const target=clamp(goal+.69*hipEdit.x+.52*chestEdit.x,range[0]+5,range[1]-5);
    // Translating hips also changes both IK knee positions. Solve against the
    // updated segment centroids instead of assuming the torso is the only mass.
    const rootShare=(1-stanceWeight)*(1-smooth(0,14,Math.abs(hipEdit.x)));
    for(let iteration=0;iteration<5&&Math.abs(target-centroid)>.06;iteration++) {
      const correction=target-centroid;
      spine.hipX=clamp(spine.hipX+rootShare*correction/.83,-240,240);
      spine.stanceCurve=clamp(spine.stanceCurve+(1-rootShare)*correction/.429,-255,250);
      legs();centroid=com(spine,spine.far,spine.near,action);
    }
    // Several manual grabs can request a chest beyond the supporting shoe
    // after the lumbar correction has reached its limit. Keep both edited
    // footprints, and let the pelvis follow the closest balanced placement.
    for(let pass=0;pass<5;pass++) {
      const inside=clamp(centroid,range[0]+5,range[1]-5);
      if(Math.abs(inside-centroid)<.025)break;
      spine.hipX+=(inside-centroid)/.83;
      legs();centroid=com(spine,spine.far,spine.near,action);
    }
    const report=leg=>({load:0,hip:leg.hip.slice(),knee:leg.knee.slice(),ankle:leg.ankle.slice(),
      hip3D:leg.hip3D.slice(),knee3D:leg.knee3D.slice(),ankle3D:leg.ankle3D.slice(),
      kneeFlex:leg.kneeFlex,sole:leg.sole.slice(),soleZ:leg.soleZ,shoeScale:leg.shoeScale,
      heel:leg.heel.slice(),heelAngle:leg.heelAngle,heelGroundY:leg.heelGroundY,groundY:leg.groundY,clearance:leg.clearance,toeClearance:leg.toeClearance,
      contactMode:leg.contactMode,contactRange:leg.contactRange.slice(),range:leg.range.slice(),lift:leg.lift,contact:leg.contact});
    const far=report(spine.far),near=report(spine.near);
    far.load=!spine.far.contact?0:!spine.near.contact?1:(1-support)*.5;
    if(spine.far.contact&&spine.near.contact)far.load=mix(far.load,farFree?lightLoad:1-lightLoad,stanceWeight);
    near.load=1-far.load;
    const upperMassX=(centroid-legMass(spine.far)-legMass(spine.near))/.70;
    spine.balance={support,comX:centroid,upperMassX,targetX:target,supportRange:range,far,near,
      frontLeg:far.soleZ>=near.soleZ?'legFar':'legNear',shoeGap:shoeGap(spine.far,spine.near),hipX:spine.hipX,hipY:spine.hipY};
    return spine;
  }
  function apply(part,x,y,s,out,i=0) {
    if(!s) return;
    if(part.id==='legFar'||part.id==='legNear') {
      applyLeg(x,y,out[i],out[i+1],part.id==='legFar'?s.far:s.near,out,i);
      return;
    }
    if((part.id==='bag'||part.id==='bagRearStrap')&&y>398) {
      // The two straps meet at the clasp; the purse below it keeps its
      // construction as the waist shifts behind it during a weight transfer.
      if(!s.bagClasp) {
        const mount=[],above=[];
        upper('bag',269,602,269,602,s,mount,0);
        upper('bag',269,550,269,550,s,above,0);
        const angle=.35*Math.atan2(above[0]-mount[0],mount[1]-above[1]);
        s.bagClasp={x:mount[0],y:mount[1],cos:Math.cos(angle),sin:Math.sin(angle)};
      }
      const m=s.bagClasp,px=out[i],py=out[i+1];
      const u=(px-269)*(1-.08*Math.abs(s.chestSin)),v=py-602;
      const bx=m.x+m.cos*u-m.sin*v,by=m.y+m.sin*u+m.cos*v;
      if(y>=623){out[i]=bx;out[i+1]=by;return;}
      upper(part.id,x,y,px,py,s,out,i);
      const blend=smooth(398,623,y);
      out[i]=mix(out[i],bx,blend);out[i+1]=mix(out[i+1],by,blend);
      return;
    }
    upper(part.id,x,y,out[i],out[i+1],s,out,i);
  }
  window.PortraitSpine={prepare,apply,manualDegrees,studyOffset};
})();
