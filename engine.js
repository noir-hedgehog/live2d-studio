// A small textured-mesh player. Positions are in the rig's bind-pose coordinate system.
(() => {
  'use strict';

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const sourceScript=typeof document!=='undefined' && document.currentScript?.src;
  const modelVersion=sourceScript && new URL(sourceScript).searchParams.get('v');
  async function loadBitmap(src) {
    const image = new Image();
    image.src = modelVersion && src.startsWith('model/') ? src+'?v='+encodeURIComponent(modelVersion) : src;
    await image.decode();
    return image;
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function preparePart(description, image, software, alternate) {
    const { x, y, width, height } = description;
    const surface = makeCanvas(width, height);
    const ctx = surface.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, width, height);
    if (description.clipPath) {
      ctx.save();
      ctx.translate(-x,-y);
      ctx.globalCompositeOperation='destination-in';
      ctx.fill(new Path2D(description.clipPath));
      ctx.restore();
    }
    if(description.alphaBand) {
      const [start,full,end,stop]=description.alphaBand;
      const band=ctx.createLinearGradient(0,start-y,0,stop-y);
      band.addColorStop(0,'transparent');
      band.addColorStop((full-start)/(stop-start),'black');
      band.addColorStop((end-start)/(stop-start),'black');
      band.addColorStop(1,'transparent');
      ctx.save();ctx.globalCompositeOperation='destination-in';
      ctx.fillStyle=band;ctx.fillRect(0,0,width,height);ctx.restore();
    }
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const alpha = new Uint8Array(width * height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[4*i+3];
    let releaseAlpha;
    if (alternate) {
      const alternateCtx=makeCanvas(width,height).getContext('2d');
      alternateCtx.drawImage(alternate,0,0,width,height);
      const color=alternateCtx.getImageData(0,0,width,height).data;
      releaseAlpha=Uint8Array.from(alpha,(_,i)=>color[4*i+3]);
    }
    const cols = Math.max(1, Math.ceil(description.cols * (software ? .65 : 1)));
    const rows = Math.max(1, Math.ceil(description.rows * (software ? .65 : 1)));
    const rest = new Float32Array((cols+1)*(rows+1)*2);
    const uv = new Float32Array(rest.length);
    // The moving lip can cover texels that were transparent in the original
    // sleeve. Keep its UV domain available throughout the in-between drawings.
    const changingLip=Boolean(description.bindSrc||description.liftSrc) || description.id==='sleeveFar'||description.id==='sleeveFarInner';
    const triangles = [];
    let upperCount=0;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const a = j*(cols+1)+i;
        uv[2*a] = i/cols;
        uv[2*a+1] = j/rows;
        rest[2*a] = x+width*i/cols;
        rest[2*a+1] = y+height*j/rows;
        if (i === cols || j === rows) continue;
        const left = Math.floor(i*width/cols), right = Math.ceil((i+1)*width/cols);
        const top = Math.floor(j*height/rows), bottom = Math.ceil((j+1)*height/rows);
        let visible = changingLip;
        for (let py = top; py < bottom && !visible; py++) {
          for (let px = left; px < right && !visible; px++) visible = alpha[py*width+px] > 0 || (releaseAlpha && releaseAlpha[py*width+px] > 0);
        }
        if (visible) {
          triangles.push(a, a+1, a+cols+2, a, a+cols+2, a+cols+1);
          if (description.earlyPass && y+(j+.5)*height/rows<description.earlyPass.splitY) upperCount=triangles.length;
        }
      }
    }
    return { ...description, cols, rows, image, surface, ctx, alpha, releaseAlpha, alternate, rest, uv, opacity:1,
      upperCount, changingLip, positions: rest.slice(), indices: new Uint16Array(triangles) };
  }

  // A soft footprint and a tighter contact patch share the same projected
  // ground plane as the toe constraint. Both render before the character.
  function groundParts(software) {
    const texture=makeCanvas(96,96),ctx=texture.getContext('2d');
    const gradient=ctx.createRadialGradient(48,48,0,48,48,48);
    for(const [t,a] of [[0,1],[.35,.77],[.69,.26],[1,0]]) {
      gradient.addColorStop(t,'rgba(78,60,67,'+a+')');
    }
    ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
    return ['soft','contact'].flatMap(type=>['far','near'].map(side=>
      preparePart({id:type+'Shadow'+side,x:0,y:0,width:96,height:96,cols:1,rows:1,ground:{type,side}},
        texture,software)));
  }
  function placeShadow(part,balance) {
    const {type,side}=part.ground,leg=balance[side],tight=type==='contact';
    const height=leg.clearance,heel=clamp(leg.heelAngle/32,0,1);
    const rear=clamp(-leg.heelAngle/3,0,1)*(tight?1:.43);
    const x=leg.sole[0]-(tight?0:18)+(.17+.83*rear)*(leg.heel[0]-leg.sole[0]);
    const y=leg.groundY+(leg.heelGroundY-leg.groundY)*rear-(tight?3:9);
    const width=leg.shoeScale*(tight?34-9*heel:89+height*.35);
    const depth=tight?6.2-1.6*heel:16+height*.17;
    part.opacity=(tight?.27:.18)*Math.exp(-height/(tight?5:67));
    for(let i=0;i<part.rest.length;i+=2) {
      const u=part.rest[i]/48-1,v=part.rest[i+1]/48-1;
      part.positions[i]=x+u*width;
      part.positions[i+1]=y+v*depth+u*(tight?1.4:3.8);
    }
  }

  // A mesh can draw one set of rows behind an occluder and the rest at its
  // normal depth. Both passes share vertices, UVs and a single texture.
  function paintOrder(parts) {
    const order=[];
    const split=parts.map(p=>p.earlyPass && parts.some(q=>q.id===p.earlyPass.before));
    parts.forEach((part,index)=>{
      parts.forEach((p,i)=>{
        if (split[i] && p.earlyPass.before===part.id) order.push({i,start:0,count:p.upperCount});
      });
      const start=split[index]?part.upperCount:0;
      order.push({i:index,start,count:part.indices.length-start});
    });
    const far=order.findIndex(pass=>parts[pass.i].id==='legFar');
    const near=order.findIndex(pass=>parts[pass.i].id==='legNear');
    const orders={normal:order};
    if(far>=0 && near>=0){
      const reversed=order.slice();
      [reversed[far],reversed[near]]=[reversed[near],reversed[far]];
      orders.legFar=far>near?order:reversed;
      orders.legNear=near>far?order:reversed;
    }
    // The chest flap gradually comes in front of the receding sleeve.
    // Its front-facing neighbour stays in front of the same flap.
    for (const [leg,passes] of Object.entries(orders)) {
      const named=id=>passes.find(p=>parts[p.i].id===id);
      const left=named('sleeveFar'),right=named('sleeveNear'),collar=named('neckline');
      if(!left||!right||!collar)continue;
      for(const [side,back,front] of [['left',right,left],['right',left,right]]){
        const variant=passes.filter(p=>p!==front && p!==back);
        const pos=variant.indexOf(collar)+1;
        variant.splice(pos,0,back,{...collar,cover:true},front);
        orders[leg+'/'+side]=variant;
      }
    }
    return orders;
  }

  function renderDepth(orders,frontLeg,chest){
    const leg=orders[frontLeg]?frontLeg:'normal';
    const t=clamp((Math.abs(chest)-.055)/.31,0,1);
    const side=chest>0?'left':'right';
    return {passes:t?orders[leg+'/'+side]||orders[leg]:orders[leg],cover:t*t*(3-2*t)};
  }

  // Invert the currently displayed triangle. On a raised hand or moving skirt
  // the original texture coordinates can be well outside the tapped point.
  function hitPart(part, x, y) {
    if (part.ground || part.opacity*255<=64) return false;
    const { positions: p, rest, indices } = part;
    for (let i=0; i<indices.length; i+=3) {
      const a=2*indices[i], b=2*indices[i+1], c=2*indices[i+2];
      const ax=p[a], ay=p[a+1];
      const bx=p[b]-ax, by=p[b+1]-ay, cx=p[c]-ax, cy=p[c+1]-ay;
      const det=bx*cy-cx*by;
      if (Math.abs(det)<1e-6) continue;
      const u=((x-ax)*cy-(y-ay)*cx)/det;
      const v=(bx*(y-ay)-by*(x-ax))/det;
      if (u<0 || v<0 || u+v>1) continue;
      const px=Math.floor(rest[a]+(rest[b]-rest[a])*u+(rest[c]-rest[a])*v-part.x);
      const py=Math.floor(rest[a+1]+(rest[b+1]-rest[a+1])*u+(rest[c+1]-rest[a+1])*v-part.y);
      if (px<0 || py<0 || px>=part.width || py>=part.height) continue;
      const index=py*part.width+px;
      const opacity=part.alpha[index];
      const release=part.releaseBlend || 0;
      const coverage=part.changingLip ? part.ctx.getImageData(px,py,1,1).data[3] : release===0 ? opacity : release===1 ? part.releaseAlpha[index] :
        part.ctx.getImageData(px,py,1,1).data[3];
      if (coverage*part.opacity>64) return true;
    }
    return false;
  }

  const vertex = `
    attribute vec2 aPosition;
    attribute vec2 aUV;
    uniform vec2 uScale;
    uniform vec2 uOrigin;
    varying vec2 vUV;
    void main() {
      gl_Position = vec4(aPosition * uScale + uOrigin, 0.0, 1.0);
      vUV = aUV;
    }`;
  const fragment = `
    precision mediump float;
    uniform sampler2D uImage;
    uniform float uOpacity;
    varying vec2 vUV;
    void main() { gl_FragColor = texture2D(uImage, vUV) * uOpacity; }`;

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  class GLRenderer {
    constructor(gl, parts) {
      this.gl = gl;
      this.order=paintOrder(parts);
      this.mipmaps = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      const program = this.program = gl.createProgram();
      const vs = this.mipmaps ? '#version 300 es\n' + vertex.replaceAll('attribute ', 'in ').replace('varying ', 'out ') : vertex;
      const fs = this.mipmaps ? '#version 300 es\n' + fragment.replace('varying ', 'in ')
        .replace('void main()', 'out vec4 pixel;\nvoid main()').replace('gl_FragColor', 'pixel').replace('texture2D', 'texture') : fragment;
      const shaders = [compile(gl,gl.VERTEX_SHADER,vs), compile(gl,gl.FRAGMENT_SHADER,fs)];
      shaders.forEach(shader => gl.attachShader(program, shader));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      shaders.forEach(shader => gl.deleteShader(shader));
      gl.useProgram(program);
      this.scale = gl.getUniformLocation(program,'uScale');
      this.origin = gl.getUniformLocation(program,'uOrigin');
      this.opacity = gl.getUniformLocation(program,'uOpacity');
      this.position = gl.getAttribLocation(program,'aPosition');
      this.uv = gl.getAttribLocation(program,'aUV');
      gl.enableVertexAttribArray(this.position);
      gl.enableVertexAttribArray(this.uv);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.clearColor(0,0,0,0);
      const buffer = (target, data, usage) => {
        const id = gl.createBuffer();
        gl.bindBuffer(target, id);
        gl.bufferData(target, data, usage);
        return id;
      };
      const anisotropic=gl.getExtension('EXT_texture_filter_anisotropic')||gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      const samples=anisotropic?Math.min(8,gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT)):1;
      this.resources = parts.map(part => {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        // A tightly folded elbow compresses along the crease while its outline
        // stays full size. Isotropic mipmaps bleed ink out into the air there.
        const skin=part.parentArt?.id||part.id;
        const joint=part.shoulderSkin||part.liftSrc||skin==='armNear'||skin==='armFar';
        const mipmaps=this.mipmaps&&(!joint||Boolean(anisotropic));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        if(joint&&anisotropic)gl.texParameterf(gl.TEXTURE_2D,anisotropic.TEXTURE_MAX_ANISOTROPY_EXT,samples);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,part.detailImage||part.surface);
        if (mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
        return { texture, mipmaps, position: buffer(gl.ARRAY_BUFFER,part.positions,gl.DYNAMIC_DRAW),
          uv: buffer(gl.ARRAY_BUFFER,part.uv,gl.STATIC_DRAW),
          indices: buffer(gl.ELEMENT_ARRAY_BUFFER,part.indices,gl.STATIC_DRAW) };
      });
    }
    render(parts, view, frontLeg, chest=0) {
      const gl = this.gl;
      gl.viewport(0,0,view.width,view.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(this.scale,2*view.scale/view.width,-2*view.scale/view.height);
      gl.uniform2f(this.origin,2*view.x/view.width-1,1-2*view.y/view.height);
      const depth=renderDepth(this.order,frontLeg,chest);
      depth.passes.forEach(({i,start,count,cover}) => {
        const part=parts[i],r=this.resources[i];
        if (part.opacity===0 || !count) return;
        gl.uniform1f(this.opacity,part.opacity*(cover?depth.cover:1));
        gl.bindTexture(gl.TEXTURE_2D,r.texture);
        if (part.dirty) {
          gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,part.surface);
          if (r.mipmaps) gl.generateMipmap(gl.TEXTURE_2D);
          part.dirty = false;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER,r.position);
        gl.bufferSubData(gl.ARRAY_BUFFER,0,part.positions);
        gl.vertexAttribPointer(this.position,2,gl.FLOAT,false,0,0);
        gl.bindBuffer(gl.ARRAY_BUFFER,r.uv);
        gl.vertexAttribPointer(this.uv,2,gl.FLOAT,false,0,0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,r.indices);
        gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,start*2);
      });
    }
    destroy() {
      const gl = this.gl;
      for (const r of this.resources) {
        [r.position,r.uv,r.indices].forEach(buffer => gl.deleteBuffer(buffer));
        gl.deleteTexture(r.texture);
      }
      gl.deleteProgram(this.program);
    }
  }

  // Canvas 2D fallback maps each triangular patch by its local affine basis.
  // A narrow subpixel overlap avoids antialias gaps between adjacent patches.
  class CanvasRenderer {
    constructor(ctx,parts) { this.ctx = ctx; this.order=paintOrder(parts); }
    render(parts, view, frontLeg, chest=0) {
      const display = this.ctx;
      display.setTransform(1,0,0,1,0,0);
      display.clearRect(0,0,view.width,view.height);
      const leftEdge=(-view.x-2)/view.scale, rightEdge=(view.width-view.x+2)/view.scale;
      const topEdge=(-view.y-2)/view.scale, bottomEdge=(view.height-view.y+2)/view.scale;
      const depth=renderDepth(this.order,frontLeg,chest);
      for (const pass of depth.passes) {
        const part=parts[pass.i];
        const opacity=part.opacity*(pass.cover?depth.cover:1);
        if (opacity===0 || !pass.count) continue;
        let ctx=display;
        // Composite each fading mesh once so overlapping triangle edges cannot darken.
        const legPass=part.id==='legFar' || part.id==='legNear';
        if (legPass && window.PortraitLegLight?.drawCanvas) {
          window.PortraitLegLight.drawCanvas(display,part,pass,view,opacity);
          continue;
        }
        if (opacity<1 || legPass) {
          if (!this.fade || this.fade.canvas.width!==view.width || this.fade.canvas.height!==view.height) {
            this.fade=makeCanvas(view.width,view.height).getContext('2d');
          }
          ctx=this.fade;
          ctx.clearRect(0,0,view.width,view.height);
          // Adjacent triangles share the same antialiased skin outline. On the
          // isolated leg layer replace that sample rather than adding it twice.
          ctx.globalCompositeOperation=legPass?'copy':'source-over';
        }
        const { positions, rest, indices } = part;
        const source=part.detailImage||part.surface;
        const density=source.width/part.width;
        for (let i=pass.start; i<pass.start+pass.count; i+=3) {
          const a=indices[i]*2, b=indices[i+1]*2, c=indices[i+2]*2;
          const x0=positions[a], y0=positions[a+1];
          const x1=positions[b], y1=positions[b+1], x2=positions[c], y2=positions[c+1];
          if (Math.max(x0,x1,x2)<leftEdge || Math.min(x0,x1,x2)>rightEdge ||
              Math.max(y0,y1,y2)<topEdge || Math.min(y0,y1,y2)>bottomEdge) continue;
          const u0=rest[a]-part.x, v0=rest[a+1]-part.y;
          const ub=rest[b]-rest[a], vb=rest[b+1]-rest[a+1];
          const uc=rest[c]-rest[a], vc=rest[c+1]-rest[a+1];
          const det=ub*vc-uc*vb;
          const m11=((x1-x0)*vc-(x2-x0)*vb)/det;
          const m12=((y1-y0)*vc-(y2-y0)*vb)/det;
          const m21=((x2-x0)*ub-(x1-x0)*uc)/det;
          const m22=((y2-y0)*ub-(y1-y0)*uc)/det;
          // Offset the three edge lines by equal device-pixel distance. A
          // centroid expansion barely covers the long edges of narrow cells.
          const winding=(x1-x0)*(y2-y0)-(y1-y0)*(x2-x0)>0?1:-1;
          const edge0=winding/(Math.hypot(x1-x0,y1-y0)||1);
          const edge1=winding/(Math.hypot(x2-x1,y2-y1)||1);
          const edge2=winding/(Math.hypot(x0-x2,y0-y2)||1);
          const nx0=(y1-y0)*edge0,ny0=(x0-x1)*edge0;
          const nx1=(y2-y1)*edge1,ny1=(x1-x2)*edge1;
          const nx2=(y0-y2)*edge2,ny2=(x2-x0)*edge2;
          const pad=.8/view.scale;
          const bump0=pad/Math.max(.09,1+nx2*nx0+ny2*ny0);
          const bump1=pad/Math.max(.09,1+nx0*nx1+ny0*ny1);
          const bump2=pad/Math.max(.09,1+nx1*nx2+ny1*ny2);
          ctx.save();
          ctx.setTransform(view.scale,0,0,view.scale,view.x,view.y);
          ctx.beginPath();
          ctx.moveTo(x0+(nx2+nx0)*bump0,y0+(ny2+ny0)*bump0);
          ctx.lineTo(x1+(nx0+nx1)*bump1,y1+(ny0+ny1)*bump1);
          ctx.lineTo(x2+(nx1+nx2)*bump2,y2+(ny1+ny2)*bump2);
          ctx.closePath();
          ctx.clip();
          ctx.transform(m11,m12,m21,m22,x0-m11*u0-m21*v0,y0-m12*u0-m22*v0);
          const left=Math.max(0,Math.floor(Math.min(u0,u0+ub,u0+uc)-2));
          const top=Math.max(0,Math.floor(Math.min(v0,v0+vb,v0+vc)-2));
          const w=Math.min(part.width,Math.ceil(Math.max(u0,u0+ub,u0+uc)+2))-left;
          const h=Math.min(part.height,Math.ceil(Math.max(v0,v0+vb,v0+vc)+2))-top;
          ctx.drawImage(source,left*density,top*density,w*density,h*density,left,top,w,h);
          ctx.restore();
        }
        if (ctx!==display) {
          ctx.globalCompositeOperation='source-over';
          display.globalAlpha=opacity;
          display.drawImage(ctx.canvas,0,0);
          display.globalAlpha=1;
        }
      }
    }
    destroy() {}
  }

  class PortraitEngine {
    static async create(canvas, options = {}) {
      const model = options.model || window.CHARACTER_MODEL;
      const rig = options.rig || window.PortraitRig;
      const layers=rig.layers ? rig.layers(model.parts) : model.parts;
      const cache=new Map();
      const bitmap=src=>{
        if (!src) return null;
        if (!cache.has(src)) cache.set(src,loadBitmap(src));
        return cache.get(src);
      };
      const keys=model===window.CHARACTER_MODEL?window.PortraitHeadKeys:null;
      const images=await Promise.all(layers.map(p=>{
        const sources=keys?.sources[p.id];
        return Promise.all([bitmap(p.src),bitmap(p.releaseSrc),bitmap(sources?.left),bitmap(sources?.right),
          bitmap(sources?.up),bitmap(sources?.down),bitmap(p.toeSrc),bitmap(p.offerSrc),bitmap(p.bindSrc),bitmap(p.detailSrc),
          bitmap(p.elbowUpSrc),bitmap(p.elbowDownSrc),bitmap(p.liftSrc)]);
      }));
      const attributes = {alpha:true,antialias:true,premultipliedAlpha:true};
      const gl = canvas.getContext('webgl2',attributes) || canvas.getContext('webgl',attributes);
      const parts=layers.map((p,i)=>{
        const [image,alternate,left,right,up,down,toe,offer,bind,detail,elbowUp,elbowDown,lift]=images[i];
        const part=preparePart(p,image,!gl,alternate);
        if(bind)part.bindImage=bind;
        if(detail)part.detailImage=detail;
        if(lift)part.liftImage=lift;
        if(left && right) keys.init(part,left,right,up,down);
        if(toe) part.toeImage=toe;
        if(offer){
          const base=makeCanvas(part.width,part.height);
          base.getContext('2d').drawImage(part.surface,0,0);
          part.offerArt={base,offer,elbowUp,elbowDown,key:0,elbowLevel:0,revision:0};
        }
        return part;
      });
      if(model===window.CHARACTER_MODEL && rig===window.PortraitRig) parts.unshift(...groundParts(!gl));
      return new PortraitEngine(canvas, model, rig, parts, gl, options);
    }
    constructor(canvas, model, rig, parts, gl, options) {
      this.canvas = canvas;
      this.model = model;
      this.rig = rig;
      this.parts = parts;
      this.motion = new rig.Motion();
      this.liveFace = window.PortraitLiveFace ? new window.PortraitLiveFace.LiveFace() : null;
      this.captureActive = false;
      this.idleEnabled = true;
      this.idleAmplitude = .35;
      this.motion.setIdle?.(this.idleEnabled);
      this.motion.setIdleAmplitude?.(this.idleAmplitude);
      this.renderer = gl ? new GLRenderer(gl,parts) : new CanvasRenderer(canvas.getContext('2d'),parts);
      this.rendererType = gl ? 'WebGL' : 'Canvas 2D';
      this.facePart = parts.find(p => p.id === 'head');
      this.headKeyParts=parts.filter(p=>p.headKeys);
      this.offerParts=parts.filter(p=>p.offerArt);
      if (this.facePart && !this.facePart.headKeys) window.initFace?.(this.facePart.surface,this.facePart);
      this.skirtPart=parts.find(p=>p.id==='skirt' && p.alternate);
      if (this.skirtPart) window.PortraitCloth.init(this.skirtPart,this.skirtPart.alternate);
      this.lightLegs=window.PortraitLegLight?.create(parts);
      this.lightGarment=window.PortraitGarment?.create(parts);
      this.onFrame = options.onFrame;
      this.zoom = this.displayZoom = 1;
      this.cameraViews = rig.views || {full:{cx:model.width/2, cy:model.height/2, width:model.width+18, height:model.height}};
      this.position = {x:0,y:0};
      this.viewName = 'full';
      this.camera = {...this.cameraViews.full};
      this.cameraMoving = false;
      this.focusPoint=new Float64Array(2);
      const landmark=(id,x,y)=>[parts.find(p=>p.id===id),x,y];
      this.landmarks={face:landmark('head',420,194),hands:landmark('handFar',79,739),
        grip:landmark('handNear',644,816),feet:landmark('legNear',451,1480),
        charm:landmark('handFar',135,735)};
      this.tracking = this.playing = true;
      this.last = null;
      this.accumulated=0;
      this.take=null;
      this.frameId = null;
      this.events = new AbortController();
      const opt = {signal:this.events.signal};
      canvas.addEventListener('pointerdown',event => {
        if (event.isPrimary) this.press = { x:event.clientX, y:event.clientY, dragged:false };
      },opt);
      canvas.addEventListener('pointermove',event => {
        if (event.isPrimary && this.press && event.buttons) {
          if (Math.hypot(event.clientX-this.press.x,event.clientY-this.press.y)>8) this.press.dragged=true;
        }
        if (!this.tracking) return;
        const point = this.point(event);
        const focus = this.rig.gazeOrigin || {x:this.model.width*.5, y:this.model.height*.16};
        const gaze=this.focusPoint;
        if (this.facePart && this.pose) this.rig.deform(this.facePart,focus.x,focus.y,this.pose,gaze,0);
        else { gaze[0]=focus.x; gaze[1]=focus.y; }
        this.motion.look = { active:true, x:clamp((point.x-gaze[0])/(this.model.width*.48),-1,1),
          y:clamp((point.y-gaze[1])/(this.model.height*.29),-1,1) };
      },opt);
      const releaseLook = () => { this.motion.look.active = false; };
      canvas.addEventListener('pointerleave',releaseLook,opt);
      canvas.addEventListener('pointercancel',releaseLook,opt);
      canvas.addEventListener('pointerup',event => {
        if (event.pointerType !== 'mouse') releaseLook();
      },opt);
      canvas.addEventListener('click',event => {
        const dragged = this.press?.dragged;
        this.press = null;
        if (dragged) return;
        const {x,y} = this.point(event);
        if (!this.parts.some(part => hitPart(part,x,y))) return;
        if (!this.playing) this.setPlaying(true);
        this.trigger('hello');
      },opt);
      canvas.addEventListener('webglcontextlost',event => {
        event.preventDefault();
        this.lost = true;
        this.suspend();
      },opt);
      canvas.addEventListener('webglcontextrestored',() => {
        this.renderer = new GLRenderer(gl,parts);
        this.lost = false;
        this.last = null;
        this.render();
        this.schedule();
      },opt);
      document.addEventListener('visibilitychange',() => {
        if (document.hidden) this.suspend();
        else this.schedule();
      },opt);
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
      window.addEventListener('resize',() => this.resize(),opt);
      this.pose = this.motion.step(0);
      this.resize();
      this.schedule();
    }
    point(event) {
      const rect=this.canvas.getBoundingClientRect(), v=this.view;
      return {x:((event.clientX-rect.left)*v.width/rect.width-v.x)/v.scale,
        y:((event.clientY-rect.top)*v.height/rect.height-v.y)/v.scale};
    }
    layout() {
      const {canvas,camera} = this;
      const scale = Math.min(canvas.width/camera.width,canvas.height/camera.height)*this.displayZoom;
      const x = canvas.width*(.5+(this.position?.x||0))-camera.cx*scale;
      const y = canvas.height*(.5+(this.position?.y||0))-camera.cy*scale;
      this.view={width:canvas.width,height:canvas.height,scale,x,y};
    }
    setPosition(x,y) {
      if(!Number.isFinite(x)||!Number.isFinite(y))throw new TypeError('Position must be finite');
      this.position={x:clamp(x,-.7,.7),y:clamp(y,-.7,.7)};
      this.layout();this.render();this.schedule();
    }
    cameraGoal() {
      const goal=this.cameraViews[this.viewName];
      const armCapture=this.trackedPose?.gesture?.capture;
      if(this.viewName==='upper' && (armCapture?.nearUpper || armCapture?.farUpper)) {
        // The portrait window fills its height. Give extended hands room
        // without backing away when they already fit the normal waist shot.
        const pose=this.trackedPose,{width,height}=this.canvas;
        const scale=Math.min(width/goal.width,height/goal.height)*this.zoom;
        if(scale>0) {
          const roomW=width/scale,roomH=height/scale;
          let left=goal.cx-roomW/2,right=left+roomW,top=goal.cy-roomH/2,bottom=top+roomH;
          for(const near of [false,true]) {
            const limb=near?pose.bones.arms.near:pose.bones.arms.far,pt=this.focusPoint;
            this.rig.deform({id:near?'armNear':'armFar'},limb.cx,limb.cy,pose,pt,0);
            left=Math.min(left,pt[0]-26);right=Math.max(right,pt[0]+26);
            top=Math.min(top,pt[1]-26);bottom=Math.max(bottom,pt[1]+26);
            if(this.rig.landmark(near?'grip':'hands',pose,pt)) {
              // The grip anchor is in the palm; an open hand reaches about
              // 80 artwork pixels beyond it. Leave air around the fingertips.
              const handMargin=118;
              left=Math.min(left,pt[0]-handMargin);right=Math.max(right,pt[0]+handMargin);
              top=Math.min(top,pt[1]-handMargin);bottom=Math.max(bottom,pt[1]+handMargin);
            }
          }
          const fit=Math.max((right-left)/roomW,(bottom-top)/roomH);
          return {width:goal.width*fit,height:goal.height*fit,
            cx:clamp(goal.cx,right-roomW*fit/2,left+roomW*fit/2),cy:top+roomH*fit/2};
        }
      }
      const balance=this.pose?.spine?.balance;
      if(this.viewName==='feet' && balance) {
        // A moving toe can cross either side of the old single-ankle closeup.
        // Frame both shoes, the knees above them, and the receiving floor.
        let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
        for(const leg of [balance.far,balance.near]) {
          const pad=42*leg.shoeScale;
          left=Math.min(left,leg.knee[0]-49,leg.ankle[0]-pad,leg.heel[0]-pad,leg.sole[0]-pad,leg.range[0]);
          right=Math.max(right,leg.knee[0]+49,leg.ankle[0]+pad,leg.heel[0]+pad,leg.sole[0]+pad,leg.range[1]);
          top=Math.min(top,leg.knee[1]-115);
          bottom=Math.max(bottom,leg.groundY+37);
        }
        left-=21;right+=21;
        const width=Math.max(goal.width,right-left),height=Math.max(goal.height,bottom-top);
        const centre=goal.cx+Math.abs(balance.support)*((left+right)*.5-goal.cx);
        return {cx:clamp(centre,right-width*.5,left+width*.5),
          cy:clamp(goal.cy,bottom-height*.5,top+height*.5),width,height};
      }
      const target=this.landmarks?.[this.viewName];
      if (!target || !this.pose) return goal;
      const [part,x,y]=target;
      const point=this.focusPoint;
      if (!this.rig.landmark?.(this.viewName,this.pose,point)) {
        if (!part) return goal;
        this.rig.deform(part,x,y,this.pose,point,0);
      }
      return {...goal,cx:goal.cx+point[0]-x,cy:goal.cy+point[1]-y};
    }
    animateCamera(dt) {
      const goal = this.cameraGoal();
      const blend = 1-Math.exp(-12*dt);
      let moving = false;
      for (const key of ['cx','cy','width','height']) {
        this.camera[key] += (goal[key]-this.camera[key])*blend;
        if (Math.abs(goal[key]-this.camera[key]) < .2) this.camera[key] = goal[key];
        else moving = true;
      }
      this.cameraMoving = moving;
      this.displayZoom += (this.zoom-this.displayZoom)*blend;
      if (Math.abs(this.zoom-this.displayZoom)<.001) this.displayZoom=this.zoom;
      this.layout();
    }
    resize() {
      const rect=this.canvas.getBoundingClientRect();
      const dpr=Math.min(window.devicePixelRatio || 1,2.5);
      const w=Math.max(1,Math.round(rect.width*dpr)), h=Math.max(1,Math.round(rect.height*dpr));
      if (this.canvas.width!==w) this.canvas.width=w;
      if (this.canvas.height!==h) this.canvas.height=h;
      this.layout();
      this.render();
    }
    render() {
      if (this.lost || !this.pose) return;
      this.applyFaceTracking();
      const face=this.pose.face, head=this.facePart;
      for(const part of this.headKeyParts)window.PortraitHeadKeys.draw(part,this.pose);
      if (head && !head.headKeys && window.drawFace) {
        const key=Object.values(face).map(n=>Math.round(n*120)).join('/');
        if (key!==this.faceKey) {
          this.faceKey=key;
          head.ctx.clearRect(0,0,head.width,head.height);
          head.ctx.drawImage(head.image,0,0,head.width,head.height);
          head.ctx.save();
          head.ctx.translate(-head.x,-head.y);
          window.drawFace(head.ctx,face);
          head.ctx.restore();
          head.dirty=true;
        }
      }
      if (this.skirtPart) {
        this.skirtPart.releaseBlend=this.pose.release;
        window.PortraitCloth.draw(this.skirtPart,this.pose);
      }
      for (const part of this.parts) {
        if(part.ground) {placeShadow(part,this.pose.spine.balance);continue;}
        part.opacity=clamp(this.rig.opacity?.(part.id,this.pose) ?? 1,0,1);
        if (!part.opacity) continue;
        for (let i=0; i<part.rest.length; i+=2) {
          this.rig.deform(part,part.rest[i],part.rest[i+1],this.pose,part.positions,i);
        }
      }
      for(const part of this.offerParts) {
        const art=part.offerArt,arm=this.pose.bones.arms.near,amount=arm.offer;
        const showWrist=arm.material==='nearOffer';
        const key=Math.round(48*amount*amount*(3-2*amount));
        const elbowLevel=arm.elbowMix&&art.elbowUp&&art.elbowDown?arm.elbowSign*Math.round(48*arm.elbowMix):0;
        const wristLevel=(arm.material==='nearRelax'||arm.material==='nearTurn')?Math.round(48*(arm.sleeveMix||0)):0;
        if(key===art.key&&elbowLevel===art.elbowLevel&&wristLevel===art.wristLevel&&showWrist===art.showWrist)continue;
        art.key=key;art.elbowLevel=elbowLevel;art.wristLevel=wristLevel;art.showWrist=showWrist;art.revision++;
        const c=part.ctx;
        c.save();c.clearRect(0,0,part.width,part.height);c.drawImage(art.base,0,0);
        c.globalCompositeOperation='source-atop';c.globalAlpha=key/48;
        c.drawImage(art.offer,0,0);
        if(elbowLevel){
          c.globalAlpha=Math.abs(elbowLevel)/48;
          c.drawImage(elbowLevel>0?art.elbowUp:art.elbowDown,0,0);
        }
        if(showWrist){
          // The invitation artwork runs past the wrist crease into the
          // forearm. Remove the concealed old wrist, including its outline.
          if(!art.wristMask){
            const x=arm.wx-part.x,y=arm.wy-part.y;
            art.wristMask=c.createLinearGradient(x-46*arm.vx,y-46*arm.vy,x-35*arm.vx,y-35*arm.vy);
            art.wristMask.addColorStop(0,'transparent');art.wristMask.addColorStop(1,'black');
          }
          c.globalCompositeOperation='destination-out';c.globalAlpha=1;
          c.fillStyle=art.wristMask;c.fillRect(0,0,part.width,part.height);
        }
        if(wristLevel){
          if(!art.handOverlap){
            const x=arm.wx-part.x,y=arm.wy-part.y;
            art.handOverlap=c.createLinearGradient(x-8*arm.vx,y-8*arm.vy,x-arm.vx,y-arm.vy);
            art.handOverlap.addColorStop(0,'transparent');art.handOverlap.addColorStop(1,'black');
          }
          c.globalCompositeOperation='destination-out';c.globalAlpha=wristLevel/48;
          c.fillStyle=art.handOverlap;c.fillRect(0,0,part.width,part.height);
        }
        c.restore();part.dirty=true;
      }
      this.lightGarment?.(this.pose);
      this.lightLegs?.(this.pose);
      this.renderer.render(this.parts,this.view,this.pose.spine?.balance?.frontLeg,this.pose.spine?.chestSin);
      this.onFrame?.({time:this.motion.time,playing:this.playing,take:this.take && {
        name:this.take.name,age:Math.min(this.rig.clips[this.take.name].duration,this.motion.time-this.take.start)
      }});
    }
    schedule() {
      if (this.frameId!==null || this.lost || this.disposed || document.hidden) return;
      if (!this.playing && this.displayZoom===this.zoom && !this.cameraMoving && !this.faceTracker?.active && !this.bodyTracker?.active && !this.liveFace?.active) return;
      this.frameId=requestAnimationFrame(now => {
        this.frameId=null;
        const dt=this.last===null ? 0 : Math.min((now-this.last)/1000,.12);
        this.last=now;
        if (this.playing) this.advance(dt);
        if (this.cameraMoving || this.displayZoom!==this.zoom || this.viewName!=='full') this.animateCamera(dt);
        this.render();
        this.schedule();
      });
    }
    suspend() {
      cancelAnimationFrame(this.frameId);
      this.frameId=null;
      this.last=null;
    }
    setPlaying(value) {
      this.playing=Boolean(value);
      this.suspend();
      this.render();
      this.schedule();
    }
    setStrength(value) { this.motion.strength=clamp(Number(value),0,1); this.updateTake('strength',this.motion.strength); }
    setTracking(value) {
      this.tracking=Boolean(value);
      if (!this.tracking) this.motion.look.active=false;
    }
    setFaceLandmarks(points,options={}) {
      if(this.disposed || !window.PortraitFaceTracking || !this.rig.withFaceTracking)return false;
      if(!this.faceTracker && !points)return false;
      this.faceTracker??=new window.PortraitFaceTracking.Tracker();
      const accepted=this.faceTracker.push(points,options);
      this.schedule();
      return accepted;
    }
    calibrateFace() { return this.faceTracker?.calibrate()??false; }
    stopFaceTracking() {
      this.faceTracker?.stop();
      this.schedule();
    }
    setBodyTrackingGroups(groups={}) {
      this.bodyGroups={torso:true,arms:true,...this.bodyGroups,...groups};
      this.bodyTracker?.setGroups(this.bodyGroups);
      if(this.bodyTracker)this.schedule();
    }
    setBodyLandmarks(points,options={}) {
      if(this.disposed || !window.PortraitBodyTracking || !this.rig.withBodyTracking)return false;
      if(!this.bodyTracker){
        if(!points)return false;
        this.bodyTracker=new window.PortraitBodyTracking.Tracker();
        this.bodyTracker.setGroups(this.bodyGroups);
      }
      const accepted=this.bodyTracker.push(points,options);
      this.schedule();
      return accepted;
    }
    getBodyTrackingStatus(){return this.bodyTracker?.status()??{torso:false,arms:false,near:false,far:false};}
    calibrateBody(){return this.bodyTracker?.calibrate()??false;}
    stopBodyTracking(){this.bodyTracker?.stop();this.schedule();}
    setCaptureActive(value) {
      this.captureActive=Boolean(value);
      this.motion.captureActive=this.captureActive;
    }
    setIdle(value) {
      this.idleEnabled=Boolean(value);
      this.motion.setIdle(this.idleEnabled);
      this.updateTake('setIdle',this.idleEnabled);
      this.schedule();
    }
    setIdleAmplitude(value) {
      this.motion.setIdleAmplitude(value);
      this.idleAmplitude=value;
      this.updateTake('setIdleAmplitude',value);
      this.schedule();
    }
    setExpression(name,options={}) {
      if(!this.liveFace)throw new Error('Load live-face.js before creating the player');
      this.liveFace.setExpression(name,options);this.schedule();
    }
    clearExpression() { this.liveFace?.clear();this.schedule(); }
    setSpeech(value) { this.liveFace?.setSpeech(value);this.schedule(); }
    applyFaceTracking(now=performance.now()) {
      if(!this.faceTracker&&!this.bodyTracker&&!this.liveFace)return;
      // Keep capture out of motion checkpoints, including when the timeline
      // is paused and the same source frame is painted for each camera sample.
      const base=this.pose===this.trackedPose?this.untrackedPose:this.pose;
      const body=this.bodyTracker?.sample(now);
      const captured=this.rig.withBodyTracking?.(base,body)??base;
      const face=this.faceTracker?.sample(now);
      this.untrackedPose=base;
      let live=this.rig.withFaceTracking?.(captured,face)??captured;
      if(this.liveFace)live={...live,face:this.liveFace.apply(live.face,now)};
      if(body?.farUpper){
        const dt=this.bodySwing?(now-this.bodySwing.time)/1000:0;
        if(!this.bodySwing||dt>.35)this.bodySwing={pendant:null};
        this.bodySwing.time=now;
        this.motion.swingPendant.call(this.bodySwing,live,clamp(dt,0,.09));
        live.charm=base.charm+(live.charm-base.charm)*body.farUpper.weight;
      }else this.bodySwing=null;
      this.pose=this.trackedPose=live;
    }
    setView(name) {
      if (!this.cameraViews[name]) return;
      this.viewName = name;
      this.zoom = 1;
      this.cameraMoving = true;
      this.schedule();
    }
    setPart(name, value) {
      if (!Number.isFinite(Number(value))) return;
      this.motion.setPart(name,clamp(Number(value),0,1),!this.playing);
      this.updateTake('setPart',name,Number(value));
      this.pose = this.motion.step(0);
      this.render();
    }
    setPosture(name,value) {
      if (name==='support' && Number(value)===0) {
        // Selecting the drawing is an explicit whole-pose command, including
        // when a different action is paused on one of its keyframes.
        this.take=null;
        this.accumulated=0;
        this.motion.setPosture(name,0,true);
        this.pose=this.motion.step(0);
        if (!this.cameraMoving) {this.camera={...this.cameraGoal()};this.layout();}
        this.render();
        return;
      }
      this.editPose('setPosture',name,value);
    }
    setJoint(name,value) { this.editPose('setJoint',name,value); }
    setHandle(name,x,y) {
      this.motion.setHandle(name,x,y);
      this.updateTake('setHandle',name,x,y);
      this.pose=this.motion.step(0);
      this.render();
    }
    editPose(method,name,value) {
      if (!Number.isFinite(Number(value))) return;
      this.motion[method](name,Number(value),!this.playing);
      this.updateTake(method,name,Number(value));
      this.pose=this.motion.step(0);
      if (!this.playing && !this.cameraMoving) {
        this.camera={...this.cameraGoal()};
        this.layout();
      }
      this.render();
    }
    setZoom(value) { this.zoom=clamp(Number(value),1,3.5); this.schedule(); }
    stopActions() {
      for(const entry of this.motion.player.active.values())entry.fade=this.motion.time;
      this.motion.player.repeats.clear();this.take=null;this.setPlaying(true);
    }
    trigger(action) {
      if(!this.rig.clips?.[action] || typeof this.motion.clone!=='function') {
        this.motion.trigger?.(action);
        return;
      }
      const repeat=this.motion.player.active.get(action)?.fade===null;
      this.motion.trigger(action);
      if(!repeat || this.take?.name!==action) this.beginTake(action);
    }
    beginTake(name,resetClock=true) {
      const base=this.motion.clone();
      this.take={name,start:base.time,checkpoints:[base]};
      if(resetClock) this.accumulated=0;
    }
    advance(dt) {
      // A 24 fps exposure is exactly five physics ticks. Replay, frame stepping
      // and live animation therefore use the same gravity and spring history.
      const tick=1/120;
      this.accumulated+=dt;
      while(this.accumulated+1e-10>=tick) {
        this.motion.captureActive=!!(this.captureActive||this.faceTracker?.active||this.bodyTracker?.active);
        if(this.idleEnabled!==undefined)this.motion.idleEnabled=this.idleEnabled;
        if(this.idleAmplitude!==undefined)this.motion.idleAmplitude=this.idleAmplitude;
        this.pose=this.motion.step(tick);
        this.accumulated-=tick;
        const take=this.take;
        if(!take) continue;
        const entry=this.motion.player.active.get(take.name);
        if(entry && entry.start>take.start+tick) {
          this.beginTake(take.name,false);
          continue;
        }
        const age=this.motion.time-take.start;
        const index=Math.round(age/tick);
        if(index>0 && index%60===0 && age<this.rig.clips[take.name].duration
          && take.checkpoints.length===index/60) take.checkpoints.push(this.motion.clone());
      }
    }
    seekFrame(frame) {
      const take=this.take;
      if(!take || !Number.isFinite(frame)) return;
      this.playing=false;
      this.suspend();
      const duration=this.rig.clips[take.name].duration;
      const frames=Math.round(duration*window.PortraitActions.fps);
      const n=clamp(Math.round(frame),0,frames);
      const ticks=n===frames?Math.ceil(duration*120):n*5;
      const index=Math.min(Math.floor(ticks/60),take.checkpoints.length-1);
      this.motion=take.checkpoints[index].clone();
      this.accumulated=0;
      this.pose=this.motion.step(0);
      this.advance(Math.max(0,ticks/120-(this.motion.time-take.start)));
      if(this.viewName!=='full') {
        this.camera={...this.cameraGoal()};
        this.layout();
      }
      this.render();
      if(this.faceTracker?.active||this.bodyTracker?.active)this.schedule();
    }
    updateTake(method,...args) {
      if(!this.take) return;
      this.take.checkpoints.length=1;
      const base=this.take.checkpoints[0];
      if(method==='strength') base.strength=args[0];
      else base[method](...args,true);
    }
    reset() {
      this.take=null;
      this.accumulated=0;
      this.motion=new this.rig.Motion();
      this.motion.setIdle?.(this.idleEnabled);
      this.motion.setIdleAmplitude?.(this.idleAmplitude);
      this.motion.captureActive=this.captureActive;
      this.liveFace?.clear();
      this.tracking=true;
      this.displayZoom=this.zoom=1;
      this.viewName='full';
      this.camera={...this.cameraViews.full};
      this.cameraMoving=false;
      this.pose=this.motion.step(0);
      this.layout();
      this.setPlaying(true);
    }
    destroy() {
      this.disposed=true;
      this.suspend();
      this.events.abort();
      this.resizeObserver.disconnect();
      this.renderer.destroy();
    }
  }
  window.PortraitEngine=PortraitEngine;
})();
