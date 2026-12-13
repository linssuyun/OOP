import {DatabaseSync} from 'node:sqlite';
import {Menu,MenuItem,Categories} from './models.ts';
import {
  ManagedMenuItem,
  MenuItemDraft,
  PickupQueueOrder,
  type AdminCategory,
  type MenuItemRepository,
  type OrderQueueRepository,
  type QueueOrderStatus,
} from './adminModels.ts';
import {fileURLToPath} from 'node:url';

const db=new DatabaseSync(fileURLToPath(new URL('../data/karati_brunch.db',import.meta.url)));
db.exec('PRAGMA foreign_keys = ON;');
db.exec(`CREATE TABLE IF NOT EXISTS submitted_orders (pickup_number INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL UNIQUE, submitted_at TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending')`);

export class SqliteMenuItemRepository implements MenuItemRepository {
  private readonly sqlite: DatabaseSync;

  constructor(sqlite: DatabaseSync) {
    this.sqlite = sqlite;
  }

  listCategories(): AdminCategory[] {
    return this.sqlite
      .prepare('SELECT id, name, icon, sort_order FROM categories ORDER BY sort_order, id')
      .all()
      .map(r => ({
        id: Number(r.id),
        name: String(r.name),
        icon: String(r.icon),
        sortOrder: Number(r.sort_order),
      }));
  }

  private mapRow(r: Record<string, unknown>): ManagedMenuItem {
    return new ManagedMenuItem({
      id: Number(r.id),
      categoryId: Number(r.category_id),
      category: String(r.category),
      name: String(r.name),
      price: Number(r.price),
      description: String(r.description),
      image: String(r.image),
      isAvailable: Boolean(r.is_available),
      sortOrder: Number(r.sort_order),
    });
  }

  listAllItems(): ManagedMenuItem[] {
    return this.sqlite
      .prepare('SELECT m.*, c.name AS category FROM menu_items m JOIN categories c ON c.id = m.category_id ORDER BY c.sort_order, m.sort_order, m.id')
      .all()
      .map(r => this.mapRow(r as Record<string, unknown>));
  }

  getItemById(id: number): ManagedMenuItem {
    const row = this.sqlite
      .prepare('SELECT m.*, c.name AS category FROM menu_items m JOIN categories c ON c.id = m.category_id WHERE m.id = ?')
      .get(id);
    if (!row) throw new Error('Menu item not found');
    return this.mapRow(row as Record<string, unknown>);
  }

  createItem(draft: MenuItemDraft): ManagedMenuItem {
    const nextOrderRow = this.sqlite
      .prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order FROM menu_items WHERE category_id = ?')
      .get(draft.getCategoryId()) as {next_order: number};

    try {
      const info = this.sqlite
        .prepare('INSERT INTO menu_items (category_id, name, price, description, image, is_available, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(
          draft.getCategoryId(),
          draft.getName(),
          draft.getPrice(),
          draft.getDescription(),
          draft.getImage(),
          draft.getIsAvailable() ? 1 : 0,
          Number(nextOrderRow.next_order)
        );
      return this.getItemById(Number(info.lastInsertRowid));
    } catch (e) {
      if (e instanceof Error && e.message.includes('UNIQUE')) {
        throw new Error('Item name already exists');
      }
      throw e;
    }
  }

  updateItem(id: number, draft: MenuItemDraft): ManagedMenuItem {
    this.getItemById(id);
    try {
      this.sqlite
        .prepare('UPDATE menu_items SET category_id = ?, name = ?, price = ?, description = ?, image = ? WHERE id = ?')
        .run(
          draft.getCategoryId(),
          draft.getName(),
          draft.getPrice(),
          draft.getDescription(),
          draft.getImage(),
          id
        );
      return this.getItemById(id);
    } catch (e) {
      if (e instanceof Error && e.message.includes('UNIQUE')) {
        throw new Error('Item name already exists');
      }
      throw e;
    }
  }

  setAvailability(id: number, isAvailable: boolean): ManagedMenuItem {
    this.getItemById(id);
    this.sqlite
      .prepare('UPDATE menu_items SET is_available = ? WHERE id = ?')
      .run(isAvailable ? 1 : 0, id);
    return this.getItemById(id);
  }

  deleteItem(id: number): void {
    const info = this.sqlite.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
    if (!info.changes) throw new Error('Menu item not found');
  }
}

export class SqliteOrderQueueRepository implements OrderQueueRepository {
  private readonly sqlite: DatabaseSync;

  constructor(sqlite: DatabaseSync) {
    this.sqlite = sqlite;
  }

  listOrders(): PickupQueueOrder[] {
    return this.sqlite
      .prepare('SELECT * FROM submitted_orders ORDER BY pickup_number')
      .all()
      .map(r => new PickupQueueOrder({
        pickupNumber: Number(r.pickup_number),
        submittedAt: String(r.submitted_at),
        status: String(r.status) as QueueOrderStatus,
        order: JSON.parse(String(r.payload)),
      }));
  }

  updateOrderStatus(pickupNumber: number, status: QueueOrderStatus): void {
    const info = this.sqlite
      .prepare('UPDATE submitted_orders SET status = ? WHERE pickup_number = ?')
      .run(status, pickupNumber);
    if (!info.changes) throw new Error('Order not found');
  }
}

export const menuItemRepository = new SqliteMenuItemRepository(db);
export const orderQueueRepository = new SqliteOrderQueueRepository(db);

export function loadMenu(){
  const categories=db.prepare('SELECT * FROM categories ORDER BY sort_order,id').all().map(r=>new Categories(Number(r.id),String(r.name),String(r.icon),Number(r.sort_order)));
  const items=db.prepare('SELECT m.*,c.name AS category FROM menu_items m JOIN categories c ON c.id=m.category_id WHERE m.is_available=1 ORDER BY c.sort_order,m.sort_order,m.id').all().map(r=>new MenuItem(Number(r.id),String(r.name),Number(r.price),String(r.description),Boolean(r.is_available),String(r.image),String(r.category)));
  return new Menu(items,categories);
}

export function saveOrder(orderId:string,payload:unknown){
  db.prepare('INSERT INTO submitted_orders(order_id,submitted_at,payload) VALUES(?,?,?) ON CONFLICT(order_id) DO NOTHING').run(orderId,new Date().toISOString(),JSON.stringify(payload));
  return pickupNumber(orderId);
}

export function pickupNumber(orderId:string){
  return db.prepare('SELECT pickup_number FROM submitted_orders WHERE order_id=?').get(orderId)?.pickup_number ?? null;
}
