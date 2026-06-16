import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PagePlaceholder } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated/conversations")({ component: Page });
function Page() {
  return (
    <AppShell title="Conversas">
      <PagePlaceholder title="Inbox de conversas" description="Atendimento centralizado das suas instâncias." />
    </AppShell>
  );
}
