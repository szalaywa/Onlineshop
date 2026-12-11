// ---------- Warenkorb (localStorage) ----------
const cart = {
  items: JSON.parse(localStorage.getItem('cart') || '[]'), // [{productId, name, price_cents, image, qty}]
  save() { localStorage.setItem('cart', JSON.stringify(this.items)); renderCart(); },
  add(p, qty = 1) {
    const it = this.items.find(i => i.productId === p.id);
    if (it) it.qty = Math.min(it.qty + qty, p.stock);
    else this.items.push({ productId: p.id, name: p.name, price_cents: p.price_cents, image: p.image, qty: Math.min(qty, p.stock) });
    this.save();
  },
  setQty(id, qty) {
    this.items = qty > 0 ? this.items.map(i => i.productId === id ? { ...i, qty } : i) : this.items.filter(i => i.productId !== id);
    this.save();
  },
  clear() { this.items = []; this.save(); },
  get total() { return this.items.reduce((s, i) => s + i.price_cents * i.qty, 0); },
  get count() { return this.items.reduce((s, i) => s + i.qty, 0); },
};

function renderCart() {
  $('#cartCount').textContent = cart.count;
  $('#cartTotal').textContent = fmt(cart.total);
  $('#toCheckout').disabled = cart.items.length === 0;
  $('#cartItems').innerHTML = cart.items.length === 0 ? '<p class="muted">Dein Warenkorb ist leer.</p>' :
    cart.items.map(i => `
      <div class="cart-row">
        <span class="emoji">${esc(i.image)}</span>
        <div class="grow"><div>${esc(i.name)}</div><small class="muted">${fmt(i.price_cents)}</small></div>
        <div class="qty">
          <button class="btn ghost" data-dec="${i.productId}">−</button>
          <span>${i.qty}</span>
          <button class="btn ghost" data-inc="${i.productId}">+</button>
        </div>
      </div>`).join('');
}

function openCart(open = true) {
  $('#cart').hidden = !open;
  $('#backdrop').hidden = !open;
}

$('#cartBtn').onclick = () => openCart();
$('#backdrop').onclick = () => openCart(false);
$('#cart [data-close]').onclick = () => openCart(false);
$('#toCheckout').onclick = () => { openCart(false); location.hash = '#/kasse'; };
$('#cartItems').onclick = e => {
  const inc = e.target.dataset.inc, dec = e.target.dataset.dec;
  const id = Number(inc || dec);
  if (!id) return;
  const it = cart.items.find(i => i.productId === id);
  cart.setQty(id, it.qty + (inc ? 1 : -1));
};

// ---------- Ansichten ----------
let categories = [];
const state = { category: null, q: '' };

async function loadCategories() {
  categories = await api('/api/categories');
  renderCategories();
}

function renderCategories() {
  $('#categories').innerHTML = [{ id: null, name: 'Alle' }, ...categories].map(c =>
    `<button class="chip ${state.category === c.id ? 'active' : ''}" data-cat="${c.id ?? ''}">${esc(c.name)}</button>`).join('');
}

$('#categories').onclick = e => {
  if (!e.target.matches('[data-cat]')) return;
  state.category = e.target.dataset.cat ? Number(e.target.dataset.cat) : null;
  renderCategories();
  location.hash === '#/' || location.hash === '' ? showList() : (location.hash = '#/');
};

let searchTimer;
$('#search').oninput = e => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.q = e.target.value.trim();
    location.hash === '#/' || location.hash === '' ? showList() : (location.hash = '#/');
  }, 250);
};

async function showList() {
  const params = new URLSearchParams();
  if (state.category) params.set('category', state.category);
  if (state.q) params.set('q', state.q);
  const products = await api('/api/products?' + params);
  $('#view').innerHTML = products.length === 0 ? '<p class="muted center">Keine Produkte gefunden.</p>' :
    `<div class="grid">${products.map(p => `
      <article class="card">
        <a href="#/produkt/${p.id}" class="card-img">${esc(p.image)}</a>
        <div class="card-body">
          <small class="muted">${esc(p.category)}</small>
          <h3><a href="#/produkt/${p.id}">${esc(p.name)}</a></h3>
          <div class="price">${fmt(p.price_cents)}</div>
          ${p.stock > 0
            ? `<button class="btn primary" data-add="${p.id}">In den Warenkorb</button>`
            : '<button class="btn" disabled>Ausverkauft</button>'}
        </div>
      </article>`).join('')}</div>`;
  $('#view').querySelectorAll('[data-add]').forEach(b =>
    b.onclick = () => { cart.add(products.find(p => p.id === Number(b.dataset.add))); toast('Zum Warenkorb hinzugefügt'); });
}

async function showProduct(id) {
  let p;
  try { p = await api('/api/products/' + id); }
  catch { $('#view').innerHTML = '<p class="center">Produkt nicht gefunden. <a href="#/">Zur Übersicht</a></p>'; return; }
  $('#view').innerHTML = `
    <a href="#/" class="back">← Zurück</a>
    <section class="detail">
      <div class="detail-img">${esc(p.image)}</div>
      <div>
        <small class="muted">${esc(p.category)}</small>
        <h1>${esc(p.name)}</h1>
        <p>${esc(p.description)}</p>
        <div class="price big">${fmt(p.price_cents)} <small class="muted">inkl. MwSt.</small></div>
        <p class="${p.stock > 0 ? 'ok' : 'err'}">${p.stock > 0 ? `✓ Auf Lager (${p.stock})` : 'Ausverkauft'}</p>
        ${p.stock > 0 ? `
          <div class="row">
            <input id="qty" type="number" min="1" max="${p.stock}" value="1" class="qty-input">
            <button id="addBtn" class="btn primary">In den Warenkorb</button>
          </div>` : ''}
      </div>
    </section>`;
  if (p.stock > 0) $('#addBtn').onclick = () => {
    const qty = Math.max(1, Math.min(p.stock, Number($('#qty').value) || 1));
    cart.add(p, qty);
    toast(`${qty} × ${p.name} hinzugefügt`);
  };
}

function showCheckout() {
  if (cart.items.length === 0) { $('#view').innerHTML = '<p class="center">Dein Warenkorb ist leer. <a href="#/">Weiter einkaufen</a></p>'; return; }
  $('#view').innerHTML = `
    <a href="#/" class="back">← Weiter einkaufen</a>
    <section class="checkout">
      <form id="orderForm" class="panel">
        <h2>Lieferadresse</h2>
        <label>Name<input name="name" required autocomplete="name"></label>
        <label>E-Mail<input name="email" type="email" required autocomplete="email"></label>
        <label>Adresse<textarea name="address" rows="3" required autocomplete="street-address" placeholder="Straße, PLZ Ort"></textarea></label>
        <p class="muted">Zahlung per Rechnung (Demo – es wird nichts belastet).</p>
        <p id="orderErr" class="err"></p>
        <button class="btn primary" type="submit">Zahlungspflichtig bestellen</button>
      </form>
      <div class="panel">
        <h2>Bestellübersicht</h2>
        ${cart.items.map(i => `<div class="line"><span>${i.qty} × ${esc(i.name)}</span><span>${fmt(i.qty * i.price_cents)}</span></div>`).join('')}
        <div class="line total"><span>Gesamt</span><strong>${fmt(cart.total)}</strong></div>
      </div>
    </section>`;
  $('#orderForm').onsubmit = async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      const body = Object.fromEntries(new FormData(e.target));
      body.items = cart.items.map(i => ({ productId: i.productId, qty: i.qty }));
      const r = await api('/api/orders', { method: 'POST', body });
      cart.clear();
      $('#view').innerHTML = `<section class="panel center">
        <h1>Danke für deine Bestellung! 🎉</h1>
        <p>Bestellnummer <strong>#${r.orderId}</strong> über <strong>${fmt(r.total_cents)}</strong>.</p>
        <a href="#/" class="btn primary">Weiter einkaufen</a></section>`;
    } catch (err) {
      $('#orderErr').textContent = err.message;
      btn.disabled = false;
    }
  };
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 2000);
}

// ---------- Router ----------
function route() {
  const h = location.hash || '#/';
  const m = h.match(/^#\/produkt\/(\d+)$/);
  window.scrollTo(0, 0);
  if (m) return showProduct(m[1]);
  if (h === '#/kasse') return showCheckout();
  showList();
}
window.addEventListener('hashchange', route);

renderCart();
loadCategories().then(route);
