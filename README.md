# Sakura Night 🌸

**Un cerisier japonais animé, entièrement dessiné avec des caractères, et un thème assorti pour tout l'ordinateur : Windows, Chrome, terminal et assistants IA.**

![Le fond d'écran Sakura Night](captures/fond-ecran.jpg)

## Contenu

| Dossier | Rôle |
|---|---|
| `web/` | Fond d'écran animé (JavaScript et WebGL2, sans dépendance) |
| `newtab/` | Extension Chrome : nouvel onglet, barre latérale, bloqueur de publicités, bruit de touches, sélection rose |
| `theme/` | Thème de couleurs pour Chrome |
| `windows/` | Thème Windows 11 : couleurs, curseurs, images et réglages Windhawk (barre des tâches, menu Démarrer, notifications, Explorateur, Paramètres, horloge, widgets) |
| `taskbar/` | Images de la barre des tâches et des réglages rapides |
| `terminal/` | Palette de couleurs pour Windows Terminal |
| `chatgpt-theme/` | Feuille de style pour l'application ChatGPT |
| `claude-theme/` | Thème pour Claude Code, avec un petit samouraï en caractères |
| `keys/` | Petit programme Windows (C#) : bruit de touches dans la barre d'adresse de Chrome et maintien de la couleur de sélection |

## Points forts

- Arbre, lac, lune, pétales et décor générés par le code, sans image de fond.
- Des dizaines de milliers de caractères affichés en temps réel.
- Densité, vent, pétales et vitesse réglables.
- Compatible avec Lively Wallpaper et Wallpaper Engine.

## Essayer

**Fond d'écran :** ouvrir `web/index.html` dans un navigateur récent.

**Extension Chrome :**
1. Ouvrir `chrome://extensions` et activer le **mode développeur**.
2. Cliquer sur **Charger l'extension non empaquetée**.
3. Choisir le dossier `newtab/`.

Pour le thème de couleurs, refaire les mêmes étapes avec le dossier `theme/`.

**Windows 11 :**
1. Placer ce dépôt dans `C:\SakuraNight` (les fichiers utilisent ce chemin).
2. Ouvrir `windows\Sakura Night.theme` pour les couleurs, le fond et les curseurs.
3. Pour le reste, installer [Windhawk](https://windhawk.net), ouvrir le module voulu, puis coller le fichier de `windows\windhawk\` dans ses réglages avancés.

**Terminal :** ajouter la palette de `terminal/sakura-night.json` à la liste `schemes` de Windows Terminal.

**Claude Code :** `claude --plugin-dir claude-theme/sakura-night`

**Bruit de touches dans la barre d'adresse :** lancer `keys\install.ps1` (et `keys\install.ps1 -Remove` pour l'enlever).

## Vie privée

- **Extension :** elle doit pouvoir agir sur les pages web pour jouer le son, bloquer les publicités et afficher la barre. Elle n'enregistre pas ce qui est tapé et ne l'envoie nulle part. Une recherche lancée depuis le nouvel onglet passe par le moteur de recherche du navigateur.
- **`keys/` :** le programme ne voit pas quelles touches sont utilisées. Windows lui signale seulement qu'un champ de texte de Chrome a changé.

## Crédits

- `newtab/blocklist.json` provient d'[EasyList et EasyPrivacy](https://easylist.to) (GPLv3 ou CC BY-SA 3.0). Les adresses ont été extraites et triées avec `tools/build_blocklist.py`, qui en ajoute quelques-unes.
- `windows/widgets-mod/` est une adaptation du module *Windows 11 File Explorer Styler* de [m417z](https://github.com/m417z), sous licence GPLv3 (texte dans le dossier).
- `claude-theme/sakura-night/hooks/make-colors.js` est un fichier fourni par l'outil de création de thèmes de Claude Code.

## Réalisé avec l'aide de l'IA

Le code a été écrit en grande partie par une IA (Claude Code). J'ai choisi l'univers visuel et les fonctions, testé le rendu sur mon ordinateur et demandé les corrections jusqu'au résultat voulu.
