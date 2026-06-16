import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AppShell, PagePlaceholder } from "@/components/app-shell";
import { useAuth } from "@/components/auth-provider";

export const Route = createFileRoute("/_authenticated/users")({ component: Page });
function Page() {
  const { hasAnyRole, loading } = useAuth();
  if (loading) return null;
  if (!hasAnyRole(["super_admin", "admin"])) return <Navigate to="/dashboard" replace />;
  return (
    <AppShell title="Usuários">
      <PagePlaceholder title="Gestão de usuários" description="Convide membros e atribua papéis (admin, supervisor, operador)." />
    </AppShell>
  );
}
