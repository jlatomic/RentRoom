export class BackupAgentError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "BackupAgentError";
    this.status = status;
  }
}

type AgentOptions = {
  method?: "GET" | "PUT" | "POST";
  body?: unknown;
  timeoutMs?: number;
};

function agentBaseUrl(): string {
  const port = process.env.BACKUP_AGENT_PORT ?? "3010";
  return `http://127.0.0.1:${port}`;
}

export async function callBackupAgent<T>(path: string, options: AgentOptions = {}): Promise<T> {
  const token = process.env.BACKUP_AGENT_TOKEN;
  if (!token) {
    throw new BackupAgentError(
      503,
      "El agente de copias no está configurado en el servidor. Ejecuta deploy/setup.sh.",
    );
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(`${agentBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? 10000),
    });
  } catch {
    throw new BackupAgentError(
      503,
      "No se puede contactar con el agente de copias del servidor. Comprueba que room-rental-backup-agent está activo.",
    );
  }

  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;

  if (!response.ok) {
    throw new BackupAgentError(
      response.status,
      payload?.error ?? "El agente de copias ha devuelto un error inesperado.",
    );
  }

  if (!payload) {
    throw new BackupAgentError(502, "La respuesta del agente de copias no es válida.");
  }

  return payload as T;
}

export function backupAgentErrorResponse(error: unknown): Response {
  if (error instanceof BackupAgentError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error("Error inesperado del agente de copias", error);
  return Response.json(
    { error: "No se pudo completar la operación con el agente de copias." },
    { status: 502 },
  );
}
