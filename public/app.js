const API = 'http://localhost:3000/api/biens';

let allBiens = [];
let activeType = 'tous';
let activeStatut = 'tous';
let currentBienId = null;

const grid = document.getElementById('grid-biens');
const modalOverlay = document.getElementById('modal-overlay');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const modalDeleteBtn = document.getElementById('modal-delete-btn');

// ── Icônes par type ──────────────────────────────────────────────────────────
const typeIcons = {
  maison: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5z"/><path d="M9 21V12h6v9"/></svg>`,
  appartement: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M3 9h6"/><path d="M3 15h6"/><path d="M15 3v18"/><path d="M15 9h6"/><path d="M15 15h6"/></svg>`,
  villa: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20h20"/><path d="M4 20V10l8-6 8 6v10"/><path d="M10 20v-6h4v6"/></svg>`,
  terrain: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 22h20"/><path d="M6 18l6-10 6 10"/><path d="M2 22L12 8l10 14"/></svg>`,
  bureau: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="18" rx="2"/><path d="M2 9h20"/><path d="M9 21V9"/></svg>`,
};

const pinIcon = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
const areaIcon = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>`;

// ── Helpers ──────────────────────────────────────────────────────────────────
function formatPrix(prix) {
  if (prix === undefined || prix === null) return 'Prix non défini';
  return Number(prix).toLocaleString('fr-FR').replace(/\u202f/g, ' ') + ' FCFA';
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d)) return dateStr;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function getBadgeClass(statut) {
  const map = {
    'à vendre': 'badge--vente',
    'à louer': 'badge--location',
    'vendu': 'badge--vendu',
    'loué': 'badge--loue',
  };
  return map[(statut || '').toLowerCase()] || 'badge--vente';
}

function getBadgeLabel(statut) {
  const map = {
    'à vendre': 'À vendre',
    'à louer': 'À louer',
    'vendu': 'Vendu',
    'loué': 'Loué',
  };
  return map[(statut || '').toLowerCase()] || capitalize(statut);
}

function getTypeIcon(type) {
  return typeIcons[(type || '').toLowerCase()] || typeIcons.maison;
}

function showLoader() {
  grid.innerHTML = `<div class="loader-wrap"><div class="loader"></div></div>`;
}

function showEmpty() {
  grid.innerHTML = `
    <div class="empty-state">
      <div class="empty-state__icon">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      </div>
      <p class="empty-state__title">Aucun bien trouvé</p>
      <p class="empty-state__subtitle">Essayez de modifier vos filtres ou ajoutez un nouveau bien.</p>
    </div>`;
}

// ── Stats ────────────────────────────────────────────────────────────────────
function updateStats(biens) {
  document.getElementById('stat-total').textContent = biens.length;
  document.getElementById('stat-vente').textContent = biens.filter(b => b.statut === 'à vendre').length;
  document.getElementById('stat-location').textContent = biens.filter(b => b.statut === 'à louer').length;
}

// ── Fetch biens ──────────────────────────────────────────────────────────────
async function fetchBiens() {
  showLoader();
  try {
    const res = await fetch(API);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    allBiens = json.data || [];
    updateStats(allBiens);
    filterBiens(activeType, activeStatut);
  } catch (err) {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        </div>
        <p class="empty-state__title">Impossible de charger les biens</p>
        <p class="empty-state__subtitle">Vérifiez que le serveur est démarré sur le port 3000.</p>
      </div>`;
  }
}

// ── Filter ───────────────────────────────────────────────────────────────────
function filterBiens(type, statut) {
  activeType = type;
  activeStatut = statut;

  let filtered = allBiens;
  const statutMap = { vente: 'à vendre', location: 'à louer' };
  if (type !== 'tous') {
    filtered = filtered.filter(b => (b.type || '').toLowerCase() === type);
  }
  if (statut !== 'tous') {
    const dbStatut = statutMap[statut] || statut;
    filtered = filtered.filter(b => b.statut === dbStatut);
  }

  renderCards(filtered);
}

// ── Render cards ─────────────────────────────────────────────────────────────
function renderCards(biens) {
  if (!biens.length) {
    showEmpty();
    return;
  }

  grid.innerHTML = biens.map((b, i) => {
    const desc = b.description ? (b.description.length > 80 ? b.description.slice(0, 80) + '…' : b.description) : '';
    const type = capitalize(b.type || 'Bien');
    const icon = getTypeIcon(b.type);
    const badgeClass = getBadgeClass(b.statut);
    const badgeLabel = getBadgeLabel(b.statut);
    const delay = Math.min(i * 0.05, 0.4);

    const imgHtml = b.image
      ? `<img class="card__image" src="${b.image}" alt="${b.titre}" loading="lazy" />`
      : `<div class="card__image-placeholder"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></div>`;

    return `
      <article class="card" style="animation-delay:${delay}s" onclick="openModal('${b._id || b.id}')">
        ${imgHtml}
        <div class="card__header">
          <div class="card__type">${icon} ${type}</div>
          <span class="badge ${badgeClass}">${badgeLabel}</span>
        </div>
        <div class="card__body">
          <h2 class="card__title">${b.titre || b.title || 'Sans titre'}</h2>
          <div class="card__location">${pinIcon} <span>${b.localisation || b.location || '—'}</span></div>
          <div class="card__prix">${formatPrix(b.prix)}</div>
          <div class="card__meta">
            ${b.superficie ? `<span class="card__meta-item">${areaIcon} ${b.superficie} m²</span>` : ''}
          </div>
          ${desc ? `<p class="card__description">${desc}</p>` : ''}
        </div>
        <div class="card__footer">
          <button class="btn btn--primary" onclick="event.stopPropagation(); openModal('${b._id || b.id}')">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            Voir détails
          </button>
        </div>
      </article>`;
  }).join('');
}

// ── Modal ────────────────────────────────────────────────────────────────────
async function openModal(id) {
  currentBienId = id;
  modalTitle.textContent = 'Chargement…';
  modalBody.innerHTML = `<div class="loader-wrap"><div class="loader"></div></div>`;
  modalOverlay.classList.add('modal-overlay--open');
  document.body.style.overflow = 'hidden';

  try {
    const res = await fetch(`${API}/${id}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const b = json.data;

    modalTitle.textContent = b.titre || b.title || 'Détail du bien';

    const rows = [
      { icon: pinIcon, label: 'Localisation', value: b.localisation || b.location || '—' },
      { icon: getTypeIcon(b.type), label: 'Type', value: capitalize(b.type || '—') },
      {
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1v22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
        label: 'Prix',
        value: formatPrix(b.prix),
        cls: 'modal__row-value--prix',
      },
      {
        icon: areaIcon,
        label: 'Superficie',
        value: b.superficie ? `${b.superficie} m²` : '—',
      },
      {
        icon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
        label: 'Ajouté le',
        value: formatDate(b.date_ajout),
      },
    ];

    const badgeClass = getBadgeClass(b.statut);
    const badgeLabel = getBadgeLabel(b.statut);

    modalBody.innerHTML = `
      ${b.image ? `<img class="modal__image" src="${b.image}" alt="${b.titre}" />` : ''}
      <span class="badge ${badgeClass}" style="align-self:flex-start">${badgeLabel}</span>
      ${rows.map(r => `
        <div class="modal__row">
          ${r.icon}
          <span class="modal__row-label">${r.label}</span>
          <span class="modal__row-value ${r.cls || ''}">${r.value}</span>
        </div>`).join('')}
      ${b.description ? `<div class="modal__description">${b.description}</div>` : ''}`;
  } catch {
    modalBody.innerHTML = `<p style="color:var(--danger);padding:16px">Impossible de charger les détails.</p>`;
  }
}

function closeModal() {
  modalOverlay.classList.remove('modal-overlay--open');
  document.body.style.overflow = '';
  currentBienId = null;
}

// ── Delete ───────────────────────────────────────────────────────────────────
async function deleteBien(id) {
  if (!confirm('Confirmer la suppression de ce bien ? Cette action est irréversible.')) return;
  try {
    const res = await fetch(`${API}/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    closeModal();
    await fetchBiens();
  } catch {
    alert('Erreur lors de la suppression. Veuillez réessayer.');
  }
}

// ── Events ───────────────────────────────────────────────────────────────────
document.querySelectorAll('[data-type]').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('[data-type]').forEach(c => c.classList.remove('chip--active'));
    chip.classList.add('chip--active');
    filterBiens(chip.dataset.type, activeStatut);
  });
});

document.querySelectorAll('[data-statut]').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('[data-statut]').forEach(c => c.classList.remove('chip--active'));
    chip.classList.add('chip--active');
    filterBiens(activeType, chip.dataset.statut);
  });
});

document.getElementById('btn-reset').addEventListener('click', () => {
  document.querySelectorAll('[data-type]').forEach(c => c.classList.remove('chip--active'));
  document.querySelector('[data-type="tous"]').classList.add('chip--active');
  document.querySelectorAll('[data-statut]').forEach(c => c.classList.remove('chip--active'));
  document.querySelector('[data-statut="tous"]').classList.add('chip--active');
  filterBiens('tous', 'tous');
});

document.getElementById('modal-close').addEventListener('click', closeModal);
document.getElementById('modal-close-btn').addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

modalDeleteBtn.addEventListener('click', () => {
  if (currentBienId) deleteBien(currentBienId);
});

// ── Init ─────────────────────────────────────────────────────────────────────
fetchBiens();
