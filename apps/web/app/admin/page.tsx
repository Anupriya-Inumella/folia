import { AdminDashboard } from "@/components/admin/admin-dashboard";
import { listPilotPdfFiles } from "@/lib/pilot-pdfs";
import { listPapers } from "@/lib/papers";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const [pilotFiles, papers] = await Promise.all([listPilotPdfFiles(), listPapers()]);

  return (
    <main className="flex flex-1 bg-zinc-100">
      <AdminDashboard initialPapers={papers} pilotFiles={pilotFiles} />
    </main>
  );
}
