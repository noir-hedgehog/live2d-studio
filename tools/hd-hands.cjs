// Digit and palm masks use the HD drawing's original pixel coordinates. The
// palm stops at the fabric contact so lifting a finger leaves the pleat intact.
const cut = {
  fingerFarA: 'M81.5 718.8 Q95.8 717.9 97.2 732.9 Q97.4 746.1 85 750.3 Q68.9 755.3 51 751.2 Q40.6 748.1 35.1 748.3 Q23.5 752.1 12.6 752.5 Q4.4 752.8 -2.4 747.9 L-2.4 741.6 Q7.8 742 13.7 739 Q22.8 735.2 36.8 730.2 Q50.4 725.8 66.9 720.3 Q74 717.8 81.5 718.8Z',
  fingerFarB: 'M10.2 748.6 Q15.3 747.1 21.7 748.9 Q21.2 755.9 25.8 761.1 Q30.8 765.5 34.7 769.8 Q36.6 774.4 39 777.1 L43.2 788.4 L40.3 794.4 L33 792 Q18.3 785 12.4 768.4 Q8 756.1 10.2 748.6Z',
  wristCharm: 'M132.4 735.1 Q135.2 733.8 139 735.1 Q139.5 739.9 137.3 743.8 L150.3 759 L151.2 788 H117.5 L117 767 L122.7 751 L131.9 744.2Z',
  handNear: 'M598.5 774.5 Q610.1 763.4 618 757.6 Q642.5 775.2 658.5 791.6 L679.2 811.7 L684 815.8 L682.8 822.7 Q679.2 834.1 675.8 837.9 Q667.4 833.1 659 826.3 L644.6 819.2 Q640 817.8 636.7 816.7 Q620.7 813.9 607.5 803.8 Q598.8 798.1 595.7 788.2Z',
  fingerNearA: 'M622.2 783.5 Q631.7 783.2 641.2 790.4 Q653 797.4 655.5 804 Q656.2 810.7 655.1 818.1 Q653.6 826.4 653.8 834.1 Q654.2 843.9 657.2 850.2 L658.1 854.6 Q654.1 855.7 649.3 852.8 Q642 848.4 639.1 840.9 Q636.7 834.6 636.5 822.7 Q636.6 819.3 633.5 815.2 Q624.5 805.9 622.5 797.6Z',
  fingerNearB: 'M647.9 796.8 Q653.6 793.8 659.7 798.6 L682.1 816 Q684 820.8 681.2 827.4 Q678.9 834.2 676.5 838.7 L673.5 839 Q663 832.3 651.6 824.8 Q647.5 813.2 647.9 796.8Z',
};

const backing = {
  handFar: 'M10.4 744.7 Q10.5 741.6 17.9 735.7 Q25 727.3 32.3 723.4 Q53.3 716.4 79.8 715.7 L129.6 705.6 L137.8 731.3 Q132.2 749.9 110.7 756.2 Q79 765.6 60.5 761.2 Q40.7 758.6 25.7 754.7 Q14.2 752.1 11.3 748.7 Q9.5 746.9 10.4 744.7Z',
  fingerFarB: 'M10.6 750 Q10.5 744.5 14 740 Q18.6 734.2 23.9 738.4 Q28 741.9 26.5 750.5 L25.1 755.8 L14 759Z',
  handNear: 'M602.8 766.8 Q613.3 761.6 620.1 763.7 Q639.9 778.6 651.9 791.5 Q665.4 804.1 673.6 816.2 Q674.8 822.4 669.5 825.9 Q662.3 829.2 654.9 825.2 L641.9 819.3 Q637.9 817.3 634.1 816.4 Q614.1 810.6 601.4 797.5Z',
};

// Source coordinates for newly exposed skin. Sampling from the broad palm
// preserves its painted gradient and keeps the covered thumb outline out.
function reconstructHand(id, upper, x, y) {
  if ((id === 'handFar' || id === 'fingerFarB') && upper === 'fingerFarA') {
    // Start on the dark anti-aliased edge of the rear digit, then sample
    // slightly inwards. Its tip rounds into the palm under the lifted thumb.
    if (x < 26 && y >= 742) {
      const leftEdge = 10.25 + .16 * (y - 745.7) ** 2;
      const depth = Math.max(0, x - leftEdge);
      if (depth < 2.2) return [13.1 + depth * 1.3, 754.2, 1];
    }
    return [78.7 + Math.min(35, x * .29), 727.2 + Math.min(16, Math.max(0, (y - 721) * .65)), 1];
  }
  if (id === 'handNear' && (upper === 'fingerNearA' || upper === 'fingerNearB')) {
    const crease = Math.max(0, Math.min(1, (y - 793) / 35));
    return [643.1 + Math.min(3.9, Math.max(0, (x - 641) * .15)), 797.5 + crease * 39, 1];
  }
  if (id === 'skirt' && upper === 'fingerNearA' && y >= 818) {
    // Re-project a visible pleat up towards the pinch. Its direction carries
    // across the fabric when the foreground index lifts from the dress.
    const sampleY = 862 + (y - 835) * .18;
    const spread = (sampleY - 817) / Math.max(20, y - 817);
    const sampleX = Math.max(635, Math.min(689, 639 + (x - 639) * spread));
    return [sampleX, sampleY, 1];
  }
}

module.exports = { cut, backing, reconstructHand };
