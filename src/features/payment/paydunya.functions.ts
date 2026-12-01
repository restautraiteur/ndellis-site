import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const startPayment = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@core/integrations/supabase/client.server");
    const { createInvoice, requestOrigin } = await import("./paydunya.server");
    const { activeProvider } = await import("./provider.server");
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        "id, reference, status, total, order_type, deposit_required, payment_status, first_name, last_name, phone",
      )
      .eq("id", data.orderId)
      .maybeSingle();
    if (error || !order) throw new Error("Commande introuvable.");
    if (order.status === "annulee")
      throw new Error("Cette commande a été annulée. Refaites-la depuis le menu.");
    if (order.payment_status === "paye" || order.payment_status === "acompte_paye")
      throw new Error("Cette commande est déjà payée.");
    const amount = order.order_type === "precommande" ? order.deposit_required : order.total;
    const origin = requestOrigin();
    const description =
      order.order_type === "precommande"
        ? `Acompte ${order.reference}`
        : `Commande ${order.reference}`;
    if (activeProvider() === "bictorys") {
      const { createCharge, referenceOf } = await import("./bictorys.server");
      const target = { kind: "order", id: order.id } as const;
      // Au retour, la page de confirmation reçoit la référence dans `token` (comme avec PayDunya).
      // Page de paiement impossible à ouvrir : la commande est « Paiement échoué », jamais prise pour payée.
      // Au nouvel essai réussi, elle redevient « Paiement en attente ».
      const mark = (from: string, to: string) =>
        supabaseAdmin
          .from("orders")
          .update({ payment_status: to })
          .eq("id", order.id)
          .eq("payment_status", from);
      try {
        const charge = await createCharge({
          amount,
          description,
          target,
          successUrl: `${origin}/confirmation?token=${referenceOf(target)}`,
          errorUrl: `${origin}/commande?paiement=annule`,
          customer: { name: `${order.first_name} ${order.last_name}`, phone: order.phone },
        });
        await mark("echec_paiement", "en_attente_paiement");
        return charge;
      } catch (e) {
        await mark("en_attente_paiement", "echec_paiement");
        throw e;
      }
    }
    const invoice = await createInvoice({ amount, orderId: order.id, origin, description });
    const { error: saveError } = await supabaseAdmin
      .from("orders")
      .update({ paydunya_token: invoice.token })
      .eq("id", order.id);
    if (saveError)
      throw new Error("Le paiement n'a pas pu être associé à votre commande. Réessayez.");
    return { url: invoice.url };
  });

/** Paiement en ligne d'un abonnement : premier versement (total ou moitié) puis solde. */
export const startSubscriptionPayment = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ subscriptionId: z.string().uuid(), pin: z.string().regex(/^\d{4}$/) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@core/integrations/supabase/client.server");
    const { createInvoice, requestOrigin } = await import("./paydunya.server");
    const { activeProvider } = await import("./provider.server");
    const provider = activeProvider();
    const { data: sub, error } = await supabaseAdmin
      .from("subscriptions")
      .select(
        "id, plan_name, price, amount_paid, payment_choice, pin, pin_failures, status, customer_name, phone",
      )
      .eq("id", data.subscriptionId)
      .maybeSingle();
    if (error || !sub || sub.status === "annulee") throw new Error("Abonnement introuvable.");
    if (sub.pin_failures >= 5)
      throw new Error("Code bloqué après trop d'essais. Contactez le restaurant.");
    if (sub.pin !== data.pin) {
      await supabaseAdmin
        .from("subscriptions")
        .update({ pin_failures: sub.pin_failures + 1 })
        .eq("id", sub.id);
      throw new Error("Code abonné incorrect.");
    }
    const balance = sub.price - sub.amount_paid;
    if (balance <= 0) throw new Error("Cet abonnement est déjà réglé.");
    const amount =
      sub.amount_paid === 0 && sub.payment_choice === "moitie" ? Math.ceil(sub.price / 2) : balance;
    const { data: payment, error: insertError } = await supabaseAdmin
      .from("subscription_payments")
      .insert({ subscription_id: sub.id, amount, method: provider, status: "en_attente" })
      .select("id")
      .single();
    if (insertError || !payment) throw new Error("Le paiement n'a pas pu démarrer. Réessayez.");
    const description = `Abonnement ${sub.plan_name}${amount < balance ? " (acompte)" : ""}`;
    if (provider === "bictorys") {
      const { createCharge, referenceOf } = await import("./bictorys.server");
      const target = { kind: "subscription", id: payment.id } as const;
      const origin = requestOrigin();
      return createCharge({
        amount,
        description,
        target,
        successUrl: `${origin}/abonnement?token=${referenceOf(target)}`,
        errorUrl: `${origin}/abonnement?paiement=annule#suivi`,
        customer: { name: sub.customer_name, phone: sub.phone },
      });
    }
    const invoice = await createInvoice({
      amount,
      subscriptionPaymentId: payment.id,
      origin: requestOrigin(),
      description,
      cancelPath: "/abonnement?paiement=annule#suivi",
      returnPath: "/abonnement",
    });
    await supabaseAdmin
      .from("subscription_payments")
      .update({ paydunya_token: invoice.token })
      .eq("id", payment.id);
    return { url: invoice.url };
  });

export const checkPayment = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ token: z.string().min(4).max(100) }).parse(d))
  .handler(async ({ data }) => {
    const { targetOf, recordedStatus } = await import("./bictorys.server");
    if (!targetOf(data.token)) {
      const { syncPayment } = await import("./paydunya.server");
      return syncPayment(data.token);
    }
    // Bictorys : la confirmation arrive par le webhook, parfois quelques secondes après le retour
    // du client. On attend un peu avant de répondre « en attente ».
    let status = await recordedStatus(data.token);
    for (let i = 0; i < 4 && status === "pending"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      status = await recordedStatus(data.token);
    }
    return { status };
  });
