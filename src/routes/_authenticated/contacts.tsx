import { createFileRoute } from "@tanstack/react-router";
import { AppShell, PagePlaceholder } from "@/components/app-shell";

export const Route = createFileRoute("/_authenticated/contacts")({ component: Page });
function Page() {
  return (
    <AppShell title="Contatos">
      <PagePlaceholder title="Contatos" description="Importe, segmente e organize contatos por empresa." />
    </AppShell>
  );
}
