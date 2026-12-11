# Alpenladen – Onlineshop

Schlanker, vollständiger Onlineshop mit **Node.js + Express** und **SQLite** (eingebautes `node:sqlite`, keine nativen Abhängigkeiten).

## Funktionen

**Shop**
- Produktübersicht mit Kategorien-Filter und Live-Suche
- Produktdetailseite mit Lagerstand
- Warenkorb (im Browser gespeichert) mit Mengenänderung
- Kasse mit Bestellformular; Summe und Lagerstand werden **serverseitig** in einer Transaktion geprüft (kein Überverkauf, keine manipulierten Preise)

**Admin** (`/admin.html`)
- Bestellungen mit Umsatz, Status ändern (neu → bezahlt → versendet / storniert)
- Storno bucht den Lagerbestand automatisch zurück
- Produkte anlegen und bearbeiten (Preis, Lager, Kategorie, aktiv/inaktiv)

## Starten

Voraussetzung: Node.js ≥ 22.13

```bash
npm install
ADMIN_PASSWORD=meinPasswort npm start
```

Dann http://localhost:3000 öffnen. Beim ersten Start wird `data/shop.db` mit Beispielprodukten angelegt.

| Variable         | Standard        | Beschreibung              |
|------------------|-----------------|---------------------------|
| `PORT`           | `3000`          | HTTP-Port                 |
| `ADMIN_PASSWORD` | `admin` (Warnung) | Passwort für den Admin-Bereich |
| `DB_FILE`        | `data/shop.db`  | Pfad zur SQLite-Datei     |

## Tests

```bash
npm test
```

## Struktur

```
server.js      Express-App & REST-API
db.js          Schema & Beispieldaten
public/        Frontend (Shop + Admin, Vanilla JS)
test/          API-Tests (node:test)
```

## API

| Methode | Pfad                         | Beschreibung |
|---------|------------------------------|--------------|
| GET     | `/api/categories`            | Kategorien |
| GET     | `/api/products?category=&q=` | Produkte (gefiltert) |
| GET     | `/api/products/:id`          | Einzelnes Produkt |
| POST    | `/api/orders`                | Bestellung `{name, email, address, items:[{productId, qty}]}` |
| GET/POST/PUT | `/api/admin/products[/:id]` | Produktverwaltung (Header `X-Admin-Token`) |
| GET/PATCH | `/api/admin/orders[/:id]`  | Bestellverwaltung (Header `X-Admin-Token`) |

## Hinweis für den Produktivbetrieb

Dies ist ein Demo-Shop: Zahlung erfolgt „per Rechnung“ ohne Zahlungsanbieter, es gibt keine E-Mail-Bestätigung, keine Kundenkonten und kein HTTPS. Vor einem Live-Gang u. a. Zahlungsanbieter (z. B. Stripe), Impressum/AGB/Datenschutz und ein Reverse-Proxy mit TLS ergänzen.
