/**
 * Runs loads and reports whether each one is still the latest when it settles, so a slow
 * earlier response never overwrites a newer one. A failed load rejects with
 * `{ current, error }`, so the caller can ignore a stale failure too.
 */
export function createLatestOnly() {
  let seq = 0;
  return async <T,>(load: () => Promise<T>): Promise<{ current: boolean; value: T }> => {
    const mine = ++seq;
    try {
      const value = await load();
      return { current: mine === seq, value };
    } catch (error) {
      throw { current: mine === seq, error };
    }
  };
}
