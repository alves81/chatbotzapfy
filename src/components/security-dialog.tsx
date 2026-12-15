import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { CodeForm } from "@/components/code-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/friendly-error";
import { activeFactorId } from "@/lib/mfa";

const FAIL = "Não foi possível concluir. Tente de novo.";
type Enrolling = { id: string; qr: string; secret: string };

/** Cada pessoa liga e desliga o próprio login em duas etapas (menu lateral, no nome do usuário). */
export function SecurityDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <SecurityContent onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SecurityContent({ onClose }: { onClose: () => void }) {
  const { session } = useAuth();
  const [enrolling, setEnrolling] = useState<Enrolling | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [busy, setBusy] = useState(false);
  const factorId = activeFactorId(session);

  async function start() {
    setBusy(true);
    try {
      // Ativação abandonada no meio deixa um cadastro sem uso; limpa antes de gerar outro.
      const { data: list, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError) throw listError;
      for (const f of list.all.filter((f) => f.status === "unverified")) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Zapin", friendlyName: "Celular" });
      if (error) throw error;
      setEnrolling({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    } catch (e) {
      toast.error(friendlyError(e, FAIL));
    } finally {
      setBusy(false);
    }
  }

  async function finish(message: string) {
    await supabase.auth.refreshSession();
    toast.success(message);
    onClose();
  }

  if (enrolling) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Ativar login em duas etapas</DialogTitle>
          <DialogDescription>
            No celular, abra um aplicativo autenticador, como o Google Authenticator, e leia o QR code. Depois, digite aqui os 6 números que ele mostrar.
          </DialogDescription>
        </DialogHeader>
        <img src={enrolling.qr} alt="QR code para o aplicativo autenticador" className="mx-auto h-48 w-48 rounded-lg border bg-white p-2" />
        <p className="text-center text-xs text-muted-foreground">
          Não consegue ler? Digite esta chave no aplicativo:
          <code className="mt-1 block select-all break-all font-mono text-sm text-foreground">{enrolling.secret}</code>
        </p>
        <CodeForm factorId={enrolling.id} submitLabel="Ativar" onVerified={() => finish("Login em duas etapas ativado")} />
      </>
    );
  }

  if (disabling && factorId) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Desligar login em duas etapas</DialogTitle>
          <DialogDescription>Para confirmar que é você, digite o código atual do aplicativo autenticador.</DialogDescription>
        </DialogHeader>
        <CodeForm
          factorId={factorId}
          submitLabel="Desligar"
          onVerified={async () => {
            const { error } = await supabase.auth.mfa.unenroll({ factorId });
            if (error) throw error;
            await finish("Login em duas etapas desligado");
          }}
        />
      </>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Login em duas etapas</DialogTitle>
        <DialogDescription>
          Além da senha, o Zapin pede um código do seu celular para entrar. Quem descobrir sua senha não consegue acessar.
        </DialogDescription>
      </DialogHeader>
      {factorId ? (
        <>
          <p className="flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium">
            <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> Ativado na sua conta
          </p>
          <Button variant="outline" onClick={() => setDisabling(true)}>Desligar</Button>
        </>
      ) : (
        <Button onClick={() => void start()} disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Ativar
        </Button>
      )}
    </>
  );
}
