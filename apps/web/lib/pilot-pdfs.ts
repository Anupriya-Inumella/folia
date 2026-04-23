import path from "node:path";
import { promises as fs } from "node:fs";

export type PilotPdfFile = {
  name: string;
  absolutePath: string;
  relativePath: string;
  sizeBytes: number;
};

const PILOT_DIR = path.join(process.cwd(), "data", "pilot-pdfs");

export async function listPilotPdfFiles(): Promise<PilotPdfFile[]> {
  try {
    const entries = await fs.readdir(PILOT_DIR, { withFileTypes: true });
    const pdfEntries = entries.filter(
      (entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".pdf"),
    );

    const files = await Promise.all(
      pdfEntries.map(async (entry) => {
        const absolutePath = path.join(PILOT_DIR, entry.name);
        const stats = await fs.stat(absolutePath);

        return {
          name: entry.name,
          absolutePath,
          relativePath: `apps/web/data/pilot-pdfs/${entry.name}`,
          sizeBytes: stats.size,
        } satisfies PilotPdfFile;
      }),
    );

    return files.sort((left, right) => left.name.localeCompare(right.name));
  } catch {
    return [];
  }
}

export async function getPilotPdfFile(filename: string): Promise<PilotPdfFile | null> {
  const files = await listPilotPdfFiles();
  return files.find((file) => file.name === filename) ?? null;
}
