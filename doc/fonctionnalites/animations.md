# Animations au défilement

**Code :** `src/components/scroll-reveal.tsx` (monté une fois dans `src/routes/__root.tsx`), styles en fin de
`src/styles.css` (« Animations au défilement », « Bannière d'accueil »). Aucune bibliothèque ajoutée.

## Ce que voit le visiteur
- Bannière d'accueil : textes qui arrivent en cascade au chargement, photo qui se pose doucement.
- Au défilement : titres et textes qui montent, cartes (plats, jus, avis, pastilles) qui arrivent l'une
  après l'autre, photos qui glissent depuis le côté ou s'agrandissent.
- Barre de progression de lecture fine en haut de l'écran.

## Comment l'utiliser dans une section
- `data-reveal="up|left|right|zoom|blur|image"` sur un élément ; `data-reveal-delay="150"` pour le décaler.
- `data-reveal-stagger` (ou `="zoom"`) sur un conteneur : ses enfants directs apparaissent l'un après l'autre.
- `data-parallax="0.1"` : léger décalage au défilement (éviter sur un élément qui a déjà une classe `translate-*`).
- Ne pas mettre `data-reveal` sur un élément qui a ses propres classes `transform`.

## Garde-fous
- Sans JavaScript, tout est visible ; les éléments déjà à l'écran au chargement s'affichent sans animation.
- « Réduire les animations » activé sur le téléphone : aucune animation.
- L'état « apparu » est l'attribut `data-revealed` (React ne le réécrit pas, une carte ne se recache pas).
- Vérifié par captures en défilement (ordinateur et téléphone) le 27 novembre 2026.
