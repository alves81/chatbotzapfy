// Padrão de 12 cores de fibras/tubos usado pelos técnicos de provedor (ordem do código).
// As filas usam essas cores; o nome da fila sempre acompanha a cor.
export const FIBER_COLORS = [
  { name: "Azul", hex: "#1e5bb8" },
  { name: "Laranja", hex: "#f07d1a" },
  { name: "Verde", hex: "#2e9e4f" },
  { name: "Marrom", hex: "#7a4b2a" },
  { name: "Cinza", hex: "#8a9399" },
  { name: "Branco", hex: "#e8eae6" },
  { name: "Vermelho", hex: "#d7262f" },
  { name: "Preto", hex: "#2b2f33" },
  { name: "Amarelo", hex: "#e9c21b" },
  { name: "Violeta", hex: "#7b4fb0" },
  { name: "Rosa", hex: "#e07aa0" },
  { name: "Água", hex: "#2bb3c0" },
] as const;

/** Cor da fibra pela posição (repete após a 12ª). */
export function fiberColor(index: number): string {
  return FIBER_COLORS[((index % 12) + 12) % 12].hex;
}

/** Cor de texto legível sobre um fundo (preto ou branco pela luminância relativa). */
export function readableOn(hex: string): "#1c1f22" | "#ffffff" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contraste com branco vs. com a tinta escura: escolhe o maior.
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.0638) ? "#ffffff" : "#1c1f22";
}
