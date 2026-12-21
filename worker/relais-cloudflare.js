// Relais personnel (facultatif) pour importer des recettes par lien, à déployer gratuitement sur Cloudflare Workers.
// Il récupère la page d'une recette et la renvoie à l'appli. Voir le README, section « Relais personnel ».

const ALLOWED_ORIGIN = '*'; // Mets l'adresse de ton appli pour la réserver, ex. 'https://moi.github.io'

export default {
  async fetch(request) {
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Accept',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    const target = new URL(request.url).searchParams.get('url');
    if (!target || !/^https?:\/\//i.test(target)) {
      return new Response('Paramètre ?url= manquant', { status: 400, headers: cors });
    }
    const res = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'Accept-Language': 'fr-FR,fr;q=0.9',
        Accept: 'text/html',
      },
      redirect: 'follow',
    });
    const type = res.headers.get('content-type') || '';
    if (!type.includes('html')) return new Response('Ce lien ne renvoie pas une page web', { status: 415, headers: cors });
    return new Response(await res.text(), {
      status: res.status,
      headers: { ...cors, 'Content-Type': 'text/html; charset=utf-8' },
    });
  },
};
