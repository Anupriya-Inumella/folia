import type { MeditationBlock } from "@folia/shared";

export function MeditationBlockView({ block }: { block: MeditationBlock }) {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-violet-700">
        Meditation
      </p>
      <h3 className="text-lg font-semibold text-zinc-900">{block.title}</h3>
      <p className="mt-1 text-xs text-zinc-600">
        {block.duration} · {block.theme}
      </p>
      <ol className="mt-4 space-y-2 text-sm text-zinc-800">
        {block.script.map((line, idx) => (
          <li key={idx} className="flex gap-3 rounded-xl bg-white/70 px-3 py-2">
            <span className="shrink-0 text-xs font-semibold text-violet-700">
              {idx + 1}.
            </span>
            <span className="leading-6">{line}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
