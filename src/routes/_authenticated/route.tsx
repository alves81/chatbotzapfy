import { useEffect } from "react";
import { createFileRoute, Outlet, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/components/auth-provider";
import { useAutoUpdate } from "@/lib/auto-update";
import { useOutboxGuard } from "@/lib/outbox";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

/** Só um áudio ou vídeo toca por vez: ao iniciar um, os outros pausam. */
function useSingleMediaPlayback() {
  useEffect(() => {
    const onPlay = (e: Event) => {
      document.querySelectorAll<HTMLMediaElement>("audio, video").forEach((m) => {
        if (m !== e.target && !m.paused) m.pause();
      });
    };
    // "play" não borbulha; por isso a fase de captura.
    document.addEventListener("play", onPlay, true);
    return () => document.removeEventListener("play", onPlay, true);
  }, []);
}

function AuthenticatedLayout() {
  const { loading, session, codePending } = useAuth();
  useSingleMediaPlayback();
  useAutoUpdate();
  useOutboxGuard(session?.user.id ?? "");
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!session || codePending) return <Navigate to="/auth" replace />;
  return <Outlet />;
}
