/* ══════════════════════════════════════════════════════
   A-02 — INSPECTOR ESTRUCTURAL — CONCRETO ARMADO
   script.js · Lógica, validaciones, exportación, cámara
   Versión: 2.0 · Mayo 2025
══════════════════════════════════════════════════════ */

'use strict';

const APP = (() => {

  /* ──────────────────────────────────────────
     ESTADO DE LA APLICACIÓN
  ────────────────────────────────────────── */
  let state = {
    datosObra:    {},          // Datos generales de la obra
    elementos:    [],          // Lista de anomalías por elemento
    fisuras:      [],          // Mediciones de fisurómetro
    fotos:        [],          // Pool global de fotos { id, elId, type, dataUrl, caption, lat, lon, ts }
    docs:         { pt: null, normas: [] }, // Documentos y normativa
    signature:    null,        // Firma digital (dataURL)
    currentElType: 'columna',  // Tipo de elemento activo
    pendingPhotos: [],         // Fotos pendientes antes de guardar elemento
    pendingFisuraPhoto: null,  // Foto de la fisura actual
    pendingDeleteId: null,     // ID para modal de eliminación
    pendingDeleteType: null,   // 'element' | 'fisura'
    galleryIndex:  0,          // Índice de foto en modal
    galleryPhotos: [],         // Fotos del modal actual
    filterEl: 'all',          // Filtro activo en lista elementos
    filterGal: 'all',         // Filtro activo en galería
    normCount: 0,              // Contador normas
  };

  // Persistencia en localStorage
  const LS_KEY = 'a02_inspector_v2';

  function loadState() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        state = Object.assign(state, saved);
      }
    } catch(e) { console.warn('No se pudo cargar estado:', e); }
  }

  function saveState() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch(e) { console.warn('No se pudo guardar estado:', e); }
  }

  /* ──────────────────────────────────────────
     NAVEGACIÓN — TABS
  ────────────────────────────────────────── */
  function switchTab(name, btn) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(b => {
      b.classList.remove('active');
      b.setAttribute('aria-selected', 'false');
    });
    const panel = document.getElementById('panel-' + name);
    if (panel) panel.classList.add('active');
    if (btn) { btn.classList.add('active'); btn.setAttribute('aria-selected', 'true'); }

    if (name === 'resumen') updateResumen();
    if (name === 'fotos')   renderGallery();
  }

  /* ──────────────────────────────────────────
     TOAST
  ────────────────────────────────────────── */
  let toastTimer;
  function toast(msg, type = 'ok') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = `show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = ''; }, 3200);
  }

  /* ──────────────────────────────────────────
     ALERTAS
  ────────────────────────────────────────── */
  function showAlert(id, msg) {
    const el = document.getElementById(id);
    const msgEl = document.getElementById(id + '-msg');
    if (el) { el.classList.add('show'); }
    if (msgEl) msgEl.textContent = msg;
  }
  function hideAlert(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('show');
  }

  /* ──────────────────────────────────────────
     PANEL 1 — DATOS GENERALES
  ────────────────────────────────────────── */

  // Rellenar fecha/hora al cargar
  function initDatos() {
    const today = new Date();
    const fe = document.getElementById('g-fecha');
    const ho = document.getElementById('g-hora');
    if (fe && !fe.value) fe.value = today.toISOString().slice(0, 10);
    if (ho && !ho.value) ho.value = today.toTimeString().slice(0, 5);

    // Restaurar campos si hay datos guardados
    const d = state.datosObra;
    if (!d || !d.obra) return;
    const fields = {
      'g-obra': d.obra, 'g-codigo': d.codigo, 'g-fase': d.fase,
      'g-ubic': d.ubicacion, 'g-lat': d.lat, 'g-lon': d.lon,
      'g-altitud': d.altitud, 'g-fecha': d.fecha, 'g-hora': d.hora,
      'g-inspector': d.inspector, 'g-cip': d.cip, 'g-empresa': d.empresa,
      'g-propietario': d.propietario, 'g-anio': d.anio, 'g-niveles': d.niveles,
      'g-uso': d.uso, 'g-sistema': d.sistema, 'g-estado': d.estado,
      'g-obs-gen': d.obsGen
    };
    for (const [id, val] of Object.entries(fields)) {
      const el = document.getElementById(id);
      if (el && val !== undefined) el.value = val;
    }
  }

  function saveDatos() {
    const obra = v('g-obra');
    if (!obra) { toast('Nombre de obra es obligatorio', 'err'); return; }
    const inspector = v('g-inspector');
    if (!inspector) { toast('Inspector es obligatorio', 'err'); return; }
    const fecha = v('g-fecha');
    if (!fecha) { toast('Fecha de inspección es obligatoria', 'err'); return; }

    state.datosObra = {
      obra, codigo: v('g-codigo'), fase: v('g-fase'),
      ubicacion: v('g-ubic'), lat: v('g-lat'), lon: v('g-lon'), altitud: v('g-altitud'),
      fecha, hora: v('g-hora'),
      inspector, cip: v('g-cip'), empresa: v('g-empresa'), propietario: v('g-propietario'),
      anio: v('g-anio'), niveles: v('g-niveles'), uso: v('g-uso'),
      sistema: v('g-sistema'), estado: v('g-estado'), obsGen: v('g-obs-gen'),
      savedAt: new Date().toISOString()
    };
    saveState();
    toast('✓ Datos de obra guardados', 'ok');
    switchTab('elementos', document.querySelectorAll('.tab-btn')[1]);
  }

  // Helper: obtener valor de campo
  function v(id) {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  }

  // GPS automático
  function getGPS() {
    if (!navigator.geolocation) { toast('GPS no disponible en este dispositivo', 'warn'); return; }
    toast('Obteniendo coordenadas…', 'warn');
    navigator.geolocation.getCurrentPosition(pos => {
      document.getElementById('g-lat').value = pos.coords.latitude.toFixed(6);
      document.getElementById('g-lon').value = pos.coords.longitude.toFixed(6);
      if (pos.coords.altitude) document.getElementById('g-altitud').value = Math.round(pos.coords.altitude);
      toast('✓ Coordenadas GPS obtenidas', 'ok');
    }, () => toast('No se pudo obtener GPS', 'err'));
  }

  /* ──────────────────────────────────────────
     PANEL 2 — ELEMENTOS ESTRUCTURALES
  ────────────────────────────────────────── */

  function setElType(type, btn) {
    state.currentElType = type;
    document.querySelectorAll('.el-type-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    // Mostrar/ocultar campos específicos
    document.querySelectorAll('.anomaly-fields').forEach(f => f.classList.add('hidden'));
    const target = document.getElementById('fields-' + type);
    if (target) target.classList.remove('hidden');
    // Actualizar título
    const labels = {
      columna:'Columna', viga:'Viga', losa:'Losa',
      muro:'Muro Estructural', cimentacion:'Cimentación', nudo:'Nudo Viga–Columna'
    };
    const lbl = document.getElementById('el-type-label');
    if (lbl) lbl.textContent = labels[type] || type;
    // Limpiar fotos pendientes
    state.pendingPhotos = [];
    renderPendingPhotos();
  }

  // Captura de fotos del elemento
  function handlePhotoCapture(event, source) {
    const files = Array.from(event.target.files);
    if (!files.length) return;
    const { lat, lon } = getCurrentGPS();
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        state.pendingPhotos.push({
          dataUrl: e.target.result,
          source,
          lat, lon,
          ts: new Date().toISOString(),
          name: file.name
        });
        renderPendingPhotos();
      };
      reader.readAsDataURL(file);
    });
    event.target.value = '';
  }

  function renderPendingPhotos() {
    const grid = document.getElementById('el-photo-preview');
    if (!grid) return;
    grid.innerHTML = '';
    state.pendingPhotos.forEach((ph, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'photo-thumb-wrap';
      wrap.innerHTML = `
        <img src="${ph.dataUrl}" alt="Foto ${i+1}">
        <button class="photo-thumb-del" onclick="APP._deletePendingPhoto(${i})" title="Eliminar foto">✕</button>
      `;
      grid.appendChild(wrap);
    });
  }

  function _deletePendingPhoto(i) {
    state.pendingPhotos.splice(i, 1);
    renderPendingPhotos();
  }

  function clearCurrentPhotos() {
    state.pendingPhotos = [];
    renderPendingPhotos();
    toast('Fotos eliminadas', 'warn');
  }

  function getCurrentGPS() {
    return {
      lat: document.getElementById('el-foto-lat')?.value || '',
      lon: document.getElementById('el-foto-lon')?.value || ''
    };
  }

  // Guardar elemento
  function saveElement() {
    const id = v('el-id');
    if (!id) { showAlert('alert-el-err', 'El ID del elemento es obligatorio.'); return; }
    const nivel = v('el-nivel');
    if (!nivel) { showAlert('alert-el-err', 'El Nivel / Piso es obligatorio.'); return; }

    // Obtener severidad
    const sevInput = document.querySelector('input[name="el-sev"]:checked');
    if (!sevInput) { showAlert('alert-el-err', 'Selecciona la severidad general.'); return; }

    hideAlert('alert-el-err');

    // Recopilar campos de anomalía específicos
    const anomFields = {};
    document.querySelectorAll(`#fields-${state.currentElType} .anom-field`).forEach(sel => {
      if (sel.value) anomFields[sel.dataset.key] = sel.value;
    });

    // ID único del elemento
    const uid = `el_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;

    // Guardar fotos en pool global
    const fotoIds = [];
    state.pendingPhotos.forEach((ph, idx) => {
      const fid = `${uid}_foto${idx}`;
      state.fotos.push({
        id: fid, elId: uid,
        elIdLabel: `${state.currentElType.toUpperCase()} ${id} — Nivel ${nivel}`,
        type: state.currentElType,
        dataUrl: ph.dataUrl,
        caption: `${state.currentElType.toUpperCase()} ${id} — Nivel ${nivel} — ${ph.source === 'camera' ? 'Cámara' : 'Archivo'}`,
        lat: document.getElementById('el-foto-lat')?.value || ph.lat || '',
        lon: document.getElementById('el-foto-lon')?.value || ph.lon || '',
        ubicDet: v('el-foto-ubic-det'),
        ts: ph.ts
      });
      fotoIds.push(fid);
    });

    const elemento = {
      uid, type: state.currentElType,
      id, nivel, eje: v('el-eje'),
      severidad: sevInput.value,
      estadoDano: document.getElementById('el-estado-dano')?.value || '',
      obs: v('el-obs'),
      anomalias: anomFields,
      fotoIds,
      fotoLat: document.getElementById('el-foto-lat')?.value || '',
      fotoLon: document.getElementById('el-foto-lon')?.value || '',
      fotoUbic: v('el-foto-ubic-det'),
      createdAt: new Date().toISOString()
    };

    state.elementos.push(elemento);
    state.pendingPhotos = [];
    saveState();
    updateBadges();
    renderElements();
    clearElementForm();
    toast(`✓ Elemento ${id} guardado`, 'ok');
  }

  function clearElementForm() {
    ['el-id','el-nivel','el-eje','el-obs','el-foto-lat','el-foto-lon','el-foto-ubic-det'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    document.querySelectorAll('input[name="el-sev"]').forEach(r => r.checked = false);
    const ed = document.getElementById('el-estado-dano');
    if (ed) ed.value = '';
    document.querySelectorAll('.anom-field').forEach(s => s.value = '');
    state.pendingPhotos = [];
    renderPendingPhotos();
  }

  // Añadir botón para agregar nuevo elemento (scroll al formulario)
  function addExtraElement() {
    clearElementForm();
    document.getElementById('anomaly-form-card')?.scrollIntoView({ behavior: 'smooth' });
    toast('Formulario listo para nuevo elemento', 'ok');
  }

  // Renderizar lista de elementos
  function renderElements(filter) {
    filter = filter || state.filterEl || 'all';
    const container = document.getElementById('elements-list-container');
    if (!container) return;

    const list = filter === 'all'
      ? state.elementos
      : state.elementos.filter(e => e.type === filter);

    if (!list.length) {
      container.innerHTML = `<div class="empty-state">
        <span class="empty-ico">🏗</span>
        <div class="empty-title">Sin elementos${filter !== 'all' ? ' de tipo '+filter : ''}</div>
        <div class="empty-sub">Completa el formulario y presiona "Guardar Elemento".</div>
      </div>`;
      return;
    }

    container.innerHTML = list.map(el => {
      const fotos = state.fotos.filter(f => el.fotoIds && el.fotoIds.includes(f.id));
      const sevClass = {
        'Leve':'sev-leve','Moderado':'sev-moderado','Grave':'sev-grave','Crítico':'sev-critico'
      }[el.severidad] || '';
      const typeLabel = {
        columna:'Columna', viga:'Viga', losa:'Losa',
        muro:'Muro', cimentacion:'Cimentación', nudo:'Nudo V-C'
      }[el.type] || el.type;
      const anomCount = Object.keys(el.anomalias || {}).filter(k => el.anomalias[k]).length;

      const thumbsHtml = fotos.length
        ? fotos.slice(0,4).map(f =>
            `<img class="reg-thumb" src="${f.dataUrl}" alt="foto" onclick="APP.openPhotoModal('${f.id}')">`
          ).join('')
        : `<div class="reg-no-photo">📷</div>`;

      return `<div class="reg-card" data-uid="${el.uid}" data-type="${el.type}">
        <div class="reg-header">
          <span class="reg-id">${el.id}</span>
          <span class="reg-type-badge type-${el.type}">${typeLabel}</span>
          <span class="sev-badge ${sevClass}">${el.severidad || '—'}</span>
        </div>
        <div class="reg-meta">
          Nivel: ${el.nivel || '—'} · Eje: ${el.eje || '—'}<br>
          ${anomCount} anomalía(s) registradas · ${fotos.length} foto(s)<br>
          ${el.estadoDano ? 'Estado: '+el.estadoDano+' · ' : ''}
          ${new Date(el.createdAt).toLocaleString('es-PE')}
        </div>
        <div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;">
          <div class="reg-thumbs">${thumbsHtml}</div>
          ${el.obs ? `<div class="reg-meta" style="flex:1;font-style:italic;">"${el.obs.slice(0,80)}${el.obs.length>80?'…':''}"</div>` : ''}
        </div>
        <div class="reg-actions">
          <button class="btn btn-outline btn-sm" onclick="APP.editElement('${el.uid}')">✏ Editar</button>
          <button class="btn btn-danger btn-sm" onclick="APP.openDelModal('${el.uid}','element')">✕ Eliminar</button>
        </div>
      </div>`;
    }).join('');
  }

  function filterElements(type, btn) {
    state.filterEl = type;
    document.querySelectorAll('#elements-list-container ~ .filter-bar .filter-btn, .card .filter-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    renderElements(type);
  }

  function editElement(uid) {
    // Pre-rellenar formulario con datos existentes
    const el = state.elementos.find(e => e.uid === uid);
    if (!el) return;
    // Hacer scroll al formulario
    document.getElementById('anomaly-form-card')?.scrollIntoView({ behavior: 'smooth' });
    // Seleccionar tipo
    const typeBtn = document.querySelector(`[data-type="${el.type}"]`);
    setElType(el.type, typeBtn);
    // Rellenar campos básicos
    ['el-id','el-nivel','el-eje','el-obs'].forEach(fid => {
      const map = {'el-id':'id','el-nivel':'nivel','el-eje':'eje','el-obs':'obs'};
      const inp = document.getElementById(fid);
      if (inp) inp.value = el[map[fid]] || '';
    });
    // Severidad
    document.querySelectorAll('input[name="el-sev"]').forEach(r => {
      r.checked = r.value === el.severidad;
    });
    const ed = document.getElementById('el-estado-dano');
    if (ed) ed.value = el.estadoDano || '';
    // Anomalías específicas
    if (el.anomalias) {
      Object.entries(el.anomalias).forEach(([key, val]) => {
        const sel = document.querySelector(`.anom-field[data-key="${key}"]`);
        if (sel) sel.value = val;
      });
    }
    // GPS de foto
    const lat = document.getElementById('el-foto-lat');
    const lon = document.getElementById('el-foto-lon');
    const ubic = document.getElementById('el-foto-ubic-det');
    if (lat) lat.value = el.fotoLat || '';
    if (lon) lon.value = el.fotoLon || '';
    if (ubic) ubic.value = el.fotoUbic || '';
    // Eliminar el original para reemplazar al guardar
    state.elementos = state.elementos.filter(e => e.uid !== uid);
    // Cargar fotos previas como pendientes
    const prevFotos = state.fotos.filter(f => el.fotoIds && el.fotoIds.includes(f.id));
    state.pendingPhotos = prevFotos.map(f => ({ dataUrl: f.dataUrl, source: 'file', ts: f.ts }));
    state.fotos = state.fotos.filter(f => !(el.fotoIds && el.fotoIds.includes(f.id)));
    renderPendingPhotos();
    renderElements();
    toast(`Editando ${el.id}…`, 'warn');
  }

  /* ──────────────────────────────────────────
     PANEL 3 — FISURÓMETRO
  ────────────────────────────────────────── */

  function handleFisuraPhoto(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      state.pendingFisuraPhoto = { dataUrl: e.target.result, name: file.name, ts: new Date().toISOString() };
      renderFisuraPhotoPreview();
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  }

  function renderFisuraPhotoPreview() {
    const prev = document.getElementById('fis-photo-preview');
    if (!prev) return;
    if (!state.pendingFisuraPhoto) { prev.innerHTML = ''; return; }
    prev.innerHTML = `<div class="photo-thumb-wrap" style="width:120px;">
      <img src="${state.pendingFisuraPhoto.dataUrl}" alt="Fisura">
      <button class="photo-thumb-del" onclick="APP._clearFisuraPhoto()">✕</button>
    </div>`;
  }

  function _clearFisuraPhoto() {
    state.pendingFisuraPhoto = null;
    renderFisuraPhotoPreview();
  }

  // Actualizar semáforo según ancho
  document.addEventListener('input', e => {
    if (e.target && e.target.id === 'fis-ancho') updateFisuraSemaforo(parseFloat(e.target.value));
  });

  function updateFisuraSemaforo(ancho) {
    const sem = document.getElementById('fis-semaforo');
    const dot = document.getElementById('sem-dot');
    const txt = document.getElementById('sem-text');
    if (!sem || !dot || !txt || isNaN(ancho)) { sem?.classList.add('hidden'); return; }
    sem.classList.remove('hidden');
    if (ancho < 0.2) {
      dot.style.background = '#22c55e';
      txt.textContent = `${ancho} mm — ADMISIBLE (< 0.2 mm) · Sin riesgo inmediato`;
      txt.style.color = '#22c55e';
    } else if (ancho < 0.3) {
      dot.style.background = '#f59e0b';
      txt.textContent = `${ancho} mm — PRECAUCIÓN (0.2–0.3 mm) · Monitorear`;
      txt.style.color = '#f59e0b';
    } else if (ancho < 1.0) {
      dot.style.background = '#ef4444';
      txt.textContent = `${ancho} mm — EXCEDE LÍMITE (> 0.3 mm, NTE E.060) · Inspección urgente`;
      txt.style.color = '#ef4444';
    } else {
      dot.style.background = '#a855f7';
      txt.textContent = `${ancho} mm — CRÍTICO (> 1 mm) · Riesgo estructural`;
      txt.style.color = '#a855f7';
    }
  }

  function saveFisura() {
    const elemento = v('fis-elemento');
    if (!elemento) { toast('Indica el elemento de referencia', 'err'); return; }
    const ancho = parseFloat(document.getElementById('fis-ancho')?.value);
    if (isNaN(ancho) || ancho < 0) { toast('Ancho de fisura inválido', 'err'); return; }

    // Clasificar estado
    let estado = 'Admisible';
    if (ancho >= 1.0) estado = 'Crítico';
    else if (ancho >= 0.3) estado = 'Excede límite';
    else if (ancho >= 0.2) estado = 'Precaución';

    const uid = `fis_${Date.now()}`;
    const fis = {
      uid,
      elemento,
      tipo:        document.getElementById('fis-tipo')?.value || '',
      ancho,
      longitud:    parseFloat(document.getElementById('fis-long')?.value) || null,
      profundidad: document.getElementById('fis-prof')?.value || '',
      orientacion: document.getElementById('fis-orientacion')?.value || '',
      actividad:   document.getElementById('fis-actividad')?.value || '',
      obs:         v('fis-obs'),
      estado,
      foto: state.pendingFisuraPhoto ? { ...state.pendingFisuraPhoto } : null,
      createdAt: new Date().toISOString()
    };

    // Guardar foto en pool si existe
    if (fis.foto) {
      state.fotos.push({
        id: `${uid}_foto`, elId: uid,
        elIdLabel: `Fisurómetro — ${elemento}`,
        type: 'fisura',
        dataUrl: fis.foto.dataUrl,
        caption: `Fisura ${fis.tipo || ''} — ${elemento} — ${ancho} mm`,
        lat: '', lon: '', ts: fis.foto.ts
      });
    }

    state.fisuras.push(fis);
    state.pendingFisuraPhoto = null;
    renderFisuraPhotoPreview();
    saveState();
    updateBadges();
    renderFisuras();
    clearFisuraForm();
    toast(`✓ Fisura registrada (${ancho} mm)`, 'ok');
  }

  function clearFisuraForm() {
    ['fis-elemento','fis-tipo','fis-ancho','fis-long','fis-prof',
     'fis-orientacion','fis-actividad','fis-obs'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    document.getElementById('fis-semaforo')?.classList.add('hidden');
  }

  function renderFisuras() {
    const container = document.getElementById('fisuras-list');
    const tablaCard = document.getElementById('fis-tabla-card');
    const tbody = document.getElementById('fis-tabla-body');
    if (!container) return;

    if (!state.fisuras.length) {
      container.innerHTML = `<div class="empty-state">
        <span class="empty-ico">📏</span>
        <div class="empty-title">Sin mediciones</div>
        <div class="empty-sub">Registra fisuras con el formulario.</div>
      </div>`;
      if (tablaCard) tablaCard.style.display = 'none';
      return;
    }

    if (tablaCard) tablaCard.style.display = 'block';

    // Tabla
    if (tbody) {
      tbody.innerHTML = state.fisuras.map((f, i) => {
        const cls = f.estado === 'Admisible' ? 'fis-ok' : f.estado === 'Precaución' ? 'fis-warn' : 'fis-bad';
        return `<tr>
          <td>${i+1}</td>
          <td>${f.elemento}</td>
          <td>${f.tipo || '—'}</td>
          <td class="${cls}"><strong>${f.ancho}</strong></td>
          <td>${f.longitud !== null ? f.longitud : '—'}</td>
          <td>${f.orientacion || '—'}</td>
          <td>${f.actividad ? f.actividad.split(' ')[0] : '—'}</td>
          <td class="${cls}">${f.estado}</td>
        </tr>`;
      }).join('');
    }

    // Cards
    container.innerHTML = state.fisuras.map(f => {
      const cls = f.estado === 'Admisible' ? 'sev-leve' : f.estado === 'Precaución' ? 'sev-moderado' : 'sev-grave';
      return `<div class="reg-card">
        <div class="reg-header">
          <span class="reg-id">${f.ancho} mm</span>
          <span class="reg-type-badge type-viga">${f.tipo || 'Sin tipo'}</span>
          <span class="sev-badge ${cls}">${f.estado}</span>
        </div>
        <div class="reg-meta">
          Elemento: ${f.elemento}<br>
          ${f.longitud ? 'Longitud: '+f.longitud+' cm · ' : ''}
          ${f.orientacion ? f.orientacion+' · ' : ''}
          ${f.actividad ? f.actividad.split('(')[0] : ''}
        </div>
        ${f.obs ? `<div class="reg-meta" style="font-style:italic;">"${f.obs}"</div>` : ''}
        ${f.foto ? `<div class="reg-thumbs"><img class="reg-thumb" src="${f.foto.dataUrl}" alt="Foto fisura" onclick="APP.openPhotoModal('${f.uid}_foto')"></div>` : ''}
        <div class="reg-actions">
          <button class="btn btn-danger btn-sm" onclick="APP.openDelModal('${f.uid}','fisura')">✕ Eliminar</button>
        </div>
      </div>`;
    }).join('');
  }

  /* ──────────────────────────────────────────
     PANEL 4 — GALERÍA
  ────────────────────────────────────────── */

  function renderGallery(filter) {
    filter = filter || state.filterGal || 'all';
    const container = document.getElementById('gallery-container');
    const info = document.getElementById('gallery-info');
    if (!container) return;

    const fotos = filter === 'all'
      ? state.fotos
      : state.fotos.filter(f => f.type === filter);

    if (info) {
      info.style.display = fotos.length ? 'block' : 'none';
      info.textContent = `${fotos.length} fotografía(s) · Total: ${state.fotos.length}`;
    }

    if (!fotos.length) {
      container.innerHTML = `<div class="empty-state">
        <span class="empty-ico">📷</span>
        <div class="empty-title">Sin fotografías</div>
        <div class="empty-sub">Las fotos tomadas en los registros aparecerán aquí.</div>
      </div>`;
      return;
    }

    container.innerHTML = fotos.map(f => `
      <div class="gallery-item" onclick="APP.openPhotoModal('${f.id}')">
        <img class="gallery-img" src="${f.dataUrl}" alt="${f.caption}">
        <div class="gallery-caption">
          <strong>${f.elIdLabel || f.type}</strong><br>
          ${f.caption ? f.caption.slice(0,50) : ''}<br>
          ${f.lat ? `GPS: ${f.lat}, ${f.lon}` : ''}
        </div>
      </div>`).join('');
  }

  function filterGallery(type, btn) {
    state.filterGal = type;
    document.querySelectorAll('#gallery-filter .filter-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    renderGallery(type);
  }

  /* ──────────────────────────────────────────
     MODAL DE FOTOS
  ────────────────────────────────────────── */

  function openPhotoModal(fotoId) {
    const filter = state.filterGal || 'all';
    state.galleryPhotos = filter === 'all' ? state.fotos : state.fotos.filter(f => f.type === filter);
    state.galleryIndex = state.galleryPhotos.findIndex(f => f.id === fotoId);
    if (state.galleryIndex < 0) {
      // Buscar en todo el pool
      state.galleryPhotos = state.fotos;
      state.galleryIndex = state.fotos.findIndex(f => f.id === fotoId);
    }
    renderPhotoModal();
    document.getElementById('photo-modal')?.classList.add('open');
  }

  function renderPhotoModal() {
    const ph = state.galleryPhotos[state.galleryIndex];
    if (!ph) return;
    const img = document.getElementById('photo-modal-img');
    const cap = document.getElementById('photo-modal-caption');
    const dl  = document.getElementById('photo-modal-download');
    const ctr = document.getElementById('photo-modal-counter');
    if (img) img.src = ph.dataUrl;
    if (cap) cap.innerHTML = `
      <strong>${ph.elIdLabel || ph.type || ''}</strong><br>
      ${ph.caption || ''}<br>
      ${ph.ubicDet ? 'Ubicación: '+ph.ubicDet+'<br>' : ''}
      ${ph.lat ? `GPS: ${ph.lat}, ${ph.lon}<br>` : ''}
      ${new Date(ph.ts).toLocaleString('es-PE')}
    `;
    if (dl) { dl.href = ph.dataUrl; dl.download = `foto_${ph.id}.jpg`; }
    if (ctr) ctr.textContent = `${state.galleryIndex + 1} / ${state.galleryPhotos.length}`;
  }

  function navPhotoModal(dir) {
    state.galleryIndex = (state.galleryIndex + dir + state.galleryPhotos.length) % state.galleryPhotos.length;
    renderPhotoModal();
  }

  function closePhotoModal() {
    document.getElementById('photo-modal')?.classList.remove('open');
  }

  /* ──────────────────────────────────────────
     PANEL 5 — DOCUMENTOS Y NORMATIVA
  ────────────────────────────────────────── */

  function handleDocUpload(event, docType) {
    const file = event.target.files[0];
    if (!file) return;
    const infoEl = document.getElementById(`doc-${docType}-file-info`);
    if (infoEl) infoEl.textContent = `📎 ${file.name} (${(file.size/1024).toFixed(1)} KB)`;
    toast(`Archivo seleccionado: ${file.name}`, 'ok');
  }

  function saveDoc(docType) {
    if (docType === 'pt') {
      state.docs.pt = {
        nombre: v('doc-pt-nombre'),
        version: v('doc-pt-version'),
        fecha: v('doc-pt-fecha'),
        elaborado: v('doc-pt-elaborado'),
        resumen: v('doc-pt-resumen'),
        savedAt: new Date().toISOString()
      };
      saveState();
      renderDocsAttached();
      toast('✓ Plan de trabajo guardado', 'ok');
    }
  }

  function addNorm() {
    const template = document.getElementById('norm-template');
    const list = document.getElementById('norms-list');
    if (!template || !list) return;
    const clone = template.content.cloneNode(true);
    list.appendChild(clone);
    state.normCount++;
  }

  function removeNorm(btn) {
    btn.closest('.norm-item')?.remove();
  }

  function collectNorms() {
    const items = document.querySelectorAll('#norms-list .norm-item');
    return Array.from(items).map(item => ({
      codigo: item.querySelector('.norm-codigo')?.value || '',
      version: item.querySelector('.norm-version')?.value || '',
      articulo: item.querySelector('.norm-articulo')?.value || '',
      desc: item.querySelector('.norm-desc')?.value || ''
    })).filter(n => n.codigo);
  }

  function renderDocsAttached() {
    const container = document.getElementById('docs-attached-list');
    if (!container) return;
    const items = [];
    if (state.docs.pt?.nombre) {
      items.push(`<div class="card-inner">
        <div class="reg-meta">
          <strong>📋 Plan de Trabajo</strong><br>
          ${state.docs.pt.nombre} · ${state.docs.pt.version || ''}<br>
          Fecha: ${state.docs.pt.fecha || '—'} · Elaborado: ${state.docs.pt.elaborado || '—'}<br>
          ${state.docs.pt.resumen || ''}
        </div>
      </div>`);
    }
    const normas = collectNorms();
    if (normas.length) {
      items.push(`<div class="card-inner">
        <div class="subsection-title">Normativa Referenciada (${normas.length} normas)</div>
        ${normas.map(n => `<div class="reg-meta" style="margin-bottom:6px;">
          <strong>${n.codigo}</strong> · v${n.version} · ${n.articulo}<br>${n.desc}
        </div>`).join('')}
      </div>`);
    }
    if (!items.length) {
      container.innerHTML = `<div class="empty-state" style="padding:24px 0;">
        <span class="empty-ico" style="font-size:32px;">📁</span>
        <div class="empty-title" style="font-size:16px;">Sin documentos</div>
      </div>`;
    } else {
      container.innerHTML = items.join('');
    }
  }

  /* ──────────────────────────────────────────
     PANEL 6 — RESUMEN
  ────────────────────────────────────────── */

  function updateResumen() {
    const d = state.datosObra;
    const obraEl = document.getElementById('resumen-obra');
    if (obraEl) {
      if (d?.obra) {
        obraEl.innerHTML = `
          <strong>Obra:</strong> ${d.obra}<br>
          <strong>Código:</strong> ${d.codigo || '—'} · <strong>Fase:</strong> ${d.fase || '—'}<br>
          <strong>Ubicación:</strong> ${d.ubicacion || '—'}<br>
          ${d.lat ? `<strong>GPS:</strong> ${d.lat}, ${d.lon}<br>` : ''}
          <strong>Fecha:</strong> ${d.fecha || '—'} · ${d.hora || ''}<br>
          <strong>Inspector:</strong> ${d.inspector || '—'} · ${d.cip || ''}<br>
          <strong>Sistema:</strong> ${d.sistema || '—'} · <strong>Niveles:</strong> ${d.niveles || '—'}<br>
          <strong>Estado General:</strong> ${d.estado || '—'}
        `;
      } else {
        obraEl.textContent = '— No hay datos de obra guardados —';
      }
    }

    // Estadísticas
    document.getElementById('s-elementos').textContent = state.elementos.length;
    document.getElementById('s-fisuras').textContent = state.fisuras.length;
    document.getElementById('s-fotos').textContent = state.fotos.length;
    document.getElementById('s-leve').textContent = state.elementos.filter(e => e.severidad === 'Leve').length;
    document.getElementById('s-moderado').textContent = state.elementos.filter(e => e.severidad === 'Moderado').length;
    document.getElementById('s-grave').textContent =
      state.elementos.filter(e => e.severidad === 'Grave' || e.severidad === 'Crítico').length;

    // Distribución
    const anom = document.getElementById('resumen-anomalias');
    if (anom) {
      if (!state.elementos.length) { anom.textContent = '— Sin datos —'; }
      else {
        const byType = {};
        state.elementos.forEach(e => { byType[e.type] = (byType[e.type] || 0) + 1; });
        anom.innerHTML = Object.entries(byType).map(([t, n]) =>
          `<div class="reg-meta" style="margin-bottom:4px;"><strong style="color:var(--text)">${t.charAt(0).toUpperCase()+t.slice(1)}:</strong> ${n} elemento(s)</div>`
        ).join('');
      }
    }

    // Fisura crítica
    const fisEl = document.getElementById('resumen-fisura-critica');
    if (fisEl) {
      if (!state.fisuras.length) { fisEl.textContent = '— Sin mediciones —'; }
      else {
        const worst = state.fisuras.reduce((a, b) => b.ancho > a.ancho ? b : a);
        fisEl.innerHTML = `
          <strong>Elemento:</strong> ${worst.elemento}<br>
          <strong>Ancho máximo:</strong> ${worst.ancho} mm — ${worst.estado}<br>
          <strong>Tipo:</strong> ${worst.tipo || '—'} · ${worst.orientacion || '—'}
        `;
      }
    }

    // Firma
    const fn = document.getElementById('firma-nombre');
    if (fn && state.datosObra?.inspector && !fn.value) fn.value = state.datosObra.inspector;
  }

  /* ──────────────────────────────────────────
     FIRMA DIGITAL
  ────────────────────────────────────────── */

  function initSignaturePad() {
    const canvas = document.getElementById('signature-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let drawing = false;
    let lastX = 0, lastY = 0;

    function getPos(e) {
      const rect = canvas.getBoundingClientRect();
      const src = e.touches ? e.touches[0] : e;
      return { x: src.clientX - rect.left, y: src.clientY - rect.top };
    }
    function start(e) { drawing = true; const p = getPos(e); lastX = p.x; lastY = p.y; e.preventDefault(); }
    function draw(e) {
      if (!drawing) return; e.preventDefault();
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.stroke();
      lastX = p.x; lastY = p.y;
    }
    function stop() { drawing = false; }
    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stop);
    canvas.addEventListener('mouseleave', stop);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', draw, { passive: false });
    canvas.addEventListener('touchend', stop);
    // Restaurar firma guardada
    if (state.signature) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0);
      img.src = state.signature;
    }
  }

  function clearSignature() {
    const canvas = document.getElementById('signature-canvas');
    if (!canvas) return;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    state.signature = null;
    saveState();
    toast('Firma eliminada', 'warn');
  }

  function saveSignature() {
    const canvas = document.getElementById('signature-canvas');
    if (!canvas) return;
    state.signature = canvas.toDataURL();
    saveState();
    toast('✓ Firma guardada', 'ok');
  }

  /* ──────────────────────────────────────────
     BADGES
  ────────────────────────────────────────── */

  function updateBadges() {
    const elBadge = document.getElementById('el-count-badge');
    const phBadge = document.getElementById('photo-count-badge');
    const n = state.elementos.length;
    const p = state.fotos.length;
    if (elBadge) { elBadge.textContent = n || ''; elBadge.className = 'count-badge' + (n ? ' visible' : ''); }
    if (phBadge) { phBadge.textContent = p || ''; phBadge.className = 'count-badge' + (p ? ' visible' : ''); }
  }

  /* ──────────────────────────────────────────
     MODAL BORRAR
  ────────────────────────────────────────── */

  function openDelModal(uid, type) {
    state.pendingDeleteId = uid;
    state.pendingDeleteType = type;
    document.getElementById('del-modal')?.classList.add('open');
  }

  function closeDelModal() {
    state.pendingDeleteId = null;
    document.getElementById('del-modal')?.classList.remove('open');
  }

  function confirmDelete() {
    const { pendingDeleteId: uid, pendingDeleteType: type } = state;
    if (type === 'element') {
      const el = state.elementos.find(e => e.uid === uid);
      if (el) {
        state.fotos = state.fotos.filter(f => !(el.fotoIds || []).includes(f.id));
        state.elementos = state.elementos.filter(e => e.uid !== uid);
      }
      saveState(); updateBadges(); renderElements();
      toast('Elemento eliminado', 'warn');
    } else if (type === 'fisura') {
      const fis = state.fisuras.find(f => f.uid === uid);
      if (fis) {
        state.fotos = state.fotos.filter(f => f.id !== uid + '_foto');
        state.fisuras = state.fisuras.filter(f => f.uid !== uid);
      }
      saveState(); updateBadges(); renderFisuras();
      toast('Fisura eliminada', 'warn');
    }
    closeDelModal();
  }

  /* ──────────────────────────────────────────
     EXPORTACIÓN XLSX
  ────────────────────────────────────────── */

  function exportXLSX() {
    if (typeof XLSX === 'undefined') { toast('SheetJS no cargado', 'err'); return; }
    const wb = XLSX.utils.book_new();
    const d = state.datosObra;

    // Hoja 1: Datos Generales
    const datoRows = [
      ['CÓDIGO',     'A-02 — Inspección Visual y Levantamiento de Estado Actual'],
      ['Obra',       d.obra || ''],
      ['Código',     d.codigo || ''],
      ['Fase',       d.fase || ''],
      ['Ubicación',  d.ubicacion || ''],
      ['Latitud',    d.lat || ''],
      ['Longitud',   d.lon || ''],
      ['Altitud',    d.altitud || ''],
      ['Fecha',      d.fecha || ''],
      ['Hora',       d.hora || ''],
      ['Inspector',  d.inspector || ''],
      ['CIP',        d.cip || ''],
      ['Empresa',    d.empresa || ''],
      ['Propietario',d.propietario || ''],
      ['Año Const.', d.anio || ''],
      ['Niveles',    d.niveles || ''],
      ['Uso',        d.uso || ''],
      ['Sistema Estructural', d.sistema || ''],
      ['Estado General',      d.estado || ''],
      ['Observaciones',       d.obsGen || ''],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(datoRows), 'Datos Generales');

    // Hoja 2: Elementos
    if (state.elementos.length) {
      const elHeaders = ['#','Tipo','ID Elemento','Nivel','Eje','Severidad','Estado Daño',
        'N° Anomalías','N° Fotos','Observaciones','GPS Lat','GPS Lon','Ubicación Foto','Fecha'];
      const elRows = [elHeaders, ...state.elementos.map((e, i) => [
        i+1, e.type, e.id, e.nivel, e.eje || '', e.severidad, e.estadoDano || '',
        Object.keys(e.anomalias || {}).filter(k => e.anomalias[k]).length,
        (e.fotoIds || []).length, e.obs || '',
        e.fotoLat || '', e.fotoLon || '', e.fotoUbic || '',
        new Date(e.createdAt).toLocaleString('es-PE')
      ])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(elRows), 'Elementos');
    }

    // Hoja 3: Columnas (detalle)
    const columnas = state.elementos.filter(e => e.type === 'columna');
    if (columnas.length) {
      const cHeaders = ['ID','Nivel','Eje','Verticalidad','Fisura Vert.','Fisura Diag.',
        'Desconchamientos','Acero Expuesto','Humedad','Compresión','Recubrimiento','Severidad'];
      const cRows = [cHeaders, ...columnas.map(e => [
        e.id, e.nivel, e.eje||'',
        e.anomalias.col_verticalidad||'—', e.anomalias.col_fisura_vert||'—',
        e.anomalias.col_fisura_diag||'—', e.anomalias.col_desconch||'—',
        e.anomalias.col_acero||'—', e.anomalias.col_humedad||'—',
        e.anomalias.col_compresion||'—', e.anomalias.col_recub||'—', e.severidad
      ])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cRows), 'Columnas');
    }

    // Hoja 4: Vigas
    const vigas = state.elementos.filter(e => e.type === 'viga');
    if (vigas.length) {
      const vHeaders = ['ID','Nivel','Eje','Flecha','Fisura Flexión','Fisura Cortante',
        'Eflorescencias','Pérdida Sección','Corrosión','Severidad'];
      const vRows = [vHeaders, ...vigas.map(e => [
        e.id, e.nivel, e.eje||'',
        e.anomalias.vig_flecha||'—', e.anomalias.vig_fisura_flex||'—',
        e.anomalias.vig_fisura_cort||'—', e.anomalias.vig_eflor||'—',
        e.anomalias.vig_seccion||'—', e.anomalias.vig_corrosion||'—', e.severidad
      ])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(vRows), 'Vigas');
    }

    // Hoja 5: Losas
    const losas = state.elementos.filter(e => e.type === 'losa');
    if (losas.length) {
      const lHeaders = ['ID','Nivel','Eje','Deflexión','Fisuras Mapa','Fisuras Radiales',
        'Filtraciones','Recubrimiento','Eflorescencias','Severidad'];
      const lRows = [lHeaders, ...losas.map(e => [
        e.id, e.nivel, e.eje||'',
        e.anomalias.los_deflexion||'—', e.anomalias.los_fisuras_mapa||'—',
        e.anomalias.los_fisuras_rad||'—', e.anomalias.los_filtracion||'—',
        e.anomalias.los_recub||'—', e.anomalias.los_eflor||'—', e.severidad
      ])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(lRows), 'Losas');
    }

    // Hoja 6: Muros
    const muros = state.elementos.filter(e => e.type === 'muro');
    if (muros.length) {
      const mHeaders = ['ID','Nivel','Eje','Grietas Diag.','Desplome','Humedad Capilar',
        'Separación Muro-Col.','Grietas Asent.','Eflorescencias','Severidad'];
      const mRows = [mHeaders, ...muros.map(e => [
        e.id, e.nivel, e.eje||'',
        e.anomalias.mur_diag||'—', e.anomalias.mur_desplome||'—',
        e.anomalias.mur_capilar||'—', e.anomalias.mur_separacion||'—',
        e.anomalias.mur_asent||'—', e.anomalias.mur_eflor||'—', e.severidad
      ])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mRows), 'Muros');
    }

    // Hoja 7: Fisurómetro
    if (state.fisuras.length) {
      const fHeaders = ['#','Elemento','Tipo','Ancho (mm)','Longitud (cm)','Profundidad',
        'Orientación','Actividad','Estado','Observaciones','Fecha'];
      const fRows = [fHeaders, ...state.fisuras.map((f, i) => [
        i+1, f.elemento, f.tipo||'', f.ancho, f.longitud||'', f.profundidad||'',
        f.orientacion||'', f.actividad||'', f.estado, f.obs||'',
        new Date(f.createdAt).toLocaleString('es-PE')
      ])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(fRows), 'Fisurómetro');
    }

    // Hoja 8: Registro Fotográfico
    if (state.fotos.length) {
      const phHeaders = ['#','ID Foto','Elemento','Tipo','Caption','GPS Lat','GPS Lon','Ubicación Detallada','Fecha'];
      const phRows = [phHeaders, ...state.fotos.map((f, i) => [
        i+1, f.id, f.elIdLabel||'', f.type, f.caption||'',
        f.lat||'', f.lon||'', f.ubicDet||'',
        new Date(f.ts).toLocaleString('es-PE')
      ])];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(phRows), 'Registro Fotográfico');
    }

    const obra = state.datosObra?.obra || 'inspeccion';
    const fecha = state.datosObra?.fecha || new Date().toISOString().slice(0,10);
    XLSX.writeFile(wb, `A02_${obra.replace(/\s+/g,'_')}_${fecha}.xlsx`);
    toast('✓ Excel exportado', 'ok');
  }

  /* ──────────────────────────────────────────
     EXPORTACIÓN CSV
  ────────────────────────────────────────── */

  function exportCSV() {
    if (!state.elementos.length && !state.fisuras.length) { toast('Sin datos para exportar', 'warn'); return; }
    const esc = v => `"${String(v).replace(/"/g,'""')}"`;
    const rows = [
      ['Tipo','ID','Nivel','Eje','Severidad','Estado Daño','N°Anomalías','N°Fotos','GPS Lat','GPS Lon','Fecha'],
      ...state.elementos.map(e => [
        e.type, e.id, e.nivel, e.eje||'', e.severidad, e.estadoDano||'',
        Object.keys(e.anomalias||{}).filter(k => e.anomalias[k]).length,
        (e.fotoIds||[]).length, e.fotoLat||'', e.fotoLon||'',
        new Date(e.createdAt).toLocaleString('es-PE')
      ]),
      [],
      ['FISURÓMETRO'],
      ['Elemento','Tipo','Ancho mm','Longitud cm','Orientación','Estado'],
      ...state.fisuras.map(f => [f.elemento, f.tipo||'', f.ancho, f.longitud||'', f.orientacion||'', f.estado])
    ];
    const csv = rows.map(r => r.map(esc).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `A02_${state.datosObra?.obra||'datos'}_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast('✓ CSV exportado', 'ok');
  }

  /* ──────────────────────────────────────────
     EXPORTACIÓN FOTOS (ZIP simulado con descarga individual)
  ────────────────────────────────────────── */

  function exportPhotosZip() {
    if (!state.fotos.length) { toast('Sin fotografías registradas', 'warn'); return; }
    toast(`Descargando ${state.fotos.length} foto(s)…`, 'warn');
    state.fotos.forEach((f, i) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = f.dataUrl;
        a.download = `A02_foto_${(i+1).toString().padStart(3,'0')}_${f.type}_${f.id.slice(-6)}.jpg`;
        a.click();
      }, i * 400);
    });
    setTimeout(() => toast('✓ Fotos descargadas', 'ok'), state.fotos.length * 400 + 200);
  }

  /* ──────────────────────────────────────────
     BORRAR TODO
  ────────────────────────────────────────── */

  function clearAll() {
    if (!confirm('¿Borrar todos los datos? Esta acción no se puede deshacer.')) return;
    state.datosObra = {}; state.elementos = []; state.fisuras = [];
    state.fotos = []; state.pendingPhotos = []; state.pendingFisuraPhoto = null;
    state.signature = null; state.docs = { pt: null, normas: [] };
    saveState();
    initDatos(); updateBadges(); renderElements(); renderFisuras(); renderGallery();
    document.getElementById('resumen-obra').textContent = '— No hay datos de obra guardados —';
    toast('Todos los datos eliminados', 'warn');
  }

  /* ──────────────────────────────────────────
     INICIALIZACIÓN
  ────────────────────────────────────────── */

  function init() {
    loadState();
    initDatos();
    setElType('columna', document.querySelector('.el-type-btn[data-type="columna"]'));
    renderElements();
    renderFisuras();
    renderDocsAttached();
    updateBadges();
    initSignaturePad();

    // Añadir normas guardadas si existen
    if (state.docs.normas && state.docs.normas.length) {
      state.docs.normas.forEach(() => addNorm());
    }

    // Normativa inicial por defecto
    if (!state.docs.normas || !state.docs.normas.length) {
      addNorm(); // Primero vacío; el usuario puede llenarlo
      const items = document.querySelectorAll('#norms-list .norm-item');
      if (items.length) {
        items[0].querySelector('.norm-codigo').value = 'NTE E.060';
        items[0].querySelector('.norm-version').value = '2009';
        items[0].querySelector('.norm-articulo').value = 'Cap. 9';
        items[0].querySelector('.norm-desc').value = 'Control de fisuras en elementos de concreto armado';
      }
    }

    // Auto-GPS al cargar (opcional, silencioso)
    if (navigator.geolocation && !state.datosObra?.lat) {
      navigator.geolocation.getCurrentPosition(pos => {
        if (document.getElementById('g-lat') && !document.getElementById('g-lat').value) {
          document.getElementById('g-lat').value = pos.coords.latitude.toFixed(6);
          document.getElementById('g-lon').value = pos.coords.longitude.toFixed(6);
        }
      }, () => {});
    }
  }

  document.addEventListener('DOMContentLoaded', init);

  // API pública
  return {
    switchTab, saveDatos, getGPS, saveElement, clearElementForm, addExtraElement,
    setElType, handlePhotoCapture, clearCurrentPhotos, _deletePendingPhoto,
    filterElements, editElement, saveFisura, handleFisuraPhoto, _clearFisuraPhoto,
    openPhotoModal, closePhotoModal, navPhotoModal, filterGallery,
    saveDoc, addNorm, removeNorm, handleDocUpload,
    clearSignature, saveSignature,
    exportXLSX, exportCSV, exportPhotosZip, clearAll,
    openDelModal, closeDelModal, confirmDelete,
    hideAlert, updateResumen
  };
})();