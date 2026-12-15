import { createFileRoute, Outlet, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/components/auth-provider";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { loading, session, codePending } = useAuth();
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
