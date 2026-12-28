import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import handle from '../api/portal.mjs';

const config=JSON.parse(await readFile('vercel.json','utf8'));
const aliases=new RegExp('^/'+config.rewrites[0].source.slice(9)+'$');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const port=Number(process.env.PORT||3811);
process.env.PORTAL_ORIGIN='http://localhost:'+port;
http.createServer(async(req,res)=>{
  try{
    if(req.headers.host!=='localhost:'+port)throw Error();
    let path=new URL(req.url,process.env.PORTAL_ORIGIN).pathname;
    if(path==='/api/portal'){
      let input='';
      req.setEncoding('utf8');
      for await(const part of req){input+=part;if(input.length>65536)throw Error();}
      if(input)req.body=JSON.parse(input);
      return await handle(req,res);
    }
    if(path==='/')path='/index.html';
    if(aliases.test(path))path='/portal/index.html';
    if(!/^\/(?:(?:assets|portal)\/)?[\w-]+(?:\.[\w-]+)+$/.test(path)||!types[extname(path)])throw Error();
    if(path.startsWith('/portal/'))for(const {key,value} of config.headers.at(-2).headers)res.setHeader(key,value);
    res.setHeader('content-type',types[extname(path)]+'; charset=utf-8');
    res.end(await readFile(path==='/portal/qr-decoder.js'?'node_modules/jsqr/dist/jsQR.js':'.'+path));
  }catch{res.statusCode=404;res.end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log(process.env.PORTAL_ORIGIN));
