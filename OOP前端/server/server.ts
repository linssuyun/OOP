import {createServer, type IncomingMessage, type ServerResponse} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readdir, readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  loadMenu,
  saveOrder,
  pickupNumber,
  menuItemRepository,
  orderQueueRepository,
} from './database.ts';
import {
  MenuCatalogManager,
  PickupQueueManager,
  StaffSessionManager,
} from './adminModels.ts';
import {Order,Checkout,createLine,OrderStatus} from './models.ts';

const root=fileURLToPath(new URL('../public/',import.meta.url));
const staffAuth = new StaffSessionManager(
  process.env.STAFF_USER || 'admin',
  process.env.STAFF_PASSWORD || 'Karati-Staff-2026!'
);
const menuCatalog = new MenuCatalogManager(menuItemRepository);
const pickupQueue = new PickupQueueManager(orderQueueRepository);
const sessions=new Map<string,{order:Order,checkout:Checkout}>();
const menuSubscribers=new Set<ServerResponse>();

function newSession(){const order=new Order(randomUUID());return {order,checkout:new Checkout(order)};}

async function readJSON(req:IncomingMessage){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16384)throw new Error('Request too large');}return JSON.parse(raw||'{}');}

async function listPublicImages(): Promise<string[]> {
  try {
    const files = await readdir(resolve(root, 'images'));
    return files
      .filter(f => /\.(png|jpe?g|webp|svg)$/i.test(f))
      .sort()
      .map(f => `images/${f}`);
  } catch {
    return [];
  }
}

function broadcastMenuUpdate() {
  const payload = `event: menu-updated\ndata: ${Date.now()}\n\n`;
  for (const client of menuSubscribers) {
    try {
      client.write(payload);
    } catch {
      menuSubscribers.delete(client);
    }
  }
}

const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp'};

createServer(async(req,res)=>{
  const json=(status:number,data:unknown)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  try{
    const path=new URL(req.url||'/', 'http://localhost').pathname;
    const token=req.headers.cookie?.match(/(?:^|;\s*)karati_staff=([a-f0-9]{64})(?:;|$)/)?.[1]||'';
    const authorized=staffAuth.isAuthorized(token);

    if(req.method==='POST'&&path==='/api/staff/login'){
      const b=await readJSON(req);
      const id=staffAuth.login(String(b.username||''),String(b.password||''),token);
      res.setHeader('Set-Cookie',`karati_staff=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${staffAuth.getSessionMaxAgeSeconds()}`);
      return json(200,{ok:true});
    }
    if(req.method==='POST'&&path==='/api/staff/logout'){
      staffAuth.logout(token);
      res.setHeader('Set-Cookie','karati_staff=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
      return json(200,{ok:true});
    }
    if(path.startsWith('/api/admin/')&&!authorized)return json(401,{error:'Staff login required'});

    if(path.startsWith('/api/')){
      if(req.method==='GET'&&path==='/api/menu/stream'){
        res.writeHead(200,{
          'Content-Type':'text/event-stream; charset=utf-8',
          'Cache-Control':'no-cache, no-transform',
          'Connection':'keep-alive',
        });
        res.write(': connected\n\n');
        menuSubscribers.add(res);
        const keepAlive=setInterval(()=>{try{res.write(': ping\n\n');}catch{clearInterval(keepAlive);menuSubscribers.delete(res);}},25000);
        req.on('close',()=>{clearInterval(keepAlive);menuSubscribers.delete(res);});
        return;
      }

      if(req.method==='GET'&&path==='/api/admin/orders')return json(200,pickupQueue.getTodayQueue());
      if(req.method==='GET'&&path==='/api/admin/orders/history')return json(200,pickupQueue.getOrderHistory());
      if(req.method==='POST'&&/^\/api\/admin\/orders\/\d+$/.test(path)){
        const b=await readJSON(req);
        pickupQueue.updateStatus(Number(path.split('/').pop()),b.status);
        return json(200,{ok:true});
      }

      if(req.method==='GET'&&path==='/api/admin/menu'){
        return json(200,menuCatalog.getOverview(await listPublicImages()));
      }
      if(req.method==='POST'&&path==='/api/admin/menu'){
        const b=await readJSON(req);
        const item=menuCatalog.createItem(b);
        broadcastMenuUpdate();
        return json(201,{item});
      }
      if(/^\/api\/admin\/menu\/\d+$/.test(path)){
        const id=Number(path.split('/').pop());
        if(req.method==='PUT'){
          const b=await readJSON(req);
          const item=menuCatalog.updateItem(id,b);
          broadcastMenuUpdate();
          return json(200,{item});
        }
        if(req.method==='PATCH'){
          const b=await readJSON(req);
          const item=menuCatalog.toggleAvailability(id,Boolean(b.isAvailable));
          broadcastMenuUpdate();
          return json(200,{item});
        }
        if(req.method==='DELETE'){
          menuCatalog.deleteItem(id);
          broadcastMenuUpdate();
          return json(200,{deleted:true});
        }
      }

      const menu=loadMenu();
      if(req.method==='GET'&&path==='/api/menu')return json(200,{items:menu.getItems(),categories:menu.getCategories()});
      if(req.method==='POST'&&path==='/api/quote'){const b=await readJSON(req);return json(200,createLine(menu,b.itemId,b.quantity,b.optionIds,'preview'));}
      let sid=req.headers.cookie?.match(/(?:^|;\s*)karati=([a-f0-9-]+)/)?.[1];
      if(!sid||!sessions.has(sid)){sid=randomUUID();sessions.set(sid,newSession());res.setHeader('Set-Cookie',`karati=${sid}; HttpOnly; SameSite=Strict; Path=/`);}
      let s=sessions.get(sid)!;
      if(req.method==='GET'&&path==='/api/cart')return json(200,{...s.checkout.snapshot(),pickupNumber:pickupNumber(s.order.getOrderId())});
      if(req.method==='POST'&&path==='/api/cart/items'){const b=await readJSON(req);s.order.addItem(menu,b.itemId,b.quantity,b.optionIds);}
      else if(req.method==='DELETE'&&path.startsWith('/api/cart/items/'))s.order.removeItem(path.split('/').pop()!);
      else if(req.method==='POST'&&path==='/api/cart/discount'){const b=await readJSON(req);s.checkout.selectDiscount(b.rate);}
      else if(req.method==='POST'&&path==='/api/cart/submit'){if(s.order.getStatus()!==OrderStatus.Submitted){if(!s.order.getItems().length)throw new Error('Cart is empty');saveOrder(s.order.getOrderId(),s.checkout.snapshot());s.order.submit();}}
      else if(req.method==='POST'&&path==='/api/cart/reset'){if(s.order.getStatus()!==OrderStatus.Submitted)throw new Error('Submit first');s=newSession();sessions.set(sid,s);}
      else return json(404,{error:'Unknown API'});
      return json(200,{...s.checkout.snapshot(),pickupNumber:pickupNumber(s.order.getOrderId())});
    }

    if(req.method!=='GET')return json(405,{error:'Method not allowed'});
    const target=resolve(root,'.'+decodeURIComponent(path==='/'?'/index.html':path));
    if(!target.startsWith(resolve(root)+sep))return json(403,{error:'Forbidden'});
    if(target===resolve(root,'admin.html')&&!authorized){res.writeHead(302,{Location:'/staff-login.html','Cache-Control':'no-store'});return res.end();}
    if(target===resolve(root,'admin.html'))res.setHeader('Cache-Control','no-store');
    try{const data=await readFile(target);res.writeHead(200,{'Content-Type':mime[extname(target)]||'application/octet-stream'});res.end(data);}catch{return json(404,{error:'File not found'});}
  }catch(e){
    const status = typeof (e as {statusCode?: unknown})?.statusCode === 'number'
      ? (e as {statusCode: number}).statusCode
      : 400;
    json(status,{error:e instanceof Error?e.message:'Unexpected error'});
  }
}).listen(8000,'127.0.0.1',()=>console.log('Karati Brunch: http://127.0.0.1:8000'));
