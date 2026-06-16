import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PagePlaceholder } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated/chatbots")({ component: Page });
function Page() {
  return (
    <AppShell title="Chatbots">
      <PagePlaceholder title="Construtor de fluxos" description="Automatize atendimentos com fluxos visuais." />
    </AppShell>
  );
}
