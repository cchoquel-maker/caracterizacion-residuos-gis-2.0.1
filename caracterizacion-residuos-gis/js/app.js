/* Aplicación ECRS: mapa, ingreso de datos, dashboard */
(function () {
  'use strict';

  const C = window.Calculator;
  const STRATA = { Alto: '#1D4E89', Medio: '#2F7D4F', Bajo: '#C28A1B', Comercial: '#7B3F8C' };
  const TYPES = ['Vivienda', 'Comercio', 'Institución'];
  const STORAGE_KEY = 'ecrs-gis-v1';
  const $ = (id) => document.getElementById(id);

  const state = {
    title: 'Estudio de Caracterización de Residuos Sólidos',
    discardDay0: true,
    points: [],
    records: []
  };
  let map, results = null, nextId = 1;
  const markers = new Map();
  const charts = { composition: null, gpc: null };

  const fmt = (n, d = 2) =>
    Number.isFinite(n) ? n.toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '-';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toNum = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };

  function toast(msg, isError) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (t.className = 'toast'), 4200);
  }

  /* ---------- Persistencia ---------- */
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* almacenamiento no disponible */ }
  }
  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (raw && Array.isArray(raw.points) && Array.isArray(raw.records)) Object.assign(state, raw);
    } catch (e) { /* datos corruptos: se ignoran */ }
    nextId = state.points.reduce((m, p) => Math.max(m, p.id || 0), 0) + 1;
  }

  /* ---------- Puntos ---------- */
  function nextCode() {
    const max = state.points.reduce((m, p) => {
      const n = /^M-(\d+)$/.exec(p.code);
      return n ? Math.max(m, parseInt(n[1], 10)) : m;
    }, 0);
    return 'M-' + String(max + 1).padStart(2, '0');
  }

  function addPoint(lat, lng, extra) {
    const p = Object.assign({
      id: nextId++,
      code: nextCode(),
      lat: +lat.toFixed(6),
      lng: +lng.toFixed(6),
      type: $('newType').value,
      stratum: $('newStratum').value,
      habitantes: Math.max(1, parseInt($('newHab').value, 10) || 1)
    }, extra);
    state.points.push(p);
    return p;
  }

  function removePoint(id) {
    const p = state.points.find((x) => x.id === id);
    if (!p) return;
    if (!confirm('¿Eliminar el punto ' + p.code + ' y todos sus registros diarios?')) return;
    state.points = state.points.filter((x) => x.id !== id);
    state.records = state.records.filter((r) => r.code !== p.code);
    map.closePopup();
    refresh();
  }

  function popupHtml(p) {
    const row = results && !results.empty ? results.byPoint.find((r) => r.code === p.code) : null;
    const color = STRATA[p.stratum] || '#555';
    let body = '<p class="pp-muted">Sin datos válidos de campo.</p>';
    if (row) {
      body = '<dl class="pp-dl">' +
        '<dt>GPC</dt><dd><strong>' + fmt(row.gpc, 3) + '</strong> kg/hab·día</dd>' +
        '<dt>Peso válido</dt><dd>' + fmt(row.kg, 2) + ' kg en ' + row.n + ' día(s)</dd>' +
        '<dt>Orgánicos</dt><dd>' + fmt(row.orgPct, 1) + ' %</dd>' +
        '<dt>Reciclables</dt><dd>' + fmt(row.recPct, 1) + ' %</dd>' +
        '<dt>Densidad</dt><dd>' + fmt(row.density, 0) + ' kg/m³ (' + row.method + ')</dd></dl>';
    }
    return '<div class="pp"><h4><span class="dot" style="background:' + color + '"></span>' + esc(p.code) + '</h4>' +
      '<p class="pp-muted">' + esc(p.type) + ' · ' + esc(p.stratum) + ' · ' + p.habitantes + ' hab.</p>' + body +
      '<div class="pp-actions"><button class="btn small" onclick="ECRS.selectPoint(' + p.id + ')">Ingresar datos</button> ' +
      '<button class="btn small danger" onclick="ECRS.removePoint(' + p.id + ')">Eliminar</button></div></div>';
  }

  function renderMarkers() {
    markers.forEach((m) => m.remove());
    markers.clear();
    state.points.forEach((p) => {
      const color = STRATA[p.stratum] || '#555';
      const m = L.circleMarker([p.lat, p.lng], {
        radius: 11, color: '#ffffff', weight: 2, fillColor: color, fillOpacity: 0.95
      }).addTo(map);
      m.bindTooltip(p.code, { permanent: true, direction: 'top', offset: [0, -8], className: 'pt-label' });
      m.bindPopup(() => popupHtml(p));
      markers.set(p.id, m);
    });
  }

  function typeSelect(value) {
    return TYPES.map((t) => '<option' + (t === value ? ' selected' : '') + '>' + t + '</option>').join('');
  }
  function stratumSelect(value) {
    return Object.keys(STRATA).map((s) => '<option' + (s === value ? ' selected' : '') + '>' + s + '</option>').join('');
  }

  function renderPointsTable() {
    $('pointCount').textContent = state.points.length;
    const body = $('pointsBody');
    if (!state.points.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty-cell">Haz clic en el mapa para agregar el primer punto de muestreo.</td></tr>';
      return;
    }
    body.innerHTML = state.points.map((p) =>
      '<tr data-id="' + p.id + '">' +
      '<td><strong>' + esc(p.code) + '</strong></td>' +
      '<td><select data-f="type" aria-label="Tipo de ' + esc(p.code) + '">' + typeSelect(p.type) + '</select></td>' +
      '<td><select data-f="stratum" aria-label="Estrato de ' + esc(p.code) + '">' + stratumSelect(p.stratum) + '</select></td>' +
      '<td><input data-f="habitantes" type="number" min="1" step="1" value="' + p.habitantes + '" aria-label="Habitantes de ' + esc(p.code) + '"></td>' +
      '<td class="coords">' + p.lat.toFixed(5) + ', ' + p.lng.toFixed(5) + '</td>' +
      '<td><button class="btn small ghost" data-act="zoom">Ver</button> <button class="btn small danger" data-act="del">Quitar</button></td></tr>'
    ).join('');
  }

  function renderPointSelect() {
    const sel = $('recPoint');
    const current = sel.value;
    sel.innerHTML = state.points.length
      ? state.points.map((p) => '<option value="' + esc(p.code) + '">' + esc(p.code) + ' · ' + esc(p.stratum) + ' · ' + p.habitantes + ' hab.</option>').join('')
      : '<option value="">Agrega un punto en el mapa</option>';
    if (state.points.some((p) => p.code === current)) sel.value = current;
    prefillForm();
  }

  /* ---------- Formulario de datos diarios ---------- */
  function buildWeightFields() {
    $('weightFields').innerHTML = C.CATEGORIES.map((c) =>
      '<label class="field"><span><i class="swatch" style="background:' + c.color + '"></i>' + esc(c.label) + '</span>' +
      '<input type="number" min="0" step="0.01" inputmode="decimal" id="w_' + c.key + '" placeholder="0,00"></label>'
    ).join('');
    $('weightFields').addEventListener('input', updateFormTotal);
  }

  function updateFormTotal() {
    const total = C.CATEGORIES.reduce((s, c) => s + toNum($('w_' + c.key).value), 0);
    $('recTotal').textContent = fmt(total, 2);
  }

  function prefillForm() {
    const code = $('recPoint').value;
    const day = parseInt($('recDay').value, 10);
    const rec = state.records.find((r) => r.code === code && r.day === day);
    C.CATEGORIES.forEach((c) => ($('w_' + c.key).value = rec && rec[c.key] ? rec[c.key] : ''));
    $('recVol').value = rec && rec.volume_l ? rec.volume_l : '';
    $('recUnit').value = 'L';
    $('recMode').textContent = rec ? 'Editando registro existente' : 'Registro nuevo';
    updateFormTotal();
  }

  function saveRecord(e) {
    e.preventDefault();
    const code = $('recPoint').value;
    if (!code) { toast('Primero agrega un punto de muestreo en el mapa.', true); return; }
    const day = parseInt($('recDay').value, 10);
    const rec = { code, day };
    C.CATEGORIES.forEach((c) => (rec[c.key] = Math.max(0, toNum($('w_' + c.key).value))));
    if (C.totalKg(rec) <= 0) { toast('Ingresa al menos un peso mayor que cero.', true); return; }
    const vol = Math.max(0, toNum($('recVol').value));
    rec.volume_l = $('recUnit').value === 'm3' ? vol * 1000 : vol;
    const i = state.records.findIndex((r) => r.code === code && r.day === day);
    if (i >= 0) state.records[i] = rec; else state.records.push(rec);
    toast('Guardado: ' + code + ', Día ' + day + '.');
    refresh();
  }

  function renderRecords() {
    const body = $('recordsBody');
    $('recCount').textContent = state.records.length;
    if (!state.records.length) {
      body.innerHTML = '<tr><td colspan="6" class="empty-cell">Aún no hay registros. Usa el formulario o importa un CSV.</td></tr>';
      return;
    }
    const list = state.records.slice().sort((a, b) => a.code.localeCompare(b.code, 'es', { numeric: true }) || a.day - b.day);
    body.innerHTML = list.map((r) => {
      const p = state.points.find((x) => x.code === r.code);
      const skipped = state.discardDay0 && r.day === 0;
      const total = C.totalKg(r);
      return '<tr class="' + (skipped ? 'skipped' : '') + '"><td><strong>' + esc(r.code) + '</strong></td>' +
        '<td>' + r.day + (skipped ? ' <span class="tag">descartado</span>' : '') + '</td>' +
        '<td class="num">' + fmt(total, 2) + '</td>' +
        '<td class="num">' + (p ? fmt(total / p.habitantes, 3) : '-') + '</td>' +
        '<td class="num">' + (r.volume_l ? fmt(r.volume_l, 0) : '-') + '</td>' +
        '<td><button class="btn small ghost" data-code="' + esc(r.code) + '" data-day="' + r.day + '" data-act="edit">Editar</button> ' +
        '<button class="btn small danger" data-code="' + esc(r.code) + '" data-day="' + r.day + '" data-act="del">Quitar</button></td></tr>';
    }).join('');
  }

  /* ---------- Dashboard ---------- */
  function renderDashboard() {
    const empty = !results || results.empty;
    $('resultsEmpty').hidden = !empty;
    $('resultsBody').hidden = empty;
    ['btnCsv', 'btnPng', 'btnPdf'].forEach((id) => ($(id).disabled = empty));
    if (empty) {
      Object.keys(charts).forEach((k) => { if (charts[k]) { charts[k].destroy(); charts[k] = null; } });
      $('resultsEmpty').textContent = state.records.length
        ? 'No hay muestras válidas. Si solo hay datos del Día 0, desmarca «Descartar Día 0» o agrega más días.'
        : 'Ingresa o importa datos de campo para ver los resultados.';
      return;
    }
    const t = results.total;
    $('kpiGpc').textContent = fmt(t.gpc, 3);
    $('kpiGpcSub').textContent = 'kg/hab·día · desv. est. ' + fmt(t.sd, 3);
    $('kpiAprov').textContent = fmt(results.aprovechablePct, 1) + ' %';
    $('kpiAprovSub').textContent = 'efectivo estimado ' + fmt(results.aprovechamientoEfectivoPct, 1) + ' %';
    $('kpiDens').textContent = fmt(t.density, 0);
    $('kpiDensSub').textContent = 'kg/m³ · ' + t.method;
    $('kpiN').textContent = results.validCount;
    $('kpiNSub').textContent = results.discarded + ' descartada(s) · ' + results.byPoint.length + ' punto(s)';
    $('kpiCo2').textContent = fmt(results.co2e, 1);

    $('tblTypes').innerHTML = results.composition.map((c) =>
      '<tr><td><i class="swatch" style="background:' + c.color + '"></i>' + esc(c.label) + '</td>' +
      '<td>' + esc(C.GROUPS[c.group]) + '</td><td class="num">' + fmt(c.kg, 2) + '</td>' +
      '<td class="num">' + fmt(c.pct, 1) + '</td><td class="num">' + fmt(c.co2e, 2) + '</td></tr>'
    ).join('') + '<tr class="total"><td colspan="2">Total</td><td class="num">' + fmt(t.kg, 2) +
      '</td><td class="num">100,0</td><td class="num">' + fmt(results.co2e, 2) + '</td></tr>';

    $('tblGroups').innerHTML = results.groups.map((g) =>
      '<tr><td>' + esc(g.label) + '</td><td class="num">' + fmt(g.kg, 2) + '</td><td class="num">' + fmt(g.pct, 1) + '</td></tr>'
    ).join('');

    $('tblPoints').innerHTML = results.byPoint.map((p) =>
      '<tr><td><strong>' + esc(p.code) + '</strong></td><td>' + esc(p.type) + '</td><td>' + esc(p.stratum) + '</td>' +
      '<td class="num">' + p.habitantes + '</td><td class="num">' + p.n + '</td><td class="num">' + fmt(p.kg, 2) + '</td>' +
      '<td class="num">' + fmt(p.gpc, 3) + '</td><td class="num">' + fmt(p.sd, 3) + '</td>' +
      '<td class="num">' + fmt(p.orgPct, 1) + '</td><td class="num">' + fmt(p.recPct, 1) + '</td>' +
      '<td class="num">' + fmt(p.density, 0) + '</td></tr>'
    ).join('');

    renderCharts();
  }

  function renderCharts() {
    Object.keys(charts).forEach((k) => { if (charts[k]) charts[k].destroy(); });
    Chart.defaults.font.family = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
    const comp = results.composition.filter((c) => c.kg > 0);

    charts.composition = new Chart($('chartComp'), {
      type: 'doughnut',
      data: {
        labels: comp.map((c) => c.label),
        datasets: [{ data: comp.map((c) => +c.pct.toFixed(2)), backgroundColor: comp.map((c) => c.color), borderColor: '#fff', borderWidth: 2 }]
      },
      options: {
        responsive: true, maintainAspectRatio: true, cutout: '55%', animation: false,
        plugins: {
          title: { display: true, text: 'Composición física (% en peso)', font: { size: 14 } },
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } },
          tooltip: { callbacks: { label: (ctx) => ' ' + ctx.label + ': ' + fmt(ctx.parsed, 1) + ' %' } }
        }
      }
    });

    const st = results.byStratum;
    charts.gpc = new Chart($('chartGpc'), {
      type: 'bar',
      data: {
        labels: st.map((s) => s.stratum),
        datasets: [{
          label: 'GPC (kg/hab·día)',
          data: st.map((s) => +s.gpc.toFixed(4)),
          backgroundColor: st.map((s) => STRATA[s.stratum] || '#555'),
          borderRadius: 3
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: true, animation: false,
        plugins: {
          title: { display: true, text: 'GPC por estrato / zona (kg/hab·día)', font: { size: 14 } },
          legend: { display: false }
        },
        scales: { y: { beginAtZero: true, title: { display: true, text: 'kg/hab·día' } } }
      }
    });
  }

  /* ---------- Importación CSV ---------- */
  function importCSV(file) {
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase().replace(/^\ufeff/, ''),
      complete: (res) => {
        let added = 0, skipped = 0, newPoints = 0;
        res.data.forEach((row) => {
          const code = (row.codigo || '').trim();
          const day = parseInt(row.dia, 10);
          if (!code || !(day >= 0 && day <= 7)) { skipped++; return; }
          let p = state.points.find((x) => x.code === code);
          if (!p) {
            const lat = toNum(row.lat), lng = toNum(row.lng);
            if (!lat && !lng) { skipped++; return; }
            p = addPoint(lat, lng, { code });
            newPoints++;
          }
          if (row.tipo && TYPES.includes(row.tipo.trim())) p.type = row.tipo.trim();
          if (row.estrato && STRATA[row.estrato.trim()]) p.stratum = row.estrato.trim();
          if (toNum(row.habitantes) > 0) p.habitantes = Math.round(toNum(row.habitantes));
          const rec = { code, day, volume_l: Math.max(0, toNum(row.volumen_litros)) };
          C.CATEGORIES.forEach((c) => {
            const col = c.key === 'rechazo' ? (row.no_aprovechables !== undefined ? row.no_aprovechables : row.rechazo) : row[c.key];
            rec[c.key] = Math.max(0, toNum(col));
          });
          const i = state.records.findIndex((r) => r.code === code && r.day === day);
          if (i >= 0) state.records[i] = rec; else state.records.push(rec);
          added++;
        });
        $('csvFile').value = '';
        refresh();
        if (state.points.length) map.fitBounds(state.points.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 17 });
        toast(added + ' registro(s) importados, ' + newPoints + ' punto(s) nuevos' + (skipped ? ', ' + skipped + ' fila(s) omitidas.' : '.'), !added);
      },
      error: (err) => toast('No se pudo leer el CSV: ' + err.message, true)
    });
  }

  /* ---------- Orquestación ---------- */
  function refresh() {
    results = C.compute(state.points, state.records, { discardDay0: state.discardDay0 });
    renderMarkers();
    renderPointsTable();
    renderPointSelect();
    renderRecords();
    renderDashboard();
    save();
  }

  function initMap() {
    map = L.map('map').setView([-12.0464, -77.0428], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    map.on('click', (e) => {
      const p = addPoint(e.latlng.lat, e.latlng.lng);
      refresh();
      $('recPoint').value = p.code;
      prefillForm();
      toast('Punto ' + p.code + ' agregado. Ya puedes ingresar sus pesos.');
    });
    if (state.points.length) map.fitBounds(state.points.map((p) => [p.lat, p.lng]), { padding: [40, 40], maxZoom: 17 });
    setTimeout(() => map.invalidateSize(), 200);
  }

  function safely(fn) {
    try { fn(); } catch (err) { toast(err.message, true); }
  }

  function bindEvents() {
    $('studyTitle').value = state.title;
    $('discardDay0').checked = state.discardDay0;
    $('studyTitle').addEventListener('input', (e) => { state.title = e.target.value; save(); });
    $('discardDay0').addEventListener('change', (e) => { state.discardDay0 = e.target.checked; refresh(); });
    $('newStratum').innerHTML = stratumSelect('Medio');
    $('newType').innerHTML = typeSelect('Vivienda');

    $('pointsBody').addEventListener('change', (e) => {
      const tr = e.target.closest('tr[data-id]');
      if (!tr || !e.target.dataset.f) return;
      const p = state.points.find((x) => x.id === +tr.dataset.id);
      const f = e.target.dataset.f;
      p[f] = f === 'habitantes' ? Math.max(1, parseInt(e.target.value, 10) || 1) : e.target.value;
      refresh();
    });
    $('pointsBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      const tr = e.target.closest('tr[data-id]');
      if (!btn || !tr) return;
      const id = +tr.dataset.id;
      if (btn.dataset.act === 'del') removePoint(id);
      if (btn.dataset.act === 'zoom') {
        const p = state.points.find((x) => x.id === id);
        map.setView([p.lat, p.lng], 17);
        markers.get(id).openPopup();
        $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    $('recPoint').addEventListener('change', prefillForm);
    $('recDay').addEventListener('change', prefillForm);
    $('recForm').addEventListener('submit', saveRecord);
    $('recordsBody').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const code = btn.dataset.code, day = +btn.dataset.day;
      if (btn.dataset.act === 'del') {
        state.records = state.records.filter((r) => !(r.code === code && r.day === day));
        refresh();
      } else {
        $('recPoint').value = code;
        $('recDay').value = day;
        prefillForm();
        $('recForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    $('csvFile').addEventListener('change', (e) => importCSV(e.target.files[0]));
    $('btnTemplate').addEventListener('click', () => Exporters.downloadTemplate());
    $('btnReset').addEventListener('click', () => {
      if (!confirm('Se borrarán todos los puntos y registros de este navegador. ¿Continuar?')) return;
      state.points = []; state.records = []; nextId = 1;
      refresh();
    });
    $('btnCsv').addEventListener('click', () => safely(() => Exporters.exportCSV(results, state)));
    $('btnPng').addEventListener('click', () => safely(() => Exporters.exportPNG(charts)));
    $('btnPdf').addEventListener('click', () => safely(() => Exporters.exportPDF(results, state, charts)));
  }

  window.ECRS = {
    removePoint,
    selectPoint(id) {
      const p = state.points.find((x) => x.id === id);
      if (!p) return;
      $('recPoint').value = p.code;
      prefillForm();
      map.closePopup();
      $('recForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  document.addEventListener('DOMContentLoaded', async () => {
    load();
    buildWeightFields();
    bindEvents();
    initMap();
    const ok = await C.loadFactors('data/waste_factors.json');
    if (!ok) toast('No se pudo leer data/waste_factors.json; se usan factores de respaldo. Sirve el sitio con HTTP o GitHub Pages.', true);
    refresh();
  });
})();
