/**
 * api.js — Teranga Immo
 * Wrapper fetch global exposé via window.Api
 * Toutes les requêtes utilisent credentials: 'include' (httpOnly cookies JWT)
 * En cas de 401 → redirect vers /login.html
 */

window.Api = (function () {

  const BASE = window.location.origin;

  async function _request(method, url, body, isForm) {
    const fullUrl = url.startsWith('http') ? url : BASE + url;

    const options = {
      method,
      credentials: 'include',
    };

    if (body !== undefined && body !== null) {
      if (isForm) {
        // FormData : pas de Content-Type (le navigateur le gère)
        options.body = body;
      } else {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = JSON.stringify(body);
      }
    }

    let response;
    try {
      response = await fetch(fullUrl, options);
    } catch (err) {
      throw new Error('Impossible de contacter le serveur. Vérifiez votre connexion.');
    }

    // Gestion 401 : non authentifié → redirect login
    if (response.status === 401) {
      const currentPage = window.location.pathname + window.location.search;
      window.location.href = '/login.html?redirect=' + encodeURIComponent(currentPage);
      // On ne résout pas la promesse pour stopper l'exécution
      return new Promise(() => {});
    }

    let json;
    try {
      json = await response.json();
    } catch {
      throw new Error('Réponse invalide du serveur.');
    }

    if (!response.ok) {
      const serverMsg = json && json.message;
      const friendlyMap = {
        400: 'Les informations saisies sont incorrectes. Vérifiez le formulaire.',
        403: 'Vous n\'avez pas les droits pour effectuer cette action.',
        404: 'La ressource demandée est introuvable.',
        409: serverMsg || 'Un conflit existe déjà (doublon ou dates indisponibles).',
        429: serverMsg || 'Trop de tentatives. Veuillez patienter quelques minutes.',
        500: 'Une erreur interne est survenue. Réessayez dans quelques instants.',
        503: 'Le service est temporairement indisponible. Réessayez plus tard.',
      };
      const msg = serverMsg || friendlyMap[response.status] || `Erreur ${response.status}`;
      const err = new Error(msg);
      err.status = response.status;
      throw err;
    }

    return json;
  }

  return {
    /** GET */
    async get(url) {
      return _request('GET', url);
    },

    /** POST avec JSON body */
    async post(url, body) {
      return _request('POST', url, body, false);
    },

    /** POST avec FormData (multipart) */
    async postForm(url, formData) {
      return _request('POST', url, formData, true);
    },

    /** PUT avec JSON body */
    async put(url, body) {
      return _request('PUT', url, body, false);
    },

    /** PUT avec FormData (multipart) */
    async putForm(url, formData) {
      return _request('PUT', url, formData, true);
    },

    /** DELETE (with optional JSON body) */
    async delete(url, body) {
      return _request('DELETE', url, body || undefined, false);
    },
  };
})();
