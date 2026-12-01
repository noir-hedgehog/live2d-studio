// Register the rightmost, palm-up painting in the slender-hand study to the
// character's left wrist (67,62). All coordinates are at original model size.
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');

const width = 140, height = 196, scale = 3;
function clamp(value, low = 0, high = 1) {
  return Math.max(low, Math.min(high, value));
}
function smooth(low, high, value) {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}

// The entire visible hand shares one affine projection. This keeps the
// drawn thumb web and the two sides of each finger on the same tangent.
// Only the proximal forearm changes width where it overlaps the arm texture.
function register(u, v) {
  const forearm = 1 - smooth(-55,-20,v);
  const sourceX = Math.max(1124,1268 + 5.23*v + .24*u*smooth(-23,0,v));
  const crossScale = 4.45-.67*forearm;
  const centre = 505.5+7*(1-smooth(-25,0,v));
  return [sourceX,centre-crossScale*u];
}

async function buildOffered(root = path.resolve(__dirname, '..')) {
  const painting = path.join(root, 'artwork', 'slender-hand-study.png');
  const source = sharp(painting).ensureAlpha();
  const [{data,info},wash] = await Promise.all([
    source.clone().raw().toBuffer({resolveWithObject:true}),
    source.clone().blur(13).raw().toBuffer()
  ]);
  const w = width * scale, h = height * scale;
  const output = Buffer.alloc(4 * w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x+.5)/scale - 67, v = (y+.5)/scale - 62;
    const fade = smooth(-60, -47, v);
    if (!fade) continue;
    const [sx,sy] = register(u,v);
    const ix = Math.floor(sx), iy = Math.floor(sy);
    if (ix < 1115 || ix >= 1901 || iy < 260 || iy > 630) continue;
    const fx = sx-ix, fy = sy-iy;
    const weights = [(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy];
    const first = iy*info.width+ix;
    const texels = [first,first+1,first+info.width,first+info.width+1];
    let coverage = 0;
    const paint = [0,0,0];
    for (let i=0; i<4; i++) {
      const k = 4*texels[i];
      const sourceAlpha = data[k+3]/255;
      // The antialias edge follows the brown contour; isolated, nearly
      // transparent generation noise outside the hand is excluded.
      const a = weights[i]*sourceAlpha*smooth(.035,.23,sourceAlpha);
      coverage += a;
      for (let c=0;c<3;c++) paint[c] += a*data[k+c];
    }
    if (coverage < .006) continue;
    const k = 4*(y*w+x);
    const warmth = smooth(142,247,paint[0]/coverage);
    const forearm = 1-smooth(-12,18,v);
    const tint = [4.0,8.5+1.8*forearm,7.6+1.5*forearm];
    // Keep the original direction of the thumb mound's broad shadow. Soften
    // its triangular boundary near the palm centre, away from the web ink.
    const softPalm = smooth(1250,1320,sx)*(1-smooth(1515,1570,sx))*
      smooth(355,414,sy)*(1-smooth(520,578,sy))*smooth(225,250,wash[4*first+3]);
    for (let c=0;c<3;c++) {
      const rgb = paint[c]/coverage;
      const softer = .85*wash[4*first+c]+.15*[250,219,216][c];
      output[k+c] = clamp(Math.round(rgb+.82*softPalm*(softer-rgb)+warmth*tint[c]),0,255);
    }
    output[k+3] = Math.round(255*fade*coverage);
  }
  const directory = path.join(root,'model','hands');
  await fs.mkdir(directory,{recursive:true});
  const detail = sharp(output,{raw:{width:w,height:h,channels:4}});
  await Promise.all([
    detail.clone().png().toFile(path.join(directory,'nearOfferDetail.png')),
    detail.clone().resize(width,height).png().toFile(path.join(directory,'nearOffer.png'))
  ]);
}

module.exports = {buildOffered};
