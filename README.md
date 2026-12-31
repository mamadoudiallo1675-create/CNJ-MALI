# Site CNJ-Mali (version Firebase)

Site statique (GitHub Pages) avec espace administration protégé par Firebase Authentication
et base Firestore. Projet Firebase : `cnj-mali`.

## Fichiers

- `index.html` : pages publiques et structure de l'espace administration.
- `app.js` : logique du site (réservations, adhésions, administration).
- `firestore.rules` : règles de sécurité de la base, à publier dans la console Firebase.

## Mise en place

1. **Compte administrateur** : console Firebase > Authentication > Utilisateurs > Ajouter un utilisateur.
   Utilisez l'adresse `mamadoudiallo1675@gmail.com` et choisissez un mot de passe fort.
   Aucun autre compte ne peut administrer le site.
2. **Règles** : console Firebase > Firestore Database > Règles. Remplacez le contenu par `firestore.rules`, puis cliquez sur Publier.
3. **Dépôt GitHub** : créez un dépôt public (GitHub Pages gratuit l'exige), puis envoyez les quatre fichiers à la racine.
4. **GitHub Pages** : Settings > Pages > Source : branche `main`, dossier `/ (root)`.
5. Ouvrez l'adresse fournie par GitHub Pages, puis `#admin` pour vous connecter.

## Limites connues

- **Pas d'en-têtes HTTP sur GitHub Pages** : la politique de sécurité est uniquement en balise `meta`.
  La protection anti-affichage dans une iframe (`frame-ancestors`) n'est donc pas active.
- **Limitation des envois** : les règles limitent les valeurs (montants, places, champs). Elles ne
  limitent pas le nombre d'envois. Activez Firebase App Check avant une ouverture au public.
- **Places confirmées** : le compteur `confirmedSeats` est mis à jour par l'administrateur lors de la confirmation.
  Les règles empêchent de réserver plus de places que disponibles au moment de l'envoi, pas
  pendant deux envois simultanés.
- **Consultation par code** : qui connaît un code de réservation peut voir son statut et ses informations.
  Le code est aléatoire (32 caractères possibles, 8 positions).
- **Texte juridique** : la politique de confidentialité doit être validée par le conseil juridique du CNJ.
