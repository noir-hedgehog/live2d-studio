// Lighting shared by both renderers. The caster is sampled in deformed model
// space. Its shadow is written only into the receiving leg's original alpha.
(() => {
  'use strict';
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  function smooth(a,b,v) { const t=clamp((v-a)/(b-a)); return t*t*(3-2*t); }
  function canvas(w,h) {
    const c=document.createElement('canvas'); c.width=w; c.height=h; return c;
  }
  function leg(part,side,cloth) {
    const {width:w,height:h,ctx}=part;
    const image=ctx.getImageData(0,0,w,h);
    const source=canvas(w,h); source.getContext('2d').putImageData(image,0,0);
    const sw=Math.max(3,Math.ceil(w/7)),sh=Math.max(3,Math.ceil(h/7));
    const shade=canvas(sw,sh),sc=shade.getContext('2d'),mask=sc.createImageData(sw,sh);
    // Fixed barycentric attachment for each texel of the receiver's light map.
    const vertices=new Uint32Array(sw*sh*3),weights=new Float32Array(sw*sh*3);
    const coveredAtRest=new Float32Array(sw*sh);
    const clothGrid=cloth && {x:cloth.x,y:cloth.y,w:cloth.width,h:cloth.height,step:1};
    for(let y=0;y<sh;y++) for(let x=0;x<sw;x++) {
      const u=(x+.5)/sw*part.cols,v=(y+.5)/sh*part.rows;
      const ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy;
      const i=iy*(part.cols+1)+ix,j=i+part.cols+2,k=3*(y*sw+x);
      vertices[k]=2*i;vertices[k+1]=2*(fx>=fy?i+1:j-1);vertices[k+2]=2*j;
      weights[k]=1-Math.max(fx,fy);weights[k+1]=Math.abs(fx-fy);weights[k+2]=Math.min(fx,fy);
      if(clothGrid){
        const px=part.x+(x+.5)/sw*w,py=part.y+(y+.5)/sh*h;
        coveredAtRest[y*sw+x]=soft(clothGrid,cloth.alpha,px-12,py-34,12);
      }
    }
    return {part,side,image,source,sw,sh,shade,sc,mask,vertices,weights,coveredAtRest};
  }

  // These diffuse colours were already painted into the two legs. Estimate
  // their difference from the interior paint in matching anatomical sections.
  // The near leg has a shorter projected shin; the shoe uses its own range.
  function section(y,part,bone) {
    const k=bone.knee[1],a=bone.ankle[1];
    return y<k ? (y-k)/(k-bone.hip[1]) : y<a ? (y-k)/(a-k) : 1+(y-a)/(part.y+part.height-a);
  }
  // The two kneecaps have similarly light paint even though one calf is in
  // shadow. Treat the cap's highlight as local skin colour, independently of
  // the exposure that changes when one leg passes the other.
  function kneeSkin(t) {
    return smooth(-.51,-.18,t)*(1-smooth(.10,.25,t));
  }
  // Diffuse coefficient of the two normals spanning a cylindrical limb. The
  // light is above, to the left and in front of the character. The difference
  // from the bind pose keeps the brushwork and highlights in the illustration.
  function normalLight(a,b) {
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
    const xy=Math.hypot(x,y)||1,xyz=Math.hypot(x,y,z)||1;
    return [(-.46*y+.45*x)/xy,(.46*x*z+.45*y*z+.765*xy*xy)/(xy*xyz)];
  }
  function limbNormals(target,bone) {
    target.cross=new Float32Array(target.sw*target.sh);
    target.facing=new Float32Array(target.cross.length);
    target.kneeMix=new Float32Array(target.sh);
    target.kneeSkin=new Float32Array(target.sh);
    target.shoeMix=new Float32Array(target.sh);
    target.bindNormals=[normalLight(bone.hip,bone.knee),normalLight(bone.knee,bone.ankle)];
    const {part,sw,sh}=target;
    for(let j=0;j<sh;j++){
      const y=Math.min(part.height-1,Math.floor((j+.5)/sh*part.height));
      let left=part.width,right=0;
      for(let x=0;x<part.width;x++)if(part.alpha[y*part.width+x]>112){left=Math.min(left,x);right=x;}
      target.kneeMix[j]=smooth(bone.knee[1]-52,bone.knee[1]+64,y+part.y);
      target.kneeSkin[j]=kneeSkin(section(y+part.y,part,bone));
      target.shoeMix[j]=smooth(bone.ankle[1]+8,bone.ankle[1]+93,y+part.y);
      for(let i=0;i<sw;i++) {
        const u=clamp(2*((i+.5)*part.width/sw-left)/Math.max(1,right-left)-1,-1,1);
        target.cross[j*sw+i]=u;
        target.facing[j*sw+i]=Math.sqrt(Math.max(0,1-u*u));
      }
    }
  }
  function rowColors(target,bone) {
    const {image,part}=target,binSize=.065,count=46,start=-.92;
    const bins=Array.from({length:count},()=>[[],[],[]]);
    for(let y=0;y<part.height;y+=3){
      const bin=bins[clamp(Math.floor((section(part.y+y,part,bone)-start)/binSize),0,count-1)];
      for(let x=1;x<part.width-1;x+=3) {
        const i=4*(y*part.width+x),p=image.data;
        if(p[i+3]<250) continue;
        for(let c=0;c<3;c++)bin[c].push(p[i+c]);
      }
    }
    const key=bins.map(channels=>channels[0].length>8 ? channels.map(channel=>{
      channel.sort((a,b)=>a-b);return channel[Math.floor(.61*(channel.length-1))];
    }):null);
    return t=>{
      const coordinate=(t-start)/binSize-.5;
      let color=[0,0,0],total=0;
      for(let i=Math.max(0,Math.floor(coordinate)-2);i<=Math.min(count-1,Math.ceil(coordinate)+2);i++) {
        const w=Math.max(0,2.45-Math.abs(i-coordinate));
        if(!key[i]||!w)continue;
        total+=w;for(let c=0;c<3;c++)color[c]+=w*key[i][c];
      }
      return total?color.map(c=>c/total):null;
    };
  }
  function oppositePlate(target,bone,lit,unlit,image=target.image) {
    const {part,side}=target,w=part.width,h=part.height;
    const plate=canvas(w,h),ctx=plate.getContext('2d'),out=ctx.createImageData(w,h);
    out.data.set(image.data);
    const base=image===target.image ? target.source.getContext('2d').createImageData(w,h) : null;
    if(base)base.data.set(image.data);
    const calfFront=lit(.27),calfBack=unlit(.27);
    // RGB plate for a source-atop exposure adjustment. Coverage always comes
    // from the original drawing, including the partially transparent edge.
    for(let i=3;i<out.data.length;i+=4)if(out.data[i])out.data[i]=255;
    for(let y=0;y<h;y++) {
      const t=section(part.y+y,part,bone),front=lit(t),rear=unlit(t);
      if(!front||!rear)continue;
      const shoe=smooth(1.00,1.14,t);
      const amount=front.map((f,c)=>clamp(f-rear[c],0,mix([36,51,48][c],[27,30,30][c],shoe)));
      const skin=kneeSkin(t);
      const missing=amount.map((d,c)=>calfFront&&calfBack?
        skin*Math.max(0,.38*clamp(calfFront[c]-calfBack[c],0,[36,51,48][c])-d):0);
      const frontGain=Math.max(...amount);
      for(let x=0;x<w;x++) {
        const i=4*(y*w+x);
        if(!image.data[i+3])continue;
        // Retain crease ink, buckles and silver highlights as material detail.
        const lum=.23*image.data[i]+.60*image.data[i+1]+.17*image.data[i+2];
        const paint=smooth(42,153,lum)* (1-.45*shoe*smooth(223,249,lum));
        // Keep the signed brushwork, including the crease either side of the
        // patella. Only pale skin gets the peach undertone of the nearby limb.
        const warm=skin*paint*(1-smooth(19,49,image.data[i]-image.data[i+1]));
        // If the warm channel reaches the top of the display range first,
        // attenuate the whole light gain rather than clipping red alone.
        const gain=skin&&side==='near'?mix(1,clamp((255-image.data[i]+1.5*warm)/
          Math.max(1,paint*frontGain)),skin):1;
        for(let c=0;c<3;c++){
          const pigment=image.data[i+c]-warm*[1.5,8,13][c];
          if(base)base.data[i+c]=pigment-(side==='near'?missing[c]*paint:0);
          out.data[i+c]=pigment+(side==='near'?gain*amount[c]:-amount[c]-missing[c])*paint;
        }
      }
    }
    if(base)target.source.getContext('2d').putImageData(base,0,0);
    ctx.putImageData(out,0,0);return plate;
  }

  // Rasterise alpha, not the mesh rectangle. Inspect only world cells that
  // can cast onto the two legs. The hem also uses the moving registered UV
  // texture during release, so the changing ruffle becomes the caster.
  function raster(part,grid,alpha) {
    const {p,data}=alpha,pos=part.positions,uv=part.uv,indices=part.indices;
    const {w,h,x:ox,y:oy,step}=grid,field=grid.field;
    field.fill(0);
    if(!part.opacity)return field;
    for(let k=0;k<indices.length;k+=3) {
      const a=indices[k]*2,b=indices[k+1]*2,c=indices[k+2]*2;
      const ax=(pos[a]-ox)/step,ay=(pos[a+1]-oy)/step;
      const bx=(pos[b]-ox)/step,by=(pos[b+1]-oy)/step,cx=(pos[c]-ox)/step,cy=(pos[c+1]-oy)/step;
      const top=Math.max(0,Math.ceil(Math.min(ay,by,cy))),bottom=Math.min(h-1,Math.floor(Math.max(ay,by,cy)));
      const left=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),right=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)));
      if(bottom<top||right<left)continue;
      const abx=bx-ax,aby=by-ay,acx=cx-ax,acy=cy-ay,det=abx*acy-aby*acx;
      if(Math.abs(det)<1e-6)continue;
      const ua=uv[a]*p.width,va=uv[a+1]*p.height;
      const ub=uv[b]*p.width-ua,vb=uv[b+1]*p.height-va,uc=uv[c]*p.width-ua,vc=uv[c+1]*p.height-va;
      for(let y=top;y<=bottom;y++) for(let x=left;x<=right;x++) {
        const t=((x-ax)*acy-(y-ay)*acx)/det,s=(abx*(y-ay)-aby*(x-ax))/det;
        if(t<-.0001||s<-.0001||s+t>1.0001)continue;
        const tx=clamp(Math.floor(ua+t*ub+s*uc),0,p.width-1);
        const ty=clamp(Math.floor(va+t*vb+s*vc),0,p.height-1);
        const i=y*w+x;
        field[i]=Math.max(field[i],data[(ty*p.width+tx)*alpha.stride+alpha.channel]*part.opacity);
      }
    }
    return field;
  }
  function sample(grid,field,x,y) {
    const gx=(x-grid.x)/grid.step,gy=(y-grid.y)/grid.step;
    const ix=Math.floor(gx),iy=Math.floor(gy);
    if(ix<0||iy<0||ix>=grid.w-1||iy>=grid.h-1)return 0;
    const i=iy*grid.w+ix;
    return mix(mix(field[i],field[i+1],gx-ix),mix(field[i+grid.w],field[i+grid.w+1],gx-ix),gy-iy)/255;
  }
  function soft(grid,field,x,y,r) {
    // A compact disk integrator avoids contour stair-stepping at the edge of
    // the cast shadow while keeping the broad penumbra of a raised skirt.
    return .28*sample(grid,field,x,y)+.18*(sample(grid,field,x-r,y-r*.4)
      +sample(grid,field,x+r,y+r*.4)+sample(grid,field,x-r*.35,y+r)+sample(grid,field,x+r*.35,y-r));
  }
  const raw=part=>({p:part,data:part.alpha,stride:1,channel:0});
  function clothAlpha(state,part){
    const t=part.releaseBlend || 0;
    if(t===0||!part.releaseAlpha)return raw(part);
    if(t===1)return {p:part,data:part.releaseAlpha,stride:1,channel:0};
    const key=Math.round(64*t);
    if(key!==state.hemKey){
      const ctx=state.hemCtx;
      ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
      ctx.drawImage(part.surface,0,0,ctx.canvas.width,ctx.canvas.height);
      state.hemMask={p:ctx.canvas,data:ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data,stride:4,channel:3};
      state.hemKey=key;
    }
    return state.hemMask;
  }

  function update(state,pose) {
    const b=pose.spine?.balance,s=pose.spine;
    if(!b || !s.far?.bind || !s.near?.bind)return;
    const {far,near,cloth}=state;
    if(!far.opposite) {
      const lit=rowColors(far,s.far.bind),dark=rowColors(near,s.near.bind);
      for(const target of [far,near]){
        const bone=s[target.side].bind,part=target.part;
        target.opposite=oppositePlate(target,bone,lit,dark);
        if(part.toeImage){
          const c=canvas(part.width,part.height).getContext('2d');
          c.drawImage(part.toeImage,0,0,part.width,part.height);
          target.toeOpposite=oppositePlate(target,bone,lit,dark,c.getImageData(0,0,part.width,part.height));
        }
        limbNormals(target,bone);
      }
    }
    const depth=b.far.soleZ-b.near.soleZ,front=depth>=0?far:near,behind=front===far?near:far;
    // Cache sub-pixel changes, but always recompute immediately on a manual
    // edit, a depth crossover, or a newly registered skirt silhouette.
    const opening=clamp((pose.puff||0)*.40+(pose.brim||0)*.60);
    let signature=31*Math.round(depth*.25)+Math.round(opening*56);
    signature=31*signature+Math.round((b.far.heelAngle||0)*2);
    signature=31*signature+Math.round((b.near.heelAngle||0)*2);
    for(const side of [b.far,b.near])for(const joint of [side.hip3D,side.knee3D,side.ankle3D]) {
      if(joint)signature=(Math.imul(signature,31)+Math.round(joint[2]*.45))|0;
    }
    for(const part of [far.part,near.part,cloth]) {
      if(!part)continue;
      signature=Math.imul(signature,31)+Math.round(part.opacity*100)|0;
      const v=part.positions;
      for(let i=0;i<v.length;i+=22){
        signature=(Math.imul(signature,31)+Math.round(v[i]*.38))|0;
        signature=(Math.imul(signature,31)+Math.round(v[i+1]*.38))|0;
      }
    }
    signature=(Math.imul(signature,31)+Math.round((cloth?.releaseBlend||0)*64))|0;
    if(signature===state.signature)return;
    state.signature=signature;
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const receiver of [far,near]) {
      const p=receiver.part.positions;
      for(let i=0;i<p.length;i+=2){minX=Math.min(minX,p[i]);maxX=Math.max(maxX,p[i]);minY=Math.min(minY,p[i+1]);maxY=Math.max(maxY,p[i+1]);}
    }
    const grid=state.grid,step=grid.step;
    grid.x=Math.floor((minX-63)/step)*step;grid.y=Math.floor((minY-79)/step)*step;
    grid.w=2+Math.ceil((maxX+30-grid.x)/step);grid.h=2+Math.ceil((maxY+24-grid.y)/step);
    const n=grid.w*grid.h;
    if(state.capacity<n){
      state.capacity=Math.ceil(n/2048)*2048;
      state.frontMask=new Uint8Array(state.capacity);
      state.skirtMask=new Uint8Array(state.capacity);
    }
    grid.field=state.frontMask;raster(front.part,grid,raw(front.part));
    if(cloth){grid.field=state.skirtMask;raster(cloth,grid,clothAlpha(state,cloth));}
    const exchanged=1-smooth(-32,45,depth),spacing=smooth(4,88,Math.abs(depth));
    for(const target of [far,near]) {
      const {part,mask,sc,shade,vertices,weights}=target,ctx=part.ctx;
      const p=part.positions,rear=target===behind;
      const bone=s[target.side].bind,joints=b[target.side],rest=target.bindNormals;
      // The rear calf moves out from the body shadow before it passes the
      // supporting ankle. Restore diffuse light with forward and lateral travel.
      const forward=(joints.ankle3D?.[2]??bone.ankle[2])-bone.ankle[2];
      const sideways=joints.sole && bone.sole ? Math.abs(joints.sole[0]-bone.sole[0]) : 0;
      const exposed=target===near ? .55*smooth(2,62,forward)*smooth(2,44,sideways):0;
      const change=Math.max(exchanged,exposed);
      const thigh=normalLight(joints.hip3D||bone.hip,joints.knee3D||bone.knee);
      const shin=normalLight(joints.knee3D||bone.knee,joints.ankle3D||bone.ankle);
      const heel=joints.heelAngle||0,shoePitch=Math.sin(heel*Math.PI/180);
      // As the ruffle fans out it moves away from the thighs: only a softer
      // fraction of the overhead light is blocked at any one receiver texel.
      const hemOpacity=mix(rear?.32:.30,rear?.135:.105,opening);
      const hemSoftness=mix(rear?11:7,rear?33:29,opening);
      let sideDelta=0,facingDelta=0,shoe=0,knee=0;
      for(let i=0;i<mask.data.length;i+=4) {
        const index=i>>2;
        if(index%target.sw===0){
          const row=Math.floor(index/target.sw),t=target.kneeMix[row];
          shoe=target.shoeMix[row]*shoePitch;
          knee=target.kneeSkin[row];
          sideDelta=mix(thigh[0]-rest[0][0],shin[0]-rest[1][0],t);
          facingDelta=mix(thigh[1]-rest[0][1],shin[1]-rest[1][1],t);
        }
        const k=3*index,a=vertices[k],c=vertices[k+1],d=vertices[k+2];
        const x=p[a]*weights[k]+p[c]*weights[k+1]+p[d]*weights[k+2];
        const y=p[a+1]*weights[k]+p[c+1]*weights[k+1]+p[d+1]*weights[k+2];
        const legShadow=rear?spacing*.30*soft(grid,state.frontMask,x-14-13*spacing,y-9-9*spacing,5+3*spacing):0;
        // The hem casts down and to the right from a soft upper-left light.
        const coverage=cloth && cloth.opacity>0 ? soft(grid,state.skirtMask,x-(rear?14:10),y-(rear?38:29),hemSoftness) : 0;
        const hemShadow=hemOpacity*coverage*(1-.12*knee);
        // Skin newly uncovered by the flounce also receives warm reflected
        // light. The rest silhouette restricts the fill to the former shadow.
        const reflected=.17*opening*(cloth?.opacity||0)*Math.max(0,target.coveredAtRest[index]-coverage);
        const diffuse=.38*(sideDelta*target.cross[index]+facingDelta*target.facing[index])
          -shoe*(.115*target.facing[index]-.045*target.cross[index]);
        const density=1-(1-legShadow)*(1-hemShadow)-diffuse-reflected;
        const light=density<0;
        const warm=opening*hemShadow/Math.max(.001,legShadow+hemShadow);
        // Reflected light is attenuated in the green and blue channels by
        // the skin. Keeping that hue in the contact shadow avoids a jump
        // from a grey band to a white spot as the ruffle rises.
        mask.data[i]=light?255:91+35*warm+23*knee;
        mask.data[i+1]=light?246-22*knee:66+23*warm+9*knee;
        mask.data[i+2]=light?236-32*knee:83+12*warm-7*knee;
        mask.data[i+3]=Math.round(255*clamp(Math.abs(density)));
      }
      sc.putImageData(mask,0,0);
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,part.width,part.height);
      ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.drawImage(target.source,0,0);
      if(change>0){ctx.globalAlpha=change;ctx.globalCompositeOperation='source-atop';ctx.drawImage(target.opposite,0,0);}
      const toeKey=smooth(3.2,21,heel);
      if(toeKey>0 && target.toeOpposite){
        // Blend the registered raised-heel drawing using the same front/back
        // exposures as the original shoe. Keep the source alpha at its edge.
        const oppositeWeight=toeKey*change,w=part.width,top=Math.max(0,Math.floor(bone.ankle[1]-part.y-46)),h=part.height-top;
        ctx.globalCompositeOperation='source-atop';
        if(oppositeWeight<1){ctx.globalAlpha=toeKey*(1-change)/(1-oppositeWeight);ctx.drawImage(part.toeImage,0,top,w,h,0,top,w,h);}
        if(oppositeWeight>0){ctx.globalAlpha=oppositeWeight;ctx.drawImage(target.toeOpposite,0,top,w,h,0,top,w,h);}
      }
      ctx.globalAlpha=1;ctx.globalCompositeOperation='source-atop';
      ctx.drawImage(shade,0,0,part.width,part.height);
      ctx.restore();part.dirty=true;
    }
  }
  function create(parts){
    const get=id=>parts.find(p=>p.id===id);
    const f=get('legFar'),n=get('legNear'),cloth=get('skirt');
    if(!f||!n)return null;
    const state={far:leg(f,'far',cloth),near:leg(n,'near',cloth),cloth,grid:{step:5},capacity:0};
    if(cloth)state.hemCtx=canvas(Math.ceil(cloth.width/4),Math.ceil(cloth.height/4)).getContext('2d',{willReadFrequently:true});
    return pose=>update(state,pose);
  }
  // The software path samples each screen pixel once. Drawing independently
  // antialiased clips on adjacent shoe triangles can leave hairlines or double
  // the alpha of the fine sandal straps. Cache the lit source and reuse the
  // receiver-sized patch; offscreen legs require no allocation or sampling.
  const software=new WeakMap();
  function drawCanvas(display,part,pass,view,opacity) {
    const p=part.positions,uv=part.uv,idx=part.indices;
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(let i=0;i<p.length;i+=2) {
      minX=Math.min(minX,p[i]);maxX=Math.max(maxX,p[i]);minY=Math.min(minY,p[i+1]);maxY=Math.max(maxY,p[i+1]);
    }
    const x0=Math.max(0,Math.floor(view.x+minX*view.scale)),y0=Math.max(0,Math.floor(view.y+minY*view.scale));
    const w=Math.min(view.width,Math.ceil(view.x+maxX*view.scale))-x0;
    const h=Math.min(view.height,Math.ceil(view.y+maxY*view.scale))-y0;
    if(w<=0||h<=0)return;
    let state=software.get(part);
    if(!state){state={};software.set(part,state);}
    const lod=Math.min(3,Math.max(0,Math.floor(Math.log2(1/view.scale)+.25)));
    const sourceChanged=!state.source||part.dirty||lod!==state.lod;
    if(sourceChanged) {
      if(lod===0)state.source=part.ctx.getImageData(0,0,part.width,part.height);
      else{
        const sw=Math.max(1,Math.ceil(part.width/(2**lod))),sh=Math.max(1,Math.ceil(part.height/(2**lod)));
        if(!state.small||state.small.canvas.width!==sw||state.small.canvas.height!==sh)state.small=canvas(sw,sh).getContext('2d',{willReadFrequently:true});
        state.small.clearRect(0,0,sw,sh);state.small.drawImage(part.surface,0,0,sw,sh);
        state.source=state.small.getImageData(0,0,sw,sh);
      }
      state.lod=lod;part.dirty=false;
    }
    // A planted leg can reuse the resolved patch while another limb moves.
    // Translation by an integer device pixel only changes the destination.
    const ox=view.x-x0-.5,oy=view.y-y0-.5;
    let reusable=!sourceChanged && state.geometry && state.lastW===w && state.lastH===h &&
      state.ox===ox && state.oy===oy && state.scale===view.scale && state.start===pass.start && state.count===pass.count;
    if(reusable)for(let i=0;i<p.length;i++)if(state.geometry[i]!==p[i]){reusable=false;break;}
    if(reusable){
      display.globalAlpha=opacity;display.drawImage(state.ctx.canvas,0,0,w,h,x0,y0,w,h);display.globalAlpha=1;
      return;
    }
    if(!state.patch||state.patch.width<w||state.patch.height<h) {
      const mw=Math.ceil(w/64)*64,mh=Math.ceil(h/64)*64;
      state.ctx=canvas(mw,mh).getContext('2d');state.patch=state.ctx.createImageData(mw,mh);
    }
    const {width:sw,height:sh,data:tex}=state.source;
    const {width:stride,data:out}=state.patch;
    for(let y=0;y<h;y++)out.fill(0,4*y*stride,4*(y*stride+w));
    for(let k=pass.start;k<pass.start+pass.count;k+=3){
      const a=idx[k]*2,b=idx[k+1]*2,c=idx[k+2]*2;
      const ax=ox+p[a]*view.scale,ay=oy+p[a+1]*view.scale;
      const bx=ox+p[b]*view.scale,by=oy+p[b+1]*view.scale,cx=ox+p[c]*view.scale,cy=oy+p[c+1]*view.scale;
      const lx=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),rx=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)));
      const ty=Math.max(0,Math.ceil(Math.min(ay,by,cy))),by2=Math.min(h-1,Math.floor(Math.max(ay,by,cy)));
      if(rx<lx||by2<ty)continue;
      const abx=bx-ax,aby=by-ay,acx=cx-ax,acy=cy-ay,det=abx*acy-aby*acx;
      if(Math.abs(det)<1e-8)continue;
      const dbx=acy/det,dby=-acx/det,dcx=-aby/det,dcy=abx/det;
      const u0=uv[a]*sw-.5,v0=uv[a+1]*sh-.5;
      const ub=(uv[b]-uv[a])*sw,vb=(uv[b+1]-uv[a+1])*sh;
      const uc=(uv[c]-uv[a])*sw,vc=(uv[c+1]-uv[a+1])*sh;
      for(let y=ty;y<=by2;y++){
        let wb=(lx-ax)*dbx+(y-ay)*dby,wc=(lx-ax)*dcx+(y-ay)*dcy;
        for(let x=lx;x<=rx;x++,wb+=dbx,wc+=dcx){
          if(wb<-.00001||wc<-.00001||wb+wc>1.00001)continue;
          const u=clamp(u0+ub*wb+uc*wc,0,sw-1),v=clamp(v0+vb*wb+vc*wc,0,sh-1);
          const ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy;
          const j0=4*(iy*sw+ix),j1=ix+1<sw?j0+4:j0;
          const line=iy+1<sh?4*sw:0,j2=j0+line,j3=j1+line;
          let q0=(1-fx)*(1-fy),q1=fx*(1-fy),q2=(1-fx)*fy,q3=fx*fy;
          const off=4*(y*stride+x),aa=tex[j0+3],ab=tex[j1+3],ac=tex[j2+3],ad=tex[j3+3];
          if((aa&ab&ac&ad)===255)out[off+3]=255;
          else{
            q0*=aa;q1*=ab;q2*=ac;q3*=ad;
            const alpha=q0+q1+q2+q3;out[off+3]=alpha;
            if(alpha<.5)continue;
            const inverse=1/alpha;q0*=inverse;q1*=inverse;q2*=inverse;q3*=inverse;
          }
          for(let c=0;c<3;c++)out[off+c]=tex[j0+c]*q0+tex[j1+c]*q1+tex[j2+c]*q2+tex[j3+c]*q3;
        }
      }
    }
    state.ctx.putImageData(state.patch,0,0,0,0,w,h);
    if(!state.geometry)state.geometry=new Float32Array(p.length);
    state.geometry.set(p);
    Object.assign(state,{lastW:w,lastH:h,ox,oy,scale:view.scale,start:pass.start,count:pass.count});
    display.globalAlpha=opacity;display.drawImage(state.ctx.canvas,0,0,w,h,x0,y0,w,h);display.globalAlpha=1;
  }
  window.PortraitLegLight={create,drawCanvas};
})();
