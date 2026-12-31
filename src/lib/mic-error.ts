// Falha ao abrir o microfone: quase sempre é bloqueio do navegador ou do computador, não permissão do Zapin.
export function micErrorText(e: unknown): { title: string; help: string } {
  const { name = "", message = "" } = (e ?? {}) as { name?: string; message?: string };
  if (name === "NotAllowedError" || name === "SecurityError") {
    if (/system/i.test(message)) {
      return {
        title: "O computador está bloqueando o microfone",
        help: "Nas configurações de privacidade do Windows ou do celular, permita que o navegador use o microfone e tente de novo.",
      };
    }
    return {
      title: "O navegador está bloqueando o microfone",
      help: "Clique no ícone ao lado do endereço do site, no alto da tela, mude Microfone para Permitir e tente de novo.",
    };
  }
  if (name === "NotFoundError") {
    return { title: "Nenhum microfone encontrado", help: "Conecte um microfone ou fone com microfone e tente de novo." };
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return { title: "O microfone está ocupado", help: "Feche outro programa que esteja usando o microfone, como uma chamada, e tente de novo." };
  }
  return { title: "Não foi possível usar o microfone", help: "Confira se ele está conectado e se este navegador permite gravar áudio." };
}
