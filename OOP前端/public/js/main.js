document.addEventListener('DOMContentLoaded', async () => {
  const $ = id => document.getElementById(id);
  // Banner rotation is purely a presentation feature.
  const carousel = $('heroCarousel');
  const slides = [...carousel.querySelectorAll('.hero-slide')];
  const dots = [...carousel.querySelectorAll('.hero-dot')];
  let slideIndex = 0, slideTimer;
  let paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function showSlide(index) {
    slideIndex = index;
    slides.forEach((slide,i) => slide.hidden = i !== index);
    dots.forEach((dot,i) => {dot.classList.toggle('active',i===index);dot.setAttribute('aria-pressed',String(i===index));});
  }
  function scheduleSlide() {
    clearInterval(slideTimer);
    if (!paused && !document.hidden) slideTimer=setInterval(()=>showSlide((slideIndex+1)%slides.length),7000);
  }
  dots.forEach((dot,i)=>dot.onclick=()=>{showSlide(i);scheduleSlide();});
  document.addEventListener('visibilitychange',scheduleSlide);
  scheduleSlide();
  async function api(path, method='GET', data) {
    const response = await fetch('/api/'+path, {method, ...(data === undefined ? {} : {headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Request failed');
    return result;
  }
  const money = n => 'NT$' + n.toLocaleString('en-TW');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let menu, order;
  try { menu = await api('menu'); order = await api('cart'); }
  catch(e) { $('foodGrid').textContent = 'Unable to connect to the server: '+e.message; return; }
  let products = menu.items;
  let cards = [];
  let activeFilter = 'all';
  const sidebarCategories = document.querySelector('.sidebar-categories');
  const dishModal = $('dishModal'), cartModal = $('cartModal'), body = $('cartBody');
  let product, quantity = 1, stage = 'cart', activeModal = null, previousFocus = null, toastTimer;
  window.w3_open = () => { $('mySidebar').style.display = 'block'; $('myOverlay').style.display = 'block'; };
  window.w3_close = () => { $('mySidebar').style.display = 'none'; $('myOverlay').style.display = 'none'; };

  function applyCategoryFilter() {
    sidebarCategories.querySelectorAll('.filter-btn').forEach(b => b.classList.toggle('active', b.dataset.filter === activeFilter));
    cards.forEach(c => c.hidden = activeFilter !== 'all' && c.dataset.category !== activeFilter);
  }

  function renderMenu(nextMenu) {
    menu = nextMenu;
    products = menu.items;
    if (activeFilter !== 'all' && !menu.categories.some(c => c.name === activeFilter)) {
      activeFilter = 'all';
    }
    $('foodGrid').innerHTML = products.map((p, idx) => `<article class="food-card" role="button" tabindex="0" data-index="${idx}" data-category="${esc(p.category)}" aria-label="Customize ${esc(p.name)}"><div class="food-card-img-wrap"><img src="${esc(p.image)}" alt="${esc(p.name)}"></div><div class="food-card-body"><div class="food-card-details"><div class="food-category-tag">${esc(p.category)}</div><h3 class="food-title">${esc(p.name)}</h3></div><div class="food-footer"><div class="food-price">${money(p.price)}</div></div></div></article>`).join('') || '<p style="grid-column:1/-1;color:var(--color-text-muted);">No items available right now.</p>';
    sidebarCategories.innerHTML = '<span class="filter-label"><i class="fa fa-filter"></i> Categories</span><button type="button" class="filter-btn" data-filter="all"><i class="fa fa-th-large"></i> All Items ('+products.length+')</button>'+menu.categories.map(c=>`<button type="button" class="filter-btn" data-filter="${esc(c.name)}"><i class="fa ${esc(c.icon)}"></i> ${esc(c.name)}</button>`).join('');
    cards = [...$('foodGrid').querySelectorAll('.food-card')];
    applyCategoryFilter();
  }

  renderMenu(menu);

  sidebarCategories.addEventListener('click', e => {
    const btn = e.target.closest('.filter-btn');
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    applyCategoryFilter();
    if (window.innerWidth <= 992) w3_close();
    $('menu-section').scrollIntoView({behavior:'smooth'});
  });
  function refresh() {
    document.querySelectorAll('.cart-count').forEach(e => { e.textContent = order.count; e.hidden = !order.count; });
    document.querySelectorAll('.cart-bar-total').forEach(e => e.textContent = money(order.comboTotal));
  }
  function open(modal) {
    previousFocus = document.activeElement;
    activeModal = modal;
    modal.classList.add('open'); modal.setAttribute('aria-hidden','false');
    document.body.style.overflow = 'hidden';
    modal.querySelector('button').focus();
  }
  function close() {
    if (!activeModal) return;
    if (activeModal === cartModal && stage === 'receipt') return;
    activeModal.classList.remove('open'); activeModal.setAttribute('aria-hidden','true');
    activeModal = null; document.body.style.overflow = '';
    previousFocus?.focus();
  }
  function renderDishOptions() {
    $('dishOptions').hidden = !product.options.length;
    $('dishOptionList').innerHTML = product.options.map(o=>`<label class="dish-option"><input type="${product.optionType}" name="dishOption" value="${esc(o.id)}" ${o.default?'checked':''}><span>${esc(o.label)}</span><span class="dish-option-price">${o.price?'+'+money(o.price):'Free'}</span></label>`).join('');
  }
  function selection(){return {itemId:product.id,quantity,optionIds:[...$('dishOptionList').querySelectorAll('input:checked')].map(i=>i.value)};}
  let quoteVersion=0, busy=false;
  function report(e){alert(e.message || String(e));}
  async function action(fn){if(busy)return;busy=true;try{await fn();}catch(e){report(e);}finally{busy=false;}}
  $('dishOptionList').addEventListener('change', updateDish);
  async function updateDish() {
    const version=++quoteVersion;
    $('dishQty').textContent = quantity;
    $('dishMinus').disabled = quantity <= 1;
    $('dishPlus').disabled = quantity >= 99;
    $('dishAdd').disabled=true;
    try {const quote=await api('quote','POST',selection());if(version!==quoteVersion)return;$('dishAdd').textContent='Add to Cart · '+money(quote.subtotal);$('dishAdd').disabled=false;}
    catch(e){if(version===quoteVersion){$('dishAdd').textContent='Price unavailable';report(e);}}
  }
  function showDish(p) {
    if(busy)return;
    if(order.status==='Submitted'){stage='receipt';render();open(cartModal);return;}
    product = p; quantity = 1;
    $('dishImage').src = p.image; $('dishImage').alt = p.name;
    $('dishName').textContent = p.name; $('dishCategory').textContent = p.category;
    $('dishPrice').textContent = money(p.price); $('dishDescription').textContent = p.description;
    renderDishOptions(); updateDish(); open(dishModal);
  }
  $('foodGrid').addEventListener('click', e => {
    const card = e.target.closest('.food-card');
    if (!card) return;
    const item = products[Number(card.dataset.index)];
    if (item) showDish(item);
  });
  $('foodGrid').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.food-card');
    if (!card) return;
    e.preventDefault();
    const item = products[Number(card.dataset.index)];
    if (item) showDish(item);
  });

  async function syncMenu() {
    try {
      const nextMenu = await api('menu');
      if (JSON.stringify(nextMenu) === JSON.stringify(menu)) return;
      renderMenu(nextMenu);
      if (activeModal === dishModal && product) {
        const updated = products.find(p => p.id === product.id);
        if (!updated) {
          const oldName = product.name;
          close();
          $('cartToast').textContent = `${oldName} is currently unavailable`;
          $('cartToast').hidden = false;
          clearTimeout(toastTimer);
          toastTimer = setTimeout(() => $('cartToast').hidden = true, 2500);
        } else {
          product = updated;
          $('dishImage').src = updated.image; $('dishImage').alt = updated.name;
          $('dishName').textContent = updated.name; $('dishCategory').textContent = updated.category;
          $('dishPrice').textContent = money(updated.price); $('dishDescription').textContent = updated.description;
          updateDish();
        }
      }
    } catch {
      // Ignore transient network errors during background sync
    }
  }

  if (typeof EventSource !== 'undefined') {
    const stream = new EventSource('/api/menu/stream');
    stream.addEventListener('menu-updated', syncMenu);
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncMenu();
  });
  setInterval(syncMenu, 5000);
  $('dishMinus').onclick = () => { if (quantity > 1) quantity--; updateDish(); };
  $('dishPlus').onclick = () => { if (quantity < 99) quantity++; updateDish(); };
  $('closeDishBtn').onclick = $('dishCancel').onclick = close;
  $('dishAdd').onclick = () => action(async()=>{
    $('dishAdd').disabled=true;
    try {order=await api('cart/items','POST',selection());refresh();close();
    $('cartToast').textContent=`${quantity} × ${product.name} added to cart`;
    $('cartToast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('cartToast').hidden=true,2300);}
    finally{$('dishAdd').disabled=false;}
  });
  function itemList(editable) {
    if (!order.count) return '<div class="cart-empty"><i class="fa fa-shopping-cart"></i><p>Your cart is empty.</p></div>';
    return order.items.map((i) => `<div class="cart-item" data-id="${esc(i.id)}"><img src="${esc(i.product.image)}" alt="${esc(i.product.name)}"><div class="cart-item-info"><p class="cart-item-title">${esc(i.product.name)}</p><div class="cart-item-unit">${money(i.unitPrice)} × ${i.quantity}</div><div class="item-note">Customization: ${esc(i.note || 'None')}</div></div><div class="cart-item-sub">${money(i.subtotal)}</div>${editable ? '<button type="button" class="cart-item-delete" data-delete aria-label="Remove item"><i class="fa fa-trash"></i></button>' : ''}</div>`).join('');
  }
  function totals() {
    $('cartSubtotal').textContent = money(order.subtotal);
    $('cartDiscount').textContent = '−' + money(order.identityDiscount);
    $('comboSavings').hidden = !order.comboCount || stage === 'receipt';
    $('comboLabel').textContent = `Combo savings (${order.comboCount} set${order.comboCount===1?'':'s'})`;
    $('comboAmount').textContent = '−' + money(order.comboDiscount);
    $('cartTotal').textContent = money(stage === 'cart' || stage === 'review' ? order.comboTotal : order.total);
  }
  function render() {
    const receipt = stage === 'receipt', pricing = stage === 'pricing';
    $('cartTitle').textContent = {cart:'Your Cart',review:'Review Your Order',pricing:'Discount & Total',receipt:'Order Summary'}[stage];
    $('checkoutSteps').hidden = stage === 'cart' || receipt;
    $('stepOne').classList.toggle('current', stage === 'review');
    $('stepTwo').classList.toggle('current', pricing);
    $('discountSection').hidden = !pricing;
    $('cartTotalRow').hidden = stage === 'review' || receipt;
    $('cartBackBtn').hidden = receipt;
    $('closeCartBtn').hidden = receipt;
    $('cartBackBtn').textContent = stage === 'cart' ? 'Continue Ordering' : 'Back';
    $('cartNextBtn').textContent = {cart:'Checkout',review:'Next',pricing:'Confirm Checkout',receipt:'Confirm'}[stage];
    $('cartNextBtn').disabled = !order.count && !receipt;
    if (receipt) {
      const proof = order.discountRate === .1 ? 'Please present your student ID.' : order.discountRate === .05 ? 'Please present your faculty/staff ID.' : '';
      body.innerHTML = `<div style="text-align:center;padding:18px;background:#e0f4f3;border-radius:14px;margin-bottom:16px">Pickup Number<br><strong style="font-size:36px">${esc(String(order.pickupNumber ?? "—").padStart(3,"0"))}</strong></div>` + itemList(false) + `<div class="receipt-totals"><div class="cart-line"><span>Subtotal</span><span>${money(order.subtotal)}</span></div><div class="cart-line cart-discount"><span>Combo savings (${order.comboCount})</span><span>−${money(order.comboDiscount)}</span></div><div class="cart-line"><span>Student / staff discount</span><span>−${money(order.identityDiscount)}</span></div><div class="cart-total"><span>Total</span><strong>${money(order.total)}</strong></div></div><div class="receipt-notice"><strong>Please pay at the counter.</strong>${proof ? `<p>${proof}</p>` : ''}</div>`;
    } else if (pricing) {
      body.innerHTML = '<p class="checkout-hint">Combo savings are applied automatically. Select a student or staff discount if eligible.</p>';
    } else {
      body.innerHTML = (stage === 'review' ? '<p class="checkout-hint">Please review your quantities and special requests. Go back to remove an item.</p>' : '') + itemList(stage === 'cart');
    }
    totals(); body.scrollTop = 0;
  }
  async function finish(){order=await api('cart/reset','POST');stage='cart';refresh();close();}
  function syncDiscount(){document.querySelectorAll('input[name="discount"]').forEach(r=>r.checked=Number(r.value)===order.discountRate*100);}
  document.querySelectorAll('.cart-trigger').forEach(b=>b.onclick=()=>action(async()=>{
    order=await api('cart');stage=order.status==='Submitted'?'receipt':'cart';
    if(stage==='cart')order=await api('cart/discount','POST',{rate:0});
    syncDiscount();render();open(cartModal);
  }));
  body.onclick=e=>{const b=e.target.closest('[data-delete]');if(!b||stage!=='cart')return;action(async()=>{order=await api('cart/items/'+encodeURIComponent(b.closest('.cart-item').dataset.id),'DELETE');refresh();render();});};
  document.querySelectorAll('input[name="discount"]').forEach(r=>r.onchange=()=>action(async()=>{try{order=await api('cart/discount','POST',{rate:Number(r.value)});totals();}finally{syncDiscount();}}));
  $('cartBackBtn').onclick=()=>{if(busy)return;if(stage==='cart')return close();stage=stage==='pricing'?'review':'cart';render();};
  $('cartNextBtn').onclick=()=>action(async()=>{
    if(stage==='receipt')return finish();if(!order.count)return;
    if(stage==='pricing')order=await api('cart/submit','POST');
    stage={cart:'review',review:'pricing',pricing:'receipt'}[stage];render();$('cartNextBtn').focus();
  });
  $('closeCartBtn').onclick = close;
  [dishModal, cartModal].forEach(m => m.onclick = e => { if (e.target === m && stage !== 'receipt') close(); });
  document.addEventListener('keydown', e => {
    if (!activeModal) return;
    if (e.key === 'Escape' && stage !== 'receipt') close();
    if (e.key === 'Tab') {
      const focusable = [...activeModal.querySelectorAll('button, input, textarea, [tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  refresh();
  if(order.status==='Submitted'){stage='receipt';render();open(cartModal);}
});
