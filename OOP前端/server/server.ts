import {createServer, type IncomingMessage} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadMenu} from './database.ts';
import {Order,Checkout,createLine,OrderStatus} from './models.ts';
const root=fileURLToPath(new URL('../public/',import.meta.url));
const sessions=new Map<string,{order:Order,checkout:Checkout}>();
function newSession(){const order=new Order(randomUUID());return {order,checkout:new Checkout(order)};}
async function readJSON(req:IncomingMessage){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw new Error('Request too large');}return JSON.parse(raw||'{}');}
const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp'};
createServer(async(req,res)=>{
  const json=(status:number,data:unknown)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  try{
    const path=new URL(req.url||'/', 'http://localhost').pathname;
    if(path.startsWith('/api/')){
      const menu=loadMenu();
      if(req.method==='GET'&&path==='/api/menu')return json(200,{items:menu.getItems(),categories:menu.getCategories()});
      if(req.method==='POST'&&path==='/api/quote'){const b=await readJSON(req);return json(200,createLine(menu,b.itemId,b.quantity,b.optionIds,'preview'));}
      let sid=req.headers.cookie?.match(/(?:^|;\s*)karati=([a-f0-9-]+)/)?.[1];
      if(!sid||!sessions.has(sid)){sid=randomUUID();sessions.set(sid,newSession());res.setHeader('Set-Cookie',`karati=${sid}; HttpOnly; SameSite=Strict; Path=/`);}
      let s=sessions.get(sid)!;
      if(req.method==='GET'&&path==='/api/cart')return json(200,s.checkout.snapshot());
      if(req.method==='POST'&&path==='/api/cart/items'){const b=await readJSON(req);s.order.addItem(menu,b.itemId,b.quantity,b.optionIds);}
      else if(req.method==='DELETE'&&path.startsWith('/api/cart/items/'))s.order.removeItem(path.split('/').pop()!);
      else if(req.method==='POST'&&path==='/api/cart/discount'){const b=await readJSON(req);s.checkout.selectDiscount(b.rate);}
      else if(req.method==='POST'&&path==='/api/cart/submit'){s.order.submit();}
      else if(req.method==='POST'&&path==='/api/cart/reset'){if(s.order.getStatus()!==OrderStatus.Submitted)throw new Error('Submit first');s=newSession();sessions.set(sid,s);}
      else return json(404,{error:'Unknown API'});
      return json(200,s.checkout.snapshot());
    }
    if(req.method!=='GET')return json(405,{error:'Method not allowed'});
    const target=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));
    if(!target.startsWith(resolve(root)+sep))return json(403,{error:'Forbidden'});
    try{const data=await readFile(target);res.writeHead(200,{'Content-Type':mime[extname(target)]||'application/octet-stream'});res.end(data);}catch{return json(404,{error:'File not found'});}
  }catch(e){json(400,{error:e instanceof Error?e.message:'Unexpected error'});}
}).listen(8000,'127.0.0.1',()=>console.log('Karati Brunch: http://127.0.0.1:8000'));
