import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { beep, setSoundOn, useSoundOn } from "@/lib/alert-sound";

/** Liga e desliga o som de mensagem nova neste navegador. Ao ligar, toca uma vez como amostra. */
export function SoundToggle() {
  const on = useSoundOn();
  const label = on ? "Silenciar mensagens novas" : "Ligar o som de mensagens novas";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={() => {
        setSoundOn(!on);
        beep();
      }}
    >
      {on ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}
    </Button>
  );
}
