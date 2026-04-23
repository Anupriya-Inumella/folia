"use client";

import { useEffect, useState } from "react";
import type { PaperRecord, ReviewStatus } from "@folia/shared";

type PilotPdfFile = {
  name: string;
  relativePath: string;
  sizeBytes: number;
};

type AdminDashboardProps = {
  initialPapers: PaperRecord[];
  pilotFiles: PilotPdfFile[];
};

type PapersResponse = {
  ok: boolean;
  papers: PaperRecord[];
  error?: string;
};

export function AdminDashboard({
  initialPapers,
  pilotFiles,
}: AdminDashboardProps) {
  const [papers, setPapers] = useState(initialPapers);
  const [titleDraftById, setTitleDraftById] = useState<Record<string, string>>({});
  const [selectedFile, setSelectedFile] = useState(pilotFiles[0]?.name ?? "");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const p of papers) {
      next[p.id] = p.title ?? "";
    }
    setTitleDraftById(next);
  }, [papers]);
  const ingestedPaperByFilename = new Map(papers.map((paper) => [paper.sourceFilename, paper]));
  const selectedPaperRecord = ingestedPaperByFilename.get(selectedFile);
  const pendingPilotFiles = pilotFiles.filter((file) => !ingestedPaperByFilename.has(file.name));

  async function refreshPapers() {
    const response = await fetch("/api/admin/papers");
    const data = (await response.json()) as PapersResponse;

    if (!response.ok || !data.ok) {
      throw new Error(data.error || "Could not refresh papers.");
    }

    setPapers(data.papers);
  }

  async function ingestSelectedPaper() {
    if (!selectedFile) {
      setStatusMessage("Select a pilot PDF to ingest.");
      return;
    }

    setIsBusy(true);
    setStatusMessage(`Ingesting ${selectedFile}...`);

    try {
      const chunkCount = await ingestPaper(selectedFile);

      await refreshPapers();
      setStatusMessage(
        `Finished ingesting ${selectedFile}. Stored ${chunkCount} chunks.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Ingestion failed.";
      setStatusMessage(message);
    } finally {
      setIsBusy(false);
    }
  }

  async function ingestPaper(filename: string) {
    const response = await fetch("/api/admin/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename }),
    });
    const data = (await response.json()) as {
      ok: boolean;
      result?: { chunkCount: number };
      error?: string;
    };

    if (!response.ok || !data.ok) {
      throw new Error(data.error || `Ingestion failed for ${filename}.`);
    }

    return data.result?.chunkCount ?? 0;
  }

  async function ingestAllPendingPapers() {
    if (!pendingPilotFiles.length) {
      setStatusMessage("All pilot PDFs are already ingested.");
      return;
    }

    setIsBusy(true);

    const completed: Array<{ filename: string; chunkCount: number }> = [];
    const failed: Array<{ filename: string; error: string }> = [];

    try {
      for (const [index, file] of pendingPilotFiles.entries()) {
        setStatusMessage(
          `Bulk ingesting ${index + 1} of ${pendingPilotFiles.length}: ${file.name}...`,
        );

        try {
          const chunkCount = await ingestPaper(file.name);
          completed.push({ filename: file.name, chunkCount });
        } catch (error) {
          failed.push({
            filename: file.name,
            error: error instanceof Error ? error.message : "Unknown ingestion error.",
          });
        }
      }

      await refreshPapers();

      if (!failed.length) {
        setStatusMessage(
          `Bulk ingest complete. Ingested ${completed.length} papers successfully.`,
        );
        return;
      }

      setStatusMessage(
        `Bulk ingest finished. Succeeded: ${completed.length}. Failed: ${failed.length}. First failed file: ${failed[0]?.filename}.`,
      );
    } finally {
      setIsBusy(false);
    }
  }

  async function savePaperTitle(paperId: string) {
    const title = titleDraftById[paperId]?.trim() ?? "";
    setIsBusy(true);
    setStatusMessage("Saving title…");
    try {
      const response = await fetch(`/api/admin/papers/${paperId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.length ? title : null }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string; paper?: PaperRecord };

      if (!response.ok || !data.ok || !data.paper) {
        throw new Error(data.error || "Could not save title.");
      }

      setPapers((prev) => prev.map((p) => (p.id === paperId ? data.paper! : p)));
      setStatusMessage("Title saved. Citations use this display name; re-ingest if chunk text should match.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setIsBusy(false);
    }
  }

  async function updateReviewStatus(paperId: string, reviewStatus: ReviewStatus) {
    setIsBusy(true);
    setStatusMessage(`Updating review status to ${reviewStatus}...`);

    try {
      const response = await fetch(`/api/admin/papers/${paperId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewStatus }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };

      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Could not update review status.");
      }

      await refreshPapers();
      setStatusMessage(`Paper marked ${reviewStatus}.`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not update review status.";
      setStatusMessage(message);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-10">
      <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h1 className="text-3xl font-semibold text-zinc-950">Corpus Admin</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Ingest pilot PDFs, inspect parse status, and approve papers before they become
          searchable in the Q&amp;A experience.
        </p>
      </section>

      <section className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold text-zinc-950">Ingest a pilot paper</h2>
          <div className="mt-4 space-y-3">
            {pilotFiles.map((file) => (
              <label
                key={file.name}
                className="flex cursor-pointer items-start gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4"
              >
                <input
                  type="radio"
                  name="admin-pilot-pdf"
                  value={file.name}
                  checked={selectedFile === file.name}
                  onChange={() => setSelectedFile(file.name)}
                  className="mt-1"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-zinc-950">{file.name}</p>
                    <span
                      className={`rounded-full px-3 py-1 text-xs ${
                        ingestedPaperByFilename.has(file.name)
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {ingestedPaperByFilename.has(file.name) ? "ingested" : "not ingested"}
                    </span>
                    {ingestedPaperByFilename.get(file.name)?.reviewStatus === "approved" ? (
                      <span className="rounded-full bg-sky-100 px-3 py-1 text-xs text-sky-800">
                        approved
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 text-sm text-zinc-600">{file.relativePath}</p>
                  {ingestedPaperByFilename.get(file.name) ? (
                    <p className="mt-1 text-xs text-zinc-500">
                      parse: {ingestedPaperByFilename.get(file.name)?.parseStatus} | review:{" "}
                      {ingestedPaperByFilename.get(file.name)?.reviewStatus} | chunks:{" "}
                      {ingestedPaperByFilename.get(file.name)?.chunkCount ?? 0}
                    </p>
                  ) : null}
                </div>
              </label>
            ))}
          </div>

          <button
            type="button"
            onClick={ingestSelectedPaper}
            disabled={isBusy || !pilotFiles.length}
            className="mt-4 rounded-full bg-zinc-950 px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-400"
          >
            {isBusy
              ? "Working..."
              : selectedPaperRecord
                ? "Re-ingest selected paper"
                : "Ingest selected paper"}
          </button>

          <button
            type="button"
            onClick={ingestAllPendingPapers}
            disabled={isBusy || !pendingPilotFiles.length}
            className="mt-3 rounded-full bg-zinc-200 px-5 py-3 text-sm font-medium text-zinc-900 transition hover:bg-zinc-300 disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-zinc-400"
          >
            {isBusy
              ? "Working..."
              : pendingPilotFiles.length
                ? `Bulk ingest ${pendingPilotFiles.length} pending papers`
                : "All pilot papers are ingested"}
          </button>

          {statusMessage ? (
            <p className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-700">
              {statusMessage}
            </p>
          ) : null}
        </article>

        <article className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold text-zinc-950">Persisted papers</h2>
          <div className="mt-4 space-y-4">
            {papers.length ? (
              papers.map((paper) => (
                <div key={paper.id} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium text-zinc-950">
                        {paper.title || paper.sourceFilename}
                      </p>
                      <p className="mt-1 text-sm text-zinc-600">
                        {paper.doi || paper.sourceFilename}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <span className="rounded-full bg-white px-3 py-1 text-zinc-700">
                        parse: {paper.parseStatus}
                      </span>
                      <span className="rounded-full bg-white px-3 py-1 text-zinc-700">
                        review: {paper.reviewStatus}
                      </span>
                      <span className="rounded-full bg-white px-3 py-1 text-zinc-700">
                        chunks: {paper.chunkCount ?? 0}
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 space-y-2">
                    <label className="block text-xs font-medium uppercase tracking-wide text-zinc-500">
                      Display title (citations)
                    </label>
                    <div className="flex flex-wrap items-end gap-2">
                      <input
                        type="text"
                        value={titleDraftById[paper.id] ?? ""}
                        onChange={(e) =>
                          setTitleDraftById((prev) => ({
                            ...prev,
                            [paper.id]: e.target.value,
                          }))
                        }
                        placeholder={paper.sourceFilename.replace(/\.pdf$/i, "")}
                        className="min-w-[12rem] flex-1 rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-500"
                      />
                      <button
                        type="button"
                        onClick={() => void savePaperTitle(paper.id)}
                        disabled={
                          isBusy ||
                          (titleDraftById[paper.id] ?? "").trim() ===
                            (paper.title ?? "").trim()
                        }
                        className="rounded-full bg-zinc-800 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-400"
                      >
                        Save title
                      </button>
                    </div>
                  </div>
                  <p className="mt-3 line-clamp-4 text-sm text-zinc-700">
                    {paper.previewText || "No preview stored yet."}
                  </p>
                  <div className="mt-4 flex gap-3">
                    <button
                      type="button"
                      onClick={() => updateReviewStatus(paper.id, "approved")}
                      disabled={isBusy || paper.reviewStatus === "approved"}
                      className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-emerald-300"
                    >
                      {paper.reviewStatus === "approved" ? "Approved" : "Approve"}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateReviewStatus(paper.id, "rejected")}
                      disabled={isBusy || paper.reviewStatus === "rejected"}
                      className="rounded-full bg-zinc-300 px-4 py-2 text-sm font-medium text-zinc-900 transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:bg-zinc-200"
                    >
                      {paper.reviewStatus === "rejected" ? "Rejected" : "Reject"}
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-zinc-600">
                No papers have been ingested into Postgres yet.
              </p>
            )}
          </div>
        </article>
      </section>
    </div>
  );
}
