// Leave backend modules, migrations and tests outside the static Vercel output.
import {mkdirSync,cpSync,readdirSync} from 'node:fs';
mkdirSync('dist',{recursive:true});
for(const name of readdirSync('.')){
  if(['assets','portal','robots.txt'].includes(name)||/\.(html|css|js|png|svg|xml)$/.test(name))
    cpSync(name,'dist/'+name,{recursive:true});
}
