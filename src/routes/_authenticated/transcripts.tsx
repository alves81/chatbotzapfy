import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { MessageHistory } from "@/components/message-history";

export const Route = createFileRoute("/_authenticated/transcripts")({
  component: Page,
  head: () => ({ meta: [{ title: "Transcrições • Zapfy" }] }),
});

function Page() {
  return (
    <AppShell title="Transcrições">
      <MessageHistory mode="transcripts" />
    </AppShell>
  );
}
