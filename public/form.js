/**
 * form.js — Teranga Immo
 * Gestion du formulaire d'ajout de bien immobilier
 * POST vers /api/biens
 */

const API_URL = '/api/biens';

// ─── Sélecteurs ──────────────────────────────────────────────────────────────
const form       = document.getElementById('bien-form');
const submitBtn  = document.getElementById('submit-btn');
const btnLabel   = document.getElementById('btn-label');
const spinner    = document.getElementById('spinner');
const toastCont  = document.getElementById('toast-container');

// Champs requis (id du champ → id du message d'erreur)
const REQUIRED_FIELDS = [
  { id: 'titre',        errId: 'err-titre' },
  { id: 'type',         errId: 'err-type' },
  { id: 'statut',       errId: 'err-statut' },
  { id: 'prix',         errId: 'err-prix' },
  { id: 'localisation', errId: 'err-localisation' },
];

// ─── validateForm ─────────────────────────────────────────────────────────────
/**
 * Vérifie que tous les champs requis sont remplis.
 * Applique / retire les classes d'erreur visuelles.
 * @param {Object} data — données du formulaire
 * @returns {string[]} tableau d'erreurs (vide si tout est valide)
 */
function validateForm(data) {
  const errors = [];

  REQUIRED_FIELDS.forEach(({ id, errId }) => {
    const input   = document.getElementById(id);
    const errSpan = document.getElementById(errId);
    const value   = (data[id] ?? '').toString().trim();

    if (!value) {
      errors.push(id);
      input.classList.add('error');
      if (errSpan) errSpan.classList.add('visible');
    } else {
      input.classList.remove('error');
      if (errSpan) errSpan.classList.remove('visible');
    }
  });

  return errors;
}

// ─── clearFieldError ──────────────────────────────────────────────────────────
/**
 * Retire l'état d'erreur d'un champ à la saisie.
 */
function clearFieldError(fieldId) {
  const input = document.getElementById(fieldId);
  if (!input) return;
  const entry = REQUIRED_FIELDS.find(f => f.id === fieldId);
  if (!entry) return;

  const value = input.value.trim();
  if (value) {
    input.classList.remove('error');
    const errSpan = document.getElementById(entry.errId);
    if (errSpan) errSpan.classList.remove('visible');
  }
}

// ─── showToast ────────────────────────────────────────────────────────────────
/**
 * Affiche une notification flottante.
 * @param {string} message — texte à afficher
 * @param {'success'|'error'} type — type de notification
 * @param {number} [duration=4000] — durée en ms avant disparition automatique
 */
function showToast(message, type = 'success', duration = 4000) {
  const icon = type === 'success' ? '✓' : '✕';

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.setAttribute('role', 'alert');
  toast.innerHTML = `
    <span class="toast-icon">${icon}</span>
    <span class="toast-text">${message}</span>
  `;

  // Fermeture au clic
  toast.addEventListener('click', () => removeToast(toast));

  toastCont.appendChild(toast);

  // Suppression automatique
  const timer = setTimeout(() => removeToast(toast), duration);
  toast._timer = timer;
}

function removeToast(toast) {
  clearTimeout(toast._timer);
  toast.classList.add('removing');
  toast.addEventListener('animationend', () => toast.remove(), { once: true });
}

// ─── setLoading ───────────────────────────────────────────────────────────────
/**
 * Active ou désactive l'état de chargement du bouton de soumission.
 * @param {boolean} loading
 */
function setLoading(loading) {
  if (loading) {
    submitBtn.disabled = true;
    submitBtn.classList.add('btn-loading');
    btnLabel.textContent = 'Enregistrement…';
    spinner.style.display = 'block';
  } else {
    submitBtn.disabled = false;
    submitBtn.classList.remove('btn-loading');
    btnLabel.textContent = 'Enregistrer le bien';
    spinner.style.display = 'none';
  }
}

// ─── collectData ──────────────────────────────────────────────────────────────
/**
 * Collecte et normalise les valeurs du formulaire.
 * @returns {Object}
 */
function collectData() {
  return {
    titre:        document.getElementById('titre').value.trim(),
    type:         document.getElementById('type').value,
    statut:       document.getElementById('statut').value,
    prix:         parseFloat(document.getElementById('prix').value) || '',
    superficie:   parseFloat(document.getElementById('superficie').value) || '',
    localisation: document.getElementById('localisation').value.trim(),
    description:  document.getElementById('description').value.trim(),
  };
}

// ─── handleSubmit ─────────────────────────────────────────────────────────────
/**
 * Gestionnaire de soumission du formulaire.
 * Collecte les données, valide, envoie POST à l'API.
 * @param {SubmitEvent} e
 */
async function handleSubmit(e) {
  e.preventDefault();

  const data   = collectData();
  const errors = validateForm(data);

  if (errors.length > 0) {
    // Focus sur le premier champ en erreur
    document.getElementById(errors[0])?.focus();
    showToast(
      `Veuillez remplir tous les champs obligatoires (${errors.length} manquant${errors.length > 1 ? 's' : ''}).`,
      'error'
    );
    return;
  }

  setLoading(true);

  try {
    const formData = new FormData();
    Object.entries(data).forEach(([k, v]) => { if (v !== '') formData.append(k, v); });
    if (imageInput && imageInput.files[0]) formData.append('image', imageInput.files[0]);

    const response = await fetch(API_URL, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });

    if (!response.ok) {
      let errorMsg = `Erreur serveur (${response.status})`;
      try {
        const errData = await response.json();
        if (errData?.message) errorMsg = errData.message;
      } catch {
        // pas de JSON dans la réponse d'erreur
      }
      throw new Error(errorMsg);
    }

    // Succès
    showToast('Bien enregistré avec succès ! Redirection en cours…', 'success', 3000);
    form.reset();

    setTimeout(() => {
      window.location.href = '/admin/biens.html';
    }, 2000);

  } catch (err) {
    console.error('[TerangaImmo] Erreur POST /api/biens :', err);
    showToast(err.message || 'Une erreur inattendue est survenue. Veuillez réessayer.', 'error');
  } finally {
    setLoading(false);
  }
}

// ─── Aperçu image ─────────────────────────────────────────────────────────────
const imageInput = document.getElementById('image');
const uploadPreview = document.getElementById('upload-preview');
const uploadPlaceholder = document.getElementById('upload-placeholder');
const uploadZone = document.getElementById('upload-zone');

if (imageInput) {
  imageInput.addEventListener('change', () => {
    const file = imageInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
      uploadPreview.src = e.target.result;
      uploadPreview.style.display = 'block';
      uploadPlaceholder.style.display = 'none';
    };
    reader.readAsDataURL(file);
  });

  uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.classList.add('drag-over'); });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('drag-over'));
  uploadZone.addEventListener('drop', e => {
    e.preventDefault();
    uploadZone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && /image\/(jpeg|png|webp)/.test(file.type)) {
      const dt = new DataTransfer();
      dt.items.add(file);
      imageInput.files = dt.files;
      imageInput.dispatchEvent(new Event('change'));
    }
  });
}

// ─── Écouteurs d'événements ───────────────────────────────────────────────────

// Soumission
form.addEventListener('submit', handleSubmit);

// Nettoyage en temps réel des erreurs à la saisie
REQUIRED_FIELDS.forEach(({ id }) => {
  const input = document.getElementById(id);
  if (!input) return;
  const event = (input.tagName === 'SELECT') ? 'change' : 'input';
  input.addEventListener(event, () => clearFieldError(id));
});
