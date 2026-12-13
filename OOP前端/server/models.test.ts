import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {
  loadMenu,
  menuItemRepository,
  ensureSubmittedOrdersSchema,
  saveOrderInDb,
  SqliteOrderQueueRepository,
} from './database.ts';
import {
  MenuCatalogManager,
  MenuItemDraft,
  PickupQueueManager,
  PickupQueueOrder,
  StaffSessionManager,
  type OrderQueueRepository,
} from './adminModels.ts';
import {Order,Checkout,createLine,OrderStatus} from './models.ts';

test('menu, paid options, discount, submit and validation',()=>{const menu=loadMenu();assert.equal(menu.getItems().length,12);const order=new Order('test');order.addItem(menu,1,2,['cheese','egg']);assert.equal(order.calculateTotal(),140);const checkout=new Checkout(order);checkout.selectDiscount(10);assert.equal(checkout.calculateFinalTotal(),126);checkout.selectDiscount(5);assert.equal(checkout.calculateFinalTotal(),133);assert.throws(()=>createLine(menu,1,1,['full'],'x'));assert.throws(()=>createLine(menu,1,0,[],'x'));assert.throws(()=>createLine(menu,10,1,[],'x'));order.submit();assert.equal(order.getStatus(),OrderStatus.Submitted);assert.throws(()=>order.removeItem('1'));});

test('automatic combo counts quantities and stacks identity discount after combo',()=>{
  const menu=loadMenu(); const order=new Order('combo'); const checkout=new Checkout(order);
  order.addItem(menu,1,2,['cheese']); order.addItem(menu,7,2,[]); order.addItem(menu,10,1,['full']);
  assert.equal(checkout.snapshot().comboCount,1); assert.equal(checkout.snapshot().comboDiscount,20);
  order.addItem(menu,10,1,['half']);
  assert.equal(order.calculateTotal(),290); assert.equal(checkout.snapshot().comboCount,2);
  assert.equal(checkout.snapshot().comboDiscount,40); assert.equal(checkout.calculateFinalTotal(),250);
  checkout.selectDiscount(10); assert.equal(checkout.calculateFinalTotal(),225);
  checkout.selectDiscount(5); assert.equal(checkout.calculateFinalTotal(),237);
  order.removeItem(order.getItems().find(i=>i.getMenuItem().getCategory()==='Side Dishes')!.lineId);
  assert.equal(checkout.snapshot().comboCount,0); assert.equal(checkout.snapshot().comboDiscount,0);
});

test('MenuCatalogManager OOP validation, CRUD, and availability sync with loadMenu', () => {
  const catalog = new MenuCatalogManager(menuItemRepository);
  assert.throws(() => new MenuItemDraft({categoryId: 1, name: '', price: 50, description: 'd', image: 'images/main1.png'}));
  assert.throws(() => new MenuItemDraft({categoryId: 1, name: 'Valid', price: -5, description: 'd', image: 'images/main1.png'}));
  assert.throws(() => catalog.createItem({categoryId: 999, name: 'NoCat', price: 50, description: 'd', image: 'images/main1.png'}));

  const created = catalog.createItem({
    categoryId: 1,
    name: '__test_menu_item__',
    price: 99,
    description: 'Temporary test item',
    image: 'images/main1.png',
    isAvailable: true,
  });

  try {
    assert.equal(loadMenu().getItems().some(i => i.getItemId() === created.getId()), true);
    assert.equal(catalog.getOverview().items.some(i => i.getId() === created.getId()), true);

    const hidden = catalog.toggleAvailability(created.getId(), false);
    assert.equal(hidden.getIsAvailable(), false);
    assert.equal(loadMenu().getItems().some(i => i.getItemId() === created.getId()), false);
    assert.equal(catalog.getOverview().items.some(i => i.getId() === created.getId() && !i.getIsAvailable()), true);

    const updated = catalog.updateItem(created.getId(), {
      categoryId: 2,
      name: '__test_menu_item_updated__',
      price: 120,
      description: 'Updated description',
      image: 'images/side1.png',
    });
    assert.equal(updated.getCategory(), 'Side Dishes');
    assert.equal(updated.getPrice(), 120);

    catalog.toggleAvailability(created.getId(), true);
    assert.equal(loadMenu().getItems().find(i => i.getItemId() === created.getId())?.getPrice(), 120);
  } finally {
    catalog.deleteItem(created.getId());
    assert.equal(catalog.getOverview().items.some(i => i.getId() === created.getId()), false);
  }
});

test('PickupQueueManager and StaffSessionManager enforce domain rules', () => {
  const queueStore: PickupQueueOrder[] = [
    new PickupQueueOrder({
      id: 1,
      orderId: 'o1',
      orderDate: '2026-12-13',
      pickupNumber: 1,
      submittedAt: '2026-12-13T00:00:00Z',
      status: 'Pending',
      order: {},
    }),
  ];
  const mockRepo: OrderQueueRepository = {
    listTodayOrders: () => queueStore,
    listHistoryOrders: () => [],
    updateOrderStatus: (rowId, status) => {
      const target = queueStore.find(o => o.getId() === rowId);
      if (!target) throw new Error('Order not found');
      target.changeStatus(status);
    },
  };
  const queue = new PickupQueueManager(mockRepo, () => '2026-12-13');
  queue.updateStatus(1, 'Preparing');
  assert.equal(queue.getTodayQueue().orders[0].getStatus(), 'Preparing');
  assert.throws(() => queue.updateStatus(1, 'InvalidStatus'));
  assert.throws(() => queue.updateStatus(0, 'Ready'));

  const auth = new StaffSessionManager('admin', 'secret', {maxFailedAttempts: 2, lockoutDurationMs: 60000});
  assert.throws(() => auth.login('admin', 'wrong', '', 1000));
  assert.throws(() => auth.login('admin', 'wrong', '', 1001));
  assert.throws(() => auth.login('admin', 'secret', '', 1002), /Too many attempts/);

  const token = auth.login('admin', 'secret', '', 70000);
  assert.equal(auth.isAuthorized(token, 70001), true);
  auth.logout(token);
  assert.equal(auth.isAuthorized(token, 70002), false);
});

test('daily order reset, legacy migration, and order history persistence', () => {
  const memDb = new DatabaseSync(':memory:');
  memDb.exec(`
    CREATE TABLE submitted_orders (
      pickup_number INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL UNIQUE,
      submitted_at TEXT NOT NULL,
      payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending'
    );
  `);
  memDb.prepare('INSERT INTO submitted_orders (order_id, submitted_at, payload, status) VALUES (?, ?, ?, ?)')
    .run('legacy-1', '2026-12-12T02:00:00.000Z', '{"items":[],"total":60}', 'Completed');
  memDb.prepare('INSERT INTO submitted_orders (order_id, submitted_at, payload, status) VALUES (?, ?, ?, ?)')
    .run('legacy-2', '2026-12-12T03:00:00.000Z', '{"items":[],"total":50}', 'Completed');

  ensureSubmittedOrdersSchema(memDb);

  const day13Morning = new Date('2026-12-13T01:00:00.000Z');
  const day13Noon = new Date('2026-12-13T04:00:00.000Z');
  assert.equal(saveOrderInDb(memDb, 'today-1', {items: [], total: 100}, day13Morning), 1);
  assert.equal(saveOrderInDb(memDb, 'today-2', {items: [], total: 80}, day13Noon), 2);

  let currentDay = '2026-12-13';
  const repo = new SqliteOrderQueueRepository(memDb);
  const manager = new PickupQueueManager(repo, () => currentDay);

  assert.equal(manager.getTodayQueue().orders.length, 2);
  assert.equal(manager.getTodayQueue().orders[0].getPickupNumber(), 1);
  assert.equal(manager.getOrderHistory().orders.length, 2);

  // Next calendar day automatically resets queue to empty, starts pickup at #001, and moves previous day to history
  currentDay = '2026-12-14';
  assert.equal(manager.getTodayQueue().orders.length, 0);
  assert.equal(manager.getOrderHistory().orders.length, 4);
  assert.equal(saveOrderInDb(memDb, 'day14-1', {items: [], total: 95}, new Date('2026-12-14T01:00:00.000Z')), 1);
  assert.equal(manager.getTodayQueue().orders.length, 1);
});
