import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PagePlaceholder } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated/campaigns")({ component: Page });
function Page() {
  return (
    <AppShell title="Campanhas">
      <PagePlaceholder title="Disparos em massa" description="Crie campanhas com agendamento e segmentação." />
    </AppShell>
  );
}
