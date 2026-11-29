// Contenu des jeux. Les grandes listes de questions sont dans js/questions/.
export { DAILY } from './questions/daily.js';
export { WYR } from './questions/wyr.js';
export { KNOW } from './questions/know.js';
export { WHO } from './questions/who.js';

// Listes de la roue. "players" est remplacé par vos deux prénoms.
export const WHEEL_PRESETS = [
  { id: "film", label: "Film", options: ["Comédie", "Action", "Horreur", "Romance", "Dessin animé", "Documentaire", "Thriller", "Science-fiction"] },
  { id: "resto", label: "Resto", options: ["Pizza", "Sushi", "Burger", "Indien", "Libanais", "Thaï", "Crêperie", "À la maison"] },
  { id: "corvee", label: "Qui s'y colle", options: "players" },
  { id: "sortie", label: "Sortie", options: ["Ciné", "Balade", "Bowling", "Musée", "Un verre", "Soirée jeux", "Concert", "Escape game"] },
  { id: "maison", label: "Soirée maison", options: ["Jeux de société", "Film et plaid", "On cuisine ensemble", "Karaoké", "Bain et bougies", "Puzzle", "Soirée photos souvenirs", "Spa maison"] },
  { id: "dessert", label: "Dessert", options: ["Crêpes", "Gâteau au chocolat", "Glace", "Tiramisu", "Fruits", "Cookies", "Tarte", "Rien, on est sages"] },
  { id: "gage", label: "Gage", options: ["Un massage de 10 min", "Faire le petit-déj demain", "Une déclaration en chantant", "Faire la vaisselle", "Un bisou surprise", "Choisir le prochain film", "Une danse ridicule", "Un compliment toutes les heures"] },
];
