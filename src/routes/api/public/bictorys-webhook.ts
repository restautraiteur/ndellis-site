import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "crypto";

/** Secret du webhook comparé en temps constant (Bictorys l'envoie tel quel dans X-Secret-Key). */
function validSecret(received: string | null) {
  const expected = (process.env["BICTORYS_WEBHOOK_SECRET"] ?? "").trim();
  if (!expected || !received) return false;
  const a = Buffer.from(received.trim());
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Notification de paiement Bictorys (adresse à déclarer dans Bictorys > Développeurs > Webhooks).
 * La transaction est relue chez Bictorys quand c'est possible ; sinon le contenu de la notification,
 * authentifiée par le secret, est utilisé.
 */
export const Route = createFileRoute("/api/public/bictorys-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!validSecret(request.headers.get("x-secret-key"))) {
          return new Response("Invalid", { status: 401 });
        }
        const payload = (await request.json().catch(() => null)) as {
          id?: string;
          status?: string;
          amount?: number | string;
          currency?: string;
          merchantReference?: string;
        } | null;
        if (!payload?.merchantReference) return new Response("ok");

        const { applyPaymentResult, getTransaction, normalizeStatus } =
          await import("@/features/payment/bictorys.server");
        const tx = payload.id ? await getTransaction(payload.id) : null;
        if (tx && tx.reference && tx.reference !== payload.merchantReference) {
          console.error("Bictorys webhook reference mismatch", { id: payload.id });
          return new Response("ok");
        }
        const currency = (tx?.currency ?? payload.currency ?? "XOF").toUpperCase();
        if (currency !== "XOF") {
          console.error("Bictorys webhook unexpected currency", { id: payload.id, currency });
          return new Response("ok");
        }
        // Relecture prioritaire, sauf si elle n'est pas encore à jour (« en attente »).
        const status = tx && tx.status !== "pending" ? tx.status : normalizeStatus(payload.status);
        const amount = Math.max(tx?.amount ?? 0, Number(payload.amount ?? 0));
        await applyPaymentResult(payload.merchantReference, status, amount, payload.id ?? null);
        return new Response("ok");
      },
    },
  },
});
