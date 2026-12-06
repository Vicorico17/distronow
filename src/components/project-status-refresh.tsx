"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function ProjectStatusRefresh() {
  const router = useRouter();

  useEffect(() => {
    function refreshVisibleBoard() {
      if (document.visibilityState === "visible") router.refresh();
    }

    const timer = window.setInterval(refreshVisibleBoard, 5000);
    document.addEventListener("visibilitychange", refreshVisibleBoard);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisibleBoard);
    };
  }, [router]);

  return <button type="button" className="secondary-action" onClick={() => router.refresh()}>Refresh</button>;
}
