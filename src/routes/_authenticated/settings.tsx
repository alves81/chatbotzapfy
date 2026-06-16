import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AppShell, PagePlaceholder } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";

export const Route = createFileRoute("/_authenticated/settings")({ component: Page });
function Page() {
  const { hasAnyRole, loading } = useAuth();
  if (loading) return null;
  if (!hasAnyRole(["super_admin", "admin"])) return <Navigate to="/dashboard" replace />;
  return (
    <AppShell title="Configurações">
      <PagePlaceholder title="Configurações da empresa" description="Dados da empresa, integrações e preferências." />
    </AppShell>
  );
}
