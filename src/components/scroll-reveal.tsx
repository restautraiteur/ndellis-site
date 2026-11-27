import { useEffect, useRef } from "react";

/**
 * Animations au défilement, pour tout le site (monté une fois dans la racine).
 *
 * - `data-reveal="up|left|right|zoom|blur|image"` : l'élément apparaît quand il entre à l'écran
 *   (une seule fois). `data-reveal-delay="150"` décale l'apparition (ms).
 * - `data-reveal-stagger` : les enfants directs apparaissent l'un après l'autre (cartes, listes).
 *   `data-reveal-stagger="zoom"` choisit leur effet (par défaut « up »).
 * - `data-parallax="0.12"` : léger décalage vertical au défilement (décorations, photos de fond).
 * - Barre de progression de lecture en haut de l'écran.
 *
 * Sans JavaScript, ou avec « réduire les animations » activé sur l'appareil, tout reste visible et
 * immobile. L'état « apparu » est un attribut (`data-revealed`) que React ne réécrit pas. Les éléments déjà à l'écran au chargement sont affichés sans animation (pas de clignement).
 */
export function ScrollReveal() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches || !("IntersectionObserver" in window)) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset["revealed"] = "";
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );

    const parallax = new Set<HTMLElement>();
    // Éléments déjà pris en charge par ce montage (le composant peut être remonté).
    const seen = new WeakSet<HTMLElement>();

    /** Prépare les nouveaux éléments (au chargement et quand une page ou un menu s'affiche). */
    const scan = (initial: boolean) => {
      document.querySelectorAll<HTMLElement>("[data-reveal-stagger]").forEach((group) => {
        const effect = group.dataset["revealStagger"] || "up";
        Array.from(group.children).forEach((child, index) => {
          const el = child as HTMLElement;
          if (el.dataset["reveal"]) return;
          el.dataset["reveal"] = effect;
          el.style.setProperty("--reveal-i", String(Math.min(index, 8)));
        });
      });
      document.querySelectorAll<HTMLElement>("[data-reveal]:not([data-revealed])").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (el.dataset["revealDelay"])
          el.style.setProperty("--reveal-delay", `${el.dataset["revealDelay"]}ms`);
        const rect = el.getBoundingClientRect();
        // Déjà visible au premier affichage : montré tout de suite, sans transition.
        if (initial && rect.top < window.innerHeight && rect.bottom > 0) {
          el.dataset["revealed"] = "instant";
          return;
        }
        io.observe(el);
      });
      document.querySelectorAll<HTMLElement>("[data-parallax]").forEach((el) => parallax.add(el));
    };

    scan(true);
    // Les styles « caché avant apparition » ne s'appliquent qu'une fois les éléments visibles marqués,
    // dans la même tâche : aucun affichage intermédiaire.
    root.classList.add("reveal-on");

    let pending = false;
    const mo = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        scan(false);
      });
    });
    mo.observe(document.body, { childList: true, subtree: true });

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const max = root.scrollHeight - window.innerHeight;
        if (bar.current)
          bar.current.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
        const vh = window.innerHeight;
        parallax.forEach((el) => {
          if (!el.isConnected) {
            parallax.delete(el);
            return;
          }
          const rect = el.getBoundingClientRect();
          if (rect.bottom < -200 || rect.top > vh + 200) return;
          const speed = Number(el.dataset["parallax"]) || 0.1;
          const offset = (rect.top + rect.height / 2 - vh / 2) * -speed;
          el.style.translate = `0 ${offset.toFixed(1)}px`;
        });
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      io.disconnect();
      mo.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      root.classList.remove("reveal-on");
    };
  }, []);

  return (
    <div
      ref={bar}
      aria-hidden="true"
      className="scroll-progress pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] origin-left scale-x-0 bg-gradient-to-r from-accent via-primary to-accent"
    />
  );
}
