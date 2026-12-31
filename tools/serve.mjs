// Serves dist on this computer only. Cameras and workers need an origin,
// which a double-clicked file does not have.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,join,normalize} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../dist/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.wasm':'application/wasm'};

export function serve(port=0){
  const server=createServer(async(req,res)=>{
    try{
      const path=normalize(decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      const file=join(root,path.endsWith('/')?path+'index.html':path);
      const body=await readFile(file);
      res.writeHead(200,{'content-type':types[extname(file)]??'application/octet-stream','cache-control':'no-cache'});
      res.end(body);
    }catch{res.writeHead(404).end()}
  });
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',()=>resolve({server,url:`http://localhost:${server.address().port}/`}));
  });
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const {url}=await serve(Number(process.env.PORT)||8080);
  console.log(`Duck Hunter is at ${url}  Press G for hand control, Ctrl+C to stop.`);
}
