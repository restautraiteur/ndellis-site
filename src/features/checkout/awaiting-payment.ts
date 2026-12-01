import type { CartItem } from "@/features/cart/cart-context";

/**
 * Commande créée mais pas encore payée : le client est parti sur la page de paiement. Gardée sur l'appareil
 * (aucune donnée personnelle) pour reprendre le paiement s'il revient en arrière, et pour vider le panier une
 * fois le paiement reçu, pas avant.
 */
export type AwaitingPayment = {
  orderId: string;
  reference: string;
  /** Somme à payer en ligne. */
  now: number;
  /** Somme à compléter à la livraison (précommande). */
  later: number;
  /** Panier au moment du paiement. */
  cart: string;
  at: number;
};

const KEY = "traiteur.awaiting_payment";
const MAX_AGE_MS = 3 * 60 * 60 * 1000;

export const cartKey = (items: CartItem[]) =>
  items
    .map((i) => `${i.id}x${i.quantity}`)
    .sort()
    .join("|");

export function readAwaiting(): AwaitingPayment | null {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? "null") as AwaitingPayment | null;
    return value?.orderId && Date.now() - value.at < MAX_AGE_MS ? value : null;
  } catch {
    return null;
  }
}

export function saveAwaiting(value: AwaitingPayment) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    /* stockage bloqué : le paiement continue quand même */
  }
}

export function clearAwaiting() {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem("traiteur.pending_payment");
    sessionStorage.removeItem(FORM_KEY);
  } catch {
    /* rien à faire */
  }
}

/** Coordonnées déjà saisies (cet onglet seulement), pour ne pas les retaper au retour. */
const FORM_KEY = "traiteur.checkout_form";

export type SavedCheckout = {
  form: Record<string, string>;
  zoneId: string;
  wantsCompany: boolean;
  companyId: string;
  juiceDate: string;
};

export function saveCheckout(value: SavedCheckout) {
  try {
    sessionStorage.setItem(FORM_KEY, JSON.stringify(value));
  } catch {
    /* rien à faire */
  }
}

export function readCheckout(): SavedCheckout | null {
  try {
    return JSON.parse(sessionStorage.getItem(FORM_KEY) ?? "null") as SavedCheckout | null;
  } catch {
    return null;
  }
}
