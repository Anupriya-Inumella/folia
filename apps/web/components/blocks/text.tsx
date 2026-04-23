import type { TextBlock } from "@folia/shared";

const toneStyles: Record<TextBlock["tone"], string> = {
  warm: "text-zinc-800",
  neutral: "text-zinc-800",
  cautious: "text-amber-900",
  celebratory: "text-emerald-900",
};

export function TextBlockView({ block }: { block: TextBlock }) {
  return (
    <p className={`whitespace-pre-wrap leading-7 ${toneStyles[block.tone] ?? toneStyles.neutral}`}>
      {block.body}
    </p>
  );
}
