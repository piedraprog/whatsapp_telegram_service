/**
 * Resuelve sintaxis spintax `{opción1|opción2|opción3}` eligiendo una variante aleatoria.
 * Se debe llamar al momento del envío (en el processor), no al encolar, para que
 * cada destinatario reciba una variante distinta del mismo template.
 */
export function resolveSpintax(text: string): string {
  return text.replace(/\{([^}]+)\}/g, (_, options) => {
    const choices = options.split('|');
    return choices[Math.floor(Math.random() * choices.length)];
  });
}
