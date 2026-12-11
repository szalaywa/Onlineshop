const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../db');
const { createApp } = require('../server');

let server, base;
before(() => new Promise(r => {
  server = createApp(openDb(':memory:'), 'geheim').listen(0, () => { base = `http://localhost:${server.address().port}`; r(); });
}));
after(() => server.close());

const req = async (path, { method = 'GET', body, token } = {}) => {
  const res = await fetch(base + path, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Admin-Token': token } : {}) },
  });
  return { status: res.status, data: await res.json() };
};

test('Produkte und Kategorien laden, Suche filtert', async () => {
  assert.equal((await req('/api/categories')).data.length, 3);
  assert.equal((await req('/api/products')).data.length, 8);
  const r = await req('/api/products?q=Pfanne');
  assert.equal(r.data.length, 1);
  assert.equal(r.data[0].name, 'Gusseisenpfanne 28 cm');
});

test('Bestellung berechnet Summe serverseitig und bucht Lager ab', async () => {
  const p = (await req('/api/products/1')).data;
  const r = await req('/api/orders', { method: 'POST', body: {
    name: 'Max', email: 'max@example.com', address: 'Hauptstr. 1, 1010 Wien',
    items: [{ productId: 1, qty: 2 }, { productId: 1, qty: 1 }],
  } });
  assert.equal(r.status, 201);
  assert.equal(r.data.total_cents, p.price_cents * 3);
  assert.equal((await req('/api/products/1')).data.stock, p.stock - 3);
});

test('Überverkauf wird abgelehnt und nichts gebucht', async () => {
  const p = (await req('/api/products/5')).data;
  const r = await req('/api/orders', { method: 'POST', body: {
    name: 'A', email: 'a@b.at', address: 'x', items: [{ productId: 2, qty: 1 }, { productId: 5, qty: p.stock + 1 }],
  } });
  assert.equal(r.status, 409);
  const before = (await req('/api/products/2')).data.stock;
  assert.equal(before, 25); // Rollback: Position 1 wurde nicht abgebucht
});

test('Validierung', async () => {
  assert.equal((await req('/api/orders', { method: 'POST', body: { name: 'A', email: 'kaputt', address: 'x', items: [{ productId: 1, qty: 1 }] } })).status, 400);
  assert.equal((await req('/api/orders', { method: 'POST', body: { name: 'A', email: 'a@b.at', address: 'x', items: [] } })).status, 400);
  assert.equal((await req('/api/orders', { method: 'POST', body: { name: 'A', email: 'a@b.at', address: 'x', items: [{ productId: 1, qty: -1 }] } })).status, 400);
});

test('Admin: Auth, Produkt anlegen, Storno bucht Lager zurück', async () => {
  assert.equal((await req('/api/admin/orders')).status, 401);
  assert.equal((await req('/api/admin/orders', { token: 'falsch' })).status, 401);

  const c = await req('/api/admin/products', { token: 'geheim', method: 'POST',
    body: { name: 'Testprodukt', price_cents: 1000, stock: 5, category_id: 1 } });
  assert.equal(c.status, 201);

  const o = await req('/api/orders', { method: 'POST', body: { name: 'B', email: 'b@b.at', address: 'y', items: [{ productId: c.data.id, qty: 4 }] } });
  assert.equal((await req('/api/products/' + c.data.id)).data.stock, 1);

  const s = await req('/api/admin/orders/' + o.data.orderId, { token: 'geheim', method: 'PATCH', body: { status: 'storniert' } });
  assert.equal(s.status, 200);
  assert.equal((await req('/api/products/' + c.data.id)).data.stock, 5);
  assert.equal((await req('/api/admin/orders/' + o.data.orderId, { token: 'geheim', method: 'PATCH', body: { status: 'neu' } })).status, 409);
});
