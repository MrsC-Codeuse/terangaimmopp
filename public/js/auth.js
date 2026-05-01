/**
 * auth.js — Teranga Immo
 * Gestion authentification exposée via window.Auth
 * Dépend de window.Api (api.js)
 */

window.Auth = {

  _SESSION_KEY: 'teranga_user',

  /**
   * Connexion : POST /api/auth/login
   * Stocke l'utilisateur dans sessionStorage
   */
  async login(email, password) {
    const json = await window.Api.post('/api/auth/login', { email, password });
    if (json && json.data) {
      sessionStorage.setItem(this._SESSION_KEY, JSON.stringify(json.data));
      return json.data;
    }
    throw new Error('Réponse inattendue du serveur.');
  },

  /**
   * Déconnexion : POST /api/auth/logout
   * Vide le sessionStorage et redirige vers login.html
   */
  async logout() {
    try {
      await window.Api.post('/api/auth/logout');
    } catch (_) {
      // On continue même si le serveur échoue
    }
    sessionStorage.removeItem(this._SESSION_KEY);
    window.location.href = '/login.html';
  },

  /**
   * Récupère l'utilisateur courant depuis l'API
   * Met à jour le sessionStorage
   */
  async me() {
    const json = await window.Api.get('/api/auth/me');
    const user = json && json.data ? json.data : null;
    if (user) sessionStorage.setItem(this._SESSION_KEY, JSON.stringify(user));
    return user;
  },

  /**
   * Lit l'utilisateur depuis sessionStorage (synchrone)
   */
  getUser() {
    try {
      const raw = sessionStorage.getItem(this._SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  /**
   * Retourne true si l'utilisateur connecté est admin
   */
  isAdmin() {
    const user = this.getUser();
    return user && user.role === 'admin';
  },

  /**
   * Retourne true si l'utilisateur connecté est client
   */
  isClient() {
    const user = this.getUser();
    return user && user.role === 'client';
  },

  /**
   * Protège une page :
   * - si non connecté → redirect /login.html (avec redirect param)
   * - si mauvais rôle → redirect selon rôle
   * @param {string|null} role - 'admin', 'client', ou null (juste authentifié)
   */
  requireAuth(role) {
    const user = this.getUser();

    if (!user) {
      const currentPage = window.location.pathname + window.location.search;
      window.location.href = '/login.html?redirect=' + encodeURIComponent(currentPage);
      return false;
    }

    if (role && user.role !== role) {
      if (user.role === 'admin') {
        window.location.href = '/admin/dashboard.html';
      } else {
        window.location.href = '/client/dashboard.html';
      }
      return false;
    }

    // Tenter de renouveler le token en arrière-plan (sliding session)
    this._tryRefresh();

    return true;
  },

  /**
   * Renouvelle silencieusement le cookie JWT si proche de l'expiration.
   * Utilise fetch directement pour éviter la redirection auto de api.js sur 401.
   */
  async _tryRefresh() {
    try {
      await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      // Silencieux — api.js gère naturellement les redirections sur 401
    } catch (_) {}
  },
};
