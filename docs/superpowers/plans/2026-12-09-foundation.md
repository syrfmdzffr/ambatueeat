# AmbatueEat v2 — Plan 1 of 6: Foundation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running Next.js app with the design tokens, the domain rules (pricing, promos, order status), deterministic mock data, one `DataStore` interface with a browser store (demo mode) and a Prisma store (real mode), an event bus, and the shared UI pieces that plans 2–6 build on.

**Architecture:** Pure domain logic lives in `src/domain` and is unit tested. UI code only talks to a `DataStore` obtained from `useStore()`. In demo mode that is `BrowserStore` (memory + localStorage). In real mode it is `HttpStore`, which calls `/api/*` route handlers backed by `PrismaStore`. Changes are announced on an `EventBus` (BroadcastChannel in demo mode, Server-Sent Events in real mode).

**Tech Stack:** Next.js 16 (App Router, TypeScript), Tailwind CSS 4, Prisma 7 with SQLite (`@prisma/adapter-better-sqlite3`), Vitest + Testing Library, `next/font` (Plus Jakarta Sans).

**Spec:** `docs/superpowers/specs/2026-12-09-ambatueeat-v2-design.md`

**Later plans** (written after this one lands, against the real interfaces): 2 Diner app · 3 Kitchen · 4 Admin · 5 Insights + AI · 6 Demo + ship. Each extends `DataStore` in **both** stores and in the contract test suite (Task 4).

## Global Constraints

- Before writing Next.js code, read the matching page in `node_modules/next/dist/docs/`. Before writing Prisma code, check the Prisma 7 docs: it uses `prisma.config.ts` and a driver adapter for SQLite.
- `npm install && npm run dev` must work with no `.env` (demo mode is the default when `DATABASE_URL` is unset).
- Money is stored and calculated as **integer sen** (RM 12.90 = `1290`) and is formatted only for display, as `RM 12.90`.
- Service charge is **5%** of subtotal. A promo gives **percent off the subtotal**. Total = subtotal + service − discount, never below 0. Each part is rounded to the nearest sen with `Math.round`.
- Colours: white `#FFFFFF`, surface `#FAFAFA`, border `#EAEAEA`, yellow `#FFC72C`, yellow tints `#FFF4CC` and `#FFE08A`, black `#111111`, muted text `#525252`. Font: Plus Jakarta Sans. Interactive targets must be at least 44px.
- UI copy comes in EN and BM. Keys live in `src/i18n/dict.ts`.
- Never commit `.env`. Commit `.env.example` only.
- Order ids look like `A-041`: an `A-` prefix plus a zero-padded sequence of at least 3 digits.

## Review Focus

1. **Float money drift.** For 3 × RM 12.90 with a 10% promo, the total should be exact to the sen. Pinned in Task 2 (`totals are exact in sen`).
2. **Corrupt or old demo data in localStorage.** `BrowserStore` should fall back to fresh seed data, not crash. Pinned in Task 4 (`recovers from corrupt storage`).
3. **No BroadcastChannel** (during server rendering, or in old browsers). The event bus should still deliver in the same tab, without throwing. Pinned in Task 6 (`works without BroadcastChannel`).
4. **Double-tapped or out-of-order status buttons.** These should be rejected with no side effects, and a served order must not free its table twice. Pinned in Task 2 (`canTransition`) and Task 4 contract (`rejects invalid transition`).
5. **Promo code typed in lowercase, expired, or inactive.** Matching should ignore case, and expired or inactive codes should be refused. Pinned in Task 2 (`isPromoUsable`).

---

### Task 1: Scaffold, tooling and design tokens

**Files:**
- Create: the project via `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes`
- Create: `vitest.config.ts`, `src/test/setup.ts`, `.env.example`, `src/app/globals.css` (tokens), `src/app/layout.tsx` (font + metadata), `src/lib/env.ts`
- Test: `src/lib/env.test.ts`

**Interfaces:**
- Produces: `isDemoMode(): boolean` in `src/lib/env.ts`. It returns true when `NEXT_PUBLIC_DEMO_MODE === 'true'` or `DATABASE_URL` is unset.
- Produces Tailwind theme colours `bg`, `surface`, `line`, `brand` (#FFC72C), `brand-50` (#FFF4CC), `brand-100` (#FFE08A), `ink` (#111111) and `muted` (#525252), declared via `@theme` in `globals.css`.

- [ ] **Step 1:** Scaffold with the command above. Add dev deps `vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom`. Add scripts: `"test": "vitest run"`, `"test:watch": "vitest"`.
- [ ] **Step 2: Write the failing test** `src/lib/env.test.ts`:
  - `isDemoMode` is true with no env set.
  - It is true when `NEXT_PUBLIC_DEMO_MODE='true'`, even if `DATABASE_URL` is set.
  - It is false when `DATABASE_URL='file:./dev.db'` and the demo flag is unset.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL, because the module is not found.
- [ ] **Step 4:** Implement `isDemoMode`. Write the tokens into `globals.css`. Set up Plus Jakarta Sans via `next/font/google` in `layout.tsx`. `.env.example` lists `DATABASE_URL`, `NEXT_PUBLIC_DEMO_MODE`, `TOYYIBPAY_SECRET_KEY`, `TOYYIBPAY_CATEGORY_CODE`, `PUBLIC_BASE_URL`, `ANTHROPIC_API_KEY` and `SESSION_SECRET`, each with a comment and an empty value.
- [ ] **Step 5:** Run `npm test && npm run build`. Expected: tests PASS and the build succeeds.
- [ ] **Step 6:** Commit with `chore: scaffold Next.js app with tokens and test setup`.

### Task 2: Domain types and rules

**Files:**
- Create: `src/domain/types.ts`, `src/domain/money.ts`, `src/domain/pricing.ts`, `src/domain/promo.ts`, `src/domain/order-status.ts`
- Test: `src/domain/pricing.test.ts`, `src/domain/promo.test.ts`, `src/domain/order-status.test.ts`

**Interfaces (Produces)**

Types:
```ts
type Lang = 'en' | 'bm'
type TableStatus = 'Available' | 'Occupied'
type OrderStatus = 'PendingPayment' | 'New' | 'Cooking' | 'Ready' | 'Served' | 'Cancelled'
type Role = 'Owner' | 'FullTime' | 'PartTime'
interface Category { id: string; nameEn: string; nameBm: string; sortOrder: number }
interface Item { id: string; categoryId: string; nameEn: string; nameBm: string; descEn: string; descBm: string;
  priceSen: number; imageUrl: string | null; halal: boolean; spiceLevel: 0|1|2|3; allergens: string[];
  prepTargetMin: number; available: boolean }
interface DiningTable { id: string; name: string; qrToken: string; status: TableStatus }
interface TableSession { id: string; tableId: string; openedAt: string; closedAt: string | null }
interface Participant { id: string; sessionId: string; displayName: string }
interface CartLine { sessionId: string; participantId: string; itemId: string; qty: number; remarks: string }
interface Promotion { id: string; code: string; percent: number; validFrom: string; validTo: string; active: boolean }
interface OrderItem { itemId: string; participantId: string | null; qty: number; unitPriceSen: number; remarks: string }
interface Totals { subtotalSen: number; serviceSen: number; discountSen: number; totalSen: number }
interface Order extends Totals { id: string; tableId: string; sessionId: string | null; status: OrderStatus;
  promoId: string | null; items: OrderItem[]; createdAt: string; paidAt: string | null; cookingAt: string | null;
  readyAt: string | null; servedAt: string | null; cancelledAt: string | null }
interface Employee { id: string; name: string; role: Role; type: 'FullTime' | 'PartTime'; hourlyRateSen: number | null }
```
All timestamps are ISO strings.

Functions:
- `formatRM(sen: number): string`, giving `'RM 12.90'`.
- `calcTotals(lines: {qty: number; unitPriceSen: number}[], promoPercent: number | null): Totals`
- `isPromoUsable(promo: Promotion | null, now: Date): boolean`
- `normalizePromoCode(code: string): string`. It trims and uppercases.
- `canTransition(from: OrderStatus, to: OrderStatus): boolean`. The allowed moves are:
  - PendingPayment→New
  - PendingPayment→Cancelled
  - New→Cooking
  - New→Cancelled
  - Cooking→Ready
  - Ready→Served
- `nextKitchenStatus(s: OrderStatus): OrderStatus | null`. This gives New→Cooking, Cooking→Ready and Ready→Served, and `null` otherwise.
- `formatOrderId(seq: number): string`, giving `'A-041'` for 41 and `'A-1203'` for 1203.

- [ ] **Step 1: Write failing tests**
  - `totals are exact in sen`:
    - `calcTotals([{qty:3,unitPriceSen:1290}], 10)` returns `{subtotalSen:3870, serviceSen:194, discountSen:387, totalSen:3677}`.
    - With no promo: `{3870,194,0,4064}`.
    - An empty array gives all zeros.
  - `isPromoUsable`:
    - false for null.
    - false when `active:false`.
    - false when `now` is after `validTo`.
    - false when `now` is before `validFrom`.
    - true when inside the window.
    - `normalizePromoCode(' raya10 ')` returns `'RAYA10'`.
  - `canTransition`:
    - true for each listed pair.
    - false for `Served→Cooking`, `New→Ready`, `Cooking→Cooking` and `Cancelled→New`.
    - `nextKitchenStatus('Served')` returns `null`.
  - `formatRM(0)` returns `'RM 0.00'`. `formatOrderId(7)` returns `'A-007'`.
- [ ] **Step 2:** Run `npm test -- src/domain`. Expected: FAIL.
- [ ] **Step 3:** Implement the functions above. Each money part is rounded with `Math.round`. The total is `Math.max(0, …)`.
- [ ] **Step 4:** Run `npm test -- src/domain`. Expected: PASS.
- [ ] **Step 5:** Commit with `feat(domain): types, pricing, promos and order status rules`.

### Task 3: Deterministic mock data

**Files:**
- Create: `src/data/seed.ts`, `src/data/rng.ts`
- Test: `src/data/seed.test.ts`

**Interfaces:**
- Consumes: Task 2 types and `calcTotals`.
- Produces: `buildSeed(now: Date, rngSeed = 42): SeedData`, where `SeedData = { categories; items; tables; promotions; employees; orders; nextOrderSeq: number }`.

Contents:
- 4 categories: Nasi / Rice, Masakan Thai / Thai, Lauk / Sides, Minuman / Drinks.
- 25 items with real Malaysian and Thai dish names, EN and BM text, halal flags, spice levels and allergens. Include Nasi Lemak Ayam (1290), Nasi Pad Kra Pao (1350), Asam Pedas Ikan (1590), Beef Tom Yum (1490) and Teh Tarik (350).
- 12 tables, `Table 1`…`Table 12`, with random 10-character `qrToken`s.
- 2 promos: `RAYA10` (10%, valid) and `MERDEKA20` (20%, expired).
- 4 employees: an Owner "Asyraf", a FullTime "Zahid", a FullTime "Nabil" and a PartTime "Aina".
- 30 days of `Served` orders before `now`. Hourly volume is weighted for lunch (12–2pm) and dinner (7–9pm), weekends are 1.4× busier, and Nasi Lemak Ayam is usually ordered with Teh Tarik. Each order's status timestamps differ by roughly each item's `prepTargetMin`.
- 3 live orders today: one `New`, one `Cooking` and one `Ready`.

- [ ] **Step 1: Write failing tests:**
  - `buildSeed(fixedDate)` called twice gives deep-equal results.
  - There are 25 items, 12 tables and 4 categories.
  - Every order's totals equal `calcTotals(order.items, promo?.percent ?? null)`.
  - Every `Served` order has `paidAt ≤ cookingAt ≤ readyAt ≤ servedAt`.
  - At least 60% of orders containing Nasi Lemak Ayam also contain Teh Tarik.
  - `nextOrderSeq` is greater than the highest sequence in use.
- [ ] **Step 2:** Run `npm test -- src/data/seed`. Expected: FAIL.
- [ ] **Step 3:** Implement `rng.ts` as a mulberry32 PRNG, and use it in `buildSeed`. Do not use `Math.random`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit with `feat(data): deterministic mock seed data`.

### Task 4: DataStore interface, contract tests and BrowserStore

**Files:**
- Create: `src/data/store.ts`, `src/data/browser-store.ts`, `src/data/store.contract.ts`
- Test: `src/data/browser-store.test.ts`

**Interfaces (Produces, in `store.ts`):**
```ts
interface SessionView { session: TableSession; participants: Participant[]; lines: CartLine[] }
interface OrderFilter { statuses?: OrderStatus[]; since?: string }
interface DataStore {
  listCategories(): Promise<Category[]>
  listItems(): Promise<Item[]>
  listTables(): Promise<DiningTable[]>
  getTableByToken(token: string): Promise<DiningTable | null>
  openSession(tableId: string): Promise<TableSession>            // returns the table's open session or creates one
  joinSession(sessionId: string, displayName: string): Promise<Participant>
  getSession(sessionId: string): Promise<SessionView>
  setCartLine(sessionId: string, participantId: string, itemId: string, qty: number, remarks?: string): Promise<void> // qty 0 removes
  findPromo(code: string): Promise<Promotion | null>             // case-insensitive
  createOrder(sessionId: string, promoCode?: string): Promise<Order> // PendingPayment; throws StoreError('EMPTY_CART'|'PROMO_INVALID'); clears cart
  markOrderPaid(orderId: string): Promise<Order>                // -> New, sets paidAt, table Occupied
  updateOrderStatus(orderId: string, to: OrderStatus): Promise<Order> // throws StoreError('BAD_TRANSITION'); Served sets table Available and closes session
  getOrder(orderId: string): Promise<Order | null>
  listOrders(filter?: OrderFilter): Promise<Order[]>            // newest first
}
class StoreError extends Error { constructor(public code: 'EMPTY_CART'|'PROMO_INVALID'|'BAD_TRANSITION'|'NOT_FOUND', msg?: string) }
```
- `BrowserStore`: `new BrowserStore({ storage?: Storage | null, now?: () => Date })` with an extra `reset(): void`.
- The localStorage key is `ambatueeat:demo:v1`, holding the whole state as JSON with a `version: 1` field.
- `runStoreContract(name: string, make: () => Promise<DataStore>)` in `store.contract.ts` is a reusable Vitest suite.

- [ ] **Step 1: Write the contract suite.** Each case uses a fresh store:
  - Lists 25 items and 12 tables.
  - `openSession` called twice for the same table returns the same id.
  - Two participants can add lines, and `getSession` shows both.
  - `setCartLine` with qty 0 removes the line.
  - `createOrder` on an empty cart throws `EMPTY_CART`.
  - `createOrder` with `'raya10'` applies 10%. With `'MERDEKA20'` it throws `PROMO_INVALID`.
  - `createOrder` → `markOrderPaid` gives status `New`, and the table becomes `Occupied`.
  - `rejects invalid transition`: `updateOrderStatus(id,'Ready')` from `New` throws `BAD_TRANSITION`, and the order is unchanged.
  - New→Cooking→Ready→Served frees the table. Calling `Served` again throws, and the table status is still `Available`.
  - `listOrders({statuses:['New']})` returns only New orders, newest first.
- [ ] **Step 2:** In `browser-store.test.ts`, call `runStoreContract('BrowserStore', …)` with a fake in-memory Storage. Add:
  - `persists across instances`: the same storage gives the same orders.
  - `recovers from corrupt storage`: the key set to `'{not json'` or to `{"version":0}` gives seed data and no throw.
  - `reset restores seed`.
  - `works with storage null`.
- [ ] **Step 3:** Run `npm test -- src/data/browser-store`. Expected: FAIL.
- [ ] **Step 4:** Implement `BrowserStore` over `buildSeed(now())`, using the Task 2 rules. Persist after every write.
- [ ] **Step 5:** Run the tests. Expected: PASS.
- [ ] **Step 6:** Commit with `feat(data): DataStore contract and browser store for demo mode`.

### Task 5: Prisma schema and PrismaStore

**Files:**
- Create: `prisma/schema.prisma`, `prisma.config.ts`, `prisma/seed.ts`, `src/data/prisma-client.ts`, `src/data/prisma-store.ts`
- Test: `src/data/prisma-store.test.ts`

**Interfaces:**
- Consumes: `DataStore`, `StoreError`, `buildSeed` and `runStoreContract`.
- Produces: `new PrismaStore(prisma: PrismaClient)`. There is also a `seedDatabase(prisma, now)` helper, used by `npm run seed` and by the tests.

Schema details:
- Models mirror the Task 2 types, plus `OrderSeq { id Int @id; next Int }`.
- `allergens` is stored as a JSON string, because SQLite has no arrays.
- Indexes on `Order.status`, `Order.createdAt` and `DiningTable.qrToken @unique`.
- `Employee.passwordHash` is nullable here. Plan 4 fills it in.

- [ ] **Step 1:** Write the test. It calls `runStoreContract('PrismaStore', …)`, where each case creates a temp SQLite file, runs `prisma db push` programmatically (or uses `migrate deploy` with a committed migration), and seeds it.
- [ ] **Step 2:** Run `npm test -- src/data/prisma-store`. Expected: FAIL.
- [ ] **Step 3:** Implement the schema, a client singleton (`globalThis` cache in dev) and `PrismaStore`. Make `createOrder`, `markOrderPaid` and `updateOrderStatus` run in `prisma.$transaction`.
  - Scripts: `"db:push": "prisma db push"`, `"seed": "tsx prisma/seed.ts"`.
  - Also add `"postinstall": "prisma generate"`.
- [ ] **Step 4:** Run `npm test`. Expected: all PASS, including both contract runs.
- [ ] **Step 5:** Commit with `feat(data): Prisma SQLite store passing the shared contract`.

### Task 6: Event bus

**Files:**
- Create: `src/realtime/events.ts`, `src/realtime/browser-bus.ts`, `src/realtime/server-bus.ts`, `src/app/api/events/route.ts`, `src/realtime/sse-bus.ts`
- Test: `src/realtime/browser-bus.test.ts`

**Interfaces (Produces):**
```ts
type AppEvent =
  | { type: 'order.changed'; order: Order }
  | { type: 'cart.changed'; sessionId: string }
  | { type: 'demo.reset' }
interface EventBus { publish(e: AppEvent): void; subscribe(fn: (e: AppEvent) => void): () => void }
```
- `createBrowserBus(channelName = 'ambatueeat')` uses BroadcastChannel when available, plus local listeners.
- `serverBus` is a process-wide `EventEmitter` singleton.
- `GET /api/events` streams `serverBus` events as `text/event-stream`, on the Node runtime.
- `createSseBus(url = '/api/events')` is the client-side subscriber. Its `publish` is a no-op, because the server publishes.
- `BrowserStore` gains an optional `bus` and publishes after each write. `PrismaStore` publishes to `serverBus`.

- [ ] **Step 1: Write failing tests:**
  - A subscriber receives a published event exactly once.
  - Unsubscribe stops delivery.
  - `works without BroadcastChannel`: with `globalThis.BroadcastChannel` deleted, local delivery still works and nothing throws.
  - A `BrowserStore` with a bus emits `order.changed` on `markOrderPaid`.
- [ ] **Step 2:** Run `npm test -- src/realtime`. Expected: FAIL.
- [ ] **Step 3:** Implement the above. The SSE route sends `: ping` every 25s and cleans up on `request.signal` abort.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit with `feat(realtime): event bus for demo tabs and SSE for real mode`.

### Task 7: API routes, HttpStore and the store provider

**Files:**
- Create: `src/app/api/` route handlers (one per `DataStore` method group: `menu`, `tables`, `sessions/[id]`, `sessions/[id]/cart`, `orders`, `orders/[id]`, `orders/[id]/pay`, `orders/[id]/status`), `src/data/http-store.ts`, `src/data/store-provider.tsx`, `src/data/server-store.ts`
- Test: `src/data/http-store.test.ts`

**Interfaces:**
- `getServerStore(): DataStore` returns a `PrismaStore` singleton and is used only in route handlers.
- `new HttpStore(baseUrl = '')` implements `DataStore` with `fetch`. It maps an error JSON of `{ error: code }` back to `StoreError(code)`.
- `<StoreProvider>` picks `BrowserStore` + browser bus when `isDemoMode()`, and `HttpStore` + SSE bus otherwise.
- `useStore(): DataStore` and `useBus(): EventBus`.
- Routes return JSON. A `StoreError` becomes `400` with `{error: code}`, or `404` for `NOT_FOUND`.

- [ ] **Step 1:** Write the test: `runStoreContract('HttpStore', …)` with `fetch` stubbed to call the route handlers directly against a temp-SQLite `PrismaStore`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement the routes, `HttpStore` and the provider. Wrap the provider in `layout.tsx`.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit with `feat(data): HTTP store and provider choosing demo or real mode`.

### Task 8: Shared UI kit and i18n

**Files:**
- Create: `src/i18n/dict.ts`, `src/i18n/use-lang.ts`, `src/components/ui/{button,tag,card,tab-bar,sidebar,lang-toggle,price}.tsx`, `src/app/page.tsx` (a temporary index linking `/demo`, `/kitchen` and `/admin`)
- Test: `src/components/ui/ui.test.tsx`, `src/i18n/dict.test.ts`

**Interfaces (Produces):**
- `t(key: DictKey, lang: Lang): string`. `useLang(): [Lang, (l: Lang) => void]` persists to localStorage key `ambatueeat:lang` and defaults to `'en'`.
- `<Button variant="primary|dark|outline|ghost" size="md|lg">`:
  - primary = yellow background with black text.
  - dark = black background with white text.
  - outline = 1.5px black border.
  - Minimum height 44px.
- `<Tag tone="neutral|brand|danger">`, `<Card>` and `<Price sen={number} />`.
- `<TabBar items={{href,label,icon,badge?}[]} activeHref>`. The active tab gets a yellow pill.
- `<Sidebar groups={{title, items:{href,label,icon}[]}[]} activeHref>`.
- `<LangToggle>`.
- Icons come from `lucide-react`.

- [ ] **Step 1: Write failing tests:**
  - `t('add','bm')` returns `'Tambah'`.
  - Every key in the `en` dict exists in the `bm` dict.
  - Button primary has the brand background class.
  - TabBar marks the active item with `aria-current="page"`.
  - LangToggle switches and persists `bm`.
  - `<Price sen={1290}/>` renders `RM 12.90`.
- [ ] **Step 2:** Run `npm test -- src/components src/i18n`. Expected: FAIL.
- [ ] **Step 3:** Implement the components, styled to match the approved mockups.
- [ ] **Step 4:** Run `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit with `feat(ui): shared components and EN/BM dictionary`.
