import type { Lang } from "@/domain/types";

export type { Lang };

/** English UI copy. The keys of this object are the source of truth for DictKey. */
export const en = {
  // Diner navigation
  navMenu: "Menu",
  navCart: "Cart",
  navMyOrder: "My order",
  navBill: "Bill",

  // Diner actions
  add: "Add",
  viewCart: "View cart",
  pay: "Pay",
  payMyShare: "Pay my share",
  searchPlaceholder: "Search dishes",
  categoryAll: "All",

  // Order statuses
  statusNew: "New",
  statusCooking: "Cooking",
  statusReady: "Ready",
  statusServed: "Served",

  // Kitchen actions
  startCooking: "Start cooking",
  markReady: "Mark ready",
  markServed: "Served",

  // Dietary tags
  halal: "Halal",
  spicy: "Spicy",

  // Allergens (names used in seed data)
  allergenPeanuts: "Peanuts",
  allergenEgg: "Egg",
  allergenFish: "Fish",
  allergenShellfish: "Shellfish",
  allergenSoy: "Soy",
  allergenDairy: "Dairy",
  allergenNuts: "Nuts",
  allergenGluten: "Gluten",

  // Language toggle
  language: "Language",
} as const;

export type DictKey = keyof typeof en;

/** Bahasa Melayu UI copy. Typed so a missing key is a compile error. */
export const bm: Record<DictKey, string> = {
  navMenu: "Menu",
  navCart: "Troli",
  navMyOrder: "Pesanan saya",
  navBill: "Bil",

  add: "Tambah",
  viewCart: "Lihat troli",
  pay: "Bayar",
  payMyShare: "Bayar bahagian saya",
  searchPlaceholder: "Cari hidangan",
  categoryAll: "Semua",

  statusNew: "Baharu",
  statusCooking: "Sedang dimasak",
  statusReady: "Siap",
  statusServed: "Dihidang",

  startCooking: "Mula masak",
  markReady: "Tanda siap",
  markServed: "Sudah dihidang",

  halal: "Halal",
  spicy: "Pedas",

  allergenPeanuts: "Kacang tanah",
  allergenEgg: "Telur",
  allergenFish: "Ikan",
  allergenShellfish: "Kerang-kerangan",
  allergenSoy: "Soya",
  allergenDairy: "Tenusu",
  allergenNuts: "Kacang",
  allergenGluten: "Gluten",

  language: "Bahasa",
};

const dicts: Record<Lang, Record<DictKey, string>> = { en, bm };

export function t(key: DictKey, lang: Lang): string {
  return dicts[lang][key] ?? en[key];
}

const allergenKeys: Record<string, DictKey> = {
  peanuts: "allergenPeanuts",
  egg: "allergenEgg",
  fish: "allergenFish",
  shellfish: "allergenShellfish",
  soy: "allergenSoy",
  dairy: "allergenDairy",
  nuts: "allergenNuts",
  gluten: "allergenGluten",
};

/** Translates an allergen id from the data ("peanuts") for display; unknown ids are returned as-is. */
export function allergenLabel(id: string, lang: Lang): string {
  const key = allergenKeys[id];
  return key ? t(key, lang) : id;
}
