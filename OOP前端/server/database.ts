import {DatabaseSync} from 'node:sqlite';
import {Menu,MenuItem,Categories} from './models.ts';
import {fileURLToPath} from 'node:url';
const db=new DatabaseSync(fileURLToPath(new URL('../data/karati_brunch.db',import.meta.url)));
export function loadMenu(){
  const categories=db.prepare('SELECT * FROM categories ORDER BY sort_order,id').all().map(r=>new Categories(Number(r.id),String(r.name),String(r.icon),Number(r.sort_order)));
  const items=db.prepare('SELECT m.*,c.name AS category FROM menu_items m JOIN categories c ON c.id=m.category_id WHERE m.is_available=1 ORDER BY c.sort_order,m.sort_order,m.id').all().map(r=>new MenuItem(Number(r.id),String(r.name),Number(r.price),String(r.description),Boolean(r.is_available),String(r.image),String(r.category)));
  return new Menu(items,categories);
}

db.exec(`CREATE TABLE IF NOT EXISTS submitted_orders (pickup_number INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL UNIQUE, submitted_at TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending')`);
export function saveOrder(orderId:string,payload:unknown){
 db.prepare('INSERT INTO submitted_orders(order_id,submitted_at,payload) VALUES(?,?,?) ON CONFLICT(order_id) DO NOTHING').run(orderId,new Date().toISOString(),JSON.stringify(payload));
 return pickupNumber(orderId);
}
export function pickupNumber(orderId:string){return db.prepare('SELECT pickup_number FROM submitted_orders WHERE order_id=?').get(orderId)?.pickup_number ?? null;}
export function listOrders(){return db.prepare('SELECT * FROM submitted_orders ORDER BY pickup_number').all().map(r=>({pickupNumber:r.pickup_number,submittedAt:r.submitted_at,status:r.status,order:JSON.parse(String(r.payload))}));}
export function updateOrder(number:number,status:string){if(!['Pending','Preparing','Ready','Completed'].includes(status))throw new Error('Invalid status');if(!db.prepare('UPDATE submitted_orders SET status=? WHERE pickup_number=?').run(status,number).changes)throw new Error('Order not found');}
