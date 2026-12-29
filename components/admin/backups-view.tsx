"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { ErrorNotice, LoadingBlock, Notice } from "@/components/admin/admin-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { inputClasses } from "@/components/ui/styles";
import { apiFetch, errorMessage } from "@/lib/admin-api";
import type {
  BackupConfigPublic,
  BackupEntry,
  BackupFrequency,
  BackupStatus,
} from "@/lib/types";

type NoticeState = { tone: "success" | "error"; text: string } | null;
type BackupsResponse = BackupStatus & { backups?: BackupEntry[]; backups_error?: string | null };
type PendingAction = { type: "backup" | "restore" } | null;

const WEEKDAYS = [
  { value: 1, label: "Lunes" },
  { value: 2, label: "Martes" },
  { value: 3, label: "Miércoles" },
  { value: 4, label: "Jueves" },
  { value: 5, label: "Viernes" },
  { value: 6, label: "Sábado" },
  { value: 7, label: "Domingo" },
];

function formatInZone(value: string | null | undefined, timeZone: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("es-ES", {
    timeZone,
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString("es-ES", { maximumFractionDigits: value >= 10 ? 0 : 1 })} ${units[unit]}`;
}

export function BackupsView() {
  const id = useId();
  const fieldId = (field: string) => `${id}-${field}`;

  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [backupsError, setBackupsError] = useState<string | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState(0);
  const [offline, setOffline] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [runningAction, setRunningAction] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(true);
  const [frequency, setFrequency] = useState<BackupFrequency>("daily");
  const [time, setTime] = useState("03:30");
  const [weekday, setWeekday] = useState("1");
  const [dayOfMonth, setDayOfMonth] = useState("1");
  const [retention, setRetention] = useState("30");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("22");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [remoteDir, setRemoteDir] = useState("");
  const [passwordSet, setPasswordSet] = useState(false);

  const runningRef = useRef<string | null>(null);
  const pendingRef = useRef<PendingAction>(null);
  const stateEpoch = useRef(0);

  const applyConfig = useCallback((config: BackupConfigPublic) => {
    setEnabled(config.schedule.enabled);
    setFrequency(config.schedule.frequency);
    setTime(config.schedule.time);
    setWeekday(String(config.schedule.weekday));
    setDayOfMonth(String(config.schedule.day_of_month));
    setRetention(String(config.retention));
    setHost(config.destination.host);
    setPort(String(config.destination.port));
    setUser(config.destination.user);
    setRemoteDir(config.destination.remote_dir);
    setPasswordSet(config.destination.password_set);
    setPassword("");
  }, []);

  const refreshBackups = useCallback(async () => {
    const epoch = stateEpoch.current;
    try {
      const data = await apiFetch<BackupsResponse>("/api/admin/backups");
      if (epoch !== stateEpoch.current) return;
      setStatus(data);
      setBackups(data.backups ?? []);
      setBackupsError(data.backups_error ?? null);
      setOffline(false);
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    let active = true;
    const epoch = stateEpoch.current;
    apiFetch<BackupsResponse>("/api/admin/backups")
      .then((data) => {
        if (!active || epoch !== stateEpoch.current) return;
        setStatus(data);
        setBackups(data.backups ?? []);
        setBackupsError(data.backups_error ?? null);
        applyConfig(data.config);
        runningRef.current = data.state.running;
        setOffline(false);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(errorMessage(error));
      })
      .finally(() => {
        if (active) setInitialLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyConfig, requestId]);

  function retryLoad() {
    setInitialLoading(true);
    setLoadError(null);
    setRequestId((current) => current + 1);
  }

  useEffect(() => {
    const interval = window.setInterval(() => {
      const epoch = stateEpoch.current;
      apiFetch<BackupStatus>("/api/admin/backups/status")
        .then((next) => {
          if (epoch !== stateEpoch.current) return;
          const previous = runningRef.current;
          runningRef.current = next.state.running;
          setStatus(next);
          setOffline(false);

          if (next.state.running === null) {
            const pending = pendingRef.current;
            if (pending) {
              const result =
                pending.type === "backup" ? next.state.lastBackup : next.state.lastRestore;
              if (result) {
                pendingRef.current = null;
                setRestoreTarget(null);
                setNotice({ tone: result.ok ? "success" : "error", text: result.message });
                void refreshBackups();
              }
            } else if (previous === "backup" && next.state.lastBackup) {
              setNotice({
                tone: next.state.lastBackup.ok ? "success" : "error",
                text: next.state.lastBackup.message,
              });
              void refreshBackups();
            } else if (previous === "restore" && next.state.lastRestore) {
              setRestoreTarget(null);
              setNotice({
                tone: next.state.lastRestore.ok ? "success" : "error",
                text: next.state.lastRestore.message,
              });
              void refreshBackups();
            }
          }
        })
        .catch(() => {
          setOffline(true);
        });
    }, 3000);
    return () => window.clearInterval(interval);
  }, [refreshBackups]);

  function buildPayload() {
    const payload = {
      schedule: {
        enabled,
        frequency,
        time,
        weekday: Number(weekday),
        day_of_month: Number(dayOfMonth),
      },
      retention: Number(retention),
      destination: {
        host: host.trim(),
        port: port.trim() === "" ? 22 : Number(port),
        user: user.trim(),
        remote_dir: remoteDir.trim(),
        password: password || undefined,
      },
    };
    return payload;
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    stateEpoch.current += 1;
    try {
      const result = await apiFetch<BackupStatus>("/api/admin/backups", {
        method: "PUT",
        body: buildPayload(),
      });
      setStatus(result);
      applyConfig(result.config);
      setNotice({ tone: "success", text: "Configuración guardada." });
      void refreshBackups();
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    setNotice(null);
    try {
      const result = await apiFetch<{ ok: boolean; message: string }>("/api/admin/backups/test", {
        method: "POST",
        body: buildPayload(),
      });
      setNotice({ tone: "success", text: result.message });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setTesting(false);
    }
  }

  async function handleRun() {
    setRunningAction(true);
    setNotice(null);
    try {
      await apiFetch<{ ok: boolean }>("/api/admin/backups/run", { method: "POST" });
      pendingRef.current = { type: "backup" };
      setNotice({ tone: "success", text: "Copia iniciada. El progreso aparecerá en esta página." });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setRunningAction(false);
    }
  }

  async function handleRestore(name: string) {
    const confirmed = window.confirm(
      `¿Restaurar la copia ${name}? Se detendrá la web unos segundos y se reemplazarán la base de datos y las fotos actuales por las de esa copia. Los cambios posteriores a la copia se perderán.`,
    );
    if (!confirmed) return;
    setNotice(null);
    setRestoreTarget(name);
    pendingRef.current = { type: "restore" };
    try {
      await apiFetch<{ ok: boolean }>("/api/admin/backups/restore", {
        method: "POST",
        body: { backup: name },
      });
      setNotice({
        tone: "success",
        text: `Restauración de ${name} iniciada. La web se reiniciará; no cierres esta pestaña.`,
      });
    } catch (error) {
      pendingRef.current = null;
      setRestoreTarget(null);
      setNotice({ tone: "error", text: errorMessage(error) });
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    setNotice(null);
    try {
      await refreshBackups();
    } finally {
      setRefreshing(false);
    }
  }

  if (initialLoading) return <LoadingBlock label="Cargando copias de seguridad" />;
  if (loadError || !status) {
    return <ErrorNotice message={loadError ?? "No hay datos disponibles."} onRetry={retryLoad} />;
  }

  const active = status.state.running !== null || restoreTarget !== null;
  const restoring = status.state.running === "restore" || restoreTarget !== null;
  const busy = active || saving || testing || runningAction;
  const lastBackup = status.state.lastBackup;
  const lastRestore = status.state.lastRestore;

  return (
    <section aria-labelledby="backups-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 id="backups-title" className="text-3xl font-bold text-slate-900">
            Copias de seguridad
          </h1>
          <p className="mt-2 max-w-3xl text-slate-600">
            Configura las copias automáticas de la base de datos y de las fotos subidas, el destino remoto
            con sus credenciales y la restauración desde el panel.
          </p>
        </div>
        <Button
          onClick={handleRun}
          disabled={busy || offline}
          data-testid="backup-run"
          className="shrink-0"
        >
          {runningAction ? "Iniciando…" : "Ejecutar copia ahora"}
        </Button>
      </div>

      <Notice tone={notice?.tone ?? "success"} text={notice?.text ?? ""} />

      {offline ? (
        <p role="status" className="rounded-xl bg-amber-50 p-3 font-medium text-amber-900">
          La aplicación no responde; puede estar reiniciándose tras una restauración. Se reintentará
          automáticamente.
        </p>
      ) : null}

      {active ? (
        <p
          role="status"
          data-testid="backup-status-running"
          className="rounded-xl bg-brand-50 p-3 font-medium text-brand-800"
        >
          {restoring ? "Restaurando una copia…" : "Ejecutando copia de seguridad…"}{" "}
          {status.state.progress}
          {restoreTarget ? ` (${restoreTarget})` : ""}
        </p>
      ) : null}

      <section
        aria-labelledby="backups-estado-title"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 id="backups-estado-title" className="text-xl font-semibold text-slate-900">
          Estado
        </h2>
        <dl className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="font-medium text-slate-700">Última copia</dt>
            <dd className="mt-1 text-slate-900">
              {lastBackup ? (
                <>
                  <span className={lastBackup.ok ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>
                    {lastBackup.ok ? "Completada" : "Con error"} · {formatInZone(lastBackup.at, status.timezone)}
                  </span>
                  <span className="mt-1 block break-words text-slate-600">{lastBackup.message}</span>
                </>
              ) : (
                "Todavía no se ha ejecutado ninguna copia."
              )}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-slate-700">Última restauración</dt>
            <dd className="mt-1 text-slate-900">
              {lastRestore ? (
                <>
                  <span className={lastRestore.ok ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>
                    {lastRestore.ok ? "Completada" : "Con error"} · {formatInZone(lastRestore.at, status.timezone)}
                  </span>
                  <span className="mt-1 block break-words text-slate-600">{lastRestore.message}</span>
                </>
              ) : (
                "No se ha restaurado ninguna copia desde el panel."
              )}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-slate-700">Próxima copia automática</dt>
            <dd className="mt-1 text-slate-900">
              {status.next_run_at
                ? formatInZone(status.next_run_at, status.timezone)
                : "Desactivada"}
            </dd>
          </div>
          <div>
            <dt className="font-medium text-slate-700">Destino actual</dt>
            <dd className="mt-1 break-words text-slate-900">
              {status.storage}
              <span className="mt-1 block text-sm text-slate-600">
                {status.mode === "remote"
                  ? "Las copias se guardan en la otra máquina mediante SSH/SFTP."
                  : "Sin destino remoto: las copias se guardan en el propio servidor."}
                {" "}Zona horaria: {status.timezone}.
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <form onSubmit={handleSave} noValidate className="flex flex-col gap-6">
        <section
          aria-labelledby="backups-programacion-title"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 id="backups-programacion-title" className="text-xl font-semibold text-slate-900">
            Programación
          </h2>
          <p className="mt-1 text-slate-600">
            Hora de España ({status.timezone}). Si el servidor estaba apagado a la hora prevista, la copia se
            recupera al arrancar.
          </p>

          <div className="mt-4 flex flex-col gap-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <label htmlFor={fieldId("enabled")} className="flex items-start gap-3">
                <input
                  id={fieldId("enabled")}
                  type="checkbox"
                  data-testid="backup-enabled"
                  checked={enabled}
                  onChange={(event) => setEnabled(event.target.checked)}
                  className="mt-0.5 size-5 shrink-0 accent-brand-700"
                />
                <span>
                  <span className="block font-semibold text-slate-900">Activar copias automáticas</span>
                  <span className="text-slate-600">
                    Si está desactivado, solo se harán las copias que lances a mano con «Ejecutar copia ahora».
                  </span>
                </span>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field id={fieldId("frequency")} label="Frecuencia">
                <select
                  id={fieldId("frequency")}
                  data-testid="backup-frequency"
                  value={frequency}
                  onChange={(event) => setFrequency(event.target.value as BackupFrequency)}
                  className={inputClasses}
                >
                  <option value="daily">Cada día</option>
                  <option value="weekly">Cada semana</option>
                  <option value="monthly">Cada mes</option>
                </select>
              </Field>
              <Field id={fieldId("time")} label="Hora del backup">
                <input
                  id={fieldId("time")}
                  type="time"
                  data-testid="backup-time"
                  value={time}
                  onChange={(event) => setTime(event.target.value)}
                  className={inputClasses}
                />
              </Field>
              {frequency === "weekly" ? (
                <Field id={fieldId("weekday")} label="Día de la semana">
                  <select
                    id={fieldId("weekday")}
                    data-testid="backup-weekday"
                    value={weekday}
                    onChange={(event) => setWeekday(event.target.value)}
                    className={inputClasses}
                  >
                    {WEEKDAYS.map((day) => (
                      <option key={day.value} value={day.value}>
                        {day.label}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
              {frequency === "monthly" ? (
                <Field
                  id={fieldId("day_of_month")}
                  label="Día del mes"
                  hint="Si el mes es más corto, se hará el último día."
                >
                  <input
                    id={fieldId("day_of_month")}
                    type="number"
                    data-testid="backup-day"
                    min={1}
                    max={31}
                    step={1}
                    value={dayOfMonth}
                    onChange={(event) => setDayOfMonth(event.target.value)}
                    className={inputClasses}
                  />
                </Field>
              ) : null}
              <Field
                id={fieldId("retention")}
                label="Copias a conservar"
                hint="Al superar este número se borran las más antiguas. La rotación se aplica tras cada copia."
              >
                <input
                  id={fieldId("retention")}
                  type="number"
                  data-testid="backup-retention"
                  min={1}
                  max={365}
                  step={1}
                  value={retention}
                  onChange={(event) => setRetention(event.target.value)}
                  className={inputClasses}
                />
              </Field>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="backups-destino-title"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 id="backups-destino-title" className="text-xl font-semibold text-slate-900">
            Destino de las copias
          </h2>
          <p className="mt-1 max-w-4xl text-slate-600">
            Deja el servidor vacío para guardar las copias en el propio servidor
            (<code>/var/backups/room-rental</code>). Para dejarlas en otra máquina, indica cómo acceder a
            ella por SSH: se usarán tanto para subir las copias como para listarlas y restaurarlas.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field id={fieldId("host")} label="Servidor (host o IP)" optional>
              <input
                id={fieldId("host")}
                type="text"
                data-testid="backup-host"
                value={host}
                autoComplete="off"
                placeholder="192.168.1.50 o backup.ejemplo.com"
                onChange={(event) => setHost(event.target.value)}
                className={inputClasses}
              />
            </Field>
            <Field id={fieldId("port")} label="Puerto SSH">
              <input
                id={fieldId("port")}
                type="number"
                data-testid="backup-port"
                min={1}
                max={65535}
                step={1}
                value={port}
                onChange={(event) => setPort(event.target.value)}
                className={inputClasses}
              />
            </Field>
            <Field id={fieldId("user")} label="Usuario SSH" optional>
              <input
                id={fieldId("user")}
                type="text"
                data-testid="backup-user"
                value={user}
                autoComplete="off"
                onChange={(event) => setUser(event.target.value)}
                className={inputClasses}
              />
            </Field>
            <Field
              id={fieldId("password")}
              label="Contraseña SSH"
              optional
              hint={
                passwordSet
                  ? "Hay una contraseña guardada. Déjala en blanco para conservarla."
                  : "Se guarda solo en el servidor, con permisos restringidos, y no se muestra de nuevo."
              }
            >
              <input
                id={fieldId("password")}
                type="password"
                data-testid="backup-password"
                value={password}
                autoComplete="new-password"
                placeholder={passwordSet ? "Guardada; déjala en blanco para conservarla" : "Contraseña SSH"}
                onChange={(event) => setPassword(event.target.value)}
                className={inputClasses}
              />
            </Field>
            <Field
              id={fieldId("remote_dir")}
              label="Carpeta remota"
              optional
              hint="Ruta absoluta en la otra máquina. Debe existir o poder crearse con el usuario SSH."
            >
              <input
                id={fieldId("remote_dir")}
                type="text"
                data-testid="backup-remote-dir"
                value={remoteDir}
                autoComplete="off"
                placeholder="/home/usuario/copias-pisos"
                onChange={(event) => setRemoteDir(event.target.value)}
                className={inputClasses}
              />
            </Field>
          </div>

          <p className="mt-4 text-sm text-slate-600">
            La conexión se hace por SSH/SFTP con contraseña. Las credenciales se guardan en el servidor en
            <code> /etc/room-rental-backup/config.json</code>, solo accesible para root, y no se incluyen en
            las copias. Si cambias de máquina, vuelve a indicar la contraseña.
          </p>

          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              onClick={handleTest}
              disabled={busy || offline}
              data-testid="backup-test"
            >
              {testing ? "Probando…" : "Probar conexión"}
            </Button>
            <Button type="submit" disabled={busy || offline} data-testid="backup-save">
              {saving ? "Guardando…" : "Guardar configuración"}
            </Button>
          </div>
        </section>
      </form>

      <section
        aria-labelledby="backups-lista-title"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="backups-lista-title" className="text-xl font-semibold text-slate-900">
              Copias disponibles
            </h2>
            <p className="mt-1 text-slate-600">
              {backups.length} {backups.length === 1 ? "copia" : "copias"} en {status.storage}. Se conservan
              las últimas {status.config.retention}.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing || busy || offline}
            data-testid="backup-refresh"
          >
            {refreshing ? "Actualizando…" : "Actualizar lista"}
          </Button>
        </div>

        {backupsError ? (
          <div className="mt-4">
            <Notice tone="error" text={backupsError} />
          </div>
        ) : null}

        {backups.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-600">
            No hay copias disponibles en el destino actual.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200">
            {backups.map((backup) => (
              <li key={backup.name} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="break-all font-semibold text-slate-900">{backup.name}</p>
                  <p className="mt-1 text-slate-600">
                    {formatInZone(backup.created_at, status.timezone)} · {formatSize(backup.size_bytes)} ·{" "}
                    {backup.uploaded_files} {backup.uploaded_files === 1 ? "foto" : "fotos"}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleRestore(backup.name)}
                  disabled={busy || offline}
                  data-testid={`backup-restore-${backup.name}`}
                  className="shrink-0"
                >
                  Restaurar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
