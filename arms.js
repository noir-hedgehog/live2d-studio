// Front-view two-bone arms. All lengths, pivots and wrist attachments come
// from the 736 × 1863 drawing. Positive angles turn clockwise on the page.
(() => {
  'use strict';
  const D=Math.PI/180;
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  function smooth(a,b,x) {
    const t=clamp((x-a)/(b-a));
    return t*t*(3-2*t);
  }
  function rotation(a) {return {a,c:Math.cos(a),s:Math.sin(a)};}
  // Axial lengths and index-finger sides measured from each painted wrist.
  const cards={
    farRelax:{side:'far',length:119,indexSide:1},farTurn:{side:'far',length:112,indexSide:1},
    farWave:{side:'far',length:121,indexSide:-1},nearRelax:{side:'near',length:120,indexSide:-1},
    nearTurn:{side:'near',length:112,indexSide:-1},nearOffer:{side:'near',length:118,indexSide:1}
  };
  // Midline samples along each left-hand drawing. When turning edge-on, the
  // cupped fingers and the hanging fingers project onto a shared side view.
  const palmCentres={
    nearRelax:[-1,-3.5,-7.5,-11,-13.5,-17.5,-9,-13,-19,-27.5,-36],
    nearTurn:[-.5,-.5,-1,-1,0,-.5,-2.5,-2,-10,-15.5,-22.5],
    nearOffer:[-.5,5,7.5,8,10.5,13.5,-.5,4,13,9.5,18]
  };
  // Registered silhouette centres and half-widths at 10% axial intervals.
  // Both paintings meet on the same wrist edge when rolling from back to palm.
  const wristRollSections={
    farRelax:{mate:'farTurn',mid:[-.5,1.5,7,11.5,15,19,13,17,24.5,33,33.5],radius:[15.5,18.5,21,24.5,27,30,20,20,17.5,13,2]},
    farTurn:{mate:'farRelax',mid:[-1,-.5,-.5,-.5,-1,0,1.5,-.5,9,15,22.5],radius:[14,15.5,16.5,17.5,19,18,16.5,12.5,14,7,2]},
    nearRelax:{mate:'nearTurn',mid:palmCentres.nearRelax,radius:[15,16.5,17.5,18,19.5,22.5,12,10,11,10.5,2]},
    nearTurn:{mate:'nearRelax',mid:[0,-.5,-.5,-.5,0,-1,-2.5,-.5,-10,-16,-23.5],radius:[14,15.5,16.5,17.5,19,18,16.5,12.5,14,7,2]}
  };
  function wristRollEdge(id,dx,dy,relative) {
    const t=10*clamp(relative),k=Math.min(9,Math.floor(t));
    const at=values=>mix(values[k],values[k+1],t-k);
    const current=wristRollSections[id];
    const mate=wristRollSections[current.mate];
    const centre=at(current.mid),other=at(mate.mid);
    const ratio=(1+at(mate.radius)/at(current.radius))*.5;
    const aligned=(dx-centre)*ratio+(centre+other)*.5;
    return mix(dx,aligned,smooth(0,28,dy));
  }
  function rest(sx,sy,cx,cy,wx,wy,sign) {
    const u=Math.atan2(cy-sy,cx-sx),v=Math.atan2(wy-cy,wx-cx);
    return {sx,sy,cx,cy,wx,wy,sign,u,v,l1:Math.hypot(cx-sx,cy-sy),
      l2:Math.hypot(wx-cx,wy-cy),ux:Math.cos(u),uy:Math.sin(u),
      vx:Math.cos(v),vy:Math.sin(v),axisX:Math.cos((u+v)/2),
      axisY:Math.sin((u+v)/2),axisScale:1/Math.cos((u-v)/2)};
  }
  // Elbows sit on the centre of the changing silhouette, above the narrower
  // mid-forearm. In particular, the purse hides the near edge of the far elbow.
  const farRest=rest(322,349,257,568,131,714,1);
  const nearRest=rest(523,351,538,590,609,768,-1);
  const joint=(j,key)=>clamp(j[key]||0,-1,1);
  function reach(b,u,flex) {
    const v=u+b.sign*flex;
    return [b.sx+b.l1*Math.cos(u)+b.l2*Math.cos(v),
      b.sy+b.l1*Math.sin(u)+b.l2*Math.sin(v)];
  }
  function solve(b,tx,ty) {
    const dx=tx-b.sx,dy=ty-b.sy;
    const d=clamp(Math.hypot(dx,dy),Math.abs(b.l1-b.l2)+.1,b.l1+b.l2-.02);
    const flex=clamp(Math.acos(clamp((d*d-b.l1*b.l1-b.l2*b.l2)/(2*b.l1*b.l2),-1,1)),3*D,140*D);
    const u=Math.atan2(dy,dx)-Math.atan2(b.sign*b.l2*Math.sin(flex),b.l1+b.l2*Math.cos(flex));
    // unwrap the shoulder angle across the upward-facing waving pose
    return {u:b.u+Math.atan2(Math.sin(u-b.u),Math.cos(u-b.u)),flex};
  }
  function buildSide(b,j,p,g,offset) {
    const far=b===farRest,k=far?'Far':'Near',release=clamp(p.release||0);
    const lower=clamp(p['lower'+k]||0),raise=far?clamp(g.raise||0):0;
    const wave=far?clamp(g.wave||0,-1,1):0;
    const offer=far?0:clamp(g.nearOffer||0)*smooth(.10,.84,release);
    const turn=far?0:clamp(g.nearTurn||0,-1,1)*release;
    const open=clamp((far?g.open:g.nearOpen)||0);
    const hand=clamp(g['hand'+k]||0),wristManual=joint(j,'wrist'+k);
    let deviation=clamp(wristManual*16+(far?1:-1)*hand*9+wave*raise*12,-24,24)*D;
    const free=far?0:release;
    // The relaxed upper arm hangs a little out from the ribs. The elbow retains
    // a small flexion so the forearm and wrist do not form a locked straight line.
    const support=clamp(p.support||0,-1,1);
    const gravity=lower*(1-(far?raise:offer))*(far?1:release);
    const longRoll=(12*joint(j,'waistRoll')+14*joint(j,'waist')+3.4*support)*D;
    const twist=joint(j,'shoulderTwist'+k)*32*D;
    const relaxedAxis=(far?100:82.5)*D-longRoll*.90;
    const originalFlex=Math.abs(b.v-b.u);
    const upper=mix(mix(b.u,(far?101:81)*D,free),relaxedAxis,lower);
    const baseFlex=mix(mix(originalFlex,11*D,free),7*D,lower);
    let [tx,ty]=reach(b,upper,baseFlex);
    if(far&&raise) {
      // Interpolate the reachable joint arc, not a straight wrist chord. The
      // elbow stays outside the ribs throughout the reach and the forearm only
      // becomes vertical as the palm approaches the face.
      const high=solve(b,159+5*wave,316);
      const openShoulder=mix(upper,high.u,raise);
      const bentElbow=mix(baseFlex,high.flex,smooth(0,1,raise));
      [tx,ty]=reach(b,openShoulder,bentElbow);
    } else if(offer>0) {
      // The invitation painting shows the wrist below the elbow. Project the
      // reach down and towards the viewer, letting supination show the palm.
      // The open fingers carry the gesture at waist height without lifting
      // the whole hand into a second greeting.
      const offerUpper=(87-2*turn)*D,offerLower=(28+12*open-4*turn)*D;
      const offeredFlex=(offerUpper-offerLower);
      [tx,ty]=reach(b,mix(upper,offerUpper,offer),mix(baseFlex,offeredFlex,smooth(0,1,offer)));
    }
    const ik=solve(b,tx,ty), freedom=far?1:mix(.24,1,release);
    if(!far&&release<1) {
      // The fabric is held at a fingertip, which sits beyond the wrist. Solve
      // for the actual pinch point, including wrist rotation, then recover the
      // forearm angle from the effective elbow-to-fingertip link.
      const c=Math.cos(deviation),s=Math.sin(deviation),hx=644-b.wx,hy=823-b.wy;
      const lx=b.wx-b.cx+hx*c-hy*s,ly=b.wy-b.cy+hx*s+hy*c;
      const held=solve({...b,l2:Math.hypot(lx,ly)},644+(g.gripLiftX||0),823+(g.gripLiftY||0));
      const forearmFlex=held.flex-b.sign*(Math.atan2(ly,lx)-b.v);
      ik.u=mix(held.u,ik.u,release);
      ik.flex=mix(forearmFlex,ik.flex,release);
    }
    const shoulderInput=joint(j,'shoulder'+k);
    const elbowInput=joint(j,'elbow'+k);
    let u=clamp(ik.u+freedom*shoulderInput*31*D,
      b.u-36*D,b.u+42*D);
    const flex=clamp(ik.flex+freedom*elbowInput*(elbowInput>0?63:46)*D,3*D,142*D);
    // Flexion of a hanging elbow points mostly towards the viewer. Its
    // frontal projection returns towards the thigh past the upper arm.
    const offPlane=gravity*(1-smooth(7*D,37*D,flex));
    const planar=b.sign*(flex-13.2*D*offPlane);
    const minimumDepth=Math.abs(planar)<3*D?Math.acos(clamp(Math.cos(3*D)/Math.cos(planar),-1,1)):0;
    const forward=Math.max(minimumDepth,(far?0:53*D)*smooth(.05,1,offer)+11*D*offPlane);
    const axial=twist*(far?1:release)*b.sign;
    const parallel=Math.cos(planar)*Math.cos(forward),sideways=Math.sin(planar)*Math.cos(forward);
    const transverse=sideways*Math.cos(axial)+Math.sin(forward)*Math.sin(axial);
    const depth=Math.sin(forward)*Math.cos(axial)-sideways*Math.sin(axial);
    let projection=axial?Math.hypot(parallel,transverse):Math.cos(forward),wristDepth=b.l2*depth;
    let v=u+(axial?Math.atan2(transverse,parallel):planar);
    if(offset && (offset.x || offset.y)) {
      // A relaxed elbow can travel through the camera axis as the hand lifts.
      // Turn the bend into depth near that crossing, so an edited wrist keeps
      // tracking its target while the elbow passes continuously between sides.
      const forearm=b.l2*projection;
      // The pinched panel has a finite reach from its sewn waist. Releasing
      // the fingers smoothly restores the entire wrist workspace.
      const slack=far?1:mix(Math.min(1,80/Math.hypot(offset.x,offset.y)),1,release);
      const targetX=b.l1*Math.cos(u)+forearm*Math.cos(v)+offset.x*slack;
      const targetY=b.l1*Math.sin(u)+forearm*Math.sin(v)+offset.y*slack;
      const cosine=clamp((targetX**2+targetY**2-b.l1**2-forearm**2)/(2*b.l1*forearm),-1,1);
      const minBend=Math.acos(clamp(Math.cos(3*D)/projection,-1,1));
      const bend=clamp(Math.acos(cosine),minBend,142*D);
      const reach=Math.sqrt(b.l1*b.l1+forearm*forearm+2*b.l1*forearm*Math.cos(bend));
      const side=clamp((v-u)/(16*D),-1,1);
      const bindTilt=Math.atan2(forearm*Math.sin(v-u),b.l1+forearm*Math.cos(v-u));
      const maxTilt=Math.atan2(forearm*Math.sin(bend),b.l1+forearm*Math.cos(bend));
      const tilt=clamp(bindTilt+side*(maxTilt-Math.abs(bindTilt)),-maxTilt,maxTilt);
      const targetU=Math.atan2(targetY,targetX)-tilt;
      u=b.u+clamp(Math.atan2(Math.sin(targetU-b.u),Math.cos(targetU-b.u)),-36*D,42*D);
      const fx=reach-b.l1*Math.cos(tilt),fy=b.l1*Math.sin(tilt);
      v=u+tilt+Math.atan2(fy,fx);
      projection=Math.min(1,Math.hypot(fx,fy)/b.l2);
      wristDepth=(Math.sign(wristDepth)||1)*b.l2*Math.sqrt(1-projection**2);
    }
    const segment=g.capture?.[far?'farUpper':'nearUpper'];
    const fore=g.capture?.[far?'farLower':'nearLower'];
    let upperProjection=1;
    if(segment||fore){
      const relative=v-u;
      if(segment){
        const target=Math.PI/2+b.sign*segment.lift*D-.76*longRoll;
        u=mix(u,target,segment.weight);
        upperProjection=mix(1,segment.projection,segment.weight);
      }
      v=u+relative;
      if(fore){
        v=u+mix(relative,b.sign*fore.bend*D,fore.weight);
        const z=mix(Math.asin(clamp(wristDepth/b.l2,-1,1)),Math.asin(fore.depth),fore.weight);
        projection=Math.cos(z);wristDepth=b.l2*Math.sin(z);
        if(Number.isFinite(fore.wrist))deviation=mix(deviation,fore.wrist*D,fore.weight);
      }
    }
    const du=u-b.u,dv=v-b.v;
    const worldUX=Math.cos(u),worldUY=Math.sin(u),worldVX=Math.cos(v),worldVY=Math.sin(v);
    const elbowX=b.sx+b.l1*upperProjection*worldUX,elbowY=b.sy+b.l1*upperProjection*worldUY;
    // The offering forearm tips forwards in depth. Keep its actual length,
    // and project both the wrist joint and the forearm surface by the same
    // amount so the hand cannot slide away from the sleeve or painted wrist.
    const wristX=elbowX+b.l2*worldVX*projection,wristY=elbowY+b.l2*worldVY*projection;
    const relaxed=far?lower:Math.max(release,lower);
    // Radial/ulnar deviation has a much smaller range than elbow flexion.
    const newTilt=far?mix(-3*D,0,raise):(mix(3,5,offer)-3*turn)*D;
    const manual=far?Math.max(Math.abs(shoulderInput),Math.abs(elbowInput),.72*Math.abs(wristManual),.58*hand):0;
    const active=clamp(Math.max(relaxed,raise,.84*smooth(.10,.80,manual)));
    const oldTilt=(far?-25:11)*D*smooth(0,.38,active);
    const replacement=smooth(.20,.34,active);
    const wavePalm=far?smooth(.39,.51,raise):0;
    const offerPalm=far?0:smooth(.28,.62,Math.max(offer,open*.79))
      *smooth(.14,.56,release);
    const roll=far?Math.max(.90*Math.abs(wristManual),.76*hand):
      Math.max(turn,.77*Math.max(0,wristManual));
    const turnPalm=smooth(.19,.77,roll);
    const turnEdge=smooth(0,.48,roll)*(1-smooth(.48,.77,roll));
    let material=null;
    if(replacement>=.5) {
      if(far) material=wavePalm>=.5?'farWave':turnPalm>=.5?'farTurn':'farRelax';
      else material=offerPalm>=.5?'nearOffer':turnPalm>=.5?'nearTurn':'nearRelax';
    }
    const side={...b,far,u,v,du,dv,twist,gravity,upperProjection,worldUX,worldUY,worldVX,worldVY,elbowX,elbowY,
      wristX,wristY,wristDepth,projection,shoulder:rotation(du),lower:rotation(dv),
      handRotation:rotation(dv+deviation+oldTilt),
      cardRotation:rotation(v-Math.PI/2+deviation+newTilt),replacement,wavePalm,offerPalm,turnPalm,turnEdge,
      material,roll:far?roll:turn+(.3*wristManual),raise,offer,turn,open,hand,captureWeight:segment?.weight||0,
      fingerA:clamp(g['finger'+k+'A']||0),fingerB:clamp(g['finger'+k+'B']||0)};
    // Small cap close to the wrist shares the palm's twist with the forearm.
    side.wristDelta=deviation+oldTilt;
    const drawings=!far&&window.CHARACTER_MODEL?.nearArmKeys;
    if(drawings) {
      side.sleeveMix=smooth(.58,1.06,-du);
      side.elbowMix=smooth(.5,1.42,Math.abs(v-u))*smooth(.24,.83,-du)*(1-offer);
      side.elbowKey=v<u?drawings.up:drawings.down;
      side.elbowSign=v<u?1:-1;
      side.drawnSleeve=drawings.sleeve;
      side.sleeveAxis=drawings.up;
    }
    return side;
  }
  function palmPoint(side,x,y,out,i,turn) {
    const dx=x-side.wx,dy=y-side.wy;
    out[i]=side.wristX+turn.c*dx-turn.s*dy;
    out[i+1]=side.wristY+turn.s*dx+turn.c*dy;
  }
  function braceletMix(s) { return smooth(.29,.79,s.raise); }
  function clasp(s,out,i=0) {
    // Keep the original clasp trajectory for the gravity-driven pendant.
    const weight=smooth(.31,.83,s.raise);
    const original=rotation(mix(s.handRotation.a,s.lower.a,s.replacement));
    palmPoint(s,135,735,out,i,original);
    if(!weight) return;
    const previousX=out[i],previousY=out[i+1];
    palmPoint(s,s.wx+15,s.wy-30,out,i,rotation(s.v-Math.PI/2));
    out[i]=mix(previousX,out[i],weight);
    out[i+1]=mix(previousY,out[i+1],weight);
  }
  // Both paintings have the same clasp but show opposite sides of a tilted
  // band. Roll one solid bracelet through a shared, edge-on wrist section.
  // Crossfading independently curved arcs leaves a second ring on the palm.
  function braceletPoint(id,s,x,y,out,i) {
    clasp(s,out,i);
    const raised=id==='farWaveCuff',roll=braceletMix(s);
    const dx=x-135,dy=y-735;
    const across=raised?dx:dx*s.vy-dy*s.vx;
    const along=raised?dy:dx*s.vx+dy*s.vy;
    const edge=raised?1-smooth(.50,1,roll):smooth(0,.50,roll);
    // The two curves are measured against their painted buckle. Retain the
    // ink on both strands as their longitudinal depths approach one another.
    const u=clamp(across,-35,6);
    const centre=raised?.019*u*u-.13*u:-.019*u*u+.20*u;
    const depth=(1-.48*edge)*(along-edge*centre)+edge*.085*u;
    out[i]+=s.worldVY*across+s.worldVX*depth;
    out[i+1]+=-s.worldVX*across+s.worldVY*depth;
  }
  function prepare(j={},posture={},gesture={},handles={}) {
    const far=buildSide(farRest,j,posture,gesture,handles.wristFar);
    const near=buildSide(nearRest,j,posture,gesture,handles.wristNear);
    const grip=[0,0];
    palmPoint(near,644,823,grip,0,near.handRotation);
    return {far,near,gripX:grip[0]-644,gripY:grip[1]-823,raise:far.raise};
  }
  function rigid(out,i,x,y,cx,cy,px,py,r) {
    const dx=x-cx,dy=y-cy;
    out[i]=px+r.c*dx-r.s*dy;
    out[i+1]=py+r.s*dx+r.c*dy;
  }
  function newWrist(s,px,py,out,i) {
    const dx=px-s.wx,dy=py-s.wy,long=dx*s.vx+dy*s.vy;
    if(long<=-41 || !s.replacement) return;
    const overlap=smooth(-41,-3,long)*s.replacement;
    const oldCenter=s.far?mix(1.4,3.4,smooth(-12,13,long)):
      mix(-6.1,2.6,smooth(-15,17,long));
    const across=dx*s.vy-dy*s.vx;
    const tight=mix(.89,.37,smooth(-6,21,long));
    const radius=16+(across>=0?oldCenter:-oldCenter);
    const side=mix(across,across*tight*16/radius,overlap);
    const longitudinal=long-Math.max(0,long-8)*.41*overlap;
    const axis=mix(s.v-Math.PI/2,s.cardRotation.a,overlap);
    const c=Math.cos(axis),t=Math.sin(axis);
    const depthLoss=(1-s.projection)*s.l2;
    out[i]=s.wristX+depthLoss*s.worldVX+c*side-t*longitudinal;
    out[i+1]=s.wristY+depthLoss*s.worldVY+t*side+c*longitudinal;
  }
  function armSkin(s,x,y,px,py,out,i) {
    if(s.twist){
      const along=(x-s.sx)*s.ux+(y-s.sy)*s.uy;
      const weight=smooth(7,67,along)*(1-smooth(s.l1-54,s.l1+29,along));
      const cross=(x-s.sx)*s.uy-(y-s.sy)*s.ux;
      const relief=7.5*Math.exp(-.65*(cross/27)**2);
      const drift=weight*(Math.sin(s.twist)*relief+(Math.cos(s.twist)-1)*cross);
      px+=s.uy*drift;py-=s.ux*drift;
    }
    if(s.projection<1) {
      // At a three-quarter lift the broad extensor surface turns away before
      // the hand opens. Keep the wrist registration and elbow width unchanged.
      const long=(x-s.cx)*s.vx+(y-s.cy)*s.vy;
      const across=(px-s.cx)*s.vy-(py-s.cy)*s.vx;
      const roll=(1-s.projection)*.68*smooth(22,77,long)*(1-smooth(129,181,long));
      px-=across*s.vy*roll;py+=across*s.vx*roll;
    }
    const along=((x-s.cx)*s.axisX+(y-s.cy)*s.axisY)*s.axisScale;
    const radius=s.far?72:74;
    if(along<=-radius) {
      rigid(out,i,px,py,s.sx,s.sy,s.sx,s.sy,s.shoulder);
      if(s.upperProjection<1){
        const loss=(1-s.upperProjection)*((px-s.sx)*s.ux+(py-s.sy)*s.uy);
        out[i]-=loss*s.worldUX;out[i+1]-=loss*s.worldUY;
      }
      return;
    }
    if(along>=radius) {
      const wrist=(x-s.wx)*s.vx+(y-s.wy)*s.vy;
      const a=s.wristDelta*smooth(-22,15,wrist)*(1-s.replacement);
      if(Math.abs(a)>.00001) {
        const r=rotation(s.dv+a);
        // The common forearm pass below projects this surface into depth.
        // Start its twist on the full-length wrist so it is projected once.
        rigid(out,i,px,py,s.wx,s.wy,s.elbowX+s.l2*s.worldVX,
          s.elbowY+s.l2*s.worldVY,r);
      } else {
        rigid(out,i,px,py,s.cx,s.cy,s.elbowX,s.elbowY,s.lower);
      }
      newWrist(s,px,py,out,i);
      return;
    }
    // Fillet the bend with a quadratic tangent to both rigid bones. A single
    // smooth centreline avoids kinks and keeps the outside elbow silhouette full.
    const t=(along+radius)/(2*radius),q=1-t;
    const srcX=s.cx+radius*(-q*q*s.ux+t*t*s.vx);
    const srcY=s.cy+radius*(-q*q*s.uy+t*t*s.vy);
    const toX=s.elbowX+radius*(-q*q*s.worldUX*s.upperProjection+t*t*s.worldVX);
    const toY=s.elbowY+radius*(-q*q*s.worldUY*s.upperProjection+t*t*s.worldVY);
    let ax=q*s.ux+t*s.vx,ay=q*s.uy+t*s.vy;
    let bx=q*s.worldUX+t*s.worldVX,by=q*s.worldUY+t*s.worldVY;
    const aLength=Math.hypot(ax,ay),bLength=Math.hypot(bx,by);
    ax/=aLength; ay/=aLength; bx/=bLength; by/=bLength;
    const dx=px-srcX,dy=py-srcY,slope=dx*ax+dy*ay;
    let cross=-dx*ay+dy*ax;
    // Inner skin compresses as the arm closes. Limiting the offset by the local
    // osculating radius prevents triangles reversing over the inside elbow.
    const winding=s.worldUX*s.worldVY-s.worldUY*s.worldVX;
    if(cross*winding>0) {
      const curvature=Math.abs(winding)/(2*radius*bLength**3);
      const bindCurve=Math.sign(winding)*(s.ux*s.vy-s.uy*s.vx)/(2*radius*aLength**3);
      const excess=Math.max(0,curvature-bindCurve);
      cross/=1+Math.abs(cross)*excess*4*t*q;
    }
    out[i]=toX+bx*slope-by*cross;
    out[i+1]=toY+by*slope+bx*cross;
  }
  // The two elbow paintings share the original wrist and sleeve UVs. Each
  // station connects a pair of inked edges across the bend. The crease rides
  // on a triangle between the two bones, while the shafts retain their girth.
  function drawnElbow(s,x,y,out,i) {
    if(!s.elbowMix||y<=506||y>=754)return;
    const key=s.elbowKey,station=(y-key.top)/key.step,k=Math.floor(station);
    const a=key.rows[k],b=key.rows[k+1],t=station-k;
    const left=mix(a[0],b[0],t),right=mix(a[1],b[1],t),u=(x-left)/Math.max(1,right-left);
    const dx=mix(mix(a[2],b[2],t),mix(a[4],b[4],t),u)-key.elbow[0];
    const dy=mix(mix(a[3],b[3],t),mix(a[5],b[5],t),u)-key.elbow[1];
    const [ux,uy,upperLength]=key.upper,[vx,vy,foreLength]=key.fore;
    const upperScale=s.l1*s.upperProjection/upperLength,foreScale=s.l2*s.projection/foreLength;
    const det=ux*vy-uy*vx;
    const upper=(dx*vy-dy*vx)*upperScale/det,fore=(ux*dy-uy*dx)*foreScale/det;
    let tx=upper*s.worldUX+fore*s.worldVX,ty=upper*s.worldUY+fore*s.worldVY;
    const distal=y>=590;
    const shaft=distal?smooth(636,730,y):1-smooth(505,549,y);
    if(shaft){
      const ax=distal?vx:ux,ay=distal?vy:uy;
      const wx=distal?s.worldVX:s.worldUX,wy=distal?s.worldVY:s.worldUY;
      const along=(dx*ax+dy*ay)*(distal?foreScale:upperScale),cross=(-dx*ay+dy*ax)*key.girth;
      tx=mix(tx,along*wx-cross*wy,shaft);ty=mix(ty,along*wy+cross*wx,shaft);
    }
    const w=s.elbowMix*smooth(506,576,y)*(1-smooth(710,754,y));
    out[i]=mix(out[i],s.elbowX+tx,w);out[i+1]=mix(out[i+1],s.elbowY+ty,w);
  }
  function seatWrist(s,x,y,out,i){
    if(!s.sleeveMix||(s.material!=='nearRelax'&&s.material!=='nearTurn'))return;
    const dx=x-s.wx,dy=y-s.wy,t=dx*s.vx+dy*s.vy;
    if(t<=-70)return;
    const across=dx*s.vy-dy*s.vx;
    const left=-18.8+.13*Math.min(0,t+8)+.11*Math.max(0,t);
    const right=12.5+.052*Math.min(0,t+6)+.30*Math.max(0,t);
    const front=s.material==='nearRelax'?-15.7:-15.0;
    const taper=Math.min(0,t+12);
    const q=across*(across<0?(front+.10*taper)/left:(14.2-.07*taper)/right);
    const angle=mix(s.v-Math.PI/2,s.cardRotation.a,smooth(-48,-12,t)),c=Math.cos(angle),sn=Math.sin(angle);
    const along=t*s.projection;
    const w=s.sleeveMix*smooth(-70,-21,t);
    out[i]=mix(out[i],s.wristX+c*q-sn*along,w);
    out[i+1]=mix(out[i+1],s.wristY+sn*q+c*along,w);
  }
  const sideOf={armFar:'far',handFar:'far',fingerFarA:'far',fingerFarB:'far',
    farCuff:'far',farWaveCuff:'far',farCharmAnchor:'far',armNear:'near',handNear:'near',fingerNearA:'near',fingerNearB:'near'};
  function apply(part,x,y,b,out,i) {
    const id=typeof part==='string'?part:part.id,card=cards[id],s=b?.[card?.side||sideOf[id]];
    if(!s) return false;
    const px=out[i],py=out[i+1];
    if(id==='armFar'||id==='armNear') {
      armSkin(s,x,y,px,py,out,i);
      const along=((x-s.cx)*s.axisX+(y-s.cy)*s.axisY)*s.axisScale;
      if(s.projection<1&&along>-130) {
        // Project the completed bend, including its rounded silhouette, on a
        // common view plane. A monotone projection keeps even a tightly bent
        // elbow from folding its triangles back over the inner skin crease.
        const dot=s.worldUX*s.worldVX+s.worldUY*s.worldVY;
        const onset=Math.max(8,-74*dot+8);
        const d=(out[i]-s.elbowX)*s.worldVX+(out[i+1]-s.elbowY)*s.worldVY;
        const depthLoss=(1-s.projection)*s.l2*Math.max(0,(d-onset)/(s.l2-onset))*smooth(-130,-66,along);
        out[i]-=depthLoss*s.worldVX;out[i+1]-=depthLoss*s.worldVY;
      }
      if(!s.far){drawnElbow(s,x,y,out,i);seatWrist(s,x,y,out,i);}
    } else if(card) {
      let palmX=px,palmY=py;
      if(id==='farWave') {
        // Fan the distal phalanges gently while the base of the palm stays whole.
        const distal=smooth(42,106,y-s.wy);
        const projection=smooth(0,74,y-s.wy)*s.raise;
        palmX=s.wx+(px-s.wx)*(1+.10*projection)*(1-(1-s.open)*.15*distal);
        palmY=s.wy+(py-s.wy)*(1+.07*projection)-2.5*(1-s.open)*distal;
      } else if(id==='nearOffer') {
        // A continuous painting carries the thumb web and all four fingers.
        const length=py-s.wy,tip=smooth(43,105,length),lateral=px-s.wx;
        palmX=s.wx+lateral*(1-(1-s.open)*.17*tip-(1-s.turn)*.12*smooth(3,56,length));
        // The two radial fingers lead an invitation, while the ring and
        // little finger remain on the cupped side of the palm. Follow the
        // oblique knuckle row in this drawing as it opens and settles.
        const knuckle=lateral-.76*Math.max(0,length-62);
        const radial=smooth(4,24,knuckle),ulnar=1-smooth(-9,7,knuckle);
        const thumb=smooth(23,43,lateral)*(1-smooth(53,67,length));
        const end=smooth(45,98,length),turn=s.turn-.5;
        palmX+=end*(2.2*radial*s.open-3.3*ulnar*(1-s.open))+
          thumb*(1.8*s.open+2.3*turn);
        palmY-=end*((1-s.open)*(2.4+3.2*ulnar)+1.7*ulnar)-
          thumb*turn*2.4;
        // The wrist bone lies to the thumb side of the painted forearm's
        // centreline. Carry that small offset through the heel of the palm.
        palmX-=5.7*(1-smooth(0,47,length));
        palmY-=tip*(1-s.open)*(3+4*(1-smooth(-15,16,lateral)));
      } else {
        // Both sides of the relaxed hands have real painted occlusion and pad
        // shading. Between those views project a shallow, round palm surface
        // around the forearm axis; its centre keeps depth as the edge rolls.
        const dx=px-s.wx,length=y-s.wy,base=smooth(0,33,length),tip=smooth(42,105,length);
        const turned=id==='farTurn'||id==='nearTurn';
        const angle=(s.far?-1:1)*clamp(s.roll-(turned?.83:0),-.95,.95)*.54*base;
        const radius=21+4*smooth(28,54,length)-11*tip;
        const depth=8.5*Math.exp(-.56*(dx/radius)**2)*(1-.42*tip);
        palmX=s.wx+dx*Math.cos(angle)+depth*Math.sin(angle);
        palmY-=tip*s.hand*(2.1+1.1*(1-smooth(-13,12,card.indexSide*dx)));
      }
      if(s.fingerA||s.fingerB) {
        const sign=card.indexSide;
        // In a cupped view the long index crosses in front of the short
        // fingers. Follow that inked line rather than a vertical UV split.
        const length=y-s.wy;
        let split=0;
        if(id==='nearOffer') split=7+clamp((length-40)*.11,0,6);
        // The hanging fingers curve across the wrist axis. Keep each
        // painted finger with its own control all the way to the tip.
        if(id==='farRelax') split=.49*Math.max(0,length-38);
        if(id==='nearRelax') split=-.35*Math.max(0,length-38);
        const side=sign*(px-s.wx-split),index=smooth(-6,9,side);
        const thumb=smooth(13,25,side),root=s.wy+mix(id==='nearOffer'?38:48,30,thumb);
        const bend=mix(s.fingerB,s.fingerA,index)*smooth(root,root+40,y);
        palmX+=sign*(.055-.11*index)*bend*(y-root);
        palmY-=bend*(4+5*(1-thumb));
      }
      // Each material changes on its edge-on frame. Both hands use a common
      // opaque side silhouette at the switch, including a matched finger length.
      const signed=s.far?s.wavePalm:s.offerPalm;
      const turning=signed===0?s.turnEdge:signed<.5?edgeProfile(s.turnPalm):0;
      const profile=Math.max(edgeProfile(s.replacement),edgeProfile(signed),turning);
      const nativeLength=card.length;
      const dx=px-s.wx,dy=py-s.wy;
      const relative=dy/nativeLength;
      const nearFront=id==='nearOffer'||id==='farWave';
      let transverse=dx;
      if(turning && !signed && dy>0 && wristRollSections[id]) {
        transverse=wristRollEdge(id,dx,dy,relative);
      }
      let lateral=transverse*mix(1,nearFront?.37:.39,smooth(-3,48,dy));
      if(profile && s.offerPalm>0 && palmCentres[id] && dy>0){
        const u=10*clamp(relative),key=Math.min(9,Math.floor(u)),centres=palmCentres[id];
        const mid=mix(centres[key],centres[key+1],u-key);
        const t=smooth(0,28,dy);
        lateral=(dx-mid*t)*mix(1,.34,t)-5.6*(1-t)-4.5*t*relative;
      }
      palmX=mix(palmX,s.wx+lateral,profile);
      palmY=mix(palmY,s.wy+relative*(s.far?105:96),profile*smooth(-4,38,dy));
      palmPoint(s,palmX,palmY,out,i,s.cardRotation);
      if(id==='nearOffer' && dy<0) {
        // Attach the proximal wrist painting edge-to-edge to the actual
        // deformed forearm. The old wrist is wider on the ulnar side, and
        // reaches a different axial distance when the forearm faces camera.
        const originalLeft=Math.min(-18.75,-21+.13*(dy+10));
        const originalRight=10+4.5*smooth(-27,0,dy);
        const nativeLeft=Math.max(-21.1,-15.1+.165*Math.min(0,dy+4));
        const nativeRight=Math.min(19.1,14.3-.15*Math.min(0,dy+8));
        const q=mix(originalLeft,originalRight,(dx-nativeLeft)/(nativeRight-nativeLeft));
        const bx=s.wx+s.vx*dy+s.vy*q,by=s.wy+s.vy*dy-s.vx*q;
        const u=(dx-nativeLeft)/(nativeRight-nativeLeft);
        const radius=14.7-.35*smooth(-34,0,dy);
        const side=(u*2-1)*radius-5.7,length=dy*mix(1,s.projection,.96);
        const twist=rotation(mix(s.v-Math.PI/2,s.cardRotation.a,smooth(-41,0,dy)));
        const wristX=s.wristX+twist.c*side+s.worldVX*length;
        const wristY=s.wristY+twist.s*side+s.worldVY*length;
        const blend=smooth(-48,-32,dy);
        out[i]=bx;out[i+1]=by;
        apply('armNear',bx,by,b,out,i);
        out[i]=mix(out[i],wristX,blend);out[i+1]=mix(out[i+1],wristY,blend);
      }
    } else if(id==='farCuff'||id==='farWaveCuff') {
      braceletPoint(id,s,px,py,out,i);
    } else if(id==='farCharmAnchor') clasp(s,out,i);
    else {
      palmPoint(s,px,py,out,i,s.handRotation);
      const profile=edgeProfile(s.replacement);
      if(profile) {
        const ux=s.far?-.900:.52,uy=Math.sqrt(1-ux*ux);
        const dx=px-s.wx,dy=py-s.wy,along=dx*ux+dy*uy,across=dx*uy-dy*ux;
        const thick=across*mix(1,.39,smooth(-3,48,along));
        const len=along*mix(1,s.far?105/129:96/87,smooth(-4,38,along));
        const r=s.cardRotation;
        out[i]=mix(out[i],s.wristX+r.c*thick-r.s*len,profile);
        out[i+1]=mix(out[i+1],s.wristY+r.s*thick+r.c*len,profile);
      }
    }
    return true;
  }
  // The elastic sits on the humerus. The flared end droops slightly towards
  // gravity when raised, without dragging the central bodice or either strap.
  function dress(id,x,y,b,out,i) {
    if(!id.startsWith('sleeve') || !b)return;
    const far=id.startsWith('sleeveFar'),arm=far?b.far:b.near;
    const t=Math.max(0,Math.min(1,(y-397)/154));
    const angle=arm.du*(1-.085*t*t);
    const c=Math.cos(angle),s=Math.sin(angle),dx=out[i]-arm.sx,dy=out[i+1]-arm.sy;
    out[i]=arm.sx+c*dx-s*dy;
    out[i+1]=arm.sy+s*dx+c*dy+Math.abs(arm.du)*6*t*t;
    if(arm.upperProjection<1){
      const loss=(1-arm.upperProjection)*(dx*arm.ux+dy*arm.uy);
      out[i]-=loss*arm.worldUX;out[i+1]-=loss*arm.worldUY;
    }
    if(arm.twist){
      const cross=dx*arm.uy-dy*arm.ux,twist=arm.twist*(.86-.36*t);
      const d=Math.sin(twist)*14*Math.exp(-.56*(cross/42)**2)+(Math.cos(twist)-1)*cross;
      out[i]+=arm.worldUY*d;out[i+1]-=arm.worldUX*d;
    }
    if(arm.sleeveMix){
      const m=arm.drawnSleeve,key=arm.sleeveAxis;
      const sx=m[0]*x+m[1]*y+m[2]-key.elbow[0],sy=m[3]*x+m[4]*y+m[5]-key.elbow[1];
      const [ux,uy,length]=key.upper;
      let along=(sx*ux+sy*uy)*arm.l1*arm.upperProjection/length,cross=(-sx*uy+sy*ux)*.61;
      // Seat the shirring across the full deltoid. The hanging lip is free
      // under gravity, so the adjustment falls away before the cuff opening.
      const elastic=1-smooth(-.74,-.23,along/(arm.l1*arm.upperProjection));
      along-=6*elastic;cross-=16*elastic;
      const tx=arm.elbowX+along*arm.worldUX-cross*arm.worldUY;
      const ty=arm.elbowY+along*arm.worldUY+cross*arm.worldUX;
      out[i]=mix(out[i],tx,arm.sleeveMix);out[i+1]=mix(out[i+1],ty,arm.sleeveMix);
    }
  }
  function edgeProfile(progress) {
    if(progress<=0||progress>=1) return 0;
    return smooth(.02,.43,progress)*(1-smooth(.57,.98,progress));
  }
  function opacity(id,b) {
    const card=cards[id];
    if(!b) return id==='farCuff'||id==='farWaveCuff'||id==='axillaFar'||card?0:1;
    const f=b.far,n=b.near;
    if(id==='axillaFar') return smooth(5*D,25*D,f.du);
    if(card) return Number(b[card.side].material===id);
    if(id==='farCuff') return Number(f.replacement>=.5 && braceletMix(f)<.5);
    if(id==='farWaveCuff') return Number(f.replacement>=.5 && braceletMix(f)>=.5);
    if(id==='handFar'||id==='fingerFarA'||id==='fingerFarB') return Number(f.replacement<.5);
    if(id==='handNear'||id==='fingerNearA'||id==='fingerNearB') return Number(n.replacement<.5);
    return 1;
  }
  function layers(list) {
    const original=list.filter(p=>!cards[p.id]&&p.id!=='farCuff'&&p.id!=='farWaveCuff'),byId=new Map(list.map(p=>[p.id,p]));
    function insert(last,ids) {
      const end=original.findIndex(p=>p.id===last);
      if(end>=0) original.splice(end+1,0,...ids.map(id=>byId.get(id)).filter(Boolean));
    }
    insert('fingerFarA',['farRelax','farTurn','farWave','farCuff','farWaveCuff']);
    insert('fingerNearA',['nearRelax','nearTurn','nearOffer']);
    return original;
  }
  function anchor(name,b,out=[0,0]) {
    const s=name==='grip'||name==='near'||name==='nearWrist'?b.near:b.far;
    if(name==='charm') {
      clasp(s,out);
    } else if(name==='hands'||name==='grip') {
      const x=s.far?79:644,y=s.far?739:816,original=[0,0];
      palmPoint(s,x,y,original,0,s.handRotation);
      palmPoint(s,s.wx,s.wy+48,out,0,s.cardRotation);
      out[0]=mix(original[0],out[0],s.replacement);out[1]=mix(original[1],out[1],s.replacement);
    } else {out[0]=s.wristX;out[1]=s.wristY;}
    return out;
  }
  window.PortraitArms={prepare,apply,dress,layers,opacity,anchor};
})();
