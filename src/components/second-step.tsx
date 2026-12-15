import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { CodeForm } from "@/components/code-form";
import { activeFactorId } from "@/lib/mfa";

/** Segunda etapa do login: aparece para quem já digitou a senha e tem o código ativado. */
export function SecondStep() {
  const { session, signOut } = useAuth();
  const factorId = activeFactorId(session);
  if (!factorId) return null;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Abra o aplicativo autenticador no celular e digite o código de 6 números do Zapin.
      </p>
      {/* Confirmado o código, a sessão muda e a tela segue sozinha. */}
      <CodeForm factorId={factorId} submitLabel="Entrar" onVerified={() => {}}>
        <Button type="button" variant="ghost" className="w-full" onClick={() => void signOut()}>
          Usar outra conta
        </Button>
      </CodeForm>
      <p className="text-center text-xs text-muted-foreground">
        Perdeu o celular? Peça ao administrador para desligar as duas etapas na tela Usuários.
      </p>
    </div>
  );
}
