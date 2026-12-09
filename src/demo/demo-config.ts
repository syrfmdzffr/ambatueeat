// The one-screen demo (/demo): which apps its three panes run, and its Reset.
// Each pane is a same-origin <iframe> with its own StoreProvider; they share localStorage and the
// "ambatueeat" BroadcastChannel, so they stay in sync as separate tabs do.
import { BrowserStore } from "@/data/browser-store";
import type { DataStore } from "@/data/store";
import type { DictKey } from "@/i18n/dict";

/** Table 4's QR token in the seed (DEMO_TABLE_ID). The seed's RNG is fixed, so it never changes. */
export const DEMO_TABLE_TOKEN = "f5s4kqbbuv";

export const REPO_URL = "https://github.com/syrfmdzffr/ambatueeat";

export type DemoPaneId = "phone" | "kitchen" | "dashboard";

export interface DemoPane {
  id: DemoPaneId;
  step: 1 | 2 | 3;
  /** The page the pane's frame shows. */
  src: string;
  /** The frame's title and the pane's caption. */
  titleKey: DictKey;
  /** The step's name in the guide. */
  nameKey: DictKey;
  hintKey: DictKey;
}

export const DEMO_PANES: readonly DemoPane[] = [
  {
    id: "phone",
    step: 1,
    src: `/t/${DEMO_TABLE_TOKEN}`,
    titleKey: "demoPhoneTitle",
    nameKey: "demoStep1",
    hintKey: "demoStep1Hint",
  },
  {
    id: "kitchen",
    step: 2,
    src: "/kitchen",
    titleKey: "demoKitchenTitle",
    nameKey: "demoStep2",
    hintKey: "demoStep2Hint",
  },
  {
    id: "dashboard",
    step: 3,
    src: "/admin",
    titleKey: "demoDashboardTitle",
    nameKey: "demoStep3",
    hintKey: "demoStep3Hint",
  },
];

/**
 * Starts the demo again from a fresh seed: BrowserStore.reset() saves the seed and publishes
 * demo.reset to every tab and frame. True when it did; false (and nothing happens) for any other
 * store, such as HttpStore in real mode.
 */
export function resetDemo(store: DataStore): boolean {
  if (!(store instanceof BrowserStore)) return false;
  store.reset();
  return true;
}
