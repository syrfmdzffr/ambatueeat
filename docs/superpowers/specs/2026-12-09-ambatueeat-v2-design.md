# AmbatueEat v2 — Design

Date: 2026-12-09 · Owner: Asyraf · Status: draft for approval

## 1. Intent

AmbatueEat v1 is a coursework restaurant POS (Java Servlets + JSP, MySQL, Tomcat, ToyyibPay). It works only on the author's laptop and has secrets in the source. v2 rebuilds it as a **portfolio piece**: a public GitHub repo plus a live demo linked from https://mmuizasyraf.vercel.app/ that a recruiter can understand in about 30 seconds.

v2 **keeps v1's flow**:

1. A diner scans the table QR.
2. They browse the menu, add to the cart, apply a voucher, and pay (5% service charge).
3. The kitchen sees the order and moves it New → Cooking → Ready → Served. A served order frees the table.
4. Staff manage categories, items, tables and QR codes, promotions, employees, order history, invoices and reports from a dashboard.

On top of that flow it adds seven features (section 6) that make it stand out from a typical POS.

## 2. Goals, non-goals, anti-goals

**Goals**
- A one-screen live demo on Vercel with mock data that needs no login.
- Runs locally in VS Code with `npm install` and `npm run dev`, with no external services required.
- Code a reviewer can respect: TypeScript, a clear domain layer, tests, and a good README.
- The UI is easy to navigate for diners, kitchen staff and owners.

**Non-goals**
- Real money in the public demo. Payments there are simulated.
- More than one restaurant, native mobile apps, receipt-printer hardware, or offline mode.
- Porting v1's Java code. v1 stays outside this repo (it contains secrets).

**Anti-goals (a failure even if it technically works)**
- Any secret or credential committed to git.
- A demo that asks for a login, waits on a cold start, or shows another visitor's half-finished orders.
- A cluttered UI that drifts from the approved white, yellow and black look.
- A public AI feature that can run up an unbounded bill.

## 3. Constraints

- **Stack:** Next.js (App Router) + TypeScript, Tailwind CSS, deployed on Vercel.
- **Look, as approved in the mockups** (https://claude.ai/artifact/4rscLMoTufDLA2TQaxr8kH):
  - White base `#FFFFFF`, surfaces `#FAFAFA`, borders `#EAEAEA`.
  - Yellow accent `#FFC72C` (light tints `#FFF4CC` and `#FFE08A`).
  - Black accent `#111111`, secondary text `#525252`.
  - Font: Plus Jakarta Sans.
  - Touch targets of at least 44px and text contrast of at least 4.5:1.
- **Navigation, as approved:**
  - Phone: a bottom tab bar (Menu, Cart, My order, Bill).
  - Admin: a sidebar grouped into Overview, Service and Manage, with labelled icons, a breadcrumb and quick actions.
  - Demo: a numbered 1-2-3 guide at the top.
- **Locale:** currency MYR, a 5% service charge, EN and BM.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (picked by Asyraf)** | Real backend (Prisma + SQLite locally) **and** a demo mode where each visitor gets a private sandbox in their own browser, seeded from the same mock data | Shows real backend skills, costs nothing to host, and every demo is clean. Each data operation has to be written twice (database and browser), behind one interface. |
| B | Real backend with one shared hosted database, reset nightly | Simpler, but visitors see each other's orders, and it needs a hosted database plus a reset job. |
| C | Front end only, browser state | Fastest, but hides backend skills and isn't a real POS. |

## 5. Architecture

```
app/                      Next.js routes (UI only, no business logic)
  demo/                   One-screen live demo (the default landing page on Vercel)
  t/[tableToken]/         Diner phone app: menu, cart, order, bill
  kitchen/                Kitchen display
  admin/                  Dashboard and management pages
  api/                    Route handlers (real mode only)
src/domain/               Pure TypeScript: pricing, promos, order state machine,
                          split bill, insights, menu-assistant parser (unit tested)
src/data/
  store.ts                DataStore interface (every read and write the app needs)
  prisma-store.ts         Real mode: Prisma + SQLite (Postgres works by changing the URL)
  browser-store.ts        Demo mode: in memory + localStorage, seeded, with a reset
  seed.ts                 One mock data set used by both stores
src/realtime/             Real mode: Server-Sent Events. Demo mode: BroadcastChannel event bus
src/payments/             PaymentProvider: MockPay (default) | ToyyibPay sandbox (env keys)
src/assistant/            MenuAssistant: rule-based (default) | Claude (when API key set, rate-limited)
```

- **Modes.** `NEXT_PUBLIC_DEMO_MODE=true` (set on Vercel) selects the browser store, MockPay, the rule-based assistant and a role switcher in place of login. Local development defaults to real mode on SQLite.
- **Realtime.** Order events (created, status changed, paid) go out on one event bus. Kitchen, tracker and dashboard subscribe to it. In demo mode the bus also syncs across browser tabs.
- **Payments, fixing v1.** An order is created as `PendingPayment` *before* the redirect, and confirmed by the provider callback (ToyyibPay `billCallbackUrl`). It is not created from session data on return, as v1 did. All URLs and keys come from env, so there are no hardcoded ngrok links.
- **Staff auth (real mode).** Hashed passwords (bcrypt), an httpOnly session cookie, and roles Owner, FullTime and PartTime, as in v1. Kitchen and admin routes check the role.
- **Secrets.** Only `.env.example` is committed. `.env` stays in `.gitignore`.

## 6. Data model (v1 tables, extended)

- **Category**: id, nameEn, nameBm, sortOrder.
- **Item**: id, categoryId, nameEn, nameBm, descEn, descBm, price, imageUrl, halal, spiceLevel (0–3), allergens[], prepTargetMin, available.
- **DiningTable**: id, name, qrToken, status (Available or Occupied).
- **TableSession** (shared cart): id, tableId, openedAt, closedAt. **Participant**: id, sessionId, displayName.
- **CartLine**: sessionId, participantId, itemId, qty, remarks.
- **Order**: id (A-041 style), tableId, sessionId, status (PendingPayment, New, Cooking, Ready, Served, Cancelled), subtotal, serviceCharge, discount, total, promoId, plus timestamps for each status. The timestamps drive the timers and prep stats.
- **OrderItem**: orderId, itemId, participantId, qty, unitPrice, remarks.
- **BillShare**: orderId, participantId, amount, method (byItem, equal or onePays), paidAt.
- **Promotion**: code, percent, validFrom, validTo, active. This fixes v1, which never checked expiry.
- **Employee**: id, name, role, type (FullTime or PartTime), passwordHash, hourlyRate.

## 7. Features

1. **One-screen live demo** (`/demo`). Phone, kitchen and dashboard sit side by side and share one browser store. It has a 1-2-3 guide, a Reset demo button and a View code link. It stacks vertically on narrow screens.
2. **Live order tracker.** Paid → Received → Cooking → Ready, with timestamps and an estimated ready time based on the average prep time of the dishes in the order.
3. **Shared table cart + split bill.**
   - Every phone that scans the same table joins one session, and each person picks a display name.
   - Cart lines show who added them.
   - The bill can be split by item, equally, or with one person paying everything.
   - Each share is paid separately, and the order goes to the kitchen once the whole bill is paid. *Builder's call: in demo mode, simulated diners "Zahid" and "Nabil" are pre-joined.*
4. **Kitchen board.** Columns New, Cooking and Ready, each with a count. Each card has a timer that turns yellow at 75% of the order's prep target and red past it. There are big action buttons, a sound on new orders, and a Today/All filter, as in v1.
5. **Malaysian touches.** An EN/BM toggle that the browser remembers, plus halal, spice-level and allergen tags on every item.
6. **Insights.** KPIs compared with the same weekday last week, a peak-hours heatmap (day × hour), best and slowest sellers, prep time per dish against its target, and "often ordered together" pairs. The pairs come from how often two items appear in the same order, and they feed the hint at checkout.
7. **AI menu helper.**
   - The diner types plain text such as "spicy, under RM15, no beef". The rule-based parser pulls out a price cap, a spice level, ingredients to exclude and a category, and highlights the dishes that match.
   - With `ANTHROPIC_API_KEY` set, the parser hands queries it can't parse to Claude, using the menu as context. This is limited per IP to 20 requests a day.
   - The public demo uses the rule-based parser only.

## 8. Quality

- **Vitest** unit tests for everything in `src/domain`: pricing (including the voucher and the 5% charge), the order state machine, split-bill rounding (shares must add up to the total), the assistant parser, and the insights maths.
- **Playwright smoke test of the demo flow:** add dishes → pay → kitchen advances → tracker and dashboard update.
- **README** with a screenshot or GIF, a live demo link, features, architecture, local setup (`npm i && npm run dev`, then `npx prisma db push && npm run seed`), and env variables.

## 9. Build work split (subagents)

Each stream is one subagent working from the plan. A reviewer subagent checks each finished task against this spec and for code quality before the next one starts.

| # | Subagent | Builds | Depends on |
|---|---|---|---|
| 1 | **Foundation** | Next.js scaffold, Tailwind design tokens and shared UI pieces (buttons, tabs, tags, cards), Prisma schema, mock seed data, DataStore interface with both stores, demo-mode switch, event bus | — |
| 2 | **Diner app** | Menu with EN/BM and tags, shared table cart, checkout with voucher, MockPay and ToyyibPay, order tracker, split bill, bottom tab bar | 1 |
| 3 | **Kitchen** | Kitchen board, timers, status flow, new-order sound, table freeing | 1 |
| 4 | **Admin** | Staff login and roles, sidebar layout, CRUD for categories, items, tables (with QR print), promotions and staff, order history and invoice | 1 |
| 5 | **Insights + AI** | Dashboard KPIs, heatmap, sellers, prep times, often-ordered pairs, menu assistant (rules + optional Claude) | 1, and the data from 2 |
| 6 | **Demo + ship** | `/demo` one-screen page, Playwright smoke test, README, `.env.example`, Vercel config | 2–5 |

Order: 1 → (2, 3, 4 in parallel) → 5 → 6.

## 10. Left to the builder

- **Component approach:** Tailwind plus small local components. shadcn/ui primitives are fine where they help (dialogs, toasts).
- **Charts:** hand-built (the heatmap and bars are simple). A chart library only if a chart truly needs one.
- **QR codes:** the `qrcode` npm package.
- **Exact mock data:** about 25 dishes across Malay, Thai and Drinks, 12 tables, 4 staff, and 30 days of generated order history so the insights look real.

## 11. Open with Asyraf

- ~~Confirm approach A~~: confirmed 2026-12-09.
- Create a new **private** GitHub repo in Asyraf's account (proposed name `ambatueeat-v2`), to be made public when ready.
