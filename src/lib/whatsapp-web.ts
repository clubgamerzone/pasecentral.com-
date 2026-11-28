export function whatsappWebUrl(title: string, ticketUrl?: string) {
  const url = new URL("https://web.whatsapp.com/send");
  const text = [
    `Entradas · ${title}`,
    ticketUrl
      ? `Consulta tus entradas: ${ticketUrl}`
      : "Entradas de Pase Central.",
    "Cada QR admite un solo ingreso. Comparte estas entradas solo con quien las utilizará.",
  ].join("\n\n");
  url.searchParams.set("text", text);
  return url.href;
}
