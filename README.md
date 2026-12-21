# 🍲 Mes recettes

Une appli de recettes à installer sur son téléphone, **sans serveur** : c'est un site web (PWA) qui s'ajoute à l'écran d'accueil et fonctionne ensuite **hors connexion**. Toutes les données restent sur le téléphone.

## Ce que fait l'appli

| Onglet | Fonctions |
|---|---|
| 📖 **Recettes** | Mes recettes : création, modification, photo, favoris, recherche par nom ou ingrédient, filtres par catégorie et par régime |
| 💡 **Idées** | Suggestions par **petit-déj / entrée / plat / dessert / goûter** (69 recettes fournies + les miennes), filtres de régimes, bouton « Au hasard » |
| 📅 **Menus** | Menus de la semaine générés automatiquement (petit-déj, midi, goûter et/ou soir, avec entrée et dessert si on veut), en respectant les régimes choisis. 🔒 pour garder un repas, 🔄 pour changer, choix manuel possible. Total des kcal par jour. « Tout ajouter aux courses » |
| 🛒 **Courses** | Liste regroupée par rayon, quantités additionnées automatiquement (2 recettes avec des œufs = une seule ligne), cases à cocher, partage de la liste (SMS, WhatsApp…) |

Dans chaque recette :

- **Nombre de personnes ajustable** : toutes les quantités sont recalculées (250 g → 375 g, 1 l → 75 cl, 1 œuf → 2 œufs…).
- **Calories** : estimées automatiquement à partir des ingrédients (table nutritionnelle intégrée d'environ 200 aliments), ou saisies à la main si on connaît la valeur exacte.
- **Régimes et options** : sans gluten, sans lactose, végétarien, végan, anti-inflammatoire, IG bas, riche en protéines, sans sucre ajouté, sans œuf, sans fruits à coque, économique, plus **Rapide** (≤ 30 min) et **Léger** (≤ 450 kcal), calculés automatiquement. Les régimes « sans … » peuvent être détectés d'après les ingrédients.
- Ingrédients et étapes à cocher pendant qu'on cuisine, **écran qui reste allumé**, partage de la recette.

### 👨‍👩‍👧 Carnet partagé

Un carnet commun à plusieurs téléphones (par exemple toi et ta famille) :

- Une personne crée le carnet et obtient un **code** (ex. `C7Y4-6RTT-5UMY`) qu'elle envoie aux autres.
- Chacun choisit, recette par recette, celles qu'il met dans le carnet. Les autres recettes restent privées.
- Tout le monde peut ajouter, modifier ou supprimer les recettes du carnet. Les changements arrivent chez les autres en moins d'une minute.
- Hors connexion, l'appli marche normalement, et les changements partent au retour du réseau.
- La liste de courses, les menus et les favoris restent personnels.

## Importer une recette

- **Lien d'un site de recettes** (Marmiton, 750g, Cuisine AZ, la plupart des blogs) : colle le lien. Titre, ingrédients, étapes, temps et photo sont récupérés.
- **Vidéo Instagram, TikTok ou YouTube** : avec le relais Cloudflare (voir « Lire les vidéos et les photos avec l'IA »), colle simplement le lien : l'IA Gemini regarde la vidéo (ce qui est dit et écrit à l'écran) et rédige la recette en français. Sans relais, colle le lien **et** la description de la vidéo : les ingrédients et les étapes sont détectés dans le texte. Dans les deux cas, la vidéo reste visible dans la fiche.
- **Photo** (page de livre de cuisine, recette écrite à la main, capture d'écran) : avec le relais Cloudflare, l'IA lit le texte de la photo, même manuscrit, et remplit la recette en français. Plusieurs photos possibles si la recette tient sur plusieurs pages. Bouton ＋ → « Depuis une photo ».
- **Texte collé** (message, notes…) : l'appli repère les ingrédients et les étapes.
- **Partager depuis une autre appli** (Android, appli installée) : bouton Partager d'Instagram ou de Chrome → « Mes recettes ».
- **Favori « Importer recette »** : un favori spécial qui récupère la recette de la page ouverte (explications dans l'appli, page Importer).
- **Recette en anglais** : elle est traduite automatiquement en français à l'import, et les mesures américaines sont converties (cups → g ou ml, oz et lb → g, °F → °C, inches → cm). Pour une recette en anglais tapée ou collée à la main, un bouton « Traduire en français » apparaît dans le formulaire. Réglage pour désactiver la traduction : Réglages → Recettes en anglais.

> La traduction utilise le traducteur intégré au navigateur s'il est disponible, sinon le service gratuit Google Traduction (puis MyMemory en secours) : le texte de la recette leur est envoyé. Sans connexion, la recette reste en anglais et le bouton « Traduire en français » permet de réessayer plus tard.

> Pour lire les sites de recettes, l'appli passe par un relais public gratuit (allorigins.win, puis corsproxy.io), parce qu'une page web n'a pas le droit de lire directement un autre site. Seule l'adresse de la recette est envoyée. Si ces relais ne répondent pas, tu peux créer ton propre relais (voir plus bas), utiliser le favori ou coller le texte.

## Mettre l'appli en ligne (gratuit)

L'appli est faite uniquement de fichiers statiques (HTML, CSS, JavaScript) : il n'y a rien à compiler.

### Option 1 : GitHub Pages

1. Sur GitHub : **Settings → Pages → Source : Deploy from a branch → `main` / `(root)`**.
2. L'appli est disponible quelques minutes plus tard sur `https://<ton-pseudo>.github.io/appli/`.

⚠️ GitHub Pages n'est gratuit que pour un dépôt **public**. Le code devient alors visible, mais **pas tes recettes**, qui restent sur ton téléphone.

### Option 2 : Netlify ou Cloudflare Pages (le dépôt peut rester privé)

Crée un compte, « Import from GitHub », choisis le dépôt `appli`. Pas de commande de build, dossier de publication : `/`.

### Installer sur le téléphone

- **iPhone** : ouvre l'adresse dans **Safari** → bouton Partager → **« Sur l'écran d'accueil »**.
- **Android** : ouvre l'adresse dans **Chrome** → menu ⋮ → **« Installer l'application »**.

## Activer le carnet partagé (Firebase, gratuit)

Le carnet partagé stocke les recettes communes dans **Firestore**, une base de données de Google. L'offre gratuite (Spark, sans carte bancaire) suffit largement pour une famille.

1. Va sur [console.firebase.google.com](https://console.firebase.google.com) → **Créer un projet** → nom `mes-recettes` → désactive Google Analytics → **Créer**.
2. Dans le menu de gauche : **Créer → Firestore Database → Créer une base de données**. Emplacement : `europe-west9 (Paris)`. Choisis **Démarrer en mode production**.
3. Onglet **Règles** : remplace tout le texte par le contenu de [`firebase/firestore.rules`](firebase/firestore.rules), puis **Publier**.
4. ⚙️ **Paramètres du projet** → **Vos applications** → icône **Web `</>`** → surnom `Mes recettes` (pas besoin de Firebase Hosting) → **Enregistrer l'application**.
5. Copie le `projectId` (visible dans l'adresse de la console : `/project/<projectId>/`) dans [`js/config.js`](js/config.js). L'`apiKey` est facultative.

Ces deux valeurs ne sont pas secrètes : la sécurité vient des règles, qui n'autorisent l'accès à un carnet qu'avec son code de 12 caractères, et qui empêchent de lister les carnets existants.

Pour plus de sécurité, tu peux limiter la clé à ton site : [console.cloud.google.com](https://console.cloud.google.com) → **API et services → Identifiants** → ta clé « Browser key » → **Restrictions relatives aux applications : Sites web** → ajoute `https://charl1n3.github.io/*`.

## Sauvegarde

Les recettes sont enregistrées dans le stockage du navigateur (IndexedDB), **sur le téléphone uniquement**. Pense à faire **Réglages → Exporter mes données** de temps en temps : tu obtiens un fichier `.json` à garder dans Fichiers, Drive ou par mail. Il sert aussi à transférer tes recettes sur un autre appareil (Réglages → Importer une sauvegarde).

## Tester sur l'ordinateur

```bash
python3 -m http.server 8000
```

Puis ouvre http://localhost:8000. Le mode hors connexion et l'installation demandent HTTPS ou `localhost`.

## Lire les vidéos et les photos avec l'IA (Cloudflare + Gemini, gratuit)

Beaucoup de reels n'ont pas la recette dans leur description : elle n'est que dans la vidéo. Un petit relais gratuit sur Cloudflare récupère la vidéo et la fait « regarder » par Gemini, l'IA de Google, qui rédige la recette en français. Le même relais lit aussi les recettes en photo (livre, fiche écrite à la main, capture d'écran). La clé Gemini reste cachée dans le relais : elle n'apparaît jamais dans l'appli ni dans ce dépôt.

**1. Créer une clé Gemini (2 min)**
1. Va sur [aistudio.google.com/apikey](https://aistudio.google.com/apikey) et connecte-toi avec ton compte Google.
2. **Create API key** (accepte les conditions si on te les demande), puis copie la clé (elle commence par `AIza…`).
3. N'active pas la facturation : la clé reste gratuite (avec une limite de quelques dizaines de vidéos par jour, largement suffisante).

**2. Créer le relais sur Cloudflare (5 min)**
1. Crée un compte gratuit sur [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. Menu **Compute (Workers) → Workers & Pages → Create → Start with Hello World!** (ou « Create Worker »), donne-lui le nom `mes-recettes-relais`, puis **Deploy**.
3. **Edit code** : efface tout, colle le contenu de [`worker/relais-cloudflare.js`](worker/relais-cloudflare.js), puis **Deploy**.
4. Retourne sur la page du worker → **Settings → Variables and Secrets → Add** :
   - Type **Secret**, nom `GEMINI_API_KEY`, valeur : ta clé Gemini ;
   - Type **Text**, nom `ALLOWED_ORIGINS`, valeur : `https://charl1n3.github.io` (l'adresse de l'appli, sans `/appli/`).
   Clique **Deploy** pour enregistrer.
5. Note l'adresse du worker, du type `https://mes-recettes-relais.ton-compte.workers.dev`.

**3. Brancher l'appli**
- Mets cette adresse dans [`js/config.js`](js/config.js) (`RELAIS.url`) : tous les téléphones (le tien, celui de ta mère) l'utiliseront automatiquement ;
- ou colle-la seulement sur un téléphone : **Réglages → Mon relais Cloudflare**, puis **Tester le relais**.

> La version gratuite de Gemini peut utiliser les contenus envoyés pour améliorer les services de Google : pour des vidéos publiques de recettes, ce n'est pas gênant. Les vidéos envoyées sont supprimées de Gemini juste après l'analyse. Pour TikTok, qui ne laisse pas télécharger ses vidéos, seule la description est lue.

Le même relais sert aussi à lire les sites de recettes quand les relais publics ne répondent pas.

## Organisation du code

```
index.html              page unique de l'appli
manifest.webmanifest    nom, icônes, partage Android (rend l'appli installable)
sw.js                   service worker : cache pour le mode hors connexion
css/style.css           design (mode clair et sombre)
js/app.js               démarrage et navigation entre les pages
js/store.js             stockage local (IndexedDB)
js/data.js              catégories, régimes et recettes d'idées
js/ingredients.js       lecture des quantités, ajustement des portions, rayons
js/nutrition.js         estimation des calories
js/importer.js          import par lien, vidéo ou texte
js/translate.js         traduction anglais → français et conversion des mesures
js/shopping.js          liste de courses
js/config.js            configuration Firebase du carnet partagé et adresse du relais
js/carnet.js            synchronisation du carnet partagé (API REST de Firestore)
js/views/*.js           une page par fichier
firebase/               règles de sécurité Firestore
worker/                 relais Cloudflare : lecture des vidéos par l'IA et import par lien
```

Quand tu modifies des fichiers, change la `VERSION` dans `sw.js` pour que les téléphones récupèrent la nouvelle version (elle s'affiche au lancement suivant).
