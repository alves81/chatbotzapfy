import { cn } from "@/lib/utils";

/** Marca do Zapin: corte de um cabo, com tubos nas cores das fibras. */
export function ZapinMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("h-8 w-8", className)}>
      <circle cx="16" cy="16" r="15" fill="#2b2f33" />
      <circle cx="16" cy="9.5" r="4.2" fill="#1e5bb8" />
      <circle cx="22.2" cy="20" r="4.2" fill="#f07d1a" />
      <circle cx="9.8" cy="20" r="4.2" fill="#2e9e4f" />
      <circle cx="16" cy="16.5" r="1.6" fill="#e8eae6" />
    </svg>
  );
}
