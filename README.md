# Sakura Night 🌸

**Un cerisier japonais animé, entièrement dessiné avec des caractères, et un thème assorti pour Chrome.**

![Le fond d'écran Sakura Night](captures/fond-ecran.jpg)

## Contenu

| Dossier | Rôle |
|---|---|
| `web/` | Le fond d'écran animé (JavaScript et WebGL2, sans dépendance) |
| `newtab/` | Extension Chrome : nouvel onglet animé, bruit de touches et lettres roses pendant la saisie |
| `theme/` | Thème de couleurs pour Chrome |

## Points forts

- Arbre, lac, lune, pétales et décor générés par le code, sans image de fond.
- Des dizaines de milliers de caractères affichés en temps réel.
- Densité, vent, pétales et vitesse réglables.
- Compatible avec Lively Wallpaper et Wallpaper Engine.

## Essayer

**Fond d'écran :** ouvrir `web/index.html` dans un navigateur récent.

**Nouvel onglet Chrome :**
1. Ouvrir `chrome://extensions` et activer le **mode développeur**.
2. Cliquer sur **Charger l'extension non empaquetée**.
3. Choisir le dossier `newtab/`.

Pour le thème, refaire les mêmes étapes avec le dossier `theme/`.

## Vie privée

L'extension doit pouvoir agir sur les pages web pour jouer le son et colorer le texte. Elle n'enregistre pas ce qui est tapé et ne l'envoie nulle part : le code est dans `newtab/typing.js`. Une recherche lancée depuis le nouvel onglet passe par le moteur de recherche du navigateur.

## Réalisé avec l'aide de l'IA

Le code a été écrit en grande partie par une IA (Claude Code). J'ai choisi l'univers visuel et les fonctions, testé le rendu sur mon ordinateur et demandé les corrections jusqu'au résultat voulu.
