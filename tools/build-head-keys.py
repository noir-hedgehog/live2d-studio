#!/usr/bin/env python3
"""Register the four painted head keys to the existing head, bob and braid UVs.
Requires Pillow, NumPy and Node.js. Run after build-model.cjs.
"""
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
# The upwards and downwards keys have different crown, cheek and lower-face
# planes. Registration keeps their paint on the same moving eye/lip surfaces.
PITCH_LANDMARKS = [
    (415,1,647,42,646,5), (367,10,492,70,494,39), (462,9,801,74,812,53),
    (328,30,387,130,383,125), (497,31,912,134,924,133),
    (305,65,309,226,301,228), (525,64,982,229,1004,243),
    (290,112,236,392,238,393),(545,110,1049,398,1066,410),
    (281,157,189,547,194,586),(554,153,1093,561,1106,572),
    (274,208,155,723,156,743),(559,202,1124,710,1127,737),
    (278,244,163,825,166,842),(561,242,1122,824,1125,843),
    (290,276,196,899,196,910),(552,275,1094,890,1084,929),
    (310,251,255,802,260,872),(313,204,248,656,249,706),
    (320,145,289,485,276,534),(337,83,347,296,346,373),
    (352,50,446,185,444,281),(433,17,652,86,655,84),(429,65,644,226,658,277),
    (504,100,1001,349,984,459),(515,189,963,648,959,714),
    (526,232,1010,780,1001,832),(521,267,970,878,961,902),
    (365,130,464,347,467,647),(374,132,488,351,490,651),
    (389,154,544,408,539,727),(405,165,589,439,588,758),
    (426,170,657,454,654,778),(447,171,725,446,722,772),
    (466,166,775,434,776,752),(489,152,854,405,854,692),
    (350,179,409,476,414,738),(356,174.5,428,452,430,729),
    (365,173.6,460,446,467,732),(377,173.6,499,443,504,738),
    (388,174.3,531,448,540,747),(398,179,563,466,569,761),
    (405,184.4,585,482,593,773),(361,180,452,463,456,746),
    (377.4,186.2,501,475,511,760),(391,180.9,545,467,550,759),
    (366,198,467,505,478,786),(377,201.9,498,516,511,792),
    (386,199.8,527,510,538,787),(397,195,556,504,558,783),
    (442.6,183.4,716,483,718,772),(449,178.2,738,465,742,760),
    (460,173.8,768,448,768,747),(474,171.4,805,438,804,738),
    (488,171.2,849,444,850,728),(497.6,174.8,890,466,890,729),
    (459,178.9,755,461,755,756),(473.4,185.3,798,476,796,760),
    (488,177.4,844,458,845,741),(460,197.3,765,510,763,785),
    (473,199.7,800,517,796,793),(485,198,832,513,834,788),(495,194,865,509,864,777),
    (348,206,406,539,414,801),(496,205,884,536,881,800),
    (349,225,411,600,434,849),(489,226,870,603,862,860),
    (367,252,451,710,481,911),(477,251,842,709,818,910),
    (392,269,507,773,542,946),(454,270,778,772,755,952),
    (406,275,559,791,586,967),(438,279,715,805,699,974),
    (424.8,285.1,647,820,648,993),
    (422,200,648,510,649,818),(421,212,648,527,648,843),(421,220,649,555,650,859),
    (400,227,553,577,556,866),(448,225,744,578,745,866),
    (409.5,246.8,606,649,617,914),(424.7,246.9,648,646,651,916),
    (439.5,246.9,694,649,688,914),(426,256,654,691,651,937),
    (396,289,540,951,552,973),(453,289,751,949,746,973),
    (369,282,431,892,445,945),(331,277,319,900,322,922),
    (320,295,319,943,319,969),(353,309,420,984,427,1026),
    (379,300,499,969,503,1004),(483,295,793,934,798,969),
    (501,278,847,879,854,920),(520,284,926,896,926,930),
    (492,309,797,980,809,1009),(535,312,983,981,992,1027),
    (489,333,782,1058,804,1082),(536,336,1002,1057,1015,1085),
    (481,357,776,1133,794,1156),(526,357,991,1135,1004,1155),
]


def kernel(a, b):
    distance = ((a[:, None, :] - b[None, :, :]) ** 2).sum(axis=2)
    return distance * np.log(np.maximum(distance, 1.e-12))


def coordinates(points, side, image_grid):
    # Thin plate spline interpolation features an affine outer boundary and
    # smooth derivatives at the eye, cheek and hair control points.
    points = np.asarray(points, dtype=np.float64)
    source = (points[:, :2] - [418, 180]) / 120
    dest = points[:, 2:4] if side in ("left", "up") else points[:, 4:6]
    p = np.column_stack([np.ones(len(source)), source])
    k = kernel(source, source) + np.eye(len(source)) * 1.e-5
    system = np.block([[k, p], [p.T, np.zeros((3, 3))]])
    coeff = np.linalg.solve(system, np.vstack([dest, np.zeros((3, 2))]))
    queries = (image_grid.reshape(-1, 2) - [418, 180]) / 120
    blocks = []
    for chunk in np.array_split(queries, max(1, len(queries) // 2048)):
        warp = kernel(chunk, source) @ coeff[:-3]
        warp += np.column_stack([np.ones(len(chunk)), chunk]) @ coeff[-3:]
        blocks.append(warp)
    return np.vstack(blocks).reshape(image_grid.shape)


def smooth(start, end, values):
    t = np.clip((values - start) / (end - start), 0, 1)
    return t * t * (3 - 2 * t)


def sample(image, xy):
    max_y, max_x = np.asarray(image.shape[:2]) - 1
    x = np.clip(xy[..., 0], 0, max_x)
    y = np.clip(xy[..., 1], 0, max_y)
    ax, ay = x.astype(int), y.astype(int)
    bx, by = np.minimum(max_x, ax + 1), np.minimum(max_y, ay + 1)
    fx, fy = (x-ax)[..., None], (y-ay)[..., None]
    return ((image[ay, ax]*(1-fx) + image[ay, bx]*fx)*(1-fy) +
            (image[by, ax]*(1-fx) + image[by, bx]*fx)*fy)


def register_lowered_crown(registered, grid, painted):
    # Fit scanlines of the two silhouettes. A spline driven by eye corners and
    # bang tips buckles the long crown locks where it extrapolates past them.
    neutral = np.asarray(Image.open(ROOT/'artwork/reference-hd.png').convert('RGB'))
    for row in range(137):
        x = grid[row,:,0]
        y = np.interp(row,[0,35,75,115,137],[3,141,303,486,590])
        old = np.flatnonzero(neutral[row,:,1]<145)
        new = np.flatnonzero(painted[round(y),:,3]>180)
        if len(old)<2 or len(new)<2:
            continue
        u = (x-old[0])/max(1,old[-1]-old[0])
        # Allow the crown pivot to travel a little toward the part, while
        # maintaining a monotonic mapping and the exact drawn silhouette.
        across = new[0]+u*(new[-1]-new[0])
        across -= 32*np.sin(np.pi*np.clip(u,0,1))**2 * np.exp(-((y-88)/150)**2)
        fit = (1-smooth(94,137,row))
        registered[row,:,0] += fit*(across-registered[row,:,0])
        registered[row,:,1] += fit*(y-registered[row,:,1])


def make_key(part, side, image, registered):
    x, y, width, height = [part[k] for k in ["x", "y", "width", "height"]]
    yy, xx = np.mgrid[y:y+height, x:x+width]
    rest = np.asarray(Image.open(ROOT / part["src"]).convert("RGBA")).copy()
    uv = registered[y:y+height, x-250:x+width-250]
    new = sample(image, uv)
    old = rest[..., :3].astype(float)
    rgb = new[..., :3].copy()
    # These small turns expose almost the same hair and skin as the source.
    # Preserve its individual pen strokes, highlights, blush, and silhouette.
    # Transfer only the broad change in illumination from the directional
    # painting. Keeping the iris and mouth in one ink layer also lets blinking,
    # gaze, and lip movement remain registered at every compound angle.
    def blur(field, radius):
        channel = Image.fromarray(np.rint(np.clip(field, 0, 255)).astype(np.uint8))
        return np.asarray(channel.filter(ImageFilter.GaussianBlur(radius)), dtype=float)

    luminance = np.array([.24, .62, .14])
    old_luma = old @ luminance
    new_luma = rgb @ luminance
    # Source and donor may place a strand or the jaw a few pixels apart.
    # Reject texels looking through to paper or from black hair into skin.
    alpha = (rest[..., 3] / 255) * (new[..., 3] / 255)
    hair = 1 - smooth(88, 133, old_luma)
    same_surface = 1 - smooth(18, 61, np.abs(new_luma - old_luma))
    paint = alpha * same_surface
    denominator = np.maximum(1.e-4, blur(255 * paint, 7) / 255)
    signed = blur(128 + np.clip(new_luma-old_luma, -31, 31) * paint, 7)-128
    broad_light = np.clip(signed / denominator, -14, 14)
    strength = (.70 * hair + .24 * (1-hair)) * smooth(10, 110, rest[..., 3])
    # A warm face and dark hair share the value change without tinting the
    # original black ink. The hairline and lash masks stay exactly unchanged.
    out = old + broad_light[..., None] * strength[..., None]
    if part['id']=='head' and side in ('left','right'):
        # The rightmost drawing exposes a sliver of the near ear and a violet
        # plane behind the forward lock. The reverse angle keeps its ear
        # behind the braid-side hair. Use the original ink everywhere else.
        u,v=uv[...,0],uv[...,1]
        if side=='right':
            rows=[146,170,190,215,245,272,286]
            inside=np.interp(v,rows,[62,54,46.5,46,49,57,67])
            outside=np.interp(v,rows,[65,73,74,73,75,82,84])
            mask=smooth(inside-3,inside+2,u)*(1-smooth(outside-2,outside+3,u))
            mask*=smooth(146,173,v)*(1-smooth(256,286,v))
        else:
            rows=[161,185,209,234,260,280]
            inside=np.interp(v,rows,[265,267,268,269,262,251])
            outside=np.interp(v,rows,[275,280,281,279,275,263])
            mask=smooth(inside-2,inside+2,u)*(1-smooth(outside-2,outside+3,u))
            mask*=smooth(161,192,v)*(1-smooth(252,280,v))
        # Both pieces of ink are black at their adjoining edges. A narrow
        # feather registers the hair seam; skin and iris art stay untouched.
        pigment=rgb*np.array([.94,.94,.96])+np.array([.4,.4,.8])
        out+=(pigment-out)*(mask*smooth(5,55,rest[...,3]))[...,None]
    rest[..., :3]=np.clip(np.rint(out),0,255).astype(np.uint8)
    return Image.fromarray(rest)


def main():
    js = (ROOT / "model/character.js").read_text()
    parts = json.loads(js.split("=", 1)[1].strip().removesuffix(";"))["parts"]
    out = ROOT / "model/head-keys"
    out.mkdir(exist_ok=True)
    yy, xx = np.mgrid[0:438,250:595]
    xy = np.stack([xx,yy],axis=-1)
    # Sample the same fitted landmark surface the player uses. A separate
    # approximation here would make the small ear swim relative to the lock.
    sampler="""
global.window={};require('./spine.js');
const offset=window.PortraitSpine.studyOffset, grid=new Float32Array(2*438*345);
for(let k=0;k<2;k++)for(let y=0;y<438;y++)for(let x=250;x<595;x++)
  grid[(k*438+y)*345+x-250]=offset(x,y,k?1:-1);
process.stdout.write(Buffer.from(grid.buffer));
"""
    offsets=np.frombuffer(subprocess.check_output(['node','-e',sampler],cwd=ROOT),
                          dtype=np.float32).reshape((2,438,345))
    for side in ["left","right","up","down"]:
        if side in ('left','right'):
            # Sheet 4 is frontal. The two end drawings share the same eye
            # height and neck seam with it. Register pigment on the exact
            # local UVs where the moving lock uncovers the underlying temple.
            sheet=Image.open(ROOT / 'artwork/turn-small-study.png').convert('RGBA')
            cell=0 if side=='left' else 6
            start=round(cell*sheet.width/7)
            source=np.asarray(sheet.crop((start,140,start+310,525)),dtype=float)
            u=114 + .967*(xx-377)
            v=19 + .96*yy
            registered=np.stack([u+.967*offsets[int(side=='right')],v],axis=-1)
        else:
            source_image=Image.open(ROOT / f"artwork/head-keys/{side}.png").convert("RGBA")
            source=np.asarray(source_image.filter(ImageFilter.GaussianBlur(.76)),dtype=float)
            registered=coordinates(PITCH_LANDMARKS,side,xy)
            if side=='down':
                register_lowered_crown(registered,xy,source)
        for part in parts:
            if part['id'] in ['head','bobFar','bobNear','braid']:
                tex=make_key(part,side,source,registered)
                tex.save(out / (part['id']+'-'+side+'.png'), optimize=True)


if __name__ == "__main__":
    main()
