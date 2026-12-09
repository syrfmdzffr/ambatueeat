// Malaysia time (Asia/Kuala_Lumpur): UTC+8, no DST, whatever the device's zone.

const DAY_MS = 86_400_000;
export const MYT_OFFSET_MS = 8 * 3_600_000;

/** UTC ms of midnight, Malaysia time, on the day containing t. */
export function mytDayStart(t: number): number {
  return Math.floor((t + MYT_OFFSET_MS) / DAY_MS) * DAY_MS - MYT_OFFSET_MS;
}
