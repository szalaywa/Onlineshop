const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
const { openDb } = require('./db');

const STATUSES = ['neu', 'bezahlt', 'versendet', 'storniert'];

function createApp(db, adminPassword) {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
  const toInt = v => (Number.isInteger(Number(v)) ? Number(v) : NaN);

  // ---------- Öffentliche API ----------
  app.get('/api/categories', (req, res) => {
    res.json(db.prepare('SELECT id, name FROM categories ORDER BY name').all());
  });

  app.get('/api/products', (req, res) => {
    const where = ['p.active = 1'];
    const args = [];
    if (req.query.category) { where.push('p.category_id = ?'); args.push(toInt(req.query.category)); }
    if (req.query.q) {
      where.push('(p.name LIKE ? OR p.description LIKE ?)');
      const like = `%${String(req.query.q).slice(0, 100)}%`;
      args.push(like, like);
    }
    res.json(db.prepare(`SELECT p.*, c.name AS category FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      WHERE ${where.join(' AND ')} ORDER BY p.name`).all(...args));
  });

  app.get('/api/products/:id', (req, res) => {
    const p = db.prepare(`SELECT p.*, c.name AS category FROM products p
      LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ? AND p.active = 1`).get(toInt(req.params.id));
    p ? res.json(p) : bad(res, 'Produkt nicht gefunden', 404);
  });

  app.post('/api/orders', (req, res) => {
    const { name, email, address, items } = req.body || {};
    if (![name, email, address].every(s => typeof s === 'string' && s.trim()))
      return bad(res, 'Name, E-Mail und Adresse sind Pflichtfelder');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'Ungültige E-Mail-Adresse');
    if (!Array.isArray(items) || items.length === 0 || items.length > 100) return bad(res, 'Warenkorb ist leer');

    // gleiche Produkte zusammenfassen
    const qtyById = new Map();
    for (const it of items) {
      const id = toInt(it?.productId), qty = toInt(it?.qty);
      if (!(id > 0) || !(qty > 0) || qty > 999) return bad(res, 'Ungültige Position im Warenkorb');
      qtyById.set(id, (qtyById.get(id) || 0) + qty);
    }

    const getP = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1');
    const decStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?');
    const insOrder = db.prepare('INSERT INTO orders (name, email, address, total_cents) VALUES (?, ?, ?, ?)');
    const insItem = db.prepare('INSERT INTO order_items (order_id, product_id, name, price_cents, qty) VALUES (?, ?, ?, ?, ?)');

    db.exec('BEGIN IMMEDIATE');
    try {
      const lines = [];
      for (const [id, qty] of qtyById) {
        const p = getP.get(id);
        if (!p) throw new UserError(`Produkt ${id} existiert nicht`);
        if (decStock.run(qty, id, qty).changes !== 1)
          throw new UserError(`Nicht genug Lagerbestand für „${p.name}“ (verfügbar: ${p.stock})`);
        lines.push({ p, qty });
      }
      const total = lines.reduce((s, l) => s + l.p.price_cents * l.qty, 0);
      const orderId = Number(insOrder.run(name.trim(), email.trim(), address.trim(), total).lastInsertRowid);
      for (const { p, qty } of lines) insItem.run(orderId, p.id, p.name, p.price_cents, qty);
      db.exec('COMMIT');
      res.status(201).json({ orderId, total_cents: total });
    } catch (e) {
      db.exec('ROLLBACK');
      if (e instanceof UserError) return bad(res, e.message, 409);
      throw e;
    }
  });

  // ---------- Admin API ----------
  const admin = express.Router();
  admin.use((req, res, next) => {
    const given = Buffer.from(String(req.get('x-admin-token') || ''));
    const want = Buffer.from(adminPassword);
    if (given.length === want.length && crypto.timingSafeEqual(given, want)) return next();
    bad(res, 'Nicht autorisiert', 401);
  });

  admin.get('/products', (req, res) => {
    res.json(db.prepare(`SELECT p.*, c.name AS category FROM products p
      LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.id`).all());
  });

  const validProduct = b => {
    const out = {
      name: typeof b.name === 'string' ? b.name.trim() : '',
      description: typeof b.description === 'string' ? b.description.trim() : '',
      price_cents: toInt(b.price_cents),
      stock: toInt(b.stock),
      image: (typeof b.image === 'string' && b.image.trim()) || '📦',
      category_id: b.category_id ? toInt(b.category_id) : null,
      active: b.active === false || b.active === 0 ? 0 : 1,
    };
    if (!out.name) return [null, 'Name fehlt'];
    if (!(out.price_cents >= 0)) return [null, 'Ungültiger Preis'];
    if (!(out.stock >= 0)) return [null, 'Ungültiger Lagerbestand'];
    return [out];
  };

  admin.post('/products', (req, res) => {
    const [p, err] = validProduct(req.body || {});
    if (err) return bad(res, err);
    const r = db.prepare(`INSERT INTO products (name, description, price_cents, stock, image, category_id, active)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(p.name, p.description, p.price_cents, p.stock, p.image, p.category_id, p.active);
    res.status(201).json({ id: Number(r.lastInsertRowid) });
  });

  admin.put('/products/:id', (req, res) => {
    const [p, err] = validProduct(req.body || {});
    if (err) return bad(res, err);
    const r = db.prepare(`UPDATE products SET name=?, description=?, price_cents=?, stock=?, image=?, category_id=?, active=?
      WHERE id=?`).run(p.name, p.description, p.price_cents, p.stock, p.image, p.category_id, p.active, toInt(req.params.id));
    r.changes ? res.json({ ok: true }) : bad(res, 'Produkt nicht gefunden', 404);
  });

  admin.get('/orders', (req, res) => {
    const orders = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
    res.json(orders.map(o => ({ ...o, items: items.all(o.id) })));
  });

  admin.patch('/orders/:id', (req, res) => {
    const status = req.body?.status;
    if (!STATUSES.includes(status)) return bad(res, 'Ungültiger Status');
    const id = toInt(req.params.id);
    const order = db.prepare('SELECT status FROM orders WHERE id = ?').get(id);
    if (!order) return bad(res, 'Bestellung nicht gefunden', 404);
    if (order.status === 'storniert') return bad(res, 'Stornierte Bestellungen können nicht geändert werden', 409);
    db.exec('BEGIN');
    try {
      if (status === 'storniert') { // Lagerbestand zurückbuchen
        db.prepare(`UPDATE products SET stock = stock + (SELECT SUM(qty) FROM order_items i
          WHERE i.order_id = ? AND i.product_id = products.id)
          WHERE id IN (SELECT product_id FROM order_items WHERE order_id = ?)`).run(id, id);
      }
      db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    res.json({ ok: true });
  });

  app.use('/api/admin', admin);

  app.use('/api', (req, res) => bad(res, 'Nicht gefunden', 404));
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return bad(res, 'Ungültiges JSON');
    console.error(err);
    bad(res, 'Interner Fehler', 500);
  });
  return app;
}

class UserError extends Error {}

if (require.main === module) {
  const pw = process.env.ADMIN_PASSWORD || 'admin';
  if (!process.env.ADMIN_PASSWORD) console.warn('⚠ ADMIN_PASSWORD nicht gesetzt – verwende "admin" (nur für Entwicklung!)');
  const port = process.env.PORT || 3000;
  createApp(openDb(), pw).listen(port, () => console.log(`Shop läuft auf http://localhost:${port}`));
}

module.exports = { createApp };
