// Restaurant ordering domain classes
class MenuItem {
  constructor(id, name, price, category, image) { Object.assign(this,{id,name,price,category,image}); }
}
class OrderItem {
  constructor(product) { this.product=product; this.quantity=1; }
  get subtotal(){ return this.product.price*this.quantity; }
}
class Order {
  constructor(){ this.items=new Map(); this.discountRate=0; }
  add(product){ const item=this.items.get(product.id); if(item) item.quantity++; else this.items.set(product.id,new OrderItem(product)); }
  remove(id){ const item=this.items.get(id); if(item && --item.quantity===0) this.items.delete(id); }
  delete(id){ this.items.delete(id); }
  get count(){ return [...this.items.values()].reduce((n,i)=>n+i.quantity,0); }
  get subtotal(){ return [...this.items.values()].reduce((n,i)=>n+i.subtotal,0); }
  get discount(){ return Math.round(this.subtotal*this.discountRate); }
  get total(){ return this.subtotal-this.discount; }
}
document.addEventListener('DOMContentLoaded',()=>{
 const $=id=>document.getElementById(id), cards=[...document.querySelectorAll('.food-card')], modal=$('cartModal'), body=$('cartBody'), foot=$('cartFoot');
 const products=cards.map((c,id)=>new MenuItem(id,c.querySelector('.food-title').textContent.trim(),Number(c.querySelector('.food-price').textContent.replace(/[^0-9]/g,'')),c.dataset.category,c.querySelector('img').getAttribute('src')));
 let order=new Order(), number=1, completed=false;
 const money=n=>'NT$'+n.toLocaleString('en-TW');
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 window.w3_open=()=>{$('mySidebar').style.display='block';$('myOverlay').style.display='block';};
 window.w3_close=()=>{$('mySidebar').style.display='none';$('myOverlay').style.display='none';};
 document.querySelectorAll('.filter-btn').forEach(btn=>btn.onclick=()=>{document.querySelectorAll('.filter-btn').forEach(b=>b.classList.toggle('active',b===btn));cards.forEach(c=>c.hidden=btn.dataset.filter!=='all'&&c.dataset.category!==btn.dataset.filter);w3_close();document.getElementById('menu-section').scrollIntoView({behavior:'smooth'});});
 function refresh(){
  document.querySelectorAll('.cart-count').forEach(e=>{e.textContent=order.count;e.hidden=!order.count;});
  cards.forEach((c,id)=>{const q=order.items.get(id)?.quantity||0;c.querySelector('.cart-qty').textContent=q;c.querySelector('.btn-cart-remove').disabled=!q;c.classList.toggle('in-cart',!!q);});
  document.querySelectorAll('.cart-bar-total').forEach(e=>e.textContent=money(order.total));
  if(!completed) render();
 }
 function render(){
  body.innerHTML=order.count?[...order.items.values()].map(i=>`<div class="cart-item" data-id="${i.product.id}"><img src="${esc(i.product.image)}" alt="${esc(i.product.name)}"><div class="cart-item-info"><p class="cart-item-title">${esc(i.product.name)}</p><span class="cart-item-unit">${money(i.product.price)} each</span></div><div class="cart-item-qty"><button data-act="minus" aria-label="Decrease quantity">−</button><span>${i.quantity}</span><button data-act="plus" aria-label="Increase quantity">+</button></div><div class="cart-item-sub">${money(i.subtotal)}</div><button class="cart-item-delete" data-act="delete" aria-label="Remove item"><i class="fa fa-trash"></i></button></div>`).join(''):'<div class="cart-empty"><i class="fa fa-shopping-cart"></i><p>Your cart is empty.<br>Add something delicious from the menu!</p></div>';
  $('cartSubtotal').textContent=money(order.subtotal);$('cartDiscount').textContent='−'+money(order.discount);$('cartDiscountLine').hidden=!order.discount;$('cartTotal').textContent=money(order.total);$('cartConfirmBtn').disabled=!order.count;
 }
 cards.forEach((c,id)=>{c.querySelector('.btn-cart-add').onclick=()=>{order.add(products[id]);refresh();};c.querySelector('.btn-cart-remove').onclick=()=>{order.remove(id);refresh();};});
 body.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b)return;const id=Number(b.closest('.cart-item').dataset.id);if(b.dataset.act==='plus')order.add(products[id]);else if(b.dataset.act==='minus')order.remove(id);else order.delete(id);refresh();});
 function close(){modal.classList.remove('open');document.body.style.overflow='';if(completed){completed=false;foot.style.display='';refresh();}}
 document.querySelectorAll('.cart-trigger').forEach(b=>b.onclick=()=>{modal.classList.add('open');document.body.style.overflow='hidden';render();});
 $('closeCartBtn').onclick=$('cartContinueBtn').onclick=close;modal.onclick=e=>{if(e.target===modal)close();};document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 $('cartCouponSelect').onchange=e=>{order.discountRate=Number(e.target.value)/100;refresh();};
 for(const [id,err] of [['cartAddressSelect','cartAddressError'],['cartPaymentSelect','cartPaymentError']]) $(id).onchange=()=>{$(err).hidden=true;$(id).classList.remove('invalid');};
 $('cartConfirmBtn').onclick=()=>{
  if(!order.count)return;
  for(const [id,err] of [['cartAddressSelect','cartAddressError'],['cartPaymentSelect','cartPaymentError']]) if(!$(id).value){$(err).hidden=false;$(id).classList.add('invalid');$(id).focus();return;}
  const ticket=String(number++).padStart(3,'0'), total=order.total, count=order.count, type=$('cartAddressSelect').selectedOptions[0].textContent, payment=$('cartPaymentSelect').selectedOptions[0].textContent;
  completed=true;foot.style.display='none';body.innerHTML=`<div class="cart-success"><i class="fa fa-check-circle"></i><h3>Order Confirmed!</h3><p>Pickup number</p><h2 style="font-size:48px;margin:8px">${ticket}</h2><p>${count} item(s) &bull; ${money(total)} &bull; ${esc(type)}</p><p>${esc(payment)} — demo only</p><p>Please collect your order at the counter.</p><button class="btn-ocean-primary" id="cartDoneBtn">Start New Order</button></div>`;
  order=new Order();for(const id of ['cartAddressSelect','cartPaymentSelect','cartCouponSelect']) $(id).value='';refresh();$('cartDoneBtn').onclick=close;
 };
 refresh();
});