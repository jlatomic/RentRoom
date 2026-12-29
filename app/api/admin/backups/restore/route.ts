import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { backupAgentErrorResponse, callBackupAgent } from "@/lib/backup-agent";

export async function POST(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const body = await readJsonBody(request);
  const backup =
    typeof body === "object" && body !== null && "backup" in body
      ? (body as { backup?: unknown }).backup
      : null;
  if (typeof backup !== "string" || !/^room-rental-\d{8}-\d{6}$/.test(backup)) {
    return errorResponse(400, "El nombre de la copia no es válido.");
  }

  try {
    const result = await callBackupAgent<{ ok: boolean }>("/restore", {
      method: "POST",
      body: { backup },
      timeoutMs: 8000,
    });
    return Response.json(result, { status: 202 });
  } catch (error) {
    return backupAgentErrorResponse(error);
  }
}
