// Restaurant ordering domain classes
class MenuItem {
  constructor(id, name, price, category, image, description = '') {
    Object.assign(this, { id, name, price, category, image, description });
  }
}

class OrderItem {
  constructor(product) {
    this.product = product;
    this.quantity = 1;
  }
  get subtotal() {
    return this.product.price * this.quantity;
  }
}

class Order {
  constructor() {
    this.items = new Map();
    this.discountRate = 0;
  }
  add(product) {
    const item = this.items.get(product.id);
    if (item) item.quantity++;
    else this.items.set(product.id, new OrderItem(product));
  }
  remove(id) {
    const item = this.items.get(id);
    if (item && --item.quantity === 0) this.items.delete(id);
  }
  delete(id) {
    this.items.delete(id);
  }
  get count() {
    return [...this.items.values()].reduce((n, i) => n + i.quantity, 0);
  }
  get subtotal() {
    return [...this.items.values()].reduce((n, i) => n + i.subtotal, 0);
  }
  get discount() {
    return Math.round(this.subtotal * this.discountRate);
  }
  get total() {
    return this.subtotal - this.discount;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const $ = id => document.getElementById(id);
  const foodGrid = $('foodGrid');
  const sidebarCategories = $('sidebarCategories');
  const modal = $('cartModal');
  const body = $('cartBody');
  const foot = $('cartFoot');

  const productsById = new Map();
  let order = new Order();
  let number = 1;
  let completed = false;
  let activeFilter = 'all';

  const money = n => 'NT$' + n.toLocaleString('en-TW');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

  window.w3_open = () => {
    $('mySidebar').style.display = 'block';
    $('myOverlay').style.display = 'block';
  };
  window.w3_close = () => {
    $('mySidebar').style.display = 'none';
    $('myOverlay').style.display = 'none';
  };

  function renderCategories(categories, totalCount) {
    const buttonsHtml = [
      `<span class="filter-label"><i class="fa fa-filter"></i> Categories</span>`,
      `<button type="button" class="filter-btn${activeFilter === 'all' ? ' active' : ''}" data-filter="all"><i class="fa fa-th-large"></i> All Items (${totalCount})</button>`,
      ...categories.map(cat => {
        const iconClass = /^fa-[a-z0-9-]+$/i.test(cat.icon) ? cat.icon : 'fa-cutlery';
        const isActive = activeFilter === cat.name ? ' active' : '';
        return `<button type="button" class="filter-btn${isActive}" data-filter="${esc(cat.name)}"><i class="fa ${esc(iconClass)}"></i> ${esc(cat.name)}</button>`;
      })
    ].join('');
    sidebarCategories.innerHTML = buttonsHtml;
  }

  function renderMenuItems(items) {
    if (!items.length) {
      foodGrid.innerHTML = '<p style="grid-column:1/-1;color:var(--color-text-muted);margin:12px 0;">No menu items found in this category.</p>';
      return;
    }

    foodGrid.innerHTML = items.map(item => `
      <article class="food-card" data-id="${item.id}" data-category="${esc(item.category)}">
        <div class="food-card-img-wrap">
          <img alt="${esc(item.name)}" src="${esc(item.image)}"/>
        </div>
        <div class="food-card-body">
          <div class="food-card-details">
            <div class="food-category-tag">${esc(item.category)}</div>
            <h3 class="food-title">${esc(item.name)}</h3>
            <p class="food-desc">${esc(item.description)}</p>
          </div>
          <div class="food-footer">
            <div class="food-price">${money(item.price)}</div>
            <div class="cart-controls">
              <button aria-label="Remove one from cart" class="btn-cart-remove" disabled title="Remove one from cart" type="button">
                <i class="fa fa-minus"></i>
              </button>
              <span aria-live="polite" class="cart-qty">0</span>
              <button class="btn-ocean-primary btn-cart-add" title="Add to cart" type="button">
                <i class="fa fa-cart-plus"></i> Add
              </button>
            </div>
          </div>
        </div>
      </article>
    `).join('');
  }

  function refresh() {
    document.querySelectorAll('.cart-count').forEach(e => {
      e.textContent = order.count;
      e.hidden = !order.count;
    });

    foodGrid.querySelectorAll('.food-card').forEach(card => {
      const id = Number(card.dataset.id);
      const q = order.items.get(id)?.quantity || 0;
      card.querySelector('.cart-qty').textContent = q;
      card.querySelector('.btn-cart-remove').disabled = !q;
      card.classList.toggle('in-cart', !!q);
    });

    document.querySelectorAll('.cart-bar-total').forEach(e => {
      e.textContent = money(order.total);
    });

    if (!completed) renderCart();
  }

  function renderCart() {
    body.innerHTML = order.count
      ? [...order.items.values()].map(i => `
        <div class="cart-item" data-id="${i.product.id}">
          <img src="${esc(i.product.image)}" alt="${esc(i.product.name)}">
          <div class="cart-item-info">
            <p class="cart-item-title">${esc(i.product.name)}</p>
            <span class="cart-item-unit">${money(i.product.price)} each</span>
          </div>
          <div class="cart-item-qty">
            <button data-act="minus" aria-label="Decrease quantity">−</button>
            <span>${i.quantity}</span>
            <button data-act="plus" aria-label="Increase quantity">+</button>
          </div>
          <div class="cart-item-sub">${money(i.subtotal)}</div>
          <button class="cart-item-delete" data-act="delete" aria-label="Remove item">
            <i class="fa fa-trash"></i>
          </button>
        </div>`).join('')
      : '<div class="cart-empty"><i class="fa fa-shopping-cart"></i><p>Your cart is empty.<br>Add something delicious from the menu!</p></div>';

    $('cartSubtotal').textContent = money(order.subtotal);
    $('cartDiscount').textContent = '−' + money(order.discount);
    $('cartDiscountLine').hidden = !order.discount;
    $('cartTotal').textContent = money(order.total);
    $('cartConfirmBtn').disabled = !order.count;
  }

  async function loadMenu(category = 'all') {
    activeFilter = category;
    const url = category === 'all'
      ? 'api/menu.php'
      : 'api/menu.php?category=' + encodeURIComponent(category);

    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      const data = await response.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to load menu');
      }

      data.items.forEach(item => {
        productsById.set(
          item.id,
          new MenuItem(item.id, item.name, item.price, item.category, item.image, item.description)
        );
      });

      renderCategories(data.categories, data.totalCount);
      renderMenuItems(data.items);
      refresh();
    } catch (err) {
      foodGrid.innerHTML = `
        <div style="grid-column:1/-1;padding:24px;text-align:center;color:var(--color-text-muted);">
          Unable to load menu from PHP backend. Please run <code>php -S 127.0.0.1:8000</code> in the project folder and visit <code>http://127.0.0.1:8000</code>.
        </div>
      `;
    }
  }

  sidebarCategories.addEventListener('click', e => {
    const btn = e.target.closest('.filter-btn');
    if (!btn) return;
    const filter = btn.dataset.filter;
    loadMenu(filter);
    w3_close();
    document.getElementById('menu-section').scrollIntoView({ behavior: 'smooth' });
  });

  foodGrid.addEventListener('click', e => {
    const card = e.target.closest('.food-card');
    if (!card) return;
    const id = Number(card.dataset.id);
    const product = productsById.get(id);
    if (!product) return;

    if (e.target.closest('.btn-cart-add')) {
      order.add(product);
      refresh();
    } else if (e.target.closest('.btn-cart-remove')) {
      order.remove(id);
      refresh();
    }
  });

  body.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = Number(b.closest('.cart-item').dataset.id);
    if (b.dataset.act === 'plus') {
      const product = productsById.get(id);
      if (product) order.add(product);
    } else if (b.dataset.act === 'minus') {
      order.remove(id);
    } else {
      order.delete(id);
    }
    refresh();
  });

  function close() {
    modal.classList.remove('open');
    document.body.style.overflow = '';
    if (completed) {
      completed = false;
      foot.style.display = '';
      refresh();
    }
  }

  document.querySelectorAll('.cart-trigger').forEach(b => {
    b.onclick = () => {
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';
      renderCart();
    };
  });

  $('closeCartBtn').onclick = $('cartContinueBtn').onclick = close;
  modal.onclick = e => { if (e.target === modal) close(); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  $('cartCouponSelect').onchange = e => {
    order.discountRate = Number(e.target.value) / 100;
    refresh();
  };

  for (const [id, err] of [['cartAddressSelect', 'cartAddressError'], ['cartPaymentSelect', 'cartPaymentError']]) {
    $(id).onchange = () => {
      $(err).hidden = true;
      $(id).classList.remove('invalid');
    };
  }

  $('cartConfirmBtn').onclick = () => {
    if (!order.count) return;
    for (const [id, err] of [['cartAddressSelect', 'cartAddressError'], ['cartPaymentSelect', 'cartPaymentError']]) {
      if (!$(id).value) {
        $(err).hidden = false;
        $(id).classList.add('invalid');
        $(id).focus();
        return;
      }
    }

    const ticket = String(number++).padStart(3, '0');
    const total = order.total;
    const count = order.count;
    const type = $('cartAddressSelect').selectedOptions[0].textContent;
    const payment = $('cartPaymentSelect').selectedOptions[0].textContent;

    completed = true;
    foot.style.display = 'none';
    body.innerHTML = `
      <div class="cart-success">
        <i class="fa fa-check-circle"></i>
        <h3>Order Confirmed!</h3>
        <p>Pickup number</p>
        <h2 style="font-size:48px;margin:8px">${ticket}</h2>
        <p>${count} item(s) &bull; ${money(total)} &bull; ${esc(type)}</p>
        <p>${esc(payment)} — demo only</p>
        <p>Please collect your order at the counter.</p>
        <button class="btn-ocean-primary" id="cartDoneBtn">Start New Order</button>
      </div>`;

    order = new Order();
    for (const id of ['cartAddressSelect', 'cartPaymentSelect', 'cartCouponSelect']) {
      $(id).value = '';
    }
    refresh();
    $('cartDoneBtn').onclick = close;
  };

  refresh();
  loadMenu('all');
});
