# AmbatueEat

A restaurant POS for Malaysian kedai makan: diners order and split the bill from the table QR, the kitchen works a live board, and the owner sees sales and insights.

<!-- TODO: live URL. Replace the link below with the deployed Vercel address. -->
**Live demo:** https://&lt;your-vercel-app&gt;.vercel.app/demo

No login. Your data stays in your browser.

![The live demo: the diner app on a phone, the kitchen board and the owner dashboard on one screen](docs/screenshots/demo-desktop.png)

## Try it in 30 seconds

Open the live demo. It shows one restaurant on three screens, all running in your browser.

1. **Order on the phone.** Join Table 4, add a dish, place the order and pay your share. Zahid and Nabil pay theirs.
2. **Cook it in the kitchen.** Tap Start cooking, then Mark ready. The phone's tracker follows.
3. **Watch the dashboard.** Today's sales and orders update within seconds.

**Reset demo** puts the fresh data back. On a phone, the three steps work as tabs.

## Features

1. **One-screen live demo.** The diner app, the kitchen board and the owner dashboard side by side, synced live, with no server.
2. **Live order tracker** with an estimated ready time.
3. **Shared table cart and split bill.** Everyone at the table adds to one cart. The bill splits by item, equally, or one person pays.
4. **Kitchen board.** Timers turn yellow at 75% of the dish's prep target and red past it. A sound plays for new orders. Today/All filter.
5. **Malaysian details.** English and Bahasa Melayu, halal and spice labels, allergens, prices in MYR, 5% service charge.
6. **Insights.** KPIs compared with the same weekday last week, a peak-hours heatmap, best sellers, prep time against target, and dishes often ordered together.
7. **Menu helper.** Diners type "spicy, under RM15, no beef" or "pedas, bawah RM15, tiada daging" and the menu highlights the dishes that match. Rules do the parsing, with no model; an optional Claude fallback (real mode only) covers words the rules do not understand.

| | |
|---|---|
| ![Menu helper matching "not spicy under RM15"](docs/screenshots/diner-ask-menu.png) | ![Split bill](docs/screenshots/diner-bill.png) |
| Menu helper (7) | Split bill (3) |
| ![Order tracker](docs/screenshots/diner-tracker.png) | ![Kitchen board](docs/screenshots/kitchen-board.png) |
| Order tracker (2) | Kitchen board (4) |
| ![Owner dashboard](docs/screenshots/admin-dashboard.png) | ![Tables and QR codes](docs/screenshots/admin-tables-qr.png) |
| Owner dashboard (6) | Tables and QR codes |

## Architecture

```
src/
  domain/     pure rules: pricing, split, promos, kitchen timers, tracker, insights, menu query
  data/       the DataStore interface and its three implementations, seed data
  realtime/   AppEvent bus: BroadcastChannel in the demo, SSE in real mode
  payments/   MockPay and ToyyibPay
  assistant/  menu helper rules and the optional Claude fallback
  auth/       passwords, signed session cookies, rate limits
  app/        Next.js App Router pages and /api route handlers
```

**DataStore.** One interface, `src/data/store.ts`, with three implementations:

- `BrowserStore`: the demo. Data lives in memory and `localStorage`, starts from seed data and can be reset.
- `PrismaStore`: real mode. Prisma 7 and SQLite through `@prisma/adapter-better-sqlite3`.
- `HttpStore`: the browser in real mode. It calls the `/api` route handlers, which use `PrismaStore`.

One contract test suite, `src/data/store.contract.ts`, runs against all three.

**Realtime.** Changes are sent as `AppEvent`s: `order.changed`, `cart.changed`, `bill.changed`, `catalog.changed` and `demo.reset`. In the demo, a `BroadcastChannel` bus carries them across tabs and the demo's frames. In real mode, an in-process server bus streams them as server-sent events from `/api/events`, scoped to the table's QR token or a staff session.

**Payments.** The order is created as `PendingPayment` before anyone pays. MockPay is the default. ToyyibPay (sandbox) works when its env keys are set, and its server-verified callback marks bill shares paid.

**Auth.** Staff sign in with bcrypt-hashed passwords and get an httpOnly signed session cookie. Roles are Owner, FullTime and PartTime, checked per route on the server. The demo has a "View as" role switcher instead of sign-in.

**Modes.** Demo mode is the default when `DATABASE_URL` is unset, or forced with `NEXT_PUBLIC_DEMO_MODE=true`. The mode is decided at build time.

## v1 to v2

AmbatueEat v1 was a coursework project. v2 is a rebuild.

| | v1 | v2 |
|---|---|---|
| Stack | Java Servlets + JSP + MySQL on Tomcat | Next.js 16 + TypeScript + Prisma |
| Runs | Only on the author's laptop | Anywhere with `npm install`, plus a public demo |
| Secrets | In the source | Env only; `.env.example` committed |
| Payment | Order created on return from the payment session | Order created as `PendingPayment` first, confirmed by the provider callback |
| Promotions | Expiry never checked | Expiry checked |
| Passwords | — | Hashed with bcrypt |
| Tests | None | Vitest unit, contract and route tests, plus Playwright smoke tests |

v2 also adds the seven features listed above.

## Run it locally (VS Code)

You need Node 22 or newer (22, 24 and 26 work). `.nvmrc` pins 22, so `nvm use` picks it. Open the folder in VS Code and accept the recommended extensions (ESLint, Tailwind CSS, Prisma, Playwright, Vitest).

### Demo mode

```bash
npm install
npm run dev
```

Open http://localhost:3000. No `.env` is needed.

### Real mode

1. `cp .env.example .env`
2. In `.env`, set `DATABASE_URL=file:./dev.db` and `SESSION_SECRET` (generate one with `openssl rand -base64 48`).
3. `npm run db:push`
4. `npm run seed`
5. `npm run dev`

Sign in at http://localhost:3000/admin with a seeded Staff ID:

| Staff ID | Role |
|---|---|
| `emp-asyraf` | Owner |
| `emp-zahid` | FullTime |
| `emp-nabil` | FullTime |
| `emp-aina` | PartTime |

The password is the value of `SEED_STAFF_PASSWORD`. When that is unset, it is the local dev password `ambatueeat-dev`; use that only for a local database (the seed prints a warning).

Diners: open `/admin/tables` and use a table's QR link, for example `/t/f5s4kqbbuv`.

`npm run seed` replaces every row with fresh seed data, so run it again whenever you want a clean start.

### Tests

```bash
npm test               # unit, contract and route tests (Vitest)
npm run typecheck
npm run lint
npm run test:e2e       # Playwright, demo mode, port 3100
npm run test:e2e:real  # Playwright, real mode on ./e2e.db, port 3101
```

Both Playwright suites build into `.next` before they start, so stop `npm run dev` first. Playwright needs Chromium: run `npx playwright install chromium` once, or set `PLAYWRIGHT_CHROMIUM_PATH` to a Chromium you already have.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests and both builds on every push and pull request. The Playwright suites run on pushes to `main` and when the workflow is started by hand.

## Environment variables

All are optional for demo mode. See `.env.example` for the full comments.

| Variable | Needed for | Default | Notes |
|---|---|---|---|
| `DATABASE_URL` | Real mode | empty (demo mode) | SQLite connection string, e.g. `file:./dev.db`. |
| `NEXT_PUBLIC_DEMO_MODE` | Forcing demo mode | empty | `true` forces demo mode even when `DATABASE_URL` is set. |
| `PAYMENT_PROVIDER` | Payments | `mock` | `mock` or `toyyibpay`. Only `mock` enables the dev shortcuts that mark an order or bill share paid. |
| `TOYYIBPAY_SECRET_KEY` | ToyyibPay | empty | Secret key for real payments in real mode. |
| `TOYYIBPAY_CATEGORY_CODE` | ToyyibPay | empty | Category code that bills are created under. |
| `TOYYIBPAY_BASE_URL` | ToyyibPay | `https://dev.toyyibpay.com` | API base URL; empty means the sandbox. |
| `PUBLIC_BASE_URL` | Payment callbacks, QR codes | empty (the page's own origin) | ToyyibPay must reach `{PUBLIC_BASE_URL}/api/payments/toyyibpay/callback`, so local testing needs a public HTTPS tunnel. |
| `ANTHROPIC_API_KEY` | "Ask AI" menu fallback | empty (off) | Real mode only. The key stays on the server. |
| `AI_DAILY_CAP` | "Ask AI" | `300` | Most calls per Malaysia day across all instances, 1 to 2000. |
| `SESSION_SECRET` | Staff sign-in in real mode | empty (sign-in off) | At least 32 characters. While unset, login answers 503 and staff routes answer 401. |
| `DEMO_FRAME_ANCESTORS` | Embedding the demo | the author's portfolio origins | Demo builds only. https origins allowed to frame the demo, or `none`. |
| `SEED_STAFF_PASSWORD` | `npm run seed` | `ambatueeat-dev` | Password for every seeded staff member. Set it for anything but a local database. |

## Notes

- **Build with the same env you run with.** `next.config.ts` fixes the mode (`NEXT_PUBLIC_AMBATUEEAT_DEMO`), the payment kind, `PUBLIC_BASE_URL` and the AI flag at build time.
- **Use HTTPS in real mode.** `next start` marks the staff cookie `Secure`, so sign-in works only over HTTPS, or on `localhost` in Chromium-based browsers. `npm run dev` does not set `Secure`.
- **AI is optional and capped.** It runs only in real mode with a key: 20 calls per IP per Malaysia day, and `AI_DAILY_CAP` per day overall (default 300). The demo never calls it.
- **`PAYMENT_PROVIDER=mock`** enables dev shortcuts that mark orders paid. Use `toyyibpay` for anything public.

## Deploy (Vercel)

1. Import the repo in Vercel.
2. Framework: Next.js (auto-detected). No `vercel.json` is needed; the build command is `npm run build`.
3. Under Environment Variables, add `NEXT_PUBLIC_DEMO_MODE` with the value `true`, and leave `DATABASE_URL` unset. This keeps the public site in demo mode even if a database is added later.
4. Node version: `engines` in `package.json` allows Node 22 or newer, so any Node version Vercel offers from 22 up works. Pick it in the project settings if the default is older.

A demo build may be embedded in an iframe by the origins in `DEMO_FRAME_ANCESTORS` (default: the author's portfolio). Real mode can never be framed by another site.

The demo needs no database. Every visitor gets a private sandbox in their own browser. `/` redirects to `/demo`, so either address works as the portfolio link.

## Credits

Portfolio project by Asyraf.
