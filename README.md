# Simu Rendu

Petit outil local pour **assembler des modèles 3D STL** en faisant coïncider deux faces, **placer des emplacements d'aimants (tenons) entre deux pièces** avec trous réels découpés, **incorporer un logo SVG** (en 3D autonome, réparti sur plusieurs pièces ou en décalque), **peindre** les logos et les pièces, **exporter les fichiers 3D imprimables** (STL / 3MF avec logos en relief et logements d'aimants) et **produire un rendu (image PNG ou vue 3D interactive)** à joindre aux devis.

L'application est une **application de bureau Windows autonome** (Electron) : aucune donnée n'est envoyée sur Internet, tout reste sur votre ordinateur. Seule la vue 3D exportée pour le client a besoin d'Internet, chez lui, pour charger Three.js.

## Lancer l'application

- **Application de bureau (.exe autonome)** : double-cliquez sur **`Simu Rendu.exe`** à la racine (ou sur `lancer.bat`). Un seul fichier de ~106 Mo, sans installation : il contient l'application, Three.js et le navigateur nécessaire, fonctionne hors ligne, et enregistre vos projets/exports sur votre PC. Fenêtre native avec l'icône `logo.svg`, un seul exemplaire à la fois.
  - Pour reconstruire l'application après une modification du code : `npm run desktop` (compile puis lance Electron), ou `npm run dist:win` pour régénérer `Simu Rendu.exe` à la racine ainsi que l'installeur NSIS dans `release/` (choix du dossier + raccourcis).
- **Mode navigateur (développement)** : `lancer-web.bat`, ou dans un terminal `npm install` puis `npm run dev -- --bypass-lock`, et ouvrez `http://127.0.0.1:5173`.

## Mode d'emploi

1. **Projet** : *Sauvegarder le projet* (`Ctrl+S`) enregistre l'ensemble (modèles STL/SVG, positions, rotations, pivot du guizmo, couleurs, décalques, emplacements d'aimants, faces choisies, peinture, caméra) dans un fichier `.simu.json`. *Ouvrir un projet* (ou glisser le fichier dans la vue) restaure exactement la session pour la reprendre plus tard.
2. **Importer** : *Importer des STL* ou glisser-déposez des fichiers `.stl`, `.svg` ou `.simu.json`.
   - Les proportions réelles entre les STL sont conservées ; le premier modèle est mis à une taille confortable (~100 unités).
   - Un `.svg` déposé directement est importé en **logo 3D extrudé**.
   - Un **indicateur de chargement** (avec barre de progression pour les STL) s'affiche pendant les imports, l'ouverture d'un projet et la génération des exports.
3. **Transformation & guizmo** :
   - Sélectionnez un modèle (liste ou clic dans la vue), puis *Déplacer* (`G`) ou *Pivoter* (`R`).
   - **Cadenas du guizmo** (petit cadenas flottant à côté du guizmo, ou bouton dans le panneau, touche `L`) :
     - 🔒 **Verrouillé** : le pivot est solidaire du modèle ; déplacer/pivoter s'applique au modèle autour de ce pivot.
     - 🔓 **Déverrouillé** : le guizmo se déplace seul pour **placer le pivot** sans bouger le modèle (façon ZBrush), puis on reverrouille.
   - Raccourcis de pivot : *Pivot centre*, *Pivot au sol*, *Placer le pivot sur une face* (cliquez une face → le pivot s'y place et le guizmo se reverrouille).
   - **Rotation chiffrée** : les champs *X*, *Y (vertical)* et *Z* (en degrés) permettent de saisir un angle précis ; validez avec `Entrée`. La pièce tourne autour de son pivot.
   - **Dimensions en mm** : les champs *Largeur*, *Hauteur* et *Profondeur* (hors tout) redimensionnent la pièce ou le logo 3D en conservant ses proportions.
   - **Annuler / rétablir** : `Ctrl+Z` / `Ctrl+Y` (ou `Ctrl+Maj+Z`, ou les boutons), jusqu'à 60 étapes. L'historique repart de zéro à l'ouverture d'un projet ; il ne couvre ni la caméra, ni le fond, ni la palette.
   - **Supprimer** : bouton ✕ dans la liste des modèles, bouton *Supprimer* ou touche `Suppr`.
   - `F` = centrer la vue, `Échap` = quitter l'outil en cours.
   - Navigation : molette = zoom, clic gauche glissé = rotation de la caméra, clic droit glissé = déplacement de la caméra.
   - La caméra peut **passer sous le sol** pour atteindre les faces inférieures (le sol et la grille se masquent alors).
   - **Cube de navigation** (en bas à gauche) : cliquez une face, une arête ou un coin pour orienter précisément la vue sur la pièce sélectionnée (ou sur l'ensemble). Les noms des faces suivent les axes de la scène.
4. **Coller deux faces** :
   - *Choisir face A* → cliquez une face (orange), puis cliquez une face sur le second modèle (vert, sélection automatique de la face B).
   - **Assembler** : le second modèle pivote et se translate pour que les faces coïncident avec des normales opposées. La case *Inverser le sens* permet de coller avec des normales parallèles.
5. **Aimants (tenons)** :
   - *Placer un aimant entre deux pièces* : les **corps STL deviennent transparents** pendant la pose (option désactivable) pour voir les faces en regard, et le **guizmo reste actif** : cliquez une pièce puis déplacez-la (`G`) ou tournez-la (`R`) pour l'aligner, cliquez une face sur la première pièce (A), puis une face de l'autre pièce (B). Le **guizmo complet** (X, Y et Z, agrandi) s'installe alors sur l'aimant en cours de création : déplacez-le (`G`) ou pivotez-le (`R`) pour régler sa position et son axe. Un aperçu orange suit les pièces pendant vos ajustements ; cliquez **Valider l'aimant** pour confirmer (le guizmo disparaît alors), **Annuler la pose** ou `Échap` pour abandonner. Vous pouvez aussi faire tourner la caméra entre les clics.
   - Réglez le **diamètre de l'aimant**, le **jeu** (ajouté au diamètre pour obtenir le diamètre du trou : Ø aimant + jeu), et la **profondeur du logement dans A et dans B** (en mm) — avant ou après la validation. L'axe du logement est perpendiculaire à l'interface ; les deux trous sont alignés pour que les aimants s'y logent et que les deux pièces s'assemblent d'elles-mêmes.
   - Les emplacements apparaissent en orange translucide dans la vue (jamais dans les exports) et sont listés dans le panneau : cliquez un aimant pour le sélectionner — un **guizmo apparaît sur l'aimant** (`G` déplacer le logement, `R` orienter son axe) et vous pouvez ajuster ses dimensions, ou ✕ pour le supprimer. `Ctrl+Z` / `Ctrl+Y` annulent et rétablissent les aimants comme le reste.
   - La découpe booléenne est réalisée avec **Manifold** (volumes étanches, sans arêtes ouvertes), avec réparation automatique de l'orientation des triangles des STL. Elle est appliquée aux exports **3MF, STL fusionné, STL par pièce (.zip) et vue 3D client**, en plus des logos incorporés.
6. **Logo SVG** (trois options) :
   - **Logo 3D autonome** : *Importer en logo 3D* extrude le SVG en volume ; le logo devient un modèle comme les autres (positionnable, colorable, collable sur une face). Réglages : **Taille du logo** (10 à 500 %) et **Épaisseur** (1 à 40 %), dès que le logo est sélectionné.
   - **Logo réparti sur plusieurs pièces** : *Charger un logo multi-pièces* puis *Placer le repère du logo sur une face* (cliquez une face pour définir le plan du logo). Un seul repère commun est utilisé : le SVG est découpé automatiquement à l'emprise de **chaque pièce visible**, de sorte que chaque carré reçoive sa portion du logo (par exemple un quart du logo sur chacun des quatre carrés), en **vrai relief 3D** solidaire de la pièce. Réglages : **Taille**, **décalages X/Y**, **rotation**, **épaisseur du relief**, **couleur**, et **aperçu translucide du logo complet** (masqué automatiquement sur le PNG client). Un **guizmo** permet aussi de déplacer le logo sur son plan (`G`) et de le faire pivoter (`R`) ; le bouton *Déplacer / pivoter le logo (guizmo)* le resélectionne. La rotation peut être saisie au degré près. Un déplacement au guizmo remet les décalages X/Y à zéro. L'aperçu et les reliefs se recalculent quand les pièces bougent ou sont assemblées.
   - **Décalque sur une face** : choisissez le SVG puis cliquez la face du modèle où l'appliquer ; réglages de la **taille** et de l'**épaisseur du relief**. Le décalque suit le modèle et le relief vectoriel est également incorporé dans les exports 3D. Bouton *Retirer le dernier décalque*.
   - La taille d'un logo 3D se règle en millimètres avec les champs de dimensions.
7. **Peinture** (dans la section *Logo SVG*) : choisissez une couleur, puis l'un des deux outils.
   - **🖌 Peindre** : colore un élément entier d'un logo 3D ou multi-pièces (une forme du SVG). Des lettres soudées en une seule forme se peignent ensemble ; des formes superposées peuvent scintiller.
   - **✏️ Pinceau libre** : peint à main levée sur les logos **et les pièces STL**, en maintenant le clic gauche. Glisser dans le vide fait tourner la vue. Taille réglable et **gomme** ; `Ctrl+Z` annule un trait. Sur le logo multi-pièces, les traits suivent le logo.
   - *Effacer toute la peinture* remet les couleurs d'origine. Les décalques à plat ne sont pas peignables.
   - Sur les STL très détaillés, une latence peut subsister ; la peinture ajoute aussi des triangles et alourdit les exports.
8. **Apparence** : couleur, rugosité et effet métallique par modèle ; couleur du fond, grille et ombres.
   - **Mes filaments** : palette de vos couleurs en stock. *Ajouter un filament…* ouvre une fenêtre (nom, fabricant, référence, couleur) et ✎ modifie une fiche ; un clic sur un filament l'applique à la pièce sélectionnée, au logo actif ou à l'outil de peinture. ✕ la retire. La palette est conservée dans ce navigateur (pas dans le fichier projet).
   - Les **préférences d'interface** (fond, grille, ombres, mode déplacer/pivoter, cadenas, réglages de décalque, couleur du logo) sont mémorisées dans le navigateur.
9. **Exporter pour impression** : une **fenêtre « Enregistrer le fichier »** s'ouvre à chaque export pour choisir le dossier et le nom (par défaut *Téléchargements*) ; le chemin complet du fichier écrit s'affiche dans la barre de statut. Validez ou annulez l'aimant en cours avant d'exporter. Les pièces visibles sont exportées **en millimètres** (échelle réelle des STL d'origine), **avec tous les logos incorporés en géométrie 3D et les logements d'aimants réellement découpés** (y compris après un déplacement du guizmo d'aimant) :
   - *Exporter 3MF (pièces + logos)* : un fichier 3MF multi-objets (une pièce = un objet avec son relief, ses couleurs et sa peinture), ouvrable dans un slicer (Bambu Studio, PrusaSlicer, Cura…). La prise en compte des couleurs dépend du slicer ;
   - *STL fusionné* : un seul fichier STL contenant toutes les pièces et leurs reliefs ;
   - *STL par pièce (.zip)* : un fichier STL par pièce avec son relief, regroupés dans une archive ZIP. Le format STL ne contient pas les couleurs.
10. **Rendu client** : *Exporter le rendu PNG* enregistre (via la même fenêtre de choix du dossier) une image haute résolution du rendu sans la grille, les marqueurs de faces, le guizmo ni l'aperçu du logo.
   - *Exporter la vue 3D client (.html)* : crée un fichier que le client ouvre dans son navigateur pour faire tourner et zoomer les pièces, avec couleurs, peinture et reliefs. Les dimensions hors tout s'affichent si le projet contient au moins un STL.
     - Internet est nécessaire ; préférez une ouverture sur ordinateur (les pièces jointes `.html` s'ouvrent souvent mal sur téléphone).
     - Les décalques à plat n'apparaissent pas (leur relief, oui).
     - La géométrie est contenue dans le fichier et peut être récupérée : à envoyer avec discernement pour les créations à protéger.

## Fichiers d'exemple

Le dossier `exemples/` contient `socle.stl`, `poteau.stl` et `logo.svg` pour essayer l'assemblage, le cadenas et les deux modes d'import SVG.

## Organisation du code (`src/`)

| Fichier | Rôle |
|---|---|
| `main.js` | Scène, interface, guizmo, assemblage, aimants, peinture, exports |
| `magnets.js` | Découpe booléenne étanche des logements d'aimants (Manifold WASM) |
| `svg.js` | Lecture des SVG, extrusion, décalques, couleurs de peinture |
| `logo3d.js` | Découpe du logo multi-pièces, exports STL / 3MF / ZIP |
| `brush.js` | Pinceau libre (découpage des triangles et coloration) |
| `viewer3d.js` | Génération de la vue 3D client en HTML |
| `viewcube.js` | Cube de navigation |
| `palette.js` | Palette des filaments |
| `project.js` | Encodage et téléchargement des projets |
| `style.css` | Apparence de l'interface |

`index.html` contient la structure de l'interface.

## Application de bureau (`electron/`, `build/`)

- `electron/main.js` : fenêtre native, menu français, instance unique, chargement de `dist/index.html`, sécurité (pas de navigation externe) et boîte de dialogue « Enregistrer sous » pour tous les exports (STL, 3MF, ZIP, PNG, HTML, `.simu.json`), avec écriture directe du fichier choisi.
- `electron/preload.cjs` : pont sécurisé (`contextBridge`) exposant uniquement la sauvegarde de fichier au renderer.
- `electron/splash.html` : écran d'accueil (splash) affiché dès le lancement avec le logo et la version, fermé automatiquement quand l'application est prête.
- `logo.svg` : logo source (cube isométrique + monogramme SR + point de pivot), utilisé comme favicon, dans l'en-tête de l'interface et pour générer les icônes de l'application.
- `build/icon.png` (512 px), `build/icon-16…512.png` et `build/icon.ico` : icônes Windows générées depuis `logo.svg` (`node build/make-ico.mjs` pour régénérer l'`.ico`).
- `vite.config.js` : `base: './'` pour que `dist/` se charge correctement en `file://` dans Electron.
- `release/Simu Rendu Setup 1.0.0.exe` : installateur Windows versionné via **Git LFS** (117 Mo, au-delà de la limite Git de 100 Mo de GitHub). Pensez à `git lfs install` avant de cloner le dépôt pour récupérer le vrai fichier et non son pointeur ; le portable et `win-unpacked/` sont régénérés par `npm run dist:win`.

## Signature numérique des `.exe` (pour supprimer l'avertissement SmartScreen)

Les exécutables générés ne sont pas signés par défaut : Windows affiche alors « Éditeur inconnu ». Pour les signer :

1. **Obtenir un certificat de signature de code** (pas un certificat TLS/SSL) auprès d'une autorité : DigiCert, Sectigo, GlobalSign, SSL.com, Certum… (~200–400 €/an ; le certificat est généralement remis sur clé USB/token ou via un service de signature cloud, obligatoire depuis 2023). Alternative gratuite pour un projet open source : [SignPath](https://signpath.org/).
2. **Exporter le certificat** en `.pfx` (avec la clé privée et son mot de passe) si votre autorité le permet, ou utiliser le certificat installé dans le magasin Windows / le service cloud.
3. **Signer pendant la compilation** sans mettre le mot de passe dans `package.json` (electron-builder lit ces variables d'environnement et horodate automatiquement la signature) :

```powershell
$env:CSC_LINK = "C:\chemin\certificat.pfx"
$env:CSC_KEY_PASSWORD = "mot_de_passe_du_certificat"
npm run dist:win
```

Pour un certificat sur token USB ou dans le magasin Windows, remplacer `CSC_LINK` par `$env:CSC_SUBJECT_NAME = "Nom du sujet du certificat"` (ou configurer `win.certificateSubjectName` dans `package.json`).

4. **Vérifier** la signature : clic droit sur `Simu Rendu.exe` → *Propriétés* → onglet *Signatures numériques*, ou :

```powershell
signtool verify /pa /v "Simu Rendu.exe"
```

La signature s'applique à `Simu Rendu.exe`, à l'installeur NSIS (y compris le désinstalleur) et à la version portable. Un certificat **OV** peut mettre quelques téléchargements avant que SmartScreen reconnaisse l'éditeur ; un **EV** (ou SignPath) le reconnaît immédiatement. Un certificat auto-signé n'enlève pas l'avertissement chez vos clients.

## Dépendances

`npm install` installe les bibliothèques. La découpe du logo multi-pièces utilise `clipper-lib` (`npm install clipper-lib@6.4.2` s'il manque dans `package.json`).

## Technique

- [Three.js](https://threejs.org/) : STLLoader, SVGLoader, DecalGeometry, ExtrudeGeometry, OrbitControls, TransformControls, RoomEnvironment, PBR + ombres + ACES tone mapping
- [Vite](https://vite.dev/) : serveur local et build (`npm run build`)
- [Electron](https://www.electronjs.org/) + electron-builder : application de bureau Windows et installateurs
