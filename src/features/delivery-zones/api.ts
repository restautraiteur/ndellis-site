import { queryOptions } from "@tanstack/react-query";
import { db, run } from "@core/lib/db";

/** Zone de livraison réglée par le gérant : frais payés au livreur, à la réception. */
export type DeliveryZone = { id: string; name: string; fee: number };

export const deliveryZonesQuery = () =>
  queryOptions({
    queryKey: ["delivery_zones"],
    queryFn: () =>
      run<DeliveryZone[]>(
        db
          .from("delivery_zones")
          .select("id, name, fee")
          .eq("active", true)
          .order("sort_order")
          .order("name"),
      ),
    staleTime: 5 * 60_000,
  });

/**
 * Estimation des frais : une livraison par jour de livraison du panier (les jus partent avec le
 * premier jour). Les jours couverts par un abonnement « livraison incluse » sont offerts. Même calcul
 * que la fonction `place_order` de la base.
 */
export function estimateDelivery(
  fee: number,
  menuDays: string[],
  freeDays: string[] = [],
): { deliveries: number; amount: number } {
  const days = new Set(menuDays);
  const deliveries = days.size === 0 ? 1 : [...days].filter((d) => !freeDays.includes(d)).length;
  return { deliveries, amount: deliveries * fee };
}

/** Entreprise livrée : le client choisit son logo, l'adresse et les frais sont déjà connus. */
export type DeliveryCompany = {
  id: string;
  name: string;
  logo_url: string | null;
  address: string;
  fee: number;
};

export const deliveryCompaniesQuery = () =>
  queryOptions({
    queryKey: ["delivery_companies"],
    queryFn: () =>
      run<DeliveryCompany[]>(
        db
          .from("delivery_companies")
          .select("id, name, logo_url, address, fee")
          .eq("active", true)
          .order("sort_order")
          .order("name"),
      ),
    staleTime: 5 * 60_000,
    retry: 1,
  });
