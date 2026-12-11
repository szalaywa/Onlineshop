let token = sessionStorage.getItem('adminToken') || '';
let categories = [];
const STATUSES = ['neu', 'bezahlt', 'versendet', 'storniert'];

const adminApi = (url, opts = {}) =>
  api('/api/admin' + url, { ...opts, headers: { 'X-Admin-Token': token } }).catch(e => {
    if (e.status === 401) logout();
    throw e;
  });

async function login(pw) {
  token = pw;
  await adminApi('/orders');
  sessionStorage.setItem('adminToken', pw);
  $('#login').hidden = true; $('#dash').hidden = false; $('#logout').hidden = false;
  categories = await api('/api/categories');
  loadOrders(); loadProducts();
}

function logout() {
  token = ''; sessionStorage.removeItem('adminToken');
  $('#login').hidden = false; $('#dash').hidden = true; $('#logout').hidden = true;
}

$('#login').onsubmit = async e => {
  e.preventDefault();
  try { await login($('#pw').value); $('#loginErr').textContent = ''; }
  catch (err) { $('#loginErr').textContent = err.status === 401 ? 'Falsches Passwort' : err.message; }
};
$('#logout').onclick = logout;

document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('primary', x === b));
  $('#orders').hidden = b.dataset.tab !== 'orders';
  $('#products').hidden = b.dataset.tab !== 'products';
});

async function loadOrders() {
  const orders = await adminApi('/orders');
  const revenue = orders.filter(o => o.status !== 'storniert').reduce((s, o) => s + o.total_cents, 0);
  $('#orders').innerHTML = `
    <p><strong>${orders.length}</strong> Bestellungen · Umsatz (ohne Stornos): <strong>${fmt(revenue)}</strong></p>
    ${orders.length === 0 ? '<p class="muted">Noch keine Bestellungen.</p>' : `
    <table>
      <tr><th>#</th><th>Datum</th><th>Kunde</th><th>Positionen</th><th>Summe</th><th>Status</th></tr>
      ${orders.map(o => `<tr>
        <td>${o.id}</td>
        <td>${esc(new Date(o.created_at + 'Z').toLocaleString('de-AT'))}</td>
        <td>${esc(o.name)}<br><small class="muted">${esc(o.email)}<br>${esc(o.address).replace(/\n/g, '<br>')}</small></td>
        <td>${o.items.map(i => `${i.qty} × ${esc(i.name)}`).join('<br>')}</td>
        <td>${fmt(o.total_cents)}</td>
        <td>${o.status === 'storniert' ? '<span class="status">storniert</span>' :
          `<select data-order="${o.id}">${STATUSES.map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select>`}</td>
      </tr>`).join('')}
    </table>`}`;
  $('#orders').querySelectorAll('[data-order]').forEach(sel => sel.onchange = async () => {
    if (sel.value === 'storniert' && !confirm('Bestellung stornieren? Der Lagerbestand wird zurückgebucht.')) return loadOrders();
    try { await adminApi('/orders/' + sel.dataset.order, { method: 'PATCH', body: { status: sel.value } }); }
    catch (e) { alert(e.message); }
    loadOrders(); loadProducts();
  });
}

const catOptions = sel => `<option value="">–</option>` +
  categories.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

function productRow(p = {}) {
  return `<tr data-id="${p.id ?? ''}">
    <td><input name="image" value="${esc(p.image ?? '📦')}" style="width:3.5rem"></td>
    <td><input name="name" value="${esc(p.name ?? '')}" placeholder="Name"><br>
        <textarea name="description" rows="2" placeholder="Beschreibung">${esc(p.description ?? '')}</textarea></td>
    <td><select name="category_id">${catOptions(p.category_id)}</select></td>
    <td><input name="price" type="number" step="0.01" min="0" value="${p.price_cents != null ? (p.price_cents / 100).toFixed(2) : ''}" style="width:6rem"></td>
    <td><input name="stock" type="number" min="0" value="${p.stock ?? 0}" style="width:5rem"></td>
    <td><input name="active" type="checkbox" ${p.active === 0 ? '' : 'checked'} style="width:auto"></td>
    <td><button class="btn primary" data-save>${p.id ? 'Speichern' : 'Anlegen'}</button></td>
  </tr>`;
}

async function loadProducts() {
  const products = await adminApi('/products');
  $('#products').innerHTML = `
    <table>
      <tr><th>Bild</th><th>Produkt</th><th>Kategorie</th><th>Preis €</th><th>Lager</th><th>Aktiv</th><th></th></tr>
      ${products.map(productRow).join('')}
      ${productRow()}
    </table>`;
  $('#products').querySelectorAll('[data-save]').forEach(b => b.onclick = async () => {
    const tr = b.closest('tr');
    const v = n => tr.querySelector(`[name=${n}]`);
    const body = {
      image: v('image').value, name: v('name').value, description: v('description').value,
      category_id: v('category_id').value ? Number(v('category_id').value) : null,
      price_cents: Math.round(Number(v('price').value) * 100),
      stock: Number(v('stock').value), active: v('active').checked,
    };
    try {
      if (tr.dataset.id) await adminApi('/products/' + tr.dataset.id, { method: 'PUT', body });
      else await adminApi('/products', { method: 'POST', body });
      b.textContent = '✓ Gespeichert';
      setTimeout(loadProducts, 700);
    } catch (e) { alert(e.message); }
  });
}

if (token) login(token).catch(logout);
