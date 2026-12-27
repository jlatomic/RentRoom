"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

export function HomeRefresh() {
  const router = useRouter();
  const lastRefresh = useRef(0);

  useEffect(() => {
    function refresh() {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastRefresh.current < 1000) return;
      lastRefresh.current = now;
      router.refresh();
    }

    function handleVisibility() {
      if (document.visibilityState === "visible") refresh();
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) refresh();
    }

    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("popstate", refresh);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("popstate", refresh);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [router]);

  return null;
}
