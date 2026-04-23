import type { CitationsBlock } from "@folia/shared";

export function CitationsBlockView({ block }: { block: CitationsBlock }) {
  if (!block.citations.length) return null;

  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
        Grounded in {block.citations.length}{" "}
        {block.citations.length === 1 ? "paper" : "papers"}
      </p>
      <ul className="space-y-3">
        {block.citations.map((c, idx) => (
          <li key={`${c.paper_id}-${idx}`} className="space-y-1 text-xs text-zinc-700">
            <p className="font-medium text-zinc-900">
              {c.paper_title?.trim() || "Untitled paper"}
              {c.section ? <span className="text-zinc-500"> · {c.section}</span> : null}
              {c.page ? <span className="text-zinc-500"> · p.{c.page}</span> : null}
            </p>
            {c.excerpt ? (
              <p className="rounded-xl bg-zinc-50 px-3 py-2 italic text-zinc-600">
                &ldquo;{c.excerpt}&rdquo;
              </p>
            ) : null}
            {c.doi ? (
              <a
                href={`https://doi.org/${c.doi}`}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-zinc-500 underline decoration-dotted hover:text-zinc-800"
              >
                doi:{c.doi}
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
