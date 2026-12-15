import { useState, type ReactNode } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { friendlyError } from "@/lib/friendly-error";
import { CODE_FALLBACK, verifyCode } from "@/lib/mfa";

/** Campo do código de 6 números do aplicativo autenticador. Envia sozinho ao completar. */
export function CodeForm({
  factorId,
  submitLabel = "Confirmar",
  onVerified,
  children,
}: {
  factorId: string;
  submitLabel?: string;
  onVerified: () => void | Promise<void>;
  children?: ReactNode;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(value: string) {
    if (busy || value.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      await verifyCode(factorId, value);
      await onVerified();
    } catch (e) {
      setCode("");
      setError(friendlyError(e, CODE_FALLBACK));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(code);
      }}
    >
      <InputOTP
        maxLength={6}
        pattern={REGEXP_ONLY_DIGITS}
        value={code}
        onChange={setCode}
        onComplete={(v: string) => void submit(v)}
        autoFocus
        aria-label="Código de 6 números"
        aria-invalid={!!error}
        aria-describedby={error ? "code-error" : undefined}
        containerClassName="justify-center"
      >
        <InputOTPGroup>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <InputOTPSlot key={i} index={i} className="h-11 w-11 text-lg tabular-nums" />
          ))}
        </InputOTPGroup>
      </InputOTP>
      {error && (
        <p id="code-error" role="alert" className="text-center text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {submitLabel}
      </Button>
      {children}
    </form>
  );
}
