import { queryOptions, useQuery } from "@tanstack/react-query";
import { db, run, runAll } from "@core/lib/db";
import { nowTime, todayISO } from "@core/lib/format";

export type ProductState = "disponible" | "epuise" | "ferme" | "desactive" | "jour_ferme";

export type MenuRow = {
  day_product_id: string;
  day_id: string;
  day_date: string;
  day_open: boolean;
  week_id: string;
  start_date: string;
  end_date: string;
  product_id: string;
  name: string;
  description: string | null;
  photo_url: string | null;
  category: string;
  price: number;
  stock_initial: number;
  stock_reserved: number;
  stock_left: number;
  open_time: string;
  close_time: string;
  is_active: boolean;
  state: ProductState;
  /** Type de cuisine du plat (sénégalaise, marocaine…), s'il est renseigné. */
  dish_category: string | null;
};

export const publicMenuQuery = () =>
  queryOptions({
    queryKey: ["menu", "public"],
    queryFn: () =>
      run<MenuRow[]>(
        db.from("menu_view").select("*").gte("day_date", todayISO()).order("day_date"),
      ),
    refetchInterval: 60_000,
  });

export const adminMenuQuery = () =>
  queryOptions({
    queryKey: ["menu", "admin"],
    queryFn: () =>
      runAll<MenuRow>(() =>
        db.from("menu_view").select("*").order("day_date").order("day_product_id"),
      ),
  });

/**
 * Jour de service : le prochain jour ouvert du menu à partir d'aujourd'hui (même règle que la base).
 * Commander pour ce jour-là = commande du jour, payée en entier (ex. le dimanche pour le lundi) ;
 * les jours suivants sont des précommandes avec acompte.
 */
export function serviceDayOf(rows: MenuRow[], today: string) {
  const open = rows
    .filter((r) => r.day_open && r.is_active && r.day_date >= today)
    .map((r) => r.day_date)
    .sort();
  return open[0] ?? today;
}

/** Heure limite utilisée si la journée n'a pas la sienne (même valeur que dans la base). */
const DEFAULT_CLOSE_TIME = "16:00:00";

/** Heure limite du jour si elle est dépassée (plus de commande pour aujourd'hui), sinon null. */
export function closedTodayAt(rows: MenuRow[], today: string): string | null {
  if (serviceDayOf(rows, today) !== today) return null;
  const close =
    rows
      .filter((r) => r.day_date === today && r.day_open)
      .map((r) => r.close_time)
      .sort()
      .pop() ?? DEFAULT_CLOSE_TIME;
  return nowTime() >= close ? close : null;
}

export function useServiceDay() {
  const { data } = useQuery(publicMenuQuery());
  return serviceDayOf(data ?? [], todayISO());
}
