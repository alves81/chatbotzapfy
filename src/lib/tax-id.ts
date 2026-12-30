/** CPF ou CNPJ com pontuação; o que não tiver 11 ou 14 números volta como foi digitado. */
export function formatTaxId(value: string): string {
  const d = value.replace(/\D/g, "");
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return value.trim();
}
