const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

function openDb(file = process.env.DB_FILE || path.join(__dirname, 'data', 'shop.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS categories (
      id   INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS products (
      id          INTEGER PRIMARY KEY,
      category_id INTEGER REFERENCES categories(id),
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
      stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      image       TEXT NOT NULL DEFAULT '📦',
      active      INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS orders (
      id          INTEGER PRIMARY KEY,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      name        TEXT NOT NULL,
      email       TEXT NOT NULL,
      address     TEXT NOT NULL,
      total_cents INTEGER NOT NULL,
      status      TEXT NOT NULL DEFAULT 'neu'
    );
    CREATE TABLE IF NOT EXISTS order_items (
      order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id  INTEGER NOT NULL REFERENCES products(id),
      name        TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      qty         INTEGER NOT NULL CHECK (qty > 0)
    );
  `);
  seed(db);
  return db;
}

function seed(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM products').get().n > 0) return;
  const cats = ['Kaffee & Tee', 'Küche', 'Wohnen'];
  const insCat = db.prepare('INSERT INTO categories (name) VALUES (?)');
  const ids = Object.fromEntries(cats.map(c => [c, Number(insCat.run(c).lastInsertRowid)]));
  const insP = db.prepare(`INSERT INTO products (category_id, name, description, price_cents, stock, image)
                           VALUES (?, ?, ?, ?, ?, ?)`);
  [
    ['Kaffee & Tee', 'Espresso Bohnen 1 kg', 'Kräftige Röstung aus Wiener Rösterei, 70 % Arabica.', 2490, 40, '☕'],
    ['Kaffee & Tee', 'Grüntee Sencha 200 g', 'Japanischer Bio-Sencha, mild und frisch.', 1290, 25, '🍵'],
    ['Kaffee & Tee', 'Kräutertee Alpenmix', 'Kräuter aus dem Salzkammergut, 100 g.', 790, 60, '🌿'],
    ['Küche', 'Gusseisenpfanne 28 cm', 'Vorgeschmiedet, ofenfest, für alle Herdarten.', 5990, 12, '🍳'],
    ['Küche', 'Kochmesser Damast', '20 cm Klinge, 67 Lagen Damaststahl.', 8900, 8, '🔪'],
    ['Küche', 'Schneidebrett Eiche', 'Massive Eiche, geölt, 40 × 25 cm.', 3490, 20, '🪵'],
    ['Wohnen', 'Duftkerze Zirbe', 'Sojawachs mit echtem Zirbenöl, 40 h Brenndauer.', 1990, 35, '🕯️'],
    ['Wohnen', 'Wolldecke Loden', 'Reine Schurwolle, 130 × 170 cm.', 7900, 6, '🧶'],
  ].forEach(([c, ...rest]) => insP.run(ids[c], ...rest));
}

module.exports = { openDb };
