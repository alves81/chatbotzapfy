import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PagePlaceholder } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated/ai")({ component: Page });
function Page() {
  return (
    <AppShell title="IA">
      <PagePlaceholder title="Agentes de IA" description="Configure modelos, base de conhecimento e personalidade." />
    </AppShell>
  );
}
