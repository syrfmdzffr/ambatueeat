import { formatRM } from "@/domain/money";
import { cx } from "./cx";

export interface PriceProps {
  /** Integer sen: 1290 renders "RM 12.90". */
  sen: number;
  className?: string;
}

export function Price({ sen, className }: PriceProps) {
  return <span className={cx("font-bold tabular-nums", className)}>{formatRM(sen)}</span>;
}
