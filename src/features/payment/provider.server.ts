/**
 * Prestataire de paiement en ligne du client, choisi sur Vercel avec PAYMENT_PROVIDER :
 * « bictorys » ou « paydunya » (par défaut, pour les clients installés avant Bictorys).
 */
export type PaymentProvider = "paydunya" | "bictorys";

export function activeProvider(): PaymentProvider {
  return (process.env["PAYMENT_PROVIDER"] ?? "").trim().toLowerCase() === "bictorys"
    ? "bictorys"
    : "paydunya";
}
