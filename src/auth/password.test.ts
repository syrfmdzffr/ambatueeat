// @vitest-environment node
import bcrypt from "bcryptjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPassword, hashPassword } from "./password";

afterEach(() => vi.restoreAllMocks());

describe("password", () => {
  it("hashes and checks", async () => {
    const hash = await hashPassword("correct horse", 4);
    expect(hash).toMatch(/^\$2[aby]\$04\$/);
    expect(await checkPassword("correct horse", hash)).toBe(true);
    expect(await checkPassword("wrong horse", hash)).toBe(false);
  });

  it("the dummy compare returns false and still runs bcrypt once", async () => {
    const compare = vi.spyOn(bcrypt, "compare");
    await expect(checkPassword("x", null)).resolves.toBe(false);
    expect(compare).toHaveBeenCalledTimes(1);
    compare.mockClear();
    await expect(checkPassword("x", "not-a-hash")).resolves.toBe(false);
    expect(compare).toHaveBeenCalledTimes(1);
  });
});
