// Pack the exact same model, renderer and UI into one file for file:// use.
import { readFile, writeFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const readText = (name) => readFile(new URL(name,root),'utf8');
const previousIndex=await readText('index.html');
const sourceIndex=previousIndex.replace(/\?v=[0-9a-f]{12}(?=")/g,'');
let html=sourceIndex;
const scripts = [];
for (const match of html.matchAll(/<script defer src="([^"]+)"><\/script>/g)) {
  const file = match[1];
  let code = await readText(file);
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
      for (const key of ['src','releaseSrc','toeSrc','offerSrc','bindSrc','detailSrc']) {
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
html = html.replace('</body>',() => scripts.join('\n')+'\n</body>');
// A browser returning to the workbench must receive the matching rig, UI
// and hand atlas together, including after a local server was left running.
const version=createHash('sha256').update(html).digest('hex').slice(0,12);
const index=sourceIndex.replace(/(src|href)="([^"]+\.(?:js|css|png))"/g,(_,attribute,file)=>
  attribute+'="'+file+'?v='+version+'"');
if(index!==previousIndex)await writeFile(new URL('index.html',root),index);
await writeFile(new URL('preview.html',root),html);
console.log('Built preview.html (' + (Buffer.byteLength(html)/1024).toFixed(0) + ' KiB)');
