import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PagePlaceholder } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated/instances")({ component: Page });
function Page() {
  return (
    <AppShell title="Instâncias">
      <PagePlaceholder title="Instâncias do WhatsApp" description="Conecte e gerencie instâncias via Evolution API." />
    </AppShell>
  );
}
