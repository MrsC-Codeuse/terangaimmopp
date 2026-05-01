/**
 * utils.js — Teranga Immo
 * Utilitaires globaux exposés via window.Utils
 */

window.Utils = {

  /**
   * Formate un prix en FCFA : "85 000 000 FCFA"
   */
  formatPrix(prix) {
    if (prix === null || prix === undefined || prix === '') return '—';
    const n = Number(prix);
    if (isNaN(n)) return '—';
    return n.toLocaleString('fr-FR') + ' FCFA';
  },

  /**
   * Formate une date ISO en "12 avril 2026"
   */
  formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  },

  /**
   * Formate une date ISO en "12/04/2026"
   */
  formatDateCourt(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  },

  /**
   * Met en majuscule la première lettre
   */
  capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
  },

  /**
   * Tronque une chaîne à n caractères avec "…"
   */
  truncate(str, n) {
    if (!str) return '';
    if (str.length <= n) return str;
    return str.slice(0, n).trimEnd() + '…';
  },

  /**
   * Retourne la classe CSS du badge selon le statut
   */
  getBadgeClass(statut) {
    const map = {
      vente:    'badge--vente',
      location: 'badge--location',
      vendu:    'badge--vendu',
      loue:     'badge--loue',
    };
    return map[(statut || '').toLowerCase()] || 'badge--vente';
  },

  /**
   * Retourne le label affiché du badge
   */
  getBadgeLabel(statut) {
    const map = {
      vente:    'À vendre',
      location: 'À louer',
      vendu:    'Vendu',
      loue:     'Loué',
    };
    return map[(statut || '').toLowerCase()] || Utils.capitalize(statut);
  },

  /**
   * Affiche un toast (success | error) en haut à droite.
   * Durée : 4 secondes.
   */
  showToast(message, type = 'success') {
    // Créer ou récupérer le conteneur
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.setAttribute('role', 'status');
      container.setAttribute('aria-live', 'polite');
      container.setAttribute('aria-atomic', 'false');
      container.style.cssText = [
        'position:fixed',
        'top:1.25rem',
        'right:1.25rem',
        'z-index:9999',
        'display:flex',
        'flex-direction:column',
        'gap:0.6rem',
        'pointer-events:none',
      ].join(';');
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = 'toast ' + type;

    const icon = type === 'success' ? '✓' : '✕';
    const iconEl = document.createElement('div');
    iconEl.className = 'toast-icon';
    iconEl.textContent = icon;
    const textEl = document.createElement('div');
    textEl.className = 'toast-text';
    textEl.textContent = message;
    toast.appendChild(iconEl);
    toast.appendChild(textEl);

    container.appendChild(toast);

    // Auto-remove après 4s
    const timer = setTimeout(() => {
      Utils.removeToast(toast);
    }, 4000);

    // Clic pour fermer immédiatement
    toast.addEventListener('click', () => {
      clearTimeout(timer);
      Utils.removeToast(toast);
    });

    return toast;
  },

  /**
   * Supprime un toast avec animation slide-out
   */
  removeToast(toast) {
    if (!toast || toast.classList.contains('removing')) return;
    toast.classList.add('removing');
    toast.addEventListener('animationend', () => {
      toast.remove();
    }, { once: true });
    // Fallback si animation non détectée
    setTimeout(() => { if (toast.parentNode) toast.remove(); }, 400);
  },
};
