// Pack the exact same model, renderer and UI into one file for file:// use.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const readText = (name) => readFile(new URL(name,root),'utf8');

// file:// pages cannot fetch sibling ES modules or WASM. Keep their bytes
// inert in the document until the user actually opens the camera. On HTTP
// the detector loads the same files normally and only as needed.
async function packCameraAssets() {
  const vendor='vendor/mediapipe/';
  const paths=['vision_bundle.mjs','face_landmarker.task','pose_landmarker_lite.task'];
  for(const stem of ['vision_wasm_internal','vision_wasm_nosimd_internal']){
    paths.push('wasm/'+stem+'.js','wasm/'+stem+'.wasm');
  }
  const tags=[];
  for(const file of paths) {
    const bytes=await readFile(new URL(vendor+file,root));
    tags.push('<script type="application/octet-stream" id="packed:'+vendor+file+'">'+bytes.toString('base64')+'</script>');
  }
  for(const file of await readdir(new URL(vendor,root))) {
    if(!/^(license|notice|model.card|readme)/i.test(file))continue;
    const notice=await readText(vendor+file);
    tags.push('<script type="text/plain" data-notice="'+file+'">'+notice.replace(/<\/script/gi,'<\\/script')+'</script>');
  }
  tags.push(`<script>
(() => {
  const urls=new Map();
  function bytes(path) {
    const element=document.getElementById('packed:'+path);
    if(!element) throw new Error('追踪资源缺失 '+path);
    const encoded=element.textContent;
    if(Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
    const binary=atob(encoded), result=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++) result[i]=binary.charCodeAt(i);
    return result;
  }
  function resolve(path) {
    if(!urls.has(path)) {
      const type=path.endsWith('.wasm')?'application/wasm':'text/javascript';
      urls.set(path,URL.createObjectURL(new Blob([bytes(path)],{type})));
    }
    return urls.get(path);
  }
  window.PORTRAIT_CAPTURE_ASSETS={resolve,bytes};
})();
</script>`);
  return tags.join('\n');
}
const previousIndex=await readText('index.html');
const sourceIndex=previousIndex.replace(/\?v=[0-9a-f]{12}(?=")/g,'');
let html=sourceIndex;
const scripts = [];
for (const match of html.matchAll(/<script defer src="([^"]+)"><\/script>/g)) {
  const file = match[1];
  let code = await readText(file);
  if (file === 'backgrounds.js') {
    const scope={window:{}};
    runInNewContext(code,scope);
    const backgrounds=scope.window.PortraitBackgrounds;
    for(const item of backgrounds)for(const key of ['src','thumb']) {
      item[key]='data:image/webp;base64,'+(await readFile(new URL(item[key],root))).toString('base64');
    }
    code='window.PortraitBackgrounds='+JSON.stringify(backgrounds)+';';
  }
  if (file === 'face/head-keys.js') {
    const scope={window:{}};
    runInNewContext(code,scope);
    const urls={};
    for(const source of Object.values(scope.window.PortraitHeadKeys.sources)){
      for(const url of Object.values(source)) {
        urls[url]='data:image/png;base64,'+(await readFile(new URL(url,root))).toString('base64');
      }
    }
    code='window.PORTRAIT_HEAD_KEY_URLS='+JSON.stringify(urls)+';\n'+code;
  }
  if (file === 'model/character.js') {
    const scope = { window: {} };
    runInNewContext(code,scope);
    const model = scope.window.CHARACTER_MODEL;
    for (const part of model.parts) {
      for (const key of ['src','releaseSrc','toeSrc','offerSrc','bindSrc','detailSrc','elbowUpSrc','elbowDownSrc','liftSrc']) {
        if (!part[key]) continue;
        const bytes = await readFile(new URL(part[key],root));
        part[key] = 'data:image/png;base64,' + bytes.toString('base64');
      }
    }
    code = 'window.CHARACTER_MODEL = ' + JSON.stringify(model) + ';';
  }
  scripts.push('<script>\n' + code.replace(/<\/script/gi,'<\\/script') + '\n</script>');
}
html = html.replace(/\s*<script defer src="[^"]+"><\/script>/g,'');
const css = await readText('studio.css');
for(const study of ['artwork/support-contact-study.png','artwork/stance-alignment.png']) {
  const studyImage = await readFile(new URL(study,root));
  html = html.replace('src="' + study + '"','src="data:image/png;base64,' + studyImage.toString('base64') + '"');
}
html = html.replace('<link rel="stylesheet" href="studio.css">',() => '<style>\n' + css + '\n</style>');
const cameraAssets=await packCameraAssets();
html = html.replace('</body>',() => cameraAssets+'\n'+scripts.join('\n')+'\n</body>');
// A browser returning to the workbench must receive the matching rig, UI
// and hand atlas together, including after a local server was left running.
const version=createHash('sha256').update(html).digest('hex').slice(0,12);
const index=sourceIndex.replace(/(src|href)="([^"]+\.(?:js|css|png))"/g,(_,attribute,file)=>
  attribute+'="'+file+'?v='+version+'"');
if(index!==previousIndex)await writeFile(new URL('index.html',root),index);
await writeFile(new URL('preview.html',root),html);
console.log('Built preview.html (' + (Buffer.byteLength(html)/1024).toFixed(0) + ' KiB)');
