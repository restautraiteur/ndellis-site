import { isCheckoutUrl } from "./checkout-url";

/**
 * Bictorys (Wave, Orange Money, Free Money, carte). Mode « test » avec BICTORYS_MODE=test et les clés
 * de test, sinon réel. Clé secrète : BICTORYS_API_KEY ; secret du webhook : BICTORYS_WEBHOOK_SECRET.
 * Doc : https://docs.bictorys.com
 */
const isTestMode = () => (process.env["BICTORYS_MODE"] ?? "").toLowerCase() === "test";
const base = () =>
  isTestMode() ? "https://api.test.bictorys.com/pay/v1" : "https://api.bictorys.com/pay/v1";

/** Clé lue sur Vercel, sans espaces ni retours à la ligne collés par erreur. */
const key = (name: string) => (process.env[name] ?? "").trim();

/** Clé secrète Bictorys (nom attendu : BICTORYS_API_KEY ; « BICTORYS_API » accepté, saisi ainsi chez Ndelli's). */
const apiKey = () => key("BICTORYS_API_KEY") || key("BICTORYS_API");

export type PaymentStatus = "completed" | "pending" | "failed";

/** Ce que le paiement règle : une commande, ou un versement d'abonnement. */
export type PaymentTarget = { kind: "order" | "subscription"; id: string };

/** Référence envoyée à Bictorys et renvoyée telle quelle : elle désigne ce qu'il faut marquer payé. */
export function referenceOf(target: PaymentTarget) {
  return `${target.kind === "order" ? "order" : "subpay"}_${target.id}`;
}

export function targetOf(reference: string | null | undefined): PaymentTarget | null {
  const match = /^(order|subpay)_([0-9a-f-]{36})$/i.exec(reference ?? "");
  const [, kind, id] = match ?? [];
  if (!kind || !id) return null;
  return { kind: kind.toLowerCase() === "order" ? "order" : "subscription", id: id.toLowerCase() };
}

function normalizeStatus(status: unknown): PaymentStatus {
  const s = String(status ?? "").toLowerCase();
  if (s === "succeeded" || s === "authorized") return "completed";
  if (s === "failed" || s === "cancelled" || s === "canceled" || s === "reversed") return "failed";
  return "pending";
}

/** Numéro au format international (+221…) quand le client l'a saisi sans indicatif. */
function internationalPhone(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return undefined;
  return digits.length === 9 ? `+221${digits}` : `+${digits}`;
}

/**
 * Référence affichée chez Bictorys, en caractères simples : la doc prévoit une erreur « Invalid
 * paymentReference format » sans donner le format, et seules les commandes sans accent étaient passées.
 */
export function plainReference(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 _-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function createCharge(input: {
  amount: number;
  description: string;
  target: PaymentTarget;
  successUrl: string;
  errorUrl: string;
  customer?: { name?: string | null; phone?: string | null };
}) {
  if (!apiKey()) {
    // Diagnostic : noms (jamais les valeurs) des variables Bictorys visibles par le site.
    const seen = Object.keys(process.env)
      .filter((name) => /bictorys|payment_provider/i.test(name))
      .map((name) => `${name}${key(name) ? "" : " (vide)"}`)
      .join(", ");
    throw new Error(
      `Le paiement est momentanément indisponible. Contactez-nous pour finaliser votre commande. (code B1 · ${seen || "aucune variable Bictorys"})`,
    );
  }
  const post = (details: Record<string, unknown>) =>
    fetch(`${base()}/charges`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": apiKey() },
      body: JSON.stringify({
        amount: input.amount,
        currency: "XOF",
        country: "SN",
        merchantReference: referenceOf(input.target),
        successRedirectUrl: input.successUrl,
        errorRedirectUrl: input.errorUrl,
        ...details,
      }),
    });
  const read = async (r: Response) =>
    (await r.json().catch(() => null)) as {
      link?: string;
      redirectUrl?: string;
      title?: string;
      details?: string;
    } | null;

  let res = await post({
    paymentReference: plainReference(input.description),
    customerObject: {
      country: "SN",
      name: input.customer?.name?.trim() || undefined,
      phone: internationalPhone(input.customer?.phone),
    },
  });
  let json = await read(res);
  if (res.status === 400) {
    // Demande refusée (aucun paiement créé) : souvent une référence ou un numéro que Bictorys juge mal
    // écrit. Nouvel essai avec l'essentiel seulement ; `merchantReference` suffit à retrouver la commande.
    console.error("Bictorys charge refused, retrying without optional details", {
      title: json?.title,
      details: String(json?.details ?? "").slice(0, 250),
    });
    res = await post({});
    json = await read(res);
  }
  // 202 : page de paiement Bictorys (`link`) ; certaines réponses donnent `redirectUrl`.
  const url = isCheckoutUrl(json?.link) ? json!.link : json?.redirectUrl;
  if (!res.ok || !isCheckoutUrl(url)) {
    console.error("Bictorys charge rejected", {
      status: res.status,
      title: json?.title,
      details: String(json?.details ?? "").slice(0, 250),
    });
    // Clé refusée (mauvaise clé, ou clé réelle en mode test et inversement) : on le dit, sans l'afficher.
    throw new Error(
      res.status === 401 || res.status === 403
        ? `Le paiement n'a pas pu démarrer : configuration Bictorys incorrecte (${res.status}, mode ${isTestMode() ? "test" : "réel"}). Votre panier est conservé.`
        : `Le paiement n'a pas pu démarrer (Bictorys ${res.status}${json?.title ? ` · ${String(json.title).slice(0, 80)}` : ""}). Votre panier est conservé ; réessayez ou contactez-nous.`,
    );
  }
  return { url };
}

/** Transaction relue chez Bictorys (le webhook n'est jamais cru sur parole), ou null si indisponible. */
export async function getTransaction(transactionId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(transactionId)) return null;
  const res = await fetch(`${base()}/transactions/${transactionId}`, {
    headers: { "X-API-Key": apiKey() },
  }).catch(() => null);
  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as {
    status?: string;
    amount?: number | string;
    merchantFees?: number | string;
    currency?: string;
    merchantReference?: string;
  } | null;
  if (!json) return null;
  return {
    status: normalizeStatus(json.status),
    // Montant de la transaction net des frais du restaurant : on les rajoute pour comparer au dû.
    amount: Number(json.amount ?? 0) + Number(json.merchantFees ?? 0),
    currency: json.currency ?? null,
    reference: json.merchantReference ?? null,
  };
}

export { normalizeStatus };

/**
 * Applique le résultat d'un paiement à la commande ou au versement d'abonnement désigné par la
 * référence. Un montant inférieur à celui attendu n'est pas accepté. Renvoie le statut enregistré.
 */
export async function applyPaymentResult(
  reference: string | null | undefined,
  status: PaymentStatus,
  amount: number,
  transactionId?: string | null,
): Promise<PaymentStatus | "introuvable"> {
  const target = targetOf(reference);
  if (!target) return "introuvable";
  const { supabaseAdmin } = await import("@core/integrations/supabase/client.server");

  if (target.kind === "order") {
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, order_type, total, deposit_required, payment_status")
      .eq("id", target.id)
      .maybeSingle();
    if (!order) return "introuvable";
    if (order.payment_status === "paye" || order.payment_status === "acompte_paye")
      return "completed";
    const due = order.order_type === "precommande" ? order.deposit_required : order.total;
    if (status === "completed") {
      if (amount < due) {
        console.error("Bictorys amount below the amount due", { orderId: order.id, amount, due });
        return "pending";
      }
      await supabaseAdmin
        .from("orders")
        .update({
          // Précommande réglée en entier (jus seuls, petit plat) : « payé », pas « acompte ».
          payment_status:
            order.order_type === "precommande" && due < order.total ? "acompte_paye" : "paye",
          // Les frais éventuels payés par le client ne comptent pas dans la commande
          paid_amount: due,
          payment_method: "bictorys",
          ...(transactionId ? { payment_reference: transactionId } : {}),
        })
        .eq("id", order.id);
      // Payée en ligne : la commande est confirmée d'office (la gérante n'a rien à valider).
      await supabaseAdmin
        .from("orders")
        .update({ status: "confirmee" })
        .eq("id", order.id)
        .eq("status", "nouvelle");
      return "completed";
    }
    if (status === "failed" && order.payment_status === "en_attente_paiement") {
      await supabaseAdmin
        .from("orders")
        .update({ payment_status: "echec_paiement" })
        .eq("id", order.id);
    }
    return status;
  }

  const { data: payment } = await supabaseAdmin
    .from("subscription_payments")
    .select("id, status, amount")
    .eq("id", target.id)
    .maybeSingle();
  if (!payment) return "introuvable";
  if (payment.status === "paye") return "completed";
  if (status === "completed") {
    if (amount < payment.amount) {
      console.error("Bictorys amount below the subscription payment", { id: payment.id, amount });
      return "pending";
    }
    // Le déclencheur de la base met à jour l'abonnement (montant payé, confirmation).
    await supabaseAdmin
      .from("subscription_payments")
      .update({ status: "paye" })
      .eq("id", payment.id);
    return "completed";
  }
  if (status === "failed") {
    await supabaseAdmin
      .from("subscription_payments")
      .update({ status: "echec" })
      .eq("id", payment.id);
  }
  return status;
}

/** Statut enregistré pour une référence (page de retour, avant ou après le webhook). */
export async function recordedStatus(reference: string): Promise<PaymentStatus | "introuvable"> {
  const target = targetOf(reference);
  if (!target) return "introuvable";
  const { supabaseAdmin } = await import("@core/integrations/supabase/client.server");
  if (target.kind === "order") {
    const { data } = await supabaseAdmin
      .from("orders")
      .select("payment_status")
      .eq("id", target.id)
      .maybeSingle();
    if (!data) return "introuvable";
    if (data.payment_status === "paye" || data.payment_status === "acompte_paye")
      return "completed";
    return data.payment_status === "echec_paiement" ? "failed" : "pending";
  }
  const { data } = await supabaseAdmin
    .from("subscription_payments")
    .select("status")
    .eq("id", target.id)
    .maybeSingle();
  if (!data) return "introuvable";
  return data.status === "paye" ? "completed" : data.status === "echec" ? "failed" : "pending";
}
