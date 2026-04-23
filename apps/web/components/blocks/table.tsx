import type { TableBlock } from "@folia/shared";

const alignClass: Record<"left" | "center" | "right", string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

export function TableBlockView({ block }: { block: TableBlock }) {
  if (!block.rows.length || !block.columns.length) return null;
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-zinc-200 bg-white">
      {block.title ? (
        <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-2">
          <p className="text-sm font-semibold text-zinc-900">{block.title}</p>
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
            <tr>
              {block.columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-2 font-medium ${alignClass[col.align] ?? "text-left"}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {block.rows.map((row, idx) => (
              <tr key={idx} className="text-zinc-800">
                {block.columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-2 ${alignClass[col.align] ?? "text-left"}`}
                  >
                    {row[col.key] == null ? (
                      <span className="text-zinc-400">—</span>
                    ) : (
                      String(row[col.key])
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.footnote ? (
        <div className="border-t border-zinc-100 bg-zinc-50 px-4 py-2 text-xs text-zinc-500">
          {block.footnote}
        </div>
      ) : null}
    </div>
  );
}
