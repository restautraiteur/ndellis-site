import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@ui/components/ui/button";
import { formatPrice } from "@core/lib/format";
import { useCart } from "@/features/cart/cart-context";
import { isCheckoutUrl } from "@/features/payment/checkout-url";
import { checkPayment, startPayment } from "@/features/payment/paydunya.functions";
import { cartKey, clearAwaiting, readAwaiting, type AwaitingPayment } from "./awaiting-payment";

/** Le client est revenu de la page de paiement sans payer : sa commande l'attend, il reprend d'un clic. */
export function AwaitingPaymentBanner() {
  const navigate = useNavigate();
  const { items, clear } = useCart();
  const check = useServerFn(checkPayment);
  const pay = useServerFn(startPayment);
  const [order, setOrder] = useState<AwaitingPayment | null>(null);
  const [busy, setBusy] = useState(false);

  const paid = useCallback(
    (o: AwaitingPayment) => {
      clearAwaiting();
      clear();
      setOrder(null);
      void navigate({ href: `/confirmation?token=order_${o.orderId}` });
    },
    [clear, navigate],
  );

  const verify = useCallback(
    async (o: AwaitingPayment) => {
      const r = await check({ data: { token: `order_${o.orderId}` } }).catch(() => null);
      if (r?.status === "completed") paid(o);
      else if (r?.status === "introuvable") {
        clearAwaiting();
        setOrder(null);
      }
      return r?.status ?? null;
    },
    [check, paid],
  );

  // À l'arrivée, et au retour en arrière depuis la page de paiement (page remise telle quelle par le navigateur).
  useEffect(() => {
    const refresh = () => {
      const o = readAwaiting();
      setOrder(o);
      setBusy(false);
      if (o) void verify(o);
    };
    refresh();
    const onShow = (e: PageTransitionEvent) => e.persisted && refresh();
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [verify]);

  // Panier modifié depuis : ce n'est plus la même commande.
  if (!order || (items.length > 0 && cartKey(items) !== order.cart)) return null;

  async function resume(o: AwaitingPayment) {
    setBusy(true);
    try {
      const { url } = await pay({ data: { orderId: o.orderId } });
      if (!isCheckoutUrl(url)) throw new Error("Lien de paiement invalide. Réessayez.");
      window.location.href = url;
    } catch (e) {
      setBusy(false);
      const message = e instanceof Error ? e.message : "Réessayez.";
      if (message.includes("déjà payée")) return paid(o);
      if (message.includes("annulée")) {
        clearAwaiting();
        setOrder(null);
      }
      toast.error(message);
    }
  }

  return (
    <section
      role="status"
      className="surface-card mb-6 space-y-3 border-2 border-amber-400 p-5 text-sm"
    >
      <p className="font-display text-lg font-bold">
        Commande {order.reference} : paiement non terminé
      </p>
      <p>Votre commande n'est pas confirmée tant que le paiement n'est pas fait.</p>
      <dl className="space-y-1">
        <div className="flex justify-between gap-3 font-semibold">
          <dt>À payer maintenant</dt>
          <dd>{formatPrice(order.now)}</dd>
        </div>
        {order.later > 0 && (
          <div className="flex justify-between gap-3 font-semibold">
            <dt>À compléter à la livraison</dt>
            <dd>{formatPrice(order.later)}</dd>
          </div>
        )}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void resume(order)}>
          {busy ? "Un instant…" : `Payer ${formatPrice(order.now)}`}
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const status = await verify(order);
            setBusy(false);
            if (status !== "completed")
              toast.info(
                "Paiement pas encore reçu. Si vous avez été débité, ne payez pas deux fois.",
              );
          }}
        >
          J'ai déjà payé
        </Button>
      </div>
    </section>
  );
}
