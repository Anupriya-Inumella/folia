import type { Block } from "@folia/shared";

import { BreathworkBlockView } from "./breathwork";
import { ChartBlockView } from "./chart";
import { CitationsBlockView } from "./citations";
import { MeditationBlockView } from "./meditation";
import { SafetyBlockView } from "./safety";
import { TableBlockView } from "./table";
import { TextBlockView } from "./text";

export { TextBlockView } from "./text";
export { CitationsBlockView } from "./citations";
export { TableBlockView } from "./table";
export { ChartBlockView } from "./chart";
export { BreathworkBlockView } from "./breathwork";
export { MeditationBlockView } from "./meditation";
export { SafetyBlockView } from "./safety";

export function BlockRenderer({ block }: { block: Block }) {
  switch (block.type) {
    case "text":
      return <TextBlockView block={block} />;
    case "citations":
      return <CitationsBlockView block={block} />;
    case "table":
      return <TableBlockView block={block} />;
    case "chart":
      return <ChartBlockView block={block} />;
    case "breathwork":
      return <BreathworkBlockView block={block} />;
    case "meditation":
      return <MeditationBlockView block={block} />;
    case "safety":
      return <SafetyBlockView block={block} />;
    default: {
      block satisfies never;
      return null;
    }
  }
}
