/**
 * settings-loader.js — Teranga Immo
 * Applique les paramètres CMS sur les pages publiques.
 * Supporte les mises à jour en temps réel via postMessage (live preview CMS).
 */
(function () {
  'use strict';

  let _base = {};         // settings chargés depuis l'API (version publiée)
  let _previewDraft = null; // dernier brouillon reçu via postMessage

  /* ═══════════════════════════════════════════
     MOTEUR D'APPLICATION DES SETTINGS AU DOM
  ═══════════════════════════════════════════ */
  function applySettings(s) {
    applyTexts(s);
    applyHero(s);
    applyLogo(s);
    applyColors(s);
    applyTypography(s);
    applyBackgrounds(s);
    applySections(s);
    applyTestimonials(s);
    applyAgenceInfo(s);
    applyStats(s);
    applyAproposImage(s);
  }

  /* ── Photo section À propos ── */
  function applyAproposImage(s) {
    const url = s['apropos.image']?.trim();
    const img = document.getElementById('apropos-img');
    const placeholder = document.getElementById('apropos-img-placeholder');
    if (!img) return;
    if (url) {
      img.src = url;
      img.style.display = 'block';
      if (placeholder) placeholder.style.display = 'none';
    } else {
      img.style.display = 'none';
      if (placeholder) placeholder.style.display = '';
    }
  }

  /* ── Textes hero ── */
  function applyTexts(s) {
    setTextContent('[data-cms="hero.titre"]',      s['hero.titre']);
    setTextContent('[data-cms="hero.sous_titre"]', s['hero.sous_titre']);
    setTextContent('[data-cms="cta.titre"]',       s['cta.titre']);
    setTextContent('[data-cms="cta.sous_titre"]',  s['cta.sous_titre']);
  }

  /* ── Fond du hero ── */
  function applyHero(s) {
    const hero = qs('[data-cms-section="hero"]');
    if (!hero) return;
    if (s['hero.image']?.trim()) {
      hero.style.backgroundImage    = `url(${s['hero.image']})`;
      hero.style.backgroundSize     = 'cover';
      hero.style.backgroundPosition = 'center';
      hero.style.backgroundRepeat   = 'no-repeat';
    } else if (s['hero.gradient']?.trim()) {
      hero.style.backgroundImage = 'none';
      hero.style.background      = s['hero.gradient'];
    }
  }

  /* ── Logo ── */
  function applyLogo(s) {
    const url = s['logo.url']?.trim();

    const logoImg     = document.getElementById('nav-logo-img');
    const logoDefault = document.getElementById('nav-logo-default');

    if (url) {
      if (logoImg)     { logoImg.src = url; logoImg.style.display = 'block'; }
      if (logoDefault)   logoDefault.style.display = 'none';
    } else {
      if (logoImg)     logoImg.style.display = 'none';
      if (logoDefault) logoDefault.style.display = '';
    }

    /* Compatibilité : toute autre balise <img data-cms="logo"> dans la page */
    qsAll('[data-cms="logo"]').forEach(el => {
      if (el.id === 'nav-logo-img') return;
      if (el.tagName === 'IMG' && url) el.src = url;
    });
  }

  /* ── Couleurs accent & fond ── */
  function applyColors(s) {
    const root = document.documentElement;
    let css = '';

    if (s['couleur.accent']) {
      const a   = s['couleur.accent'];
      const rgb = hexToRgb(a);
      const r   = rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : null;

      /* ── Design luxueux : override les variables CSS directement ── */
      root.style.setProperty('--gold',      a);
      root.style.setProperty('--cms-accent', a);
      if (r) {
        root.style.setProperty('--gold-light', `rgba(${r}, 0.55)`);
        root.style.setProperty('--gold-dark',  a);
      }

      /* ── Fallback !important pour éléments avec couleur hardcodée ── */
      css += `.btn-gold-primary { background: ${a} !important; color: var(--noir, #0A0A0A) !important; }`;
      css += `.btn-gold-primary:hover { background: ${a}cc !important; }`;
      css += `.nav-logo-accent { color: ${a} !important; }`;
      css += `.section-eyebrow { color: ${a} !important; }`;
      css += `.feature-icon { background: rgba(${r||'200,169,110'}, 0.12) !important; color: ${a} !important; }`;
      css += `.bien-badge { background: ${a} !important; color: var(--noir, #0A0A0A) !important; }`;
      css += `.temoignage-avatar { background: rgba(${r||'200,169,110'}, 0.15) !important; color: ${a} !important; }`;
      css += `.cta-deco-line { background: ${a} !important; }`;
      css += `.footer-social a:hover { color: ${a} !important; }`;
      if (r) {
        css += `.testimonial-stars { color: ${a} !important; }`;
      }

      /* ── Compatibilité pages Tailwind ── */
      css += `.text-gold { color: ${a} !important; }`;
      css += `.bg-gold   { background-color: ${a} !important; }`;
      css += `.border-gold { border-color: ${a} !important; }`;
      css += `.btn-gold  { background: ${a} !important; }`;
      css += `.hover\\:text-gold:hover { color: ${a} !important; }`;
      css += `.hover\\:border-gold:hover { border-color: ${a} !important; }`;
      css += `.focus\\:border-gold:focus { border-color: ${a} !important; }`;
      if (r) {
        css += `.bg-gold\\/20 { background-color: rgba(${r}, 0.2) !important; }`;
        css += `.bg-gold\\/40 { background-color: rgba(${r}, 0.4) !important; }`;
        css += `.border-gold\\/40 { border-color: rgba(${r}, 0.4) !important; }`;
        css += `.hover\\:bg-gold\\/20:hover { background-color: rgba(${r}, 0.2) !important; }`;
        css += `.bg-gold-light { background-color: rgba(${r}, 0.15) !important; }`;
      }
    }

    if (s['couleur.fond']) {
      const f = s['couleur.fond'];
      root.style.setProperty('--blanc', f);
      root.style.setProperty('--cms-bg', f);
      css += `body { background-color: ${f} !important; }`;
    }

    if (s['couleur.texte']) {
      const t = s['couleur.texte'];
      root.style.setProperty('--cms-text', t);
      css += `body { color: ${t}; }`;
    }

    injectStyle('cms-color-overrides', css);
  }

  function hexToRgb(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : null;
  }

  function injectStyle(id, css) {
    let el = document.getElementById(id);
    if (!el) { el = document.createElement('style'); el.id = id; document.head.appendChild(el); }
    el.textContent = css;
  }

  /* ── Typographie ── */
  function applyTypography(s) {
    let css = '';

    if (s['typo.heading']) {
      loadGoogleFont(s['typo.heading']);
      css += `h1,h2,h3,h4,.font-heading{font-family:"${s['typo.heading']}",Georgia,serif!important;}`;
    }

    if (s['typo.body']) {
      loadGoogleFont(s['typo.body']);
      css += `body,.font-body,p,span,a,button,input,select,textarea,label{font-family:"${s['typo.body']}",system-ui,sans-serif!important;}`;
    }

    if (css) injectStyle('cms-typo-overrides', css);
  }

  function loadGoogleFont(name) {
    const id = 'gf-' + name.replace(/\s/g, '-').toLowerCase();
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id   = id;
    link.rel  = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${name.replace(/\s/g, '+')}:wght@400;500;600;700&display=swap`;
    document.head.appendChild(link);
  }

  /* ── Backgrounds des sections ── */
  function applyBackgrounds(s) {
    const map = {
      'bg.stats':       '[data-cms-section="stats"]',
      'bg.avantages':   '[data-cms-section="avantages"]',
      'bg.temoignages': '[data-cms-section="temoignages"]',
      'bg.cta':         '[data-cms-section="cta"]',
      'bg.vedette':     '[data-cms-section="vedette"]',
    };
    Object.entries(map).forEach(([cle, sel]) => {
      if (!s[cle]) return;
      const el = qs(sel);
      if (el) el.style.backgroundColor = s[cle];
    });
  }

  /* ── Visibilité des sections ── */
  function applySections(s) {
    const sections = ['stats', 'vedette', 'avantages', 'temoignages', 'cta'];
    const editMode = sessionStorage.getItem('cms_edit_mode') === 'true';

    sections.forEach(key => {
      const cle     = `section.${key}.visible`;
      const section = qs(`[data-cms-section="${key}"]`);
      if (!section) return;

      const isOff = s[cle] === 'false';

      /* Nettoyer les anciens badges */
      section.querySelectorAll('.cms-disabled-badge').forEach(b => b.remove());

      if (isOff) {
        if (editMode) {
          section.style.opacity  = '0.3';
          section.style.filter   = 'grayscale(0.7)';
          section.style.position = 'relative';
          const badge = document.createElement('div');
          badge.className = 'cms-disabled-badge';
          badge.style.cssText = [
            'position:absolute','top:0','left:0','right:0',
            'background:rgba(239,68,68,.18)','color:#ef4444',
            'font-size:.72rem','font-weight:700','text-align:center',
            'padding:5px 0','z-index:10','letter-spacing:.06em',
          ].join(';');
          badge.textContent = '— SECTION DÉSACTIVÉE —';
          section.prepend(badge);
        } else {
          section.style.display = 'none';
        }
      } else {
        if (section.style.display === 'none') section.style.display = '';
        section.style.opacity = '';
        section.style.filter  = '';
      }
    });
  }

  /* ── Témoignages ── */
  function applyTestimonials(s) {
    if (!s['temoignages']) return;
    try {
      const list = JSON.parse(s['temoignages']);
      const container = qs('[data-cms-section="temoignages"] [data-cms-temoignages]');
      if (!container || !list.length) return;
      container.innerHTML = list.map(t => `
        <div class="bg-cream rounded-2xl p-6 border border-cream-3">
          <div class="flex gap-0.5 mb-4">
            <span class="text-gold text-lg">${'★'.repeat(Math.min(t.note || 5, 5))}</span>
          </div>
          <p class="font-heading italic text-ink-2 text-base leading-relaxed mb-6">
            &ldquo;${esc(t.texte || '')}&rdquo;
          </p>
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-full bg-gold-light flex items-center justify-center shrink-0"
                 style="background:rgba(200,169,110,.2);">
              <span style="color:#C8A96E;font-weight:700;font-size:.85rem;">
                ${(t.auteur || '?').charAt(0).toUpperCase()}
              </span>
            </div>
            <div>
              <p class="text-sm font-semibold text-ink">${esc(t.auteur || '')}</p>
              <p class="text-xs text-ink-4">${esc(t.poste || '')}</p>
            </div>
          </div>
        </div>
      `).join('');
    } catch {}
  }

  /* ── Infos agence ── */
  function applyAgenceInfo(s) {
    const keys = ['agence.nom', 'agence.description', 'agence.telephone', 'agence.email', 'agence.adresse'];
    keys.forEach(k => {
      if (!s[k]) return;
      qsAll(`[data-cms="${k}"]`).forEach(el => {
        el.textContent = s[k];
        if (el.tagName === 'A') {
          if (k === 'agence.telephone') el.href = 'tel:' + s[k].replace(/\s/g, '');
          if (k === 'agence.email')     el.href = 'mailto:' + s[k];
        }
      });
    });
  }

  /* ── Stats (chiffres clés) ── */
  function applyStats(s) {
    setTextContent('[data-cms="stats.biens"]',   s['stats.biens']);
    setTextContent('[data-cms="stats.clients"]', s['stats.clients']);
    setTextContent('[data-cms="stats.annees"]',  s['stats.annees']);
    setTextContent('[data-cms="stats.villes"]',  s['stats.villes']);
  }

  /* ═══════════════════════════
     UTILITAIRES
  ═══════════════════════════ */
  function qs(sel)    { return document.querySelector(sel); }
  function qsAll(sel) { return document.querySelectorAll(sel); }
  function setTextContent(sel, val) {
    if (!val) return;
    const el = qs(sel);
    if (el) el.textContent = val;
  }
  function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  /* ═══════════════════════════
     CHARGEMENT INITIAL
  ═══════════════════════════ */
  fetch('/api/settings', { credentials: 'include' })
    .then(r => r.ok ? r.json() : null)
    .then(json => {
      if (json?.data) {
        _base = json.data;
        // Si un preview brouillon est déjà arrivé, fusionner — sinon appliquer la version publiée
        applySettings(_previewDraft ? { ..._base, ..._previewDraft } : _base);
      }
    })
    .catch(() => { /* Silencieux sur les pages publiques */ });

  /* ═══════════════════════════
     BOUTON RETOUR EN HAUT
  ═══════════════════════════ */
  (function initBackToTop() {
    const btn = document.createElement('button');
    btn.id = 'back-to-top';
    btn.setAttribute('aria-label', 'Retour en haut de page');
    btn.innerHTML = '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg>';
    btn.style.cssText = [
      'position:fixed','bottom:1.5rem','right:1.5rem','z-index:999',
      'width:44px','height:44px','border-radius:50%',
      'background:#B08D57','color:#fff','border:none','cursor:pointer',
      'display:flex','align-items:center','justify-content:center',
      'box-shadow:0 4px 16px rgba(176,141,87,0.35)',
      'opacity:0','transform:translateY(12px)',
      'transition:opacity 0.3s ease,transform 0.3s ease',
      'pointer-events:none',
    ].join(';');
    document.body.appendChild(btn);

    const show = () => {
      const visible = window.scrollY > 400;
      btn.style.opacity = visible ? '1' : '0';
      btn.style.transform = visible ? 'translateY(0)' : 'translateY(12px)';
      btn.style.pointerEvents = visible ? 'auto' : 'none';
    };
    window.addEventListener('scroll', show, { passive: true });
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  })();

  /* ═══════════════════════════
     ÉCOUTE postMessage — Live Preview CMS
     Le CMS envoie les modifications brouillon via postMessage
     pour mise à jour instantanée dans l'iframe de prévisualisation.
  ═══════════════════════════ */
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    if (e.data?.type === 'TERANGA_DRAFT_PREVIEW') {
      _previewDraft = e.data.settings;
      applySettings({ ..._base, ..._previewDraft });
    }
    if (e.data?.type === 'TERANGA_RESET_PREVIEW') {
      _previewDraft = null;
      applySettings(_base);
    }
  });

})();
