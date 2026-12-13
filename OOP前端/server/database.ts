import {DatabaseSync} from 'node:sqlite';
import {Menu,MenuItem,Categories} from './models.ts';
import {
  ManagedMenuItem,
  MenuItemDraft,
  PickupQueueManager,
  PickupQueueOrder,
  type AdminCategory,
  type MenuItemRepository,
  type OrderQueueRepository,
  type QueueOrderStatus,
} from './adminModels.ts';
import {fileURLToPath} from 'node:url';

const db=new DatabaseSync(fileURLToPath(new URL('../data/karati_brunch.db',import.meta.url)));
db.exec('PRAGMA foreign_keys = ON;');

export function ensureSubmittedOrdersSchema(sqlite: DatabaseSync): void {
  const tableExists = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'submitted_orders'")
    .get();

  if (!tableExists) {
    sqlite.exec(`
      CREATE TABLE submitted_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL UNIQUE,
        order_date TEXT NOT NULL,
        pickup_number INTEGER NOT NULL,
        submitted_at TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        archived_at TEXT DEFAULT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_active_daily_pickup
        ON submitted_orders(order_date, pickup_number)
        WHERE archived_at IS NULL;
    `);
    return;
  }

  const columns = sqlite.prepare('PRAGMA table_info(submitted_orders)').all() as Array<{name: string}>;
  const hasOrderDate = columns.some(c => c.name === 'order_date');
  if (hasOrderDate) {
    sqlite.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_active_daily_pickup
        ON submitted_orders(order_date, pickup_number)
        WHERE archived_at IS NULL;
    `);
    return;
  }

  sqlite.exec('BEGIN');
  try {
    sqlite.exec('ALTER TABLE submitted_orders RENAME TO submitted_orders_legacy;');
    sqlite.exec(`
      CREATE TABLE submitted_orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT NOT NULL UNIQUE,
        order_date TEXT NOT NULL,
        pickup_number INTEGER NOT NULL,
        submitted_at TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        archived_at TEXT DEFAULT NULL
      );
      CREATE UNIQUE INDEX idx_active_daily_pickup
        ON submitted_orders(order_date, pickup_number)
        WHERE archived_at IS NULL;
    `);

    const legacyRows = sqlite
      .prepare('SELECT pickup_number, order_id, submitted_at, payload, status FROM submitted_orders_legacy ORDER BY pickup_number ASC')
      .all() as Array<{
        pickup_number: number;
        order_id: string;
        submitted_at: string;
        payload: string;
        status: string;
      }>;

    const counters = new Map<string, number>();
    const insertStmt = sqlite.prepare(
      'INSERT INTO submitted_orders (order_id, order_date, pickup_number, submitted_at, payload, status) VALUES (?, ?, ?, ?, ?, ?)'
    );

    for (const row of legacyRows) {
      const parsed = new Date(row.submitted_at);
      const orderDate = Number.isNaN(parsed.getTime())
        ? PickupQueueManager.formatBusinessDate()
        : PickupQueueManager.formatBusinessDate(parsed);
      const nextNum = (counters.get(orderDate) ?? 0) + 1;
      counters.set(orderDate, nextNum);
      insertStmt.run(row.order_id, orderDate, nextNum, row.submitted_at, row.payload, row.status);
    }

    sqlite.exec('DROP TABLE submitted_orders_legacy;');
    sqlite.exec('COMMIT');
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

ensureSubmittedOrdersSchema(db);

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

  private mapOrderRow(r: Record<string, unknown>): PickupQueueOrder {
    return new PickupQueueOrder({
      id: Number(r.id),
      orderId: String(r.order_id),
      orderDate: String(r.order_date),
      pickupNumber: Number(r.pickup_number),
      submittedAt: String(r.submitted_at),
      status: String(r.status) as QueueOrderStatus,
      archivedAt: r.archived_at ? String(r.archived_at) : null,
      order: JSON.parse(String(r.payload)),
    });
  }

  listTodayOrders(businessDate: string): PickupQueueOrder[] {
    return this.sqlite
      .prepare('SELECT * FROM submitted_orders WHERE order_date = ? AND archived_at IS NULL ORDER BY pickup_number ASC, id ASC')
      .all(businessDate)
      .map(r => this.mapOrderRow(r as Record<string, unknown>));
  }

  listHistoryOrders(businessDate: string): PickupQueueOrder[] {
    return this.sqlite
      .prepare('SELECT * FROM submitted_orders WHERE order_date < ? OR archived_at IS NOT NULL ORDER BY order_date DESC, id DESC')
      .all(businessDate)
      .map(r => this.mapOrderRow(r as Record<string, unknown>));
  }

  updateOrderStatus(orderRowId: number, status: QueueOrderStatus): void {
    const info = this.sqlite
      .prepare('UPDATE submitted_orders SET status = ? WHERE id = ?')
      .run(status, orderRowId);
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

export function saveOrderInDb(sqlite: DatabaseSync, orderId: string, payload: unknown, now = new Date()): number | null {
  const existing = sqlite
    .prepare('SELECT pickup_number FROM submitted_orders WHERE order_id = ?')
    .get(orderId) as {pickup_number: number} | undefined;
  if (existing) return Number(existing.pickup_number);

  const orderDate = PickupQueueManager.formatBusinessDate(now);
  const submittedAt = now.toISOString();

  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const nextRow = sqlite
      .prepare('SELECT COALESCE(MAX(pickup_number), 0) + 1 AS next_num FROM submitted_orders WHERE order_date = ? AND archived_at IS NULL')
      .get(orderDate) as {next_num: number};
    const nextNum = Number(nextRow.next_num);

    sqlite
      .prepare('INSERT INTO submitted_orders (order_id, order_date, pickup_number, submitted_at, payload) VALUES (?, ?, ?, ?, ?)')
      .run(orderId, orderDate, nextNum, submittedAt, JSON.stringify(payload));
    sqlite.exec('COMMIT');
    return nextNum;
  } catch (err) {
    sqlite.exec('ROLLBACK');
    throw err;
  }
}

export function saveOrder(orderId:string,payload:unknown, now = new Date()){
  return saveOrderInDb(db, orderId, payload, now);
}

export function pickupNumber(orderId:string){
  return db.prepare('SELECT pickup_number FROM submitted_orders WHERE order_id=?').get(orderId)?.pickup_number ?? null;
}
