"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 py-24 text-center">
      <h1 className="text-3xl font-bold text-slate-900">Algo ha fallado</h1>
      <p className="text-slate-600">
        Se ha producido un error al cargar esta página. Vuelve a intentarlo en unos instantes.
      </p>
      <Button onClick={() => retry()}>Reintentar</Button>
    </div>
  );
}
