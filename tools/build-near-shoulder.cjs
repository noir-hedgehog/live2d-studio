// The braid conceals the dress strap and the chest-side half of this socket
// in the source drawing. Register the opposite painted shoulder to the two
// joint centres; keep the strap on the chest and the deltoid on the arm.
const path = require('node:path');
const sharp = require('sharp');
const clamp = x => Math.max(0, Math.min(1, x));
function smooth(a, b, x) {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
}

module.exports = async function buildNearShoulder(root, entries, chest, chestPixels, cloth) {
  const far = entries.find(part => part.id === 'axillaFar');
  const near = {...far, id: 'axillaNear', src: 'model/garment/axillaNear.png',
    x: 845 - (far.x + far.width - 1), y: far.y + 2, pivot: [523, 351], shoulderSkin: 'near'};
  await sharp(path.join(root, far.src)).flop().png().toFile(path.join(root, near.src));
  entries.splice(entries.indexOf(chest), 0, near);

  const bindPath = path.join(root, chest.bindSrc);
  const bind = await sharp(bindPath).ensureAlpha().raw().toBuffer();
  const offset = (x, y) => (y - chest.y) * chest.width + x - chest.x;
  for (let y = 299; y < 453; y++) for (let x = 453; x <= 575; x++) {
    const index = offset(x, y), k = index * 4;
    const weight = smooth(453, 479, x) * (1 - smooth(429, 453, y));
    if (!weight) continue;
    let sx = 845 - x, sy = y - 2;
    // Continue the donor skin and both edges of the thin strap underneath
    // the receiving neckline, whose ruffles have a different silhouette.
    while (sy > 383 && cloth[offset(sx, sy)] > 8) {
      sy--;
      sx = Math.round(845 - x + .21 * (y - 2 - sy));
    }
    const donor = offset(sx, sy) * 4, skinAlpha = chestPixels[donor + 3] / 255;
    for (const pixels of [chestPixels, bind]) {
      const oldAlpha = pixels[k + 3] / 255;
      let garment = cloth[index] / 255;
      if (pixels === bind) {
        // The held drawing has its own hem. Pink pixels above it are the
        // old clipped shoulder, even when the lifted neckline is lower.
        const neutral = 1 - smooth(4, 14, pixels[k] - pixels[k + 1]);
        garment = oldAlpha * neutral * smooth(397, 408, y);
      }
      const painted = Math.min(oldAlpha, garment);
      const keep = (1 - weight) * oldAlpha + weight * painted;
      const add = weight * (1 - painted) * skinAlpha, alpha = keep + add;
      for (let c = 0; c < 3; c++) {
        pixels[k + c] = alpha ? Math.round((pixels[k + c] * keep + chestPixels[donor + c] * add) / alpha) : 0;
      }
      pixels[k + 3] = Math.round(255 * alpha);
    }
  }
  const raw = {width: chest.width, height: chest.height, channels: 4};
  await sharp(bind, {raw}).png().toFile(bindPath);

  // Hand over the upper skin inside the elastic. The old solid cap had an
  // inked edge at its top which cut straight across the exposed armpit.
  const arm = entries.find(part => part.id === 'armNear');
  const file = path.join(root, arm.src), skin = await sharp(file).ensureAlpha().raw().toBuffer();
  for (let row = 0; arm.y + row < 429; row++) {
    const opacity = smooth(407, 429, arm.y + row);
    for (let col = 0; col < arm.width; col++) {
      const i = (row * arm.width + col) * 4 + 3;
      skin[i] = Math.round(skin[i] * opacity);
    }
  }
  await sharp(skin, {raw: {width: arm.width, height: arm.height, channels: 4}}).png().toFile(file);
};
