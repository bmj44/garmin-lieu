# Mes sorties par lieu (Garmin)

Page web installable sur téléphone : recherche de tes sorties par ville, code postal, département ou pays,
filtre par période et par sport, carte des résultats. Tout reste sur ton appareil : aucune donnée n'est envoyée à un serveur
(seules les coordonnées de départ sont envoyées aux services de recherche de lieu : geo.api.gouv.fr et OpenStreetMap).

## 1. Mettre en ligne (GitHub Pages, gratuit)
1. Sur github.com : **+ → New repository**, nom `garmin-lieu`, **Public** (GitHub Pages gratuit exige un dépôt public ;
   ce dépôt ne contient que le code, jamais tes sorties).
2. « uploading an existing file » : glisse **le contenu** de ce dossier (index.html, core.js, sw.js, manifest.webmanifest,
   icon-192.png, icon-512.png, README.md), puis **Commit changes**.
3. **Settings → Pages** : Source « Deploy from a branch », branche `main`, dossier `/ (root)`, **Save**.
4. Après environ une minute, l'adresse s'affiche : `https://bmj44.github.io/garmin-lieu/`.

## 2. Installer sur le téléphone
Ouvre l'adresse dans Chrome (Android) ou Safari (iPhone), puis « Ajouter à l'écran d'accueil » / « Installer ».

## 3. Importer tes sorties
- **Export complet Garmin** : ZIP d'export → fichier `…summarizedActivities.json` (dossier DI_CONNECT/DI-Connect-Fitness).
  Plusieurs fichiers possibles (`_0_`, `_1_`…) : importe-les tous. Sur téléphone, extrais d'abord ce petit fichier du ZIP
  plutôt que d'importer le ZIP entier (qui peut peser des centaines de Mo).
- **Fichiers isolés** : .fit ou .gpx exportés depuis Garmin Connect (roue dentée sur la page d'une activité).
Les doublons sont ignorés : tu peux réimporter un export plus récent quand tu veux.

## Notes
- Les sorties sans GPS (intérieur) sont ignorées.
- Hors de France, le lieu vient d'OpenStreetMap (plus lent : environ une seconde par lieu distinct) et la recherche fonctionne par ville ou pays.
- Si tu vides les données du navigateur, il faut réimporter.
