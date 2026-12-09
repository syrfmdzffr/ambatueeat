import type { DiningTable, Lang, Role } from "@/domain/types";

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

  // ---- Diner app (plan 2) ----

  // Menu
  menuTitle: "What are you craving?",
  tableLabel: "Table {name}",
  sharedCart: "{n} people sharing this table's cart: {names}",
  you: "You",
  soldOut: "Sold out",
  noResults: "No dishes match \"{q}\"",
  cartSummary: "View cart · {n} items",
  cartSummaryOne: "View cart · 1 item",
  cartEmpty: "The cart is empty. Add dishes from the menu.",
  categories: "Categories",
  addItem: "Add {item}",
  quantityOf: "Quantity of {item}",

  // Cart and checkout
  remarksPlaceholder: "Remarks, e.g. less spicy",
  increase: "Add one {item}",
  decrease: "Remove one {item}",
  voucher: "Voucher code",
  applyVoucher: "Apply",
  promoInvalid: "This voucher is not valid or has expired.",
  promoApplied: "{code} applied: {percent}% off",
  subtotal: "Subtotal",
  serviceCharge: "Service charge (5%)",
  discount: "Discount",
  total: "Total",
  placeOrder: "Place order · {total}",
  orderTakenByOther: "Someone at your table already placed this order.",
  itemSoldOutNamed: "{item} just sold out. Remove it to continue.",
  oftenOrderedWith: "Often ordered with",
  cartTitle: "Table cart",
  remarksFor: "Remarks for {item}",
  orderTotals: "Order totals",
  discountCode: "Discount ({code})",

  // Join and session
  joinTitle: "Who's eating?",
  joinName: "Your name",
  joinButton: "Join table",
  joinNameInvalid: "Enter a name of 1 to 40 characters.",
  tableNotFoundTitle: "Table not found",
  tableNotFoundBody: "This QR code is not one of ours. Ask the staff for help.",
  sessionEndedTitle: "This table's order is complete",
  sessionEndedBody: "Thanks for dining with us.",
  startNewOrder: "Start a new order",

  // Bill and payment
  splitTitle: "Split the bill",
  splitByItem: "By item",
  splitEqual: "Equally",
  splitOnePays: "One pays",
  totalInclService: "Total {total} incl. 5% service",
  paid: "Paid",
  notPaid: "Not paid",
  payFor: "Pay for {name}",
  payMyShareAmount: "Pay my share · {amount}",
  waitingForOthers: "Waiting for {n} more to pay",
  sentToKitchen: "Paid. Your order is with the kitchen.",
  noBill: "No bill yet. Place an order from the cart.",
  mockPayTitle: "Simulated payment",
  mockPayNote: "Demo only: no real money moves.",
  payNow: "Pay now",
  cancel: "Cancel",
  paymentProcessing: "Confirming your payment…",
  paymentFailed: "Payment was not completed. You can try again.",
  whoPays: "Who pays?",
  chooseSplit: "Choose how to split the bill.",
  splitLocked: "The split can't change once someone has started paying.",

  // Order tracker
  statusPaid: "Paid",
  statusReceived: "Received by kitchen",
  orderHeading: "Order #{id} · {table}",
  readyAround: "Ready around {time}",
  readySoon: "Soon",
  noOrdersYet: "No orders yet.",
  orderCancelled: "This order was cancelled.",
  awaitingPayment: "Waiting for payment",
  goToBill: "Go to the bill",
  orderSteps: "Order steps",

  // Errors
  genericError: "Something went wrong. Please try again.",
  retry: "Try again",

  // ---- Kitchen (plan 3) ----
  kitchenTitle: "Kitchen",
  kitchenActive: "{n} active",
  kitchenFilter: "Show orders",
  filterToday: "Today",
  filterAll: "All",
  soundOn: "Sound on",
  soundOff: "Sound off",
  soundBlocked: "Tap to turn on sound",
  colReady: "Ready to serve",
  columnCountOne: "1 order",
  columnCountMany: "{n} orders",
  kitchenEmpty: "No orders here.",
  paidAtTime: "Paid {time}",
  cookedIn: "Cooked in {time}",
  timerSincePaid: "{time} since paid",
  timerWaiting: "Waiting {time}",
  nearTarget: "Near the {min} min target",
  overTarget: "Over the {min} min target",
  cancelOrder: "Cancel order",
  cancelTitle: "Cancel order {id} for {table}?",
  cancelBody: "The diner has already paid. Settle the refund at the counter.",
  cancelConfirm: "Yes, cancel order",
  keepOrder: "Keep order",
  newOrderAnnounce: "New order {id} for {table}",
  dismiss: "Dismiss",

  // ---- Staff sign-in (plan 4) ----
  signInTitle: "Staff sign in",
  staffId: "Staff ID",
  password: "Password",
  signIn: "Sign in",
  signOut: "Sign out",
  signInInvalid: "Staff ID or password is wrong.",
  signInLimited: "Too many tries. Wait a few minutes and try again.",
  authNotConfigured: "Staff sign-in is off: set SESSION_SECRET (32+ characters) and restart.",
  notAllowed: "Your role ({role}) can't open this page.",
  notAllowedDemo: "Switch role in the top bar to see it.",
  viewAs: "View as",
  roleOwner: "Owner",
  roleFullTime: "Full-time",
  rolePartTime: "Part-time",
  staffLoading: "Checking who is signed in",

  // ---- Admin shell (plan 4) ----
  adminTitle: "Admin",
  navOverview: "Overview",
  navService: "Service",
  navManage: "Manage",
  navDashboard: "Dashboard",
  navLiveOrders: "Live orders",
  navHistory: "Order history",
  navKitchen: "Kitchen",
  navTables: "Tables & QR",
  navMenuItems: "Menu items",
  navCategories: "Categories",
  navPromotions: "Promotions",
  navStaff: "Staff",
  descLiveOrders: "Every active order, with actions.",
  descHistory: "Past orders by date, invoices and refunds.",
  descKitchen: "The kitchen board: New, Cooking, Ready.",
  descTables: "Tables, their QR codes and the print sheet.",
  descMenuItems: "Dishes, prices, tags and what is sold out.",
  descCategories: "The menu's sections and their order.",
  descPromotions: "Voucher codes and their dates.",
  descStaff: "Staff, roles and passwords.",
  openKitchen: "Open kitchen",
  addMenuItem: "+ Add menu item",
  adminSearch: "Search orders or dishes",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  breadcrumb: "Breadcrumb",
  skipToContent: "Skip to content",
  dashboardSoon: "Sales insights arrive with the dashboard (plan 5).",
  save: "Save",
  delete: "Delete",
  edit: "Edit",
  confirmDelete: "Delete {name}?",
  loadFailed: "Couldn't load this page.",
  errInUse: "Something still uses this.",
  errInUseCategory: "Move or delete this category's dishes first.",
  errInUsePromo: "Orders used this code. Switch it off instead.",
  errDuplicate: "That name or code is already taken.",
  errTableOccupied: "Wait until the table is free.",
  errLastOwner: "Keep at least one Owner.",
  errForbidden: "Your role can't do that.",
  errSignedOut: "You were signed out. Sign in again.",
  errNotFound: "It no longer exists. The list has been refreshed.",
  errRequired: "Required.",
  errTooLong: "Too long.",
  errOutOfRange: "Out of range.",
  errFormat: "Not valid.",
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

  // Diner app (plan 2)
  menuTitle: "Nak makan apa hari ini?",
  tableLabel: "Meja {name}",
  sharedCart: "{n} orang berkongsi troli meja ini: {names}",
  you: "Anda",
  soldOut: "Habis dijual",
  noResults: "Tiada hidangan sepadan dengan \"{q}\"",
  cartSummary: "Lihat troli · {n} item",
  cartSummaryOne: "Lihat troli · 1 item",
  cartEmpty: "Troli kosong. Tambah hidangan dari menu.",
  categories: "Kategori",
  addItem: "Tambah {item}",
  quantityOf: "Kuantiti {item}",

  remarksPlaceholder: "Catatan, cth. kurang pedas",
  increase: "Tambah satu {item}",
  decrease: "Kurangkan satu {item}",
  voucher: "Kod baucar",
  applyVoucher: "Guna",
  promoInvalid: "Baucar ini tidak sah atau telah tamat tempoh.",
  promoApplied: "{code} digunakan: diskaun {percent}%",
  subtotal: "Subjumlah",
  serviceCharge: "Caj perkhidmatan (5%)",
  discount: "Diskaun",
  total: "Jumlah",
  placeOrder: "Buat pesanan · {total}",
  orderTakenByOther: "Seseorang di meja anda sudah membuat pesanan ini.",
  itemSoldOutNamed: "{item} baru sahaja habis. Buang untuk teruskan.",
  oftenOrderedWith: "Selalu dipesan bersama",
  cartTitle: "Troli meja",
  remarksFor: "Catatan untuk {item}",
  orderTotals: "Jumlah pesanan",
  discountCode: "Diskaun ({code})",

  joinTitle: "Siapa yang makan?",
  joinName: "Nama anda",
  joinButton: "Sertai meja",
  joinNameInvalid: "Masukkan nama antara 1 hingga 40 aksara.",
  tableNotFoundTitle: "Meja tidak dijumpai",
  tableNotFoundBody: "Kod QR ini bukan milik kami. Minta bantuan kakitangan.",
  sessionEndedTitle: "Pesanan meja ini telah selesai",
  sessionEndedBody: "Terima kasih kerana menjamu selera.",
  startNewOrder: "Mula pesanan baharu",

  splitTitle: "Bahagi bil",
  splitByItem: "Ikut item",
  splitEqual: "Sama rata",
  splitOnePays: "Seorang bayar",
  totalInclService: "Jumlah {total} termasuk 5% perkhidmatan",
  paid: "Sudah bayar",
  notPaid: "Belum bayar",
  payFor: "Bayar untuk {name}",
  payMyShareAmount: "Bayar bahagian saya · {amount}",
  waitingForOthers: "Menunggu {n} orang lagi membayar",
  sentToKitchen: "Sudah dibayar. Pesanan anda di dapur.",
  noBill: "Belum ada bil. Buat pesanan dari troli.",
  mockPayTitle: "Pembayaran simulasi",
  mockPayNote: "Demo sahaja: tiada wang sebenar.",
  payNow: "Bayar sekarang",
  cancel: "Batal",
  paymentProcessing: "Mengesahkan pembayaran anda…",
  paymentFailed: "Pembayaran tidak berjaya. Anda boleh cuba lagi.",
  whoPays: "Siapa bayar?",
  chooseSplit: "Pilih cara membahagi bil.",
  splitLocked: "Pembahagian bil tidak boleh diubah selepas seseorang mula membayar.",

  statusPaid: "Sudah dibayar",
  statusReceived: "Diterima dapur",
  orderHeading: "Pesanan #{id} · {table}",
  readyAround: "Siap sekitar {time}",
  readySoon: "Sebentar lagi",
  noOrdersYet: "Belum ada pesanan.",
  orderCancelled: "Pesanan ini telah dibatalkan.",
  awaitingPayment: "Menunggu bayaran",
  goToBill: "Pergi ke bil",
  orderSteps: "Langkah pesanan",

  genericError: "Ada masalah. Sila cuba lagi.",
  retry: "Cuba lagi",

  kitchenTitle: "Dapur",
  kitchenActive: "{n} aktif",
  kitchenFilter: "Tunjuk pesanan",
  filterToday: "Hari ini",
  filterAll: "Semua",
  soundOn: "Bunyi hidup",
  soundOff: "Bunyi mati",
  soundBlocked: "Ketik untuk hidupkan bunyi",
  colReady: "Sedia dihidang",
  columnCountOne: "1 pesanan",
  columnCountMany: "{n} pesanan",
  kitchenEmpty: "Tiada pesanan di sini.",
  paidAtTime: "Dibayar {time}",
  cookedIn: "Dimasak dalam {time}",
  timerSincePaid: "{time} sejak dibayar",
  timerWaiting: "Menunggu {time}",
  nearTarget: "Hampir sasaran {min} min",
  overTarget: "Melebihi sasaran {min} min",
  cancelOrder: "Batalkan pesanan",
  cancelTitle: "Batalkan pesanan {id} untuk {table}?",
  cancelBody: "Pelanggan sudah membayar. Selesaikan bayaran balik di kaunter.",
  cancelConfirm: "Ya, batalkan pesanan",
  keepOrder: "Kekalkan pesanan",
  newOrderAnnounce: "Pesanan baharu {id} untuk {table}",
  dismiss: "Tutup",

  signInTitle: "Log masuk staf",
  staffId: "ID staf",
  password: "Kata laluan",
  signIn: "Log masuk",
  signOut: "Log keluar",
  signInInvalid: "ID staf atau kata laluan salah.",
  signInLimited: "Terlalu banyak cubaan. Tunggu beberapa minit dan cuba lagi.",
  authNotConfigured: "Log masuk staf dimatikan: tetapkan SESSION_SECRET (32+ aksara) dan mula semula.",
  notAllowed: "Peranan anda ({role}) tidak boleh membuka halaman ini.",
  notAllowedDemo: "Tukar peranan di bar atas untuk melihatnya.",
  viewAs: "Lihat sebagai",
  roleOwner: "Pemilik",
  roleFullTime: "Sepenuh masa",
  rolePartTime: "Separuh masa",
  staffLoading: "Menyemak siapa yang log masuk",

  adminTitle: "Pentadbir",
  navOverview: "Gambaran",
  navService: "Perkhidmatan",
  navManage: "Urus",
  navDashboard: "Papan pemuka",
  navLiveOrders: "Pesanan semasa",
  navHistory: "Sejarah pesanan",
  navKitchen: "Dapur",
  navTables: "Meja & QR",
  navMenuItems: "Item menu",
  navCategories: "Kategori",
  navPromotions: "Promosi",
  navStaff: "Staf",
  descLiveOrders: "Semua pesanan aktif, dengan tindakan.",
  descHistory: "Pesanan lepas mengikut tarikh, invois dan bayaran balik.",
  descKitchen: "Papan dapur: Baharu, Dimasak, Siap.",
  descTables: "Meja, kod QR dan helaian cetak.",
  descMenuItems: "Hidangan, harga, tag dan yang habis dijual.",
  descCategories: "Bahagian menu dan susunannya.",
  descPromotions: "Kod baucar dan tarikhnya.",
  descStaff: "Staf, peranan dan kata laluan.",
  openKitchen: "Buka dapur",
  addMenuItem: "+ Tambah item menu",
  adminSearch: "Cari pesanan atau hidangan",
  openMenu: "Buka menu",
  closeMenu: "Tutup menu",
  breadcrumb: "Jejak navigasi",
  skipToContent: "Langkau ke kandungan",
  dashboardSoon: "Analisis jualan akan tiba bersama papan pemuka (pelan 5).",
  save: "Simpan",
  delete: "Padam",
  edit: "Sunting",
  confirmDelete: "Padam {name}?",
  loadFailed: "Halaman ini gagal dimuatkan.",
  errInUse: "Masih ada yang menggunakan ini.",
  errInUseCategory: "Pindahkan atau padam hidangan kategori ini dahulu.",
  errInUsePromo: "Pesanan telah menggunakan kod ini. Matikan sahaja.",
  errDuplicate: "Nama atau kod itu sudah digunakan.",
  errTableOccupied: "Tunggu sehingga meja kosong.",
  errLastOwner: "Kekalkan sekurang-kurangnya seorang Pemilik.",
  errForbidden: "Peranan anda tidak boleh berbuat begitu.",
  errSignedOut: "Anda telah dilog keluar. Log masuk semula.",
  errNotFound: "Ia sudah tiada. Senarai telah dimuat semula.",
  errRequired: "Wajib diisi.",
  errTooLong: "Terlalu panjang.",
  errOutOfRange: "Di luar julat.",
  errFormat: "Tidak sah.",
};

const dicts: Record<Lang, Record<DictKey, string>> = { en, bm };

export function t(key: DictKey, lang: Lang): string {
  return dicts[lang][key] ?? en[key];
}

/** t() with `{name}` placeholders filled from vars. Placeholders with no matching var stay as they are. */
export function tf(key: DictKey, lang: Lang, vars: Record<string, string | number>): string {
  return t(key, lang).replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : whole,
  );
}

/** "View cart · 1 item" / "View cart · 3 items" (BM nouns do not change for the plural). */
export function cartSummary(n: number, lang: Lang): string {
  return n === 1 ? t("cartSummaryOne", lang) : tf("cartSummary", lang, { n });
}

/** "1 order" / "3 orders" (BM: "3 pesanan"; the noun does not change for the plural). */
export function columnCount(n: number, lang: Lang): string {
  return n === 1 ? t("columnCountOne", lang) : tf("columnCountMany", lang, { n });
}

/** "Table 4" / "Meja 4". Seed names are "Table N"; the prefix is dropped so BM does not read "Meja Table 4". */
export function tableLabel(table: Pick<DiningTable, "name">, lang: Lang): string {
  return tf("tableLabel", lang, { name: table.name.replace(/^table\s+/i, "") });
}

/** "Spicy 2/3" / "Pedas 2/3". */
export function spiceLabel(level: 1 | 2 | 3, lang: Lang): string {
  return `${t("spicy", lang)} ${level}/3`;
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

const roleKeys: Record<Role, DictKey> = { Owner: "roleOwner", FullTime: "roleFullTime", PartTime: "rolePartTime" };

/** "Owner" / "Full-time" / "Part-time" (BM: "Pemilik" / "Sepenuh masa" / "Separuh masa"). */
export function roleLabel(role: Role, lang: Lang): string {
  return t(roleKeys[role], lang);
}
