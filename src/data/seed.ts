import { MYT_OFFSET_MS, mytDayStart } from "@/domain/myt";
import { formatOrderId } from "@/domain/order-status";
import { QR_ALPHABET } from "@/domain/qr";
import { calcTotals } from "@/domain/pricing";
import type {
  Category,
  DiningTable,
  Employee,
  Item,
  Order,
  OrderItem,
  OrderStatus,
  Promotion,
} from "@/domain/types";
import { mulberry32, pickWeighted, poisson, randInt, type Rng } from "./rng";

export interface SeedData {
  categories: Category[];
  items: Item[];
  tables: DiningTable[];
  promotions: Promotion[];
  employees: Employee[];
  orders: Order[];
  nextOrderSeq: number;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const HISTORY_DAYS = 30;

// ---------------------------------------------------------------------------
// Menu

const categories: Category[] = [
  { id: "cat-nasi", nameEn: "Rice", nameBm: "Nasi", sortOrder: 1 },
  { id: "cat-thai", nameEn: "Thai", nameBm: "Masakan Thai", sortOrder: 2 },
  { id: "cat-lauk", nameEn: "Sides", nameBm: "Lauk", sortOrder: 3 },
  { id: "cat-minuman", nameEn: "Drinks", nameBm: "Minuman", sortOrder: 4 },
];

type MenuEntry = Omit<Item, "imageUrl" | "available" | "halal" | "archived">;

const menu: MenuEntry[] = [
  // Nasi / Rice
  {
    id: "item-nasi-lemak-ayam",
    categoryId: "cat-nasi",
    nameEn: "Nasi Lemak Ayam",
    nameBm: "Nasi Lemak Ayam",
    descEn: "Coconut rice with crispy fried chicken, sambal, anchovies, roasted peanuts, egg and cucumber.",
    descBm: "Nasi santan bersama ayam goreng rangup, sambal, ikan bilis, kacang goreng, telur dan timun.",
    priceSen: 1290,
    spiceLevel: 2,
    allergens: ["peanuts", "egg", "fish"],
    prepTargetMin: 10,
  },
  {
    id: "item-nasi-goreng-kampung",
    categoryId: "cat-nasi",
    nameEn: "Village Fried Rice",
    nameBm: "Nasi Goreng Kampung",
    descEn: "Wok-fried rice with anchovies, water spinach, bird's eye chilli and a fried egg.",
    descBm: "Nasi goreng dengan ikan bilis, kangkung, cili padi dan telur mata.",
    priceSen: 1090,
    spiceLevel: 2,
    allergens: ["egg", "fish"],
    prepTargetMin: 9,
  },
  {
    id: "item-nasi-ayam-penyet",
    categoryId: "cat-nasi",
    nameEn: "Smashed Chicken Rice",
    nameBm: "Nasi Ayam Penyet",
    descEn: "Smashed fried chicken on rice with fiery sambal terasi, tofu, tempeh and fresh ulam.",
    descBm: "Ayam goreng penyet bersama nasi, sambal terasi pedas, tauhu, tempe dan ulam segar.",
    priceSen: 1390,
    spiceLevel: 3,
    allergens: ["soy", "shellfish"],
    prepTargetMin: 12,
  },
  {
    id: "item-nasi-kerabu",
    categoryId: "cat-nasi",
    nameEn: "Kelantan Blue Rice",
    nameBm: "Nasi Kerabu",
    descEn: "Butterfly-pea blue rice with grilled chicken, herb salad, fish crackers and solok lada.",
    descBm: "Nasi biru bunga telang dengan ayam bakar, kerabu ulam, keropok ikan dan solok lada.",
    priceSen: 1290,
    spiceLevel: 1,
    allergens: ["fish"],
    prepTargetMin: 11,
  },
  {
    id: "item-nasi-goreng-pattaya",
    categoryId: "cat-nasi",
    nameEn: "Pattaya Fried Rice",
    nameBm: "Nasi Goreng Pattaya",
    descEn: "Chicken fried rice wrapped in a thin omelette, served with chilli sauce.",
    descBm: "Nasi goreng ayam dibalut telur dadar nipis, dihidang bersama sos cili.",
    priceSen: 1190,
    spiceLevel: 1,
    allergens: ["egg"],
    prepTargetMin: 10,
  },
  {
    id: "item-asam-pedas-ikan",
    categoryId: "cat-nasi",
    nameEn: "Asam Pedas Ikan",
    nameBm: "Asam Pedas Ikan",
    descEn: "Mackerel in a sour, spicy tamarind gravy with okra and torch ginger, with white rice.",
    descBm: "Ikan tenggiri dalam kuah asam jawa yang masam pedas dengan bendi dan bunga kantan, bersama nasi putih.",
    priceSen: 1590,
    spiceLevel: 3,
    allergens: ["fish"],
    prepTargetMin: 15,
  },
  {
    id: "item-nasi-briyani-kambing",
    categoryId: "cat-nasi",
    nameEn: "Mutton Biryani",
    nameBm: "Nasi Briyani Kambing",
    descEn: "Fragrant basmati rice with slow-cooked mutton, dalca and acar.",
    descBm: "Nasi basmathi wangi dengan kambing masak perlahan, dalca dan acar.",
    priceSen: 1690,
    spiceLevel: 1,
    allergens: ["dairy", "nuts"],
    prepTargetMin: 12,
  },
  // Masakan Thai / Thai
  {
    id: "item-nasi-pad-kra-pao",
    categoryId: "cat-thai",
    nameEn: "Nasi Pad Kra Pao",
    nameBm: "Nasi Pad Kra Pao",
    descEn: "Minced chicken stir-fried with holy basil and chilli, over rice with a crispy fried egg.",
    descBm: "Ayam cincang goreng bersama daun selasih dan cili, atas nasi dengan telur mata rangup.",
    priceSen: 1350,
    spiceLevel: 2,
    allergens: ["egg", "soy", "fish"],
    prepTargetMin: 10,
  },
  {
    id: "item-beef-tom-yum",
    categoryId: "cat-thai",
    nameEn: "Beef Tom Yum",
    nameBm: "Tom Yum Daging",
    descEn: "Hot and sour lemongrass soup with tender beef slices, mushrooms and kaffir lime.",
    descBm: "Sup serai masam pedas dengan hirisan daging lembut, cendawan dan daun limau purut.",
    priceSen: 1490,
    spiceLevel: 3,
    allergens: ["fish"],
    prepTargetMin: 12,
  },
  {
    id: "item-tom-yum-seafood",
    categoryId: "cat-thai",
    nameEn: "Seafood Tom Yum",
    nameBm: "Tom Yum Campur Laut",
    descEn: "Creamy tom yum with prawns, squid and fish, cooked to order.",
    descBm: "Tom yum pekat dengan udang, sotong dan ikan, dimasak ikut pesanan.",
    priceSen: 1690,
    spiceLevel: 3,
    allergens: ["shellfish", "fish", "dairy"],
    prepTargetMin: 13,
  },
  {
    id: "item-pad-thai-udang",
    categoryId: "cat-thai",
    nameEn: "Prawn Pad Thai",
    nameBm: "Pad Thai Udang",
    descEn: "Rice noodles wok-tossed with prawns, egg, bean sprouts and crushed peanuts.",
    descBm: "Kuey teow beras digoreng bersama udang, telur, taugeh dan kacang tumbuk.",
    priceSen: 1450,
    spiceLevel: 1,
    allergens: ["shellfish", "egg", "peanuts", "soy"],
    prepTargetMin: 11,
  },
  {
    id: "item-kari-hijau-ayam",
    categoryId: "cat-thai",
    nameEn: "Chicken Green Curry",
    nameBm: "Kari Hijau Ayam",
    descEn: "Thai green curry with chicken, Thai aubergine and basil in coconut milk, with rice.",
    descBm: "Kari hijau Thai dengan ayam, terung pipit dan selasih dalam santan, bersama nasi.",
    priceSen: 1490,
    spiceLevel: 2,
    allergens: ["fish"],
    prepTargetMin: 12,
  },
  {
    id: "item-som-tam",
    categoryId: "cat-thai",
    nameEn: "Green Papaya Salad",
    nameBm: "Som Tam (Kerabu Betik)",
    descEn: "Pounded green papaya with lime, chilli, long beans, tomato, dried shrimp and peanuts.",
    descBm: "Betik muda tumbuk dengan limau nipis, cili, kacang panjang, tomato, udang kering dan kacang.",
    priceSen: 890,
    spiceLevel: 3,
    allergens: ["shellfish", "peanuts", "fish"],
    prepTargetMin: 6,
  },
  {
    id: "item-siakap-tiga-rasa",
    categoryId: "cat-thai",
    nameEn: "Three-Flavour Sea Bass",
    nameBm: "Ikan Siakap Tiga Rasa",
    descEn: "Whole deep-fried sea bass in a sweet, sour and spicy Thai sauce. Good for sharing.",
    descBm: "Ikan siakap goreng seekor dengan sos Thai manis, masam dan pedas. Sesuai untuk berkongsi.",
    priceSen: 2890,
    spiceLevel: 2,
    allergens: ["fish"],
    prepTargetMin: 18,
  },
  // Lauk / Sides
  {
    id: "item-telur-mata",
    categoryId: "cat-lauk",
    nameEn: "Fried Egg",
    nameBm: "Telur Mata",
    descEn: "Sunny-side-up egg with crispy edges.",
    descBm: "Telur goreng separuh masak dengan tepi yang rangup.",
    priceSen: 200,
    spiceLevel: 0,
    allergens: ["egg"],
    prepTargetMin: 3,
  },
  {
    id: "item-ayam-goreng-berempah",
    categoryId: "cat-lauk",
    nameEn: "Spiced Fried Chicken",
    nameBm: "Ayam Goreng Berempah",
    descEn: "Chicken marinated in turmeric, lemongrass and spices, fried with crispy rempah bits.",
    descBm: "Ayam diperap kunyit, serai dan rempah, digoreng bersama serbuk rempah rangup.",
    priceSen: 690,
    spiceLevel: 1,
    allergens: ["gluten"],
    prepTargetMin: 8,
  },
  {
    id: "item-sambal-sotong",
    categoryId: "cat-lauk",
    nameEn: "Sambal Squid",
    nameBm: "Sambal Sotong",
    descEn: "Tender squid cooked in a sweet and spicy red chilli sambal.",
    descBm: "Sotong lembut dimasak dalam sambal cili merah yang manis pedas.",
    priceSen: 990,
    spiceLevel: 3,
    allergens: ["shellfish"],
    prepTargetMin: 9,
  },
  {
    id: "item-kangkung-belacan",
    categoryId: "cat-lauk",
    nameEn: "Water Spinach with Shrimp Paste",
    nameBm: "Kangkung Goreng Belacan",
    descEn: "Water spinach wok-fried with belacan, garlic and chilli.",
    descBm: "Kangkung digoreng bersama belacan, bawang putih dan cili.",
    priceSen: 790,
    spiceLevel: 2,
    allergens: ["shellfish"],
    prepTargetMin: 6,
  },
  {
    id: "item-keropok-lekor",
    categoryId: "cat-lauk",
    nameEn: "Terengganu Fish Crackers",
    nameBm: "Keropok Lekor",
    descEn: "Chewy fish sausages from Terengganu, fried and served with chilli dip.",
    descBm: "Keropok lekor Terengganu digoreng, dihidang bersama sos cili.",
    priceSen: 590,
    spiceLevel: 1,
    allergens: ["fish", "gluten"],
    prepTargetMin: 5,
  },
  // Minuman / Drinks
  {
    id: "item-teh-tarik",
    categoryId: "cat-minuman",
    nameEn: "Teh Tarik",
    nameBm: "Teh Tarik",
    descEn: "Strong black tea pulled with condensed milk until frothy.",
    descBm: "Teh pekat ditarik bersama susu pekat manis sehingga berbuih.",
    priceSen: 350,
    spiceLevel: 0,
    allergens: ["dairy"],
    prepTargetMin: 3,
  },
  {
    id: "item-kopi-o-ais",
    categoryId: "cat-minuman",
    nameEn: "Iced Black Coffee",
    nameBm: "Kopi O Ais",
    descEn: "Local roast black coffee, lightly sweetened, over ice.",
    descBm: "Kopi hitam bancuhan tempatan, manis sedikit, dengan ais.",
    priceSen: 300,
    spiceLevel: 0,
    allergens: [],
    prepTargetMin: 2,
  },
  {
    id: "item-sirap-bandung",
    categoryId: "cat-minuman",
    nameEn: "Rose Syrup Milk",
    nameBm: "Air Sirap Bandung",
    descEn: "Rose syrup with evaporated milk, served icy cold.",
    descBm: "Sirap ros bersama susu cair, dihidang sejuk.",
    priceSen: 400,
    spiceLevel: 0,
    allergens: ["dairy"],
    prepTargetMin: 2,
  },
  {
    id: "item-cha-yen",
    categoryId: "cat-minuman",
    nameEn: "Thai Iced Tea",
    nameBm: "Teh Thai Ais (Cha Yen)",
    descEn: "Orange Thai tea with condensed milk over crushed ice.",
    descBm: "Teh Thai oren bersama susu pekat manis dan ais hancur.",
    priceSen: 650,
    spiceLevel: 0,
    allergens: ["dairy"],
    prepTargetMin: 3,
  },
  {
    id: "item-limau-ais",
    categoryId: "cat-minuman",
    nameEn: "Iced Lime Juice",
    nameBm: "Air Limau Ais",
    descEn: "Freshly squeezed calamansi lime with a touch of sugar.",
    descBm: "Limau kasturi perah segar dengan sedikit gula.",
    priceSen: 350,
    spiceLevel: 0,
    allergens: [],
    prepTargetMin: 2,
  },
  {
    id: "item-milo-dinosaur",
    categoryId: "cat-minuman",
    nameEn: "Milo Dinosaur",
    nameBm: "Milo Dinosaur",
    descEn: "Iced Milo topped with a heap of extra Milo powder.",
    descBm: "Milo ais ditabur serbuk Milo yang banyak di atasnya.",
    priceSen: 650,
    spiceLevel: 0,
    allergens: ["dairy", "gluten"],
    prepTargetMin: 3,
  },
];

// How often each dish is ordered, and which run slower than their prep target.
const MAIN_WEIGHTS: [string, number][] = [
  ["item-nasi-lemak-ayam", 10],
  ["item-nasi-pad-kra-pao", 8],
  ["item-nasi-goreng-kampung", 6],
  ["item-nasi-ayam-penyet", 6],
  ["item-beef-tom-yum", 5],
  ["item-nasi-goreng-pattaya", 4],
  ["item-asam-pedas-ikan", 4],
  ["item-pad-thai-udang", 4],
  ["item-kari-hijau-ayam", 4],
  ["item-nasi-kerabu", 3],
  ["item-nasi-briyani-kambing", 3],
  ["item-tom-yum-seafood", 3],
];
const DRINK_WEIGHTS: [string, number][] = [
  ["item-teh-tarik", 10],
  ["item-cha-yen", 5],
  ["item-kopi-o-ais", 5],
  ["item-limau-ais", 5],
  ["item-sirap-bandung", 4],
  ["item-milo-dinosaur", 3],
];
const SIDE_WEIGHTS: [string, number][] = [
  ["item-telur-mata", 5],
  ["item-ayam-goreng-berempah", 4],
  ["item-keropok-lekor", 3],
  ["item-som-tam", 3],
  ["item-kangkung-belacan", 3],
  ["item-sambal-sotong", 2],
];
const SHARED_DISH = "item-siakap-tiga-rasa";
const NASI_LEMAK = "item-nasi-lemak-ayam";
const TEH_TARIK = "item-teh-tarik";
/** Kitchen pace per dish relative to its target; missing means on target. */
const SLOWNESS: Record<string, number> = {
  "item-asam-pedas-ikan": 1.25,
  "item-siakap-tiga-rasa": 1.2,
  "item-tom-yum-seafood": 1.1,
};
const PARTY_SIZES: [number, number][] = [
  [1, 3],
  [2, 4],
  [3, 2],
  [4, 1.5],
  [5, 0.5],
];
/** Relative order volume per opening hour (10am to 10pm, Malaysia time). */
const HOUR_WEIGHTS: [number, number][] = [
  [10, 0.5],
  [11, 1],
  [12, 3],
  [13, 3],
  [14, 1.2],
  [15, 0.6],
  [16, 0.6],
  [17, 1],
  [18, 1.8],
  [19, 3],
  [20, 3],
  [21, 1.2],
];
const WEEKDAY_ORDERS_PER_DAY = 33;
const WEEKEND_FACTOR = 1.4;
const PROMO_UPTAKE = 0.18;

const REMARKS_SPICY = ["Kurang pedas", "Less spicy please", "Extra pedas", "Sambal asing"];
const REMARKS_DRINK = ["Kurang manis", "Less ice", "Tak nak ais"];

// ---------------------------------------------------------------------------

function qrToken(rng: Rng): string {
  let s = "";
  for (let i = 0; i < 10; i++) s += QR_ALPHABET[Math.floor(rng() * QR_ALPHABET.length)];
  return s;
}

function iso(t: number): string {
  return new Date(t).toISOString();
}

interface Draft {
  tableId: string;
  promo: Promotion | null;
  items: OrderItem[];
  status: OrderStatus;
  createdAt: number;
  paidAt: number | null;
  cookingAt: number | null;
  readyAt: number | null;
  servedAt: number | null;
}

/** Builds a plausible order: one main per person, usually a drink, sometimes sides. */
function composeItems(rng: Rng, itemsById: Map<string, Item>): OrderItem[] {
  const lines = new Map<string, OrderItem>();
  const add = (itemId: string) => {
    const existing = lines.get(itemId);
    if (existing) {
      existing.qty++;
      return;
    }
    const item = itemsById.get(itemId);
    if (!item) throw new Error(`unknown item ${itemId}`);
    let remarks = "";
    if (item.spiceLevel >= 2 && rng() < 0.08) remarks = REMARKS_SPICY[randInt(rng, 0, REMARKS_SPICY.length - 1)];
    else if (item.categoryId === "cat-minuman" && rng() < 0.06)
      remarks = REMARKS_DRINK[randInt(rng, 0, REMARKS_DRINK.length - 1)];
    lines.set(itemId, { itemId, participantId: null, qty: 1, unitPriceSen: item.priceSen, remarks });
  };

  const party = pickWeighted(rng, PARTY_SIZES);
  for (let p = 0; p < party; p++) {
    const main = pickWeighted(rng, MAIN_WEIGHTS);
    add(main);
    if (main === NASI_LEMAK && rng() < 0.8) add(TEH_TARIK);
    else if (rng() < 0.8) add(pickWeighted(rng, DRINK_WEIGHTS));
  }
  if (rng() < 0.35) add(pickWeighted(rng, SIDE_WEIGHTS));
  if (party >= 3 && rng() < 0.4) add(pickWeighted(rng, SIDE_WEIGHTS));
  if (party >= 3 && rng() < 0.25) add(SHARED_DISH);
  return [...lines.values()];
}

/** Minutes the kitchen takes: the slowest dish's target, scaled by its pace and some noise. */
function cookMinutes(rng: Rng, items: OrderItem[], itemsById: Map<string, Item>): number {
  let slowest = 0;
  let pace = 1;
  for (const line of items) {
    const item = itemsById.get(line.itemId);
    if (item && item.prepTargetMin > slowest) {
      slowest = item.prepTargetMin;
      pace = SLOWNESS[item.id] ?? 1;
    }
  }
  const extraLines = Math.max(0, items.length - 2) * 0.5;
  return (slowest + extraLines) * pace * (0.75 + rng() * 0.55);
}

/**
 * Builds the demo data set. Deterministic: the same `now` and `rngSeed`
 * always give deep-equal results. Uses only `now` for time, never the clock.
 */
export function buildSeed(now: Date, rngSeed = 42): SeedData {
  const rng = mulberry32(rngSeed);
  const nowMs = now.getTime();
  const today = mytDayStart(nowMs);

  const items: Item[] = menu.map((m) => ({
    ...m,
    allergens: [...m.allergens],
    imageUrl: null,
    halal: true,
    available: true,
    archived: false,
  }));
  const itemsById = new Map(items.map((i) => [i.id, i]));

  const tables: DiningTable[] = Array.from({ length: 12 }, (_, i) => ({
    id: `table-${i + 1}`,
    name: `Table ${i + 1}`,
    qrToken: qrToken(rng),
    status: "Available",
    archived: false,
  }));

  const promotions: Promotion[] = [
    {
      id: "promo-raya10",
      code: "RAYA10",
      percent: 10,
      validFrom: iso(today - 14 * DAY),
      validTo: iso(today + 31 * DAY - 1000),
      active: true,
    },
    {
      id: "promo-merdeka20",
      code: "MERDEKA20",
      percent: 20,
      validFrom: iso(today - 120 * DAY),
      validTo: iso(today - 60 * DAY - 1000),
      active: true,
    },
  ];
  const raya = promotions[0];
  const rayaFrom = Date.parse(raya.validFrom);

  const employees: Employee[] = [
    { id: "emp-asyraf", name: "Asyraf", role: "Owner", type: "FullTime", hourlyRateSen: null },
    { id: "emp-zahid", name: "Zahid", role: "FullTime", type: "FullTime", hourlyRateSen: null },
    { id: "emp-nabil", name: "Nabil", role: "FullTime", type: "FullTime", hourlyRateSen: null },
    { id: "emp-aina", name: "Aina", role: "PartTime", type: "PartTime", hourlyRateSen: 1100 },
  ];

  // Live orders on the kitchen board right now (minutes before now), with fixed contents so the
  // board shows each timer tone and a merged dish with remarks. Ready: cooked in 11 of 18 min.
  // Cooking: 10 of 12 min (warn). New: 2 min, with two Nasi Lemak lines that merge.
  const live: {
    table: number;
    status: "New" | "Cooking" | "Ready";
    created: number;
    paid: number;
    cooking?: number;
    ready?: number;
    lines: [itemId: string, qty: number, remarks: string][];
  }[] = [
    {
      table: 10,
      status: "Ready",
      created: 16,
      paid: 15,
      cooking: 13,
      ready: 4,
      lines: [
        ["item-siakap-tiga-rasa", 1, ""],
        ["item-kangkung-belacan", 1, ""],
        ["item-sirap-bandung", 3, ""],
      ],
    },
    {
      table: 7,
      status: "Cooking",
      created: 11,
      paid: 10,
      cooking: 8,
      lines: [
        ["item-beef-tom-yum", 1, ""],
        ["item-nasi-pad-kra-pao", 1, "Extra pedas"],
        ["item-cha-yen", 2, ""],
      ],
    },
    {
      table: 3,
      status: "New",
      created: 3,
      paid: 2,
      lines: [
        ["item-nasi-lemak-ayam", 1, ""],
        ["item-nasi-lemak-ayam", 1, "Kurang pedas"],
        ["item-teh-tarik", 2, "Kurang manis"],
      ],
    },
  ];
  const liveTableIds = new Set(live.map((l) => `table-${l.table}`));
  const freeTables = tables.filter((t) => !liveTableIds.has(t.id));

  const drafts: Draft[] = [];
  const hourWeightSum = HOUR_WEIGHTS.reduce((s, [, w]) => s + w, 0);

  // History: served orders over the last 30 days, up to now.
  for (let d = HISTORY_DAYS; d >= 0; d--) {
    const dayStart = today - d * DAY;
    const weekday = new Date(dayStart + MYT_OFFSET_MS).getUTCDay();
    const weekend = weekday === 0 || weekday === 6;
    const dayVolume = WEEKDAY_ORDERS_PER_DAY * (weekend ? WEEKEND_FACTOR : 1) * (0.85 + rng() * 0.3);

    for (const [hour, weight] of HOUR_WEIGHTS) {
      const count = poisson(rng, (dayVolume * weight) / hourWeightSum);
      for (let n = 0; n < count; n++) {
        const createdAt = dayStart + hour * HOUR + Math.floor(rng() * HOUR);
        if (nowMs - createdAt > HISTORY_DAYS * DAY) continue;
        const orderItems = composeItems(rng, itemsById);
        const paidAt = createdAt + randInt(rng, 30, 180) * 1000;
        const cookingAt = paidAt + randInt(rng, 30, 300) * 1000;
        const readyAt = cookingAt + Math.round(cookMinutes(rng, orderItems, itemsById) * MIN);
        const servedAt = readyAt + randInt(rng, 30, 240) * 1000;
        const promo = createdAt >= rayaFrom && rng() < PROMO_UPTAKE ? raya : null;
        // Keep the live tables clear of other recent orders.
        const pool = nowMs - createdAt < 2 * HOUR ? freeTables : tables;
        const tableId = pool[randInt(rng, 0, pool.length - 1)].id;
        if (servedAt > nowMs) continue;
        drafts.push({
          tableId,
          promo,
          items: orderItems,
          status: "Served",
          createdAt,
          paidAt,
          cookingAt,
          readyAt,
          servedAt,
        });
      }
    }
  }

  // Live orders. Fixed contents, no RNG: the history above stays byte-for-byte the same.
  for (const l of live) {
    const tableId = `table-${l.table}`;
    const liveItems: OrderItem[] = l.lines.map(([itemId, qty, remarks]) => {
      const item = itemsById.get(itemId);
      if (!item) throw new Error(`unknown item ${itemId}`);
      return { itemId, participantId: null, qty, unitPriceSen: item.priceSen, remarks };
    });
    drafts.push({
      tableId,
      promo: null,
      items: liveItems,
      status: l.status,
      createdAt: nowMs - l.created * MIN,
      paidAt: nowMs - l.paid * MIN,
      cookingAt: l.cooking === undefined ? null : nowMs - l.cooking * MIN,
      readyAt: l.ready === undefined ? null : nowMs - l.ready * MIN,
      servedAt: null,
    });
    const table = tables.find((t) => t.id === tableId);
    if (table) table.status = "Occupied";
  }

  drafts.sort((a, b) => a.createdAt - b.createdAt);
  const orders: Order[] = drafts.map((d, i) => ({
    id: formatOrderId(i + 1),
    tableId: d.tableId,
    sessionId: null,
    status: d.status,
    promoId: d.promo?.id ?? null,
    items: d.items,
    ...calcTotals(d.items, d.promo?.percent ?? null),
    createdAt: iso(d.createdAt),
    paidAt: d.paidAt === null ? null : iso(d.paidAt),
    cookingAt: d.cookingAt === null ? null : iso(d.cookingAt),
    readyAt: d.readyAt === null ? null : iso(d.readyAt),
    servedAt: d.servedAt === null ? null : iso(d.servedAt),
    cancelledAt: null,
  }));

  return {
    categories: categories.map((c) => ({ ...c })),
    items,
    tables,
    promotions,
    employees,
    orders,
    nextOrderSeq: orders.length + 1,
  };
}
