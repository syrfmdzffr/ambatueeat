// Admin form rules, shared by the forms (inline field errors) and the stores (BAD_REQUEST),
// so demo and real mode refuse the same input. Each check returns the normalised value.
import { ROLES } from "./permissions";
import { normalizePromoCode } from "./promo";
import type { Category, Employee, Item, Promotion } from "./types";

export const NAME_MAX = 60;
export const DESC_MAX = 300;
export const PRICE_MAX_SEN = 999_999;
export const PREP_MAX_MIN = 120;
export const SORT_MAX = 999;
export const IMAGE_URL_MAX = 500;
export const HOURLY_MAX_SEN = 10_000;
export const TABLE_NAME_MAX = 30;
export const PASSWORD_MIN_BYTES = 8;
/** bcrypt ignores bytes past 72. */
export const PASSWORD_MAX_BYTES = 72;
export const PROMO_CODE_RE = /^[A-Z0-9]{3,20}$/;
/** The allergen ids the dictionary has labels for, in display order. */
export const ALLERGENS = ["peanuts", "egg", "fish", "shellfish", "soy", "dairy", "nuts", "gluten"] as const;

export type CategoryInput = Omit<Category, "id">;
export type ItemInput = Omit<Item, "id" | "archived">;
export interface TableInput {
  name: string;
}
export type PromotionInput = Omit<Promotion, "id">;
export type EmployeeInput = Omit<Employee, "id">;

export type InputIssue = "required" | "tooLong" | "outOfRange" | "format" | "order" | "mismatch";
export type FieldErrors<T> = Partial<Record<Extract<keyof T, string>, InputIssue>>;
export type Checked<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors<T> };

/** An item's editable fields (no id, no archived flag): prefills the edit form. */
export function itemInputOf(item: Item): ItemInput {
  return {
    categoryId: item.categoryId,
    nameEn: item.nameEn,
    nameBm: item.nameBm,
    descEn: item.descEn,
    descBm: item.descBm,
    priceSen: item.priceSen,
    imageUrl: item.imageUrl,
    halal: item.halal,
    spiceLevel: item.spiceLevel,
    allergens: [...item.allergens],
    prepTargetMin: item.prepTargetMin,
    available: item.available,
  };
}

// ---------------------------------------------------------------------------
// Money

/**
 * Parses a price typed in RM into sen, with integers only (no float drift: "1.15" is 115).
 * Accepts an optional "RM" prefix and at most 2 decimals; 1 sen to PRICE_MAX_SEN, else null.
 */
export function parseRinggit(text: string): number | null {
  const m = /^(?:RM\s*)?(\d+)(?:\.(\d{1,2}))?$/i.exec(text.trim());
  if (!m) return null;
  if (m[1].length > 7) return null;
  const sen = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return sen >= 1 && sen <= PRICE_MAX_SEN ? sen : null;
}

/** 1290 -> "12.90", to prefill a price field. */
export function ringgitInput(sen: number): string {
  const abs = Math.abs(Math.round(sen));
  return `${sen < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Field helpers: each returns the issue, or null when the value is fine.

function textIssue(value: unknown, min: number, max: number): InputIssue | null {
  if (typeof value !== "string") return "required";
  const trimmed = value.trim();
  if (trimmed.length < min) return "required";
  if (trimmed.length > max) return "tooLong";
  return null;
}

function intIssue(value: unknown, min: number, max: number): InputIssue | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) return "outOfRange";
  return null;
}

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function result<T>(value: T, errors: FieldErrors<T>): Checked<T> {
  return Object.keys(errors).length === 0 ? { ok: true, value } : { ok: false, errors };
}

function collect<T>(issues: { [K in Extract<keyof T, string>]?: InputIssue | null }): FieldErrors<T> {
  const errors: FieldErrors<T> = {};
  for (const [k, v] of Object.entries(issues) as [Extract<keyof T, string>, InputIssue | null][]) {
    if (v) errors[k] = v;
  }
  return errors;
}

function normaliseImageUrl(value: unknown): { url: string | null; issue: InputIssue | null } {
  if (value === null || value === undefined || value === "") return { url: null, issue: null };
  if (typeof value !== "string") return { url: null, issue: "format" };
  const text = value.trim();
  if (text === "") return { url: null, issue: null };
  if (text.length > IMAGE_URL_MAX) return { url: null, issue: "tooLong" };
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return { url: null, issue: "format" };
  } catch {
    return { url: null, issue: "format" };
  }
  return { url: text, issue: null };
}

// ---------------------------------------------------------------------------
// Checks

export function checkCategory(input: CategoryInput): Checked<CategoryInput> {
  const value: CategoryInput = {
    nameEn: trimmed(input.nameEn),
    nameBm: trimmed(input.nameBm),
    sortOrder: input.sortOrder,
  };
  return result(
    value,
    collect<CategoryInput>({
      nameEn: textIssue(input.nameEn, 1, NAME_MAX),
      nameBm: textIssue(input.nameBm, 1, NAME_MAX),
      sortOrder: intIssue(input.sortOrder, 0, SORT_MAX),
    }),
  );
}

export function checkItem(input: ItemInput): Checked<ItemInput> {
  const image = normaliseImageUrl(input.imageUrl);
  const allergens = Array.isArray(input.allergens) ? input.allergens : null;
  const known = allergens !== null && allergens.every((a) => (ALLERGENS as readonly unknown[]).includes(a));
  const value: ItemInput = {
    categoryId: trimmed(input.categoryId),
    nameEn: trimmed(input.nameEn),
    nameBm: trimmed(input.nameBm),
    descEn: trimmed(input.descEn),
    descBm: trimmed(input.descBm),
    priceSen: input.priceSen,
    imageUrl: image.url,
    halal: input.halal,
    spiceLevel: input.spiceLevel,
    allergens: known ? ALLERGENS.filter((a) => allergens.includes(a)) : [],
    prepTargetMin: input.prepTargetMin,
    available: input.available,
  };
  return result(
    value,
    collect<ItemInput>({
      categoryId: textIssue(input.categoryId, 1, 100),
      nameEn: textIssue(input.nameEn, 1, NAME_MAX),
      nameBm: textIssue(input.nameBm, 1, NAME_MAX),
      descEn: textIssue(input.descEn ?? "", 0, DESC_MAX),
      descBm: textIssue(input.descBm ?? "", 0, DESC_MAX),
      priceSen: intIssue(input.priceSen, 1, PRICE_MAX_SEN),
      imageUrl: image.issue,
      halal: typeof input.halal === "boolean" ? null : "format",
      spiceLevel: intIssue(input.spiceLevel, 0, 3),
      allergens: known ? null : "format",
      prepTargetMin: intIssue(input.prepTargetMin, 1, PREP_MAX_MIN),
      available: typeof input.available === "boolean" ? null : "format",
    }),
  );
}

export function checkTable(input: TableInput): Checked<TableInput> {
  return result(
    { name: trimmed(input.name) },
    collect<TableInput>({ name: textIssue(input.name, 1, TABLE_NAME_MAX) }),
  );
}

function dateIssue(value: unknown): InputIssue | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? null : "format";
}

export function checkPromotion(input: PromotionInput): Checked<PromotionInput> {
  const code = typeof input.code === "string" ? normalizePromoCode(input.code) : "";
  const fromIssue = dateIssue(input.validFrom);
  const toIssue = dateIssue(input.validTo);
  const from = fromIssue ? NaN : Date.parse(input.validFrom);
  const to = toIssue ? NaN : Date.parse(input.validTo);
  const value: PromotionInput = {
    code,
    percent: input.percent,
    // Stored as ISO so both stores return the same text.
    validFrom: fromIssue ? input.validFrom : new Date(from).toISOString(),
    validTo: toIssue ? input.validTo : new Date(to).toISOString(),
    active: input.active,
  };
  return result(
    value,
    collect<PromotionInput>({
      code: code === "" ? "required" : PROMO_CODE_RE.test(code) ? null : "format",
      percent: intIssue(input.percent, 1, 100),
      validFrom: fromIssue,
      validTo: toIssue ?? (fromIssue === null && to <= from ? "order" : null),
      active: typeof input.active === "boolean" ? null : "format",
    }),
  );
}

export function checkEmployee(input: EmployeeInput): Checked<EmployeeInput> {
  const roleIssue = ROLES.includes(input.role) ? null : "format";
  const typeKnown = input.type === "FullTime" || input.type === "PartTime";
  let typeIssue: InputIssue | null = typeKnown ? null : "format";
  if (typeKnown && input.role === "PartTime" && input.type !== "PartTime") typeIssue = "mismatch";
  let rateIssue: InputIssue | null = null;
  if (input.type === "PartTime") rateIssue = intIssue(input.hourlyRateSen, 1, HOURLY_MAX_SEN);
  else if (input.type === "FullTime" && input.hourlyRateSen !== null) rateIssue = "mismatch";
  const value: EmployeeInput = {
    name: trimmed(input.name),
    role: input.role,
    type: input.type,
    hourlyRateSen: input.hourlyRateSen,
  };
  return result(
    value,
    collect<EmployeeInput>({
      name: textIssue(input.name, 1, NAME_MAX),
      role: roleIssue,
      type: typeIssue,
      hourlyRateSen: rateIssue,
    }),
  );
}

/** 8–72 UTF-8 bytes, else 'outOfRange'. */
export function checkPassword(pw: string): InputIssue | null {
  if (typeof pw !== "string") return "required";
  const bytes = new TextEncoder().encode(pw).length;
  return bytes >= PASSWORD_MIN_BYTES && bytes <= PASSWORD_MAX_BYTES ? null : "outOfRange";
}
