// Leave backend modules, migrations and tests outside the static Vercel output.
import {mkdirSync,cpSync,readdirSync,rmSync} from 'node:fs';
mkdirSync('dist',{recursive:true});
for(const name of readdirSync('.')){
  if(['assets','portal','robots.txt'].includes(name)||/\.(html|css|js|png|svg|xml)$/.test(name))
    cpSync(name,'dist/'+name,{recursive:true});
}

// The demonstration must never be shipped in production or other preview branches.
if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='portal-preview'){
  for(const name of ['preview.html','demo-data.js'])rmSync('dist/portal/'+name,{force:true});
}

cpSync('node_modules/jsqr/dist/jsQR.js','dist/portal/qr-decoder.js');
