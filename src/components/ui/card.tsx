import type { HTMLAttributes } from "react";
import { cx } from "./cx";

export type CardProps = HTMLAttributes<HTMLDivElement>;

/** White surface with a 1px line border and 16px radius. */
export function Card({ className, ...rest }: CardProps) {
  return <div className={cx("rounded-2xl border border-line bg-bg", className)} {...rest} />;
}
