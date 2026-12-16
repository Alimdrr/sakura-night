# Sakura Night 🌸

**Un cerisier japonais animé, entièrement dessiné avec des caractères, et un thème assorti pour tout l'ordinateur : Windows, Chrome, Firefox, terminal et assistants IA.**

![Le fond d'écran Sakura Night](captures/fond-ecran.jpg)

## Contenu

| Dossier | Rôle |
|---|---|
| `web/` | Fond d'écran animé (JavaScript et WebGL2, sans dépendance) |
| `newtab/` | Extension Chrome : nouvel onglet, barre latérale, lecteur de musique, bloqueur de publicités, bruit de touches, sélection rose |
| `theme/` | Thème de couleurs pour Chrome |
| `firefox/` | La même extension pour Firefox, couleurs comprises (créée à partir de `newtab/` et `theme/` avec `tools/build_firefox.py`) |
| `windows/` | Thème Windows 11 : couleurs, curseurs, images et réglages Windhawk (barre des tâches, menu Démarrer, notifications, Explorateur, Paramètres, horloge, widgets) |
| `taskbar/` | Images de la barre des tâches et des réglages rapides |
| `terminal/` | Palette de couleurs pour Windows Terminal |
| `chatgpt-theme/` | Feuille de style pour l'application ChatGPT |
| `claude-theme/` | Thème pour Claude Code, avec un petit samouraï en caractères |
| `keys/` | Petit programme Windows (C#) : bruit de touches dans la barre d'adresse de Chrome et maintien de la couleur de sélection |

## Points forts

- Arbre, lac, lune, pétales et décor générés par le code, sans image de fond.
- Des dizaines de milliers de caractères affichés en temps réel.
- Une journée complète en 6 minutes : lever du soleil, journée rose et dorée, crépuscule, nuit étoilée.
- Un petit samouraï et son chat : il s'entraîne et mange le jour, dort la nuit, et vit chaque jour une aventure différente (suivre un papillon, pêcher, jouer avec un cerf-volant, jouer de la flûte, balayer les pétales).
- Chaque nuit, un démon sort du lac (cornes, crête d'épines, quatre yeux, mâchoire pleine de dents, longs bras griffus, queue) : il traverse l'île à pas lourds, s'arrête pour rugir, puis charge. Le samouraï passe derrière lui en un éclair et le découpe en pétales.

  ![Le démon du lac](captures/demon-du-lac.gif)

- Interactif à la souris : passer la souris dans l'arbre secoue les fleurs et fait tomber des pétales ; balayer la souris contre le samouraï pendant son entraînement, il pare avec son sabre (étincelles) ; le coup pèse : il plie les genoux et recule.
- Entraînement : vrai kata au sabre (garde basse, sabre levé, coupe droite et diagonale, coupe remontante), chaque coupe laisse un croissant de lumière en pixel art. Il dégaine et rengaine pour de vrai (la lame glisse hors du fourreau, puis y rentre lentement jusqu'au déclic).

- Un lecteur de musique dans la barre latérale : recherche par titre, artiste ou paroles (le morceau complet est joué par YouTube dans un onglet épinglé en arrière-plan, avec ses publicités, et commandé depuis le lecteur), recherche et téléchargement de morceaux et de sons libres, ajout de ses propres fichiers ou de liens collés (mp3, Jamendo, archive.org…), playlists, lecture qui continue d'une page à l'autre.
- WhatsApp, Discord, Spotify, YouTube, Twitch, ChatGPT et Claude s'ouvrent dans un panneau sur le côté du navigateur.
- Densité, vent, pétales et vitesse réglables.
- Compatible avec Lively Wallpaper et Wallpaper Engine.

## Essayer

**Fond d'écran :** ouvrir `web/index.html` dans un navigateur récent.

### Installer sur Chrome

Environ 2 minutes, sans compte GitHub.

1. Cliquer sur ce lien : **[télécharger Sakura Night](https://github.com/Alimdrr/sakura-night/archive/refs/heads/main.zip)**. Un fichier `sakura-night-main.zip` arrive dans les téléchargements (un ZIP est un dossier compressé en un seul fichier).
2. Ouvrir le dossier Téléchargements, faire un clic droit sur ce fichier, choisir **Extraire tout**, puis **Extraire**. Ranger le dossier obtenu à un endroit définitif (par exemple Documents). Chrome lit l'extension depuis ce dossier : s'il est supprimé, elle ne fonctionne plus.
3. Dans Chrome, écrire `chrome://extensions` dans la barre d'adresse et appuyer sur Entrée.
4. Activer le **mode développeur**, en haut à droite.
5. Cliquer sur **Charger l'extension non empaquetée** et choisir le dossier `theme` : les onglets et la barre d'outils passent en prune et rose.
6. Cliquer encore sur **Charger l'extension non empaquetée** et choisir le dossier `newtab` : nouvel onglet animé, barre latérale, bloqueur de publicités et bruit de touches.

Il faut choisir `theme` et `newtab` eux-mêmes, pas le grand dossier qui les contient. Chacun peut s'installer sans l'autre.

**Mettre à jour :** télécharger de nouveau le ZIP et remplacer les fichiers au même endroit, puis ouvrir un nouvel onglet.

**Enlever :** pour les couleurs, Paramètres > Apparence > **Rétablir le thème par défaut**. Pour le reste, bouton **Supprimer** de l'extension dans `chrome://extensions`.

### Installer sur Firefox

Firefox 140 ou plus récent, sur ordinateur. Une seule extension contient tout : couleurs, nouvel onglet, barre latérale, bloqueur de publicités et bruit de touches.

1. Dans Firefox, télécharger ce fichier : **[Sakura Night pour Firefox](https://github.com/Alimdrr/sakura-night/raw/main/sakura-night-firefox.xpi)**.
2. Faire glisser le fichier téléchargé dans la fenêtre de Firefox, puis cliquer sur **Ajouter**.
3. Ouvrir un nouvel onglet et accepter si Firefox demande de garder la nouvelle page.

L'extension est signée par Mozilla : elle reste installée après la fermeture de Firefox et se met à jour toute seule depuis ce dépôt. Le lecteur de musique et le panneau des applications arrivent avec la version 1.16.0, en attente de signature.

**Enlever :** ouvrir `about:addons`, puis **Supprimer** dans le menu de l'extension.

**Différence avec Chrome :** Firefox interdit aux extensions d'ouvrir ses propres pages (paramètres, mots de passe…). La barre copie donc leur adresse, à coller dans la barre d'adresse.

### Le reste

**Windows 11 :**
1. Placer ce dépôt dans `C:\SakuraNight` (les fichiers utilisent ce chemin).
2. Ouvrir `windows\Sakura Night.theme` pour les couleurs, le fond et les curseurs.
3. Pour le reste, installer [Windhawk](https://windhawk.net), ouvrir le module voulu, puis coller le fichier de `windows\windhawk\` dans ses réglages avancés.

**Terminal :** ajouter la palette de `terminal/sakura-night.json` à la liste `schemes` de Windows Terminal.

**Claude Code :** `claude --plugin-dir claude-theme/sakura-night`

**Bruit de touches dans la barre d'adresse :** lancer `keys\install.ps1` (et `keys\install.ps1 -Remove` pour l'enlever).

## Vie privée

- **Extension :** elle doit pouvoir agir sur les pages web pour jouer le son, bloquer les publicités et afficher la barre. Elle n'enregistre pas ce qui est tapé et ne l'envoie nulle part. Une recherche lancée depuis le nouvel onglet passe par le moteur de recherche du navigateur. L'historique, les favoris et les téléchargements sont lus seulement quand on ouvre leur panneau, et ne sont ni enregistrés ni envoyés. Une recherche de musique envoie les mots tapés à Deezer et Apple (« All songs ») ou à Openverse, et les morceaux viennent de sites comme Jamendo et Freesound ; la musique ajoutée reste sur l'ordinateur. Sur Firefox, les icônes des sites affichés dans le nouvel onglet sont gardées sur l'ordinateur.
- **`keys/` :** le programme ne voit pas quelles touches sont utilisées. Windows lui signale seulement qu'un champ de texte de Chrome a changé.

## Crédits

- `newtab/blocklist.json` provient d'[EasyList et EasyPrivacy](https://easylist.to) (GPLv3 ou CC BY-SA 3.0). Les adresses ont été extraites et triées avec `tools/build_blocklist.py`, qui en ajoute quelques-unes.
- `windows/widgets-mod/` est une adaptation du module *Windows 11 File Explorer Styler* de [m417z](https://github.com/m417z), sous licence GPLv3 (texte dans le dossier).
- `claude-theme/sakura-night/hooks/make-colors.js` est un fichier fourni par l'outil de création de thèmes de Claude Code.

- La recherche de musique utilise [Openverse](https://openverse.org). Chaque morceau garde la licence de son auteur, affichée sous le titre.

- Panneau des applications : ces sites refusent normalement d'être affichés dans une autre page (protection contre les faux clics). L'extension lève ce blocage pour ces sept sites, dans son panneau seulement ; les onglets normaux gardent toute leur protection.

## Réalisé avec l'aide de l'IA

Le code a été écrit en grande partie par une IA (Claude Code). J'ai choisi l'univers visuel et les fonctions, testé le rendu sur mon ordinateur et demandé les corrections jusqu'au résultat voulu.
