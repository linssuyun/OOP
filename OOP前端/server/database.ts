import {DatabaseSync} from 'node:sqlite';
import {Menu,MenuItem,Categories} from './models.ts';
import {fileURLToPath} from 'node:url';
const db=new DatabaseSync(fileURLToPath(new URL('../data/karati_brunch.db',import.meta.url)),{readOnly:true});
export function loadMenu(){
  const categories=db.prepare('SELECT * FROM categories ORDER BY sort_order,id').all().map(r=>new Categories(Number(r.id),String(r.name),String(r.icon),Number(r.sort_order)));
  const items=db.prepare('SELECT m.*,c.name AS category FROM menu_items m JOIN categories c ON c.id=m.category_id WHERE m.is_available=1 ORDER BY c.sort_order,m.sort_order,m.id').all().map(r=>new MenuItem(Number(r.id),String(r.name),Number(r.price),String(r.description),Boolean(r.is_available),String(r.image),String(r.category)));
  return new Menu(items,categories);
}
