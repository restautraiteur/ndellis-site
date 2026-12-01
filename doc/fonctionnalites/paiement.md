# Paiement (PayDunya)

**Code :** `src/features/payment/`

Encaisse le total, ou l'acompte d'une précommande, par PayDunya (Wave, Orange Money, carte…).

## Fonctionnement
1. `startPayment` (fonction serveur) crée une facture PayDunya du bon montant et enregistre son jeton sur la commande.
2. Le client paie sur la page de PayDunya.
3. PayDunya renvoie le client vers `/confirmation` et prévient le site par l'**IPN** (`/api/public/paydunya-ipn`).
4. `syncPayment` **revérifie toujours le paiement auprès de PayDunya**, sans se fier au message reçu. Il passe ensuite la commande à :
   - `paye` (commande immédiate) ou `acompte_paye` (précommande) si le paiement est confirmé ;
   - `echec_paiement` si le paiement est annulé ou échoué.

## Configuration
Variables d'environnement côté serveur : `PAYDUNYA_MASTER_KEY`, `PAYDUNYA_PRIVATE_KEY`, `PAYDUNYA_TOKEN`.
Sans ces clés, le client voit le message « Le paiement est momentanément indisponible ».

## Fichiers
| Fichier | Rôle |
| --- | --- |
| `paydunya.server.ts` | Appels à l'API PayDunya (créer, confirmer, synchroniser) |
| `paydunya.functions.ts` | Fonctions serveur `startPayment` et `checkPayment` appelées par le site |
| `src/routes/api/public/paydunya-ipn.ts` | Notification serveur à serveur de PayDunya |

## Acompte de précommande (4 octobre 2026)
- **1 500 F par plat** des jours suivants (2 plats → 3 000 F). Panier mixte : plats du jour payés en entier + acompte pour les jours suivants ; les jus suivent le premier jour de livraison (payés maintenant s'il s'agit d'aujourd'hui). Le reste se paie à la livraison.
- Calcul fait par la base (`place_order`, migration `20261004110000_acompte_par_plat.sql`) ; `orders.deposit_required` = somme payée maintenant. Le panier affiche « À payer maintenant » avec le détail et le reste à la livraison.

## Bictorys, au choix du client (28 novembre 2026)
Chaque client choisit son prestataire sur Vercel avec `PAYMENT_PROVIDER` : `bictorys` ou `paydunya` (par défaut,
pour les clients installés avant). Les pages du site sont les mêmes ; le texte dit « Paiement en ligne sécurisé ».

**Fonctionnement avec Bictorys**
1. `startPayment` / `startSubscriptionPayment` créent un paiement Bictorys (`POST /pay/v1/charges`) avec la
   référence `order_<id>` ou `subpay_<id>` (`merchantReference`), puis envoient le client sur la page Bictorys.
2. Retour : `/confirmation?token=order_<id>` ou `/abonnement?token=subpay_<id>` ; annulation : panier ou suivi
   d'abonnement avec `?paiement=annule`.
3. Bictorys prévient le site sur `/api/public/bictorys-webhook`. Le secret reçu dans `X-Secret-Key` doit être
   égal à `BICTORYS_WEBHOOK_SECRET`, sinon 401. La transaction est relue chez Bictorys quand c'est possible ;
   devise XOF exigée, montant au moins égal au dû. La commande passe à `paye` / `acompte_paye`
   (`payment_method = bictorys`, numéro de transaction dans `payment_reference`) ; un versement d'abonnement
   passe à `paye` et la base confirme l'abonnement.
4. `checkPayment` reconnaît une référence Bictorys et attend jusqu'à ~6 s la confirmation du webhook.

**Erreur 400 (1er décembre 2026)** : aucune précommande ne pouvait être payée, Bictorys refusait la demande. La
référence est maintenant en caractères simples (« Acompte CMD-… ») et, en cas de 400, la demande est refaite
sans la référence affichée ni le client. Le motif de Bictorys est ajouté au message d'erreur.

**Retour en arrière (1er décembre 2026)** : le panier n'est vidé qu'une fois le paiement reçu. Au retour sur
`/commande`, un bandeau propose de reprendre le paiement de la même commande (3 h, `awaiting-payment.ts`) ; les
coordonnées sont remises. Page de paiement impossible à ouvrir : commande en « Paiement échoué ».

**Configuration par client (Vercel, projet du site)**
```
PAYMENT_PROVIDER=bictorys
BICTORYS_MODE=test        # retirer (ou live) pour encaisser réellement, avec les clés réelles
BICTORYS_API_KEY=
BICTORYS_WEBHOOK_SECRET=
```
Dans Bictorys > Développeurs > Webhooks (en mode test, puis à nouveau en mode réel) : adresse
`https://www.ndellis.com/api/public/bictorys-webhook` (avec `www` : `ndellis.com` redirige, et une redirection ferait perdre la notification) et le même secret.

**Base** : migration `paiement_bictorys` (back-office) : `subscription_payments.method` accepte `bictorys`, et un
versement Bictorys payé confirme l'abonnement comme PayDunya.

| Fichier | Rôle |
| --- | --- |
| `provider.server.ts` | Prestataire actif (`PAYMENT_PROVIDER`) |
| `bictorys.server.ts` | Appels à l'API Bictorys et enregistrement du résultat |
| `checkout-url.ts` | Liens de paiement acceptés (PayDunya ou Bictorys uniquement) |
| `src/routes/api/public/bictorys-webhook.ts` | Notification de Bictorys |
