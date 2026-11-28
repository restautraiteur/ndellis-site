/** Moyens de paiement en ligne proposés aux clients (PayDunya comme Bictorys). */
export const ONLINE_PAYMENT_METHODS = "Wave, Orange Money, Free Money ou carte bancaire";

/**
 * Page de paiement renvoyée par le serveur : seulement PayDunya ou Bictorys, jamais un autre site
 * (le navigateur y est envoyé tel quel).
 */
export function isCheckoutUrl(url: string | undefined | null): url is string {
  return !!url && /^https:\/\/([a-z0-9-]+\.)*(paydunya|bictorys)\.com\//.test(url);
}
