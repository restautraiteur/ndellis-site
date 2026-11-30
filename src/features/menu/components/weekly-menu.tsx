import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { Skeleton } from "@ui/components/ui/skeleton";
import { closedTodayAt, publicMenuQuery, serviceDayOf } from "@core/domain/menu/api";
import { formatTime, todayISO, weekdayLabel } from "@core/lib/format";
import { cn } from "@core/lib/utils";
import { ProductSection } from "@/features/menu/components/product-section";
import { SectionPill } from "@/components/section-pill";

const MONTHS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];
const MONTHS_LONG = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];
// Défilement automatique des jours (aperçu de la semaine) tant que le visiteur n'a pas interagi.
const AUTO_MS = 6000;

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dayNum = (iso: string) => Number(iso.slice(8, 10));
const monthIdx = (iso: string) => Number(iso.slice(5, 7)) - 1;

export function WeeklyMenu() {
  const { data, isLoading } = useQuery(publicMenuQuery());
  const [activeDay, setActiveDay] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);
  const [visible, setVisible] = useState(false);
  const [tick, setTick] = useState(0);
  const sectionRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dayRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const allRows = useMemo(() => data ?? [], [data]);
  const today = todayISO();
  const serviceDay = serviceDayOf(allRows, today);
  const closedAt = closedTodayAt(allRows, today);
  // Après l'heure limite, le menu du jour laisse la place au suivant (gardé s'il n'y en a pas encore).
  const hideToday = closedAt !== null && allRows.some((r) => r.day_date > today && r.day_open);
  const rows = useMemo(
    () => (hideToday ? allRows.filter((r) => r.day_date > today) : allRows),
    [allRows, hideToday, today],
  );

  // Jours affichés : du lundi au vendredi de la semaine du premier menu publié (jours sans menu compris),
  // plus les autres jours qui ont un menu.
  const menuDays = useMemo(() => new Set(rows.map((r) => r.day_date)), [rows]);
  const days = useMemo(() => {
    const sorted = [...menuDays].sort();
    if (sorted.length === 0) return [];
    const first = sorted[0]!;
    const monday = addDays(first, -((new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7));
    // Deux semaines de jours ouvrés (lundi → vendredi), à faire défiler.
    const week = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11]
      .map((k) => addDays(monday, k))
      .filter((d) => (hideToday ? d > today : d >= today));
    return [...new Set([...week, ...sorted])].sort();
  }, [menuDays, today, hideToday]);
  const withMenu = useMemo(() => days.filter((d) => menuDays.has(d)), [days, menuDays]);
  const currentDay =
    activeDay && days.includes(activeDay) ? activeDay : (withMenu[0] ?? days[0] ?? null);
  const plats = rows.filter((r) => r.day_date === currentDay && r.category === "plat");
  const closeTime = plats[0]?.close_time;

  // Le défilement automatique ne tourne que quand la section est à l'écran.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), {
      threshold: 0.35,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) setAuto(false);
  }, []);
  useEffect(() => {
    if (!auto || !visible || withMenu.length < 2 || !currentDay) return;
    const id = window.setTimeout(() => {
      const i = withMenu.indexOf(currentDay);
      setActiveDay(withMenu[(i + 1) % withMenu.length] ?? null);
      setTick((t) => t + 1);
    }, AUTO_MS);
    return () => window.clearTimeout(id);
  }, [auto, visible, withMenu, currentDay, tick]);
  const stopAuto = () => setAuto(false);

  // Rangée des jours défilable : fondus et flèches selon ce qui reste à voir de chaque côté.
  const [edges, setEdges] = useState({ left: false, right: false });
  const updateEdges = () => {
    const bar = scrollRef.current;
    if (!bar) return;
    setEdges({
      left: bar.scrollLeft > 4,
      right: bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 4,
    });
  };
  useEffect(() => {
    updateEdges();
    window.addEventListener("resize", updateEdges);
    return () => window.removeEventListener("resize", updateEdges);
  }, [days.length]);
  const scrollDays = (dir: -1 | 1) => {
    stopAuto();
    scrollRef.current?.scrollBy({ left: dir * 240, behavior: "smooth" });
  };

  useEffect(() => {
    if (currentDay && scrollRef.current) {
      const btn = dayRefs.current.get(currentDay);
      const bar = scrollRef.current;
      if (btn) {
        // Centre le bouton du jour dans sa barre seulement (scrollIntoView ferait défiler la page).
        const offset = btn.getBoundingClientRect().left - bar.getBoundingClientRect().left;
        bar.scrollTo({
          left: bar.scrollLeft + offset - bar.clientWidth / 2 + btn.clientWidth / 2,
          behavior: "smooth",
        });
      }
    }
  }, [currentDay]);

  const status = !currentDay
    ? ""
    : currentDay === today
      ? "Menu du jour"
      : currentDay <= serviceDay
        ? "À commander"
        : "En précommande";

  return (
    <div id="menu" ref={sectionRef} className="relative scroll-mt-24 overflow-hidden">
      <main
        className="relative mx-auto max-w-6xl px-4 py-10"
        onPointerDown={stopAuto}
        onFocusCapture={stopAuto}
      >
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-64 rounded-xl" />
            ))}
          </div>
        ) : days.length === 0 ? (
          <div className="surface-card p-10 text-center">
            <h2 data-reveal="up" data-reveal-delay="80" className="font-display text-xl font-bold">
              Menu bientôt disponible
            </h2>
            <p
              data-reveal="up"
              data-reveal-delay="180"
              className="mt-2 text-sm text-muted-foreground"
            >
              Le menu de la semaine sera publié prochainement. Revenez dimanche !
            </p>
          </div>
        ) : (
          <>
            <div className="no-print mb-8">
              <SectionPill>{menuDays.size > 7 ? "Menu du mois" : "Menu de la semaine"}</SectionPill>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                <h2
                  data-reveal="up"
                  data-reveal-delay="80"
                  className="font-display text-4xl font-bold uppercase leading-none tracking-tight text-primary sm:text-6xl"
                >
                  {menuDays.size > 7 ? "Au menu ce mois-ci" : "Au menu cette semaine"}
                </h2>
                <Link
                  to="/menus"
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-primary shadow-sm transition-colors hover:border-accent hover:text-accent"
                >
                  <CalendarDays className="size-4" /> Voir tous les menus du mois
                </Link>
              </div>

              {/* jours : du lundi au vendredi, à faire défiler */}
              <div className="relative -mx-4 mt-6 sm:mx-0">
                {edges.left && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-background to-transparent"
                  />
                )}
                {edges.right && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 z-10 w-14 bg-gradient-to-l from-background to-transparent"
                  />
                )}
                {edges.left && (
                  <button
                    type="button"
                    aria-label="Jours précédents"
                    onClick={() => scrollDays(-1)}
                    className="absolute left-1 top-1/2 z-20 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-primary shadow-md sm:flex"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                )}
                {edges.right && (
                  <button
                    type="button"
                    aria-label="Jours suivants"
                    onClick={() => scrollDays(1)}
                    className="absolute right-1 top-1/2 z-20 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-primary shadow-md sm:flex"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                )}
                <div
                  ref={scrollRef}
                  role="tablist"
                  aria-label="Jours du menu"
                  onScroll={updateEdges}
                  onTouchStart={stopAuto}
                  className="flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto scroll-smooth px-4 pb-2 pt-1 scrollbar-hide [-webkit-overflow-scrolling:touch]"
                >
                  {days.map((day) => {
                    const active = day === currentDay;
                    const hasMenu = menuDays.has(day);
                    return (
                      <button
                        key={day}
                        ref={(el) => {
                          if (el) dayRefs.current.set(day, el);
                        }}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          stopAuto();
                          setActiveDay(day);
                        }}
                        className={cn(
                          "relative flex w-[4.5rem] shrink-0 snap-start flex-col items-center overflow-hidden rounded-2xl border py-2.5 transition-all",
                          active
                            ? "border-accent bg-accent text-accent-foreground shadow-warm"
                            : "border-border bg-card text-primary hover:border-accent hover:text-accent",
                          !hasMenu && !active && "opacity-55",
                        )}
                      >
                        <span className="text-[11px] font-bold uppercase tracking-wider">
                          {weekdayLabel(day).slice(0, 3)}
                        </span>
                        <span className="font-display text-2xl font-bold leading-tight">
                          {dayNum(day)}
                        </span>
                        <span className="text-[10px] font-medium opacity-80">
                          {MONTHS[monthIdx(day)]}
                        </span>
                        {day === today && (
                          <span
                            className="absolute right-2 top-2 size-1.5 rounded-full bg-current"
                            aria-label="Aujourd'hui"
                          />
                        )}
                        {/* avance du défilement automatique */}
                        {active && auto && visible && withMenu.length > 1 && (
                          <span
                            key={`${day}-${tick}`}
                            aria-hidden="true"
                            className="menu-auto-progress absolute inset-x-0 bottom-0 h-1 origin-left bg-accent-foreground/70"
                            style={{ animationDuration: `${AUTO_MS}ms` }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {currentDay && (
              <div key={currentDay} className="menu-day-in">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-warm">
                      <span className="font-display text-3xl font-bold leading-none">
                        {dayNum(currentDay)}
                      </span>
                      <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest opacity-85">
                        {MONTHS[monthIdx(currentDay)]}
                      </span>
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.22em] text-accent">
                        {status}
                      </p>
                      <p className="font-display text-2xl font-semibold text-foreground sm:text-3xl">
                        {weekdayLabel(currentDay)}{" "}
                        <span className="text-muted-foreground">
                          {dayNum(currentDay)} {MONTHS_LONG[monthIdx(currentDay)]}
                        </span>
                      </p>
                    </div>
                  </div>
                  {closeTime && plats.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3.5 py-1.5 text-xs font-semibold text-secondary-foreground">
                      <Clock className="size-3.5" aria-hidden="true" />
                      {closedAt && currentDay === today
                        ? `Commandes fermées depuis ${formatTime(closedAt)}`
                        : `Commandes jusqu'à ${formatTime(closeTime)}`}
                    </span>
                  )}
                </div>

                {plats.length > 0 ? (
                  <ProductSection title="Les plats" rows={plats} hideTitle />
                ) : (
                  <div className="surface-card mt-6 p-8 text-center text-sm text-muted-foreground">
                    Le menu de ce jour arrive bientôt.
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
