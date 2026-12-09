// Server-only: staff password hashing. bcryptjs is pure JS, so there is no native build.
import bcrypt from "bcryptjs";

/** Work factor for stored hashes. Tests pass a lower cost for speed. */
export const BCRYPT_COST = 10;

/**
 * The documented password for a local SQLite database seeded without SEED_STAFF_PASSWORD.
 * Never used when SEED_STAFF_PASSWORD is set.
 */
export const DEV_STAFF_PASSWORD = "ambatueeat-dev";

/**
 * A hash of a throwaway string at BCRYPT_COST, compared against when an employee is unknown or has
 * no password, so those cases cost one bcrypt compare like a wrong password does.
 */
const DUMMY_HASH = "$2b$10$O15RIKMoBg47xaQ4bx6MVebaNzHZwF5LbhtFmib5L27HapIkN3pwi";

const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

export function hashPassword(password: string, cost: number = BCRYPT_COST): Promise<string> {
  return bcrypt.hash(password, cost);
}

/**
 * True when `password` matches `hash`. Always runs exactly one bcrypt compare: with no hash, or a
 * value that is not a bcrypt hash, it compares against a dummy hash and returns false.
 */
export async function checkPassword(password: string, hash: string | null): Promise<boolean> {
  const real = hash !== null && BCRYPT_HASH_RE.test(hash);
  const matched = await bcrypt.compare(password, real ? hash : DUMMY_HASH);
  return real && matched;
}
