// Configuration Firebase du carnet partagé.
// Ces deux valeurs identifient le projet : elles ne sont pas secrètes (la sécurité vient des règles
// de firebase/firestore.rules et du code de chaque carnet). Voir le README, section « Carnet partagé ».
export const FIREBASE = {
  projectId: 'mes-recettes-8461f',
  apiKey: '',
};

// Relais Cloudflare (worker/relais-cloudflare.js) : lecture des vidéos par l'IA Gemini et import par lien.
// Son adresse n'est pas secrète : la clé Gemini reste cachée dans le worker. Voir le README, section « Lire les vidéos et les photos avec l'IA ».
export const RELAIS = {
  url: 'https://mes-recettes-relais.charline-foulon.workers.dev',
};
