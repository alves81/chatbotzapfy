/** Janela com algo digitado: clicar fora não fecha. Esc, "x" e Cancelar continuam fechando. */
export const keepIfDirty = (dirty: boolean) => ({
  onInteractOutside: (e: { preventDefault: () => void }) => {
    if (dirty) e.preventDefault();
  },
});
