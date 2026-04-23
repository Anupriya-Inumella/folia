export async function GET() {
  return Response.json({
    status: "ok",
    service: "pcos-research-app",
    timestamp: new Date().toISOString(),
  });
}
