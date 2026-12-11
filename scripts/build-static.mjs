import {readFileSync as read, writeFileSync as write, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const load = path => read(path,'utf8');
const fingerprint = (stem, extension, contents) => {
  const hash = createHash('sha256').update(contents).digest('hex').slice(0,12);
  const path = `assets/${stem}-${hash}.${extension}`;
  write(path, contents); return path;
};
const shared = ['page-menu.css','station.css','contact.css'];
const styles = shared.map(load).join('\n');
const css = fingerprint('rdl-shared','css',styles);
const js = fingerprint('rdl-interactions','js',['page-menu.js','contact-config.js','contact.js'].map(load).join('\n;\n'));
const inline = name => `<style data-rdl-source="${name}">\n${load(name)}\n</style>`;
for (const path of readdirSync('.').filter(p=>p.endsWith('.html'))) {
  let html = load(path);
  if (path==='index.html') {
    for (const name of shared) {
      html = html.replace(new RegExp(`<link rel="stylesheet" href="${name.replace('.','\\.')}[^"]*">|<style data-rdl-source="${name.replace('.','\\.')}">[\\s\\S]*?</style>`), inline(name));
    }
  } else {
    html = html.replace(/<link rel="stylesheet" href="directory\.css">|<style data-rdl-source="directory\.css">[\s\S]*?<\/style>/,inline('directory.css'));
    html = html.replace(/<link rel="stylesheet" href="page-menu\.css[^"]*">\s*<link rel="stylesheet" href="station\.css[^"]*">\s*|<link rel="stylesheet" href="assets\/rdl-shared-[a-f0-9]+\.css">/,'<link rel="stylesheet" href="'+css+'">');
    html = html.replace(/<link rel="stylesheet" href="contact\.css[^"]*">/,'');
  }
  html = html.replace(/<script src="page-menu\.js[^"]*" defer><\/script>\s*<script src="contact-config\.js[^"]*" defer><\/script>\s*<script src="contact\.js[^"]*" defer><\/script>|<script src="assets\/rdl-interactions-[a-f0-9]+\.js" defer><\/script>/,`<script src="${js}" defer></script>`);
  write(path,html);
}
