import type { ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Botão "Como funciona" com passos curtos, para telas que pedem contexto antes do primeiro uso. */
export function HowItWorks({ title, steps, note }: { title: string; steps: ReactNode[]; note?: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <CircleHelp className="mr-1.5 h-4 w-4" /> Como funciona
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 text-sm">
        <p className="font-semibold">{title}</p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground">
          {steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
        {note && <p className="mt-3 border-t pt-2 text-xs text-muted-foreground">{note}</p>}
      </PopoverContent>
    </Popover>
  );
}
