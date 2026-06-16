import { createFileRoute } from "@tanstack/react-router";
import { Smartphone, Users, MessageSquare, Send } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/components/auth-provider";

export const Route = createFileRoute("/_authenticated/dashboard")({ component: Dashboard });

const stats = [
  { label: "Instâncias ativas", value: "—", icon: Smartphone },
  { label: "Contatos", value: "—", icon: Users },
  { label: "Conversas hoje", value: "—", icon: MessageSquare },
  { label: "Campanhas em curso", value: "—", icon: Send },
];

function Dashboard() {
  const { profile } = useAuth();
  return (
    <AppShell title="Dashboard">
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Olá, {profile?.name?.split(" ")[0]} 👋</h2>
          <p className="text-sm text-muted-foreground">Visão geral da sua operação no WhatsApp.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <Card key={s.label}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">{s.label}</CardTitle>
                <s.icon className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{s.value}</div>
              </CardContent>
            </Card>
          ))}
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Próximos passos</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Conecte sua primeira instância do WhatsApp para começar a operar. Os módulos serão habilitados na Fase 1.
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
