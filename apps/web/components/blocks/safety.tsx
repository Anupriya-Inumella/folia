import type { SafetyBlock } from "@folia/shared";

const severityStyles: Record<SafetyBlock["severity"], string> = {
  urgent: "border-rose-300 bg-rose-50",
  elevated: "border-amber-300 bg-amber-50",
};

const severityLabel: Record<SafetyBlock["severity"], string> = {
  urgent: "Urgent care",
  elevated: "Please reach out",
};

function resourceLink(kind: SafetyBlock["resources"][number]["kind"], detail: string) {
  switch (kind) {
    case "phone":
      return `tel:${detail.replace(/[^\d+]/g, "")}`;
    case "text":
      return `sms:${detail.replace(/[^\d+]/g, "")}`;
    case "url":
      return detail.startsWith("http") ? detail : `https://${detail}`;
    case "note":
    default:
      return null;
  }
}

export function SafetyBlockView({ block }: { block: SafetyBlock }) {
  return (
    <div
      className={`mt-2 overflow-hidden rounded-2xl border-2 p-5 ${severityStyles[block.severity]}`}
      role="alert"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-800">
        {severityLabel[block.severity]}
      </p>
      <h3 className="mt-1 text-lg font-semibold text-zinc-900">{block.headline}</h3>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-zinc-800">
        {block.body}
      </p>
      {block.resources.length ? (
        <ul className="mt-4 space-y-2">
          {block.resources.map((r, i) => {
            const href = resourceLink(r.kind, r.detail);
            return (
              <li
                key={`${r.label}-${i}`}
                className="flex flex-wrap items-baseline gap-2 rounded-xl bg-white/80 px-3 py-2 text-sm"
              >
                <span className="font-medium text-zinc-900">{r.label}</span>
                {href ? (
                  <a
                    href={href}
                    className="text-rose-800 underline decoration-dotted hover:text-rose-900"
                    target={r.kind === "url" ? "_blank" : undefined}
                    rel={r.kind === "url" ? "noreferrer" : undefined}
                  >
                    {r.detail}
                  </a>
                ) : (
                  <span className="text-zinc-700">{r.detail}</span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
