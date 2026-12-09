import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadMenu} from './database.ts';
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
