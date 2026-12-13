import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadMenu, menuItemRepository} from './database.ts';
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
    new PickupQueueOrder({pickupNumber: 1, submittedAt: '2026-12-13T00:00:00Z', status: 'Pending', order: {}}),
  ];
  const mockRepo: OrderQueueRepository = {
    listOrders: () => queueStore,
    updateOrderStatus: (num, status) => {
      const target = queueStore.find(o => o.getPickupNumber() === num);
      if (!target) throw new Error('Order not found');
      target.changeStatus(status);
    },
  };
  const queue = new PickupQueueManager(mockRepo);
  queue.updateStatus(1, 'Preparing');
  assert.equal(queue.getOrders()[0].getStatus(), 'Preparing');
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
