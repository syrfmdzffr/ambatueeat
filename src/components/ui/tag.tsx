import type { HTMLAttributes } from "react";
import { cx } from "./cx";

export type TagTone = "neutral" | "brand" | "danger";

const tones: Record<TagTone, string> = {
  neutral: "bg-[#F2F2F2] text-ink",
  brand: "bg-brand-50 text-ink",
  danger: "bg-red-50 text-red-800",
};

export interface TagProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: TagTone;
}

export function Tag({ tone = "neutral", className, ...rest }: TagProps) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] leading-4 font-semibold",
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}
