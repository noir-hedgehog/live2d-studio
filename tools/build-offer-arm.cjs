// Register the exposed inside of the invitation elbow and wrist to the
// palm-side strip of the original arm. The original silhouette is retained.
const path=require('node:path');
const sharp=require('sharp');

module.exports=async function buildOfferArm(root,entries) {
  const part=entries.find(p=>p.id==='armNear');
  const rgba=await sharp(path.join(root,part.src)).ensureAlpha().raw().toBuffer();
  const {data,info}=await sharp(path.join(root,'artwork/offer-study.png')).removeAlpha().raw().toBuffer({resolveWithObject:true});
  // Bind-image row, ulnar edge and radial edge of the drawn arm.
  const sections=[
    [470,713,810,777,800],[525,711,809,778,801],[552,710,821,779,814],
    [573,711,838,780,824],[590,712,857,785,835],[613,713,876,795,846],
    [635,726,903,806,860],[660,742,921,817,879],[690,762,937,826,896],
    [716,780,947,839,912],[745,800,962,850,922],[775,810,970,857,925],
    [804,820,975,866,924]
  ];
  for(let j=0;j<part.height;j++) {
    const y=part.y+j;if(y<sections[0][0]) continue;
    let left=0,right=part.width-1;
    while(left<right && rgba[4*(j*part.width+left)+3]<96)left++;
    while(right>left && rgba[4*(j*part.width+right)+3]<96)right--;
    if(left>=right)continue;
    let next=sections.findIndex(row=>row[0]>=y);
    if(next<1)next=y>sections.at(-1)[0]?sections.length-1:1;
    const a=sections[next-1],b=sections[next],v=Math.max(0,Math.min(1,(y-a[0])/(b[0]-a[0])));
    const at=k=>a[k]+(b[k]-a[k])*v;
    for(let x=left;x<=right;x++) {
      const i=4*(j*part.width+x);
      const u=(x-left)/(right-left);
      const sx=Math.round(at(1)+(at(3)-at(1))*u),sy=Math.round(at(2)+(at(4)-at(2))*u);
      const k=3*(sy*info.width+sx);
      const widthFade=Math.min(1,(x-left+.05)/3.1,(right-x+.05)/3.1);
      const fade=widthFade*Math.min(1,(y-470)/53);
      for(let c=0;c<3;c++){
        const ink=Math.min(255,data[k+c]+[2,6,7][c]);
        rgba[i+c]=Math.round(rgba[i+c]+(ink-rgba[i+c])*fade);
      }
    }
  }
  part.offerSrc='model/garment/armNearOffer.png';
  await sharp(rgba,{raw:{width:part.width,height:part.height,channels:4}}).png().toFile(path.join(root,part.offerSrc));
};
