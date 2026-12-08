import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { MessageHistory } from "@/components/message-history";

export const Route = createFileRoute("/_authenticated/messages")({
  component: Page,
  head: () => ({ meta: [{ title: "Mensagens • Zapin" }] }),
});

function Page() {
  return (
    <AppShell title="Mensagens">
      <MessageHistory mode="messages" />
    </AppShell>
  );
}
