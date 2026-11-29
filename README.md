# Nous deux ♥

Web app de petits jeux à deux.

## Jeux disponibles
- **Question du jour** : une question par jour, réponses cachées jusqu'à ce que les deux aient répondu
- **Tu préfères…** : 8 dilemmes, score de compatibilité
- **Qui me connaît le mieux ?** : l'un répond sur lui-même, l'autre devine (1 point par bonne réponse)
- **Roue du destin** : film, resto, corvées, sortie… listes modifiables
- **Scores** : points, compatibilité moyenne, série de jours

## Structure
```
index.html
css/style.css
js/app.js     écrans, navigation, logique des jeux
js/data.js    toutes les questions (à enrichir librement)
js/store.js   stockage : local, ou Firebase (connexion + données partagées)
js/sky.js     ciel de cœurs animé en fond
js/firebase-config.js   à remplir avec la config Firebase
manifest.webmanifest + icons/   installation sur l'écran d'accueil
```

## Lancer en local
Les modules JS demandent un petit serveur :
```
python3 -m http.server 8000
```
puis ouvrir http://localhost:8000

## Activer la connexion (Firebase)
1. Créer le projet Firebase, activer Authentication > E-mail/Mot de passe et Firestore
2. Coller le `firebaseConfig` dans `js/firebase-config.js`
3. Publier les règles : `firebase deploy --only firestore:rules`
4. Mettre en ligne : `firebase deploy --only hosting`
5. Chacun crée son compte depuis l'écran de connexion. Les deux premiers comptes forment le couple, ensuite c'est verrouillé.

## Prochaines étapes
- Nouveaux jeux : Pictionary, bocal à souvenirs, capsule temporelle, bons cadeaux, défis, morpion…
