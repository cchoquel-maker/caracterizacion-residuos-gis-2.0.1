/* Motor de cálculo del Estudio de Caracterización de Residuos Sólidos (ECRS) */
(function (global) {
  'use strict';

  const CATEGORIES = [
    { key: 'organico', label: 'Materia orgánica', group: 'organicos', color: '#5B8C3A' },
    { key: 'papel_carton', label: 'Papel y cartón', group: 'reciclables', color: '#C9A24B' },
    { key: 'plasticos', label: 'Plásticos (PET, PEAD, film)', group: 'reciclables', color: '#3A7CA5' },
    { key: 'vidrio', label: 'Vidrio', group: 'reciclables', color: '#4DB6AC' },
    { key: 'metales', label: 'Metales (latas, chatarra)', group: 'reciclables', color: '#7A8691' },
    { key: 'sanitarios', label: 'Sanitarios / pañales / papel higiénico', group: 'disposicion', color: '#B8A99A' },
    { key: 'rechazo', label: 'No aprovechables / rechazo', group: 'disposicion', color: '#5C4B43' },
    { key: 'peligrosos', label: 'Peligrosos (pilas, medicamentos, RAEE)', group: 'peligrosos', color: '#B23A3A' }
  ];

  const GROUPS = {
    organicos: 'Orgánicos compostables',
    reciclables: 'Reciclables inorgánicos',
    disposicion: 'Disposición final (relleno)',
    peligrosos: 'Peligrosos'
  };

  // Respaldo por si no se puede leer data/waste_factors.json (por ejemplo, abriendo index.html con file://)
  const FALLBACK = {
    categorias: {
      organico: { densidad_kg_m3: 280, aprovechamiento: 0.85, factor_co2e_kg_por_kg: 0.2 },
      papel_carton: { densidad_kg_m3: 90, aprovechamiento: 0.7, factor_co2e_kg_por_kg: 1.7 },
      plasticos: { densidad_kg_m3: 65, aprovechamiento: 0.6, factor_co2e_kg_por_kg: 1.45 },
      vidrio: { densidad_kg_m3: 190, aprovechamiento: 0.8, factor_co2e_kg_por_kg: 0.28 },
      metales: { densidad_kg_m3: 160, aprovechamiento: 0.85, factor_co2e_kg_por_kg: 3.1 },
      sanitarios: { densidad_kg_m3: 190, aprovechamiento: 0, factor_co2e_kg_por_kg: 0 },
      rechazo: { densidad_kg_m3: 200, aprovechamiento: 0, factor_co2e_kg_por_kg: 0 },
      peligrosos: { densidad_kg_m3: 150, aprovechamiento: 0, factor_co2e_kg_por_kg: 0 }
    }
  };

  let factors = FALLBACK;

  async function loadFactors(url) {
    // Streamlit incrusta los factores en la página (window.__WASTE_FACTORS__) porque el iframe no puede leer archivos relativos
    if (global.__WASTE_FACTORS__ && global.__WASTE_FACTORS__.categorias) {
      factors = global.__WASTE_FACTORS__;
      return true;
    }
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      factors = await res.json();
      return true;
    } catch (err) {
      factors = FALLBACK;
      return false;
    }
  }

  const num = (v) => {
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  };
  const sum = (arr) => arr.reduce((s, x) => s + x, 0);
  const mean = (arr) => (arr.length ? sum(arr) / arr.length : 0);
  // Desviación estándar muestral (n - 1)
  const std = (arr) => {
    if (arr.length < 2) return 0;
    const m = mean(arr);
    return Math.sqrt(sum(arr.map((x) => (x - m) ** 2)) / (arr.length - 1));
  };
  const totalKg = (rec) => sum(CATEGORIES.map((c) => num(rec[c.key])));

  // Agrega un conjunto de muestras válidas: {r: registro, p: punto, total, gpc}
  function aggregate(items) {
    const f = factors.categorias;
    const cats = {};
    CATEGORIES.forEach((c) => (cats[c.key] = 0));
    let kg = 0, hab = 0, volM3 = 0, kgConVolumen = 0;

    items.forEach(({ r, p, total }) => {
      kg += total;
      hab += p.habitantes;
      CATEGORIES.forEach((c) => (cats[c.key] += num(r[c.key])));
      const v = num(r.volume_l) / 1000;
      if (v > 0) { volM3 += v; kgConVolumen += total; }
    });

    let density = 0, method = 'sin datos';
    if (volM3 > 0) {
      density = kgConVolumen / volM3;
      method = 'medida';
    } else if (kg > 0) {
      // Densidad referencial ponderada: rho = P / sum(P_k / rho_k)
      const v = sum(CATEGORIES.map((c) => cats[c.key] / f[c.key].densidad_kg_m3));
      density = v > 0 ? kg / v : 0;
      method = 'referencial';
    }

    return {
      n: items.length,
      kg,
      hab,
      gpc: hab > 0 ? kg / hab : 0,
      sd: std(items.map((i) => i.gpc)),
      cats,
      density,
      method
    };
  }

  function groupBy(items, keyFn) {
    const map = new Map();
    items.forEach((it) => {
      const k = keyFn(it);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(it);
    });
    return map;
  }

  function compute(points, records, opts) {
    const options = Object.assign({ discardDay0: true }, opts);
    const f = factors.categorias;
    const pointMap = new Map(points.map((p) => [p.code, p]));
    const valid = [];
    let discarded = 0, orphan = 0;

    records.forEach((r) => {
      const p = pointMap.get(r.code);
      if (!p || !(p.habitantes > 0)) { orphan++; return; }
      if (options.discardDay0 && Number(r.day) === 0) { discarded++; return; }
      const total = totalKg(r);
      valid.push({ r, p, total, gpc: total / p.habitantes });
    });

    const result = {
      empty: valid.length === 0,
      validCount: valid.length,
      discarded,
      orphan,
      options
    };
    if (result.empty) {
      result.byPoint = [];
      result.byStratum = [];
      result.composition = [];
      result.groups = [];
      return result;
    }

    const global_ = aggregate(valid);
    result.total = global_;

    result.composition = CATEGORIES.map((c) => ({
      key: c.key,
      label: c.label,
      group: c.group,
      color: c.color,
      kg: global_.cats[c.key],
      pct: global_.kg > 0 ? (global_.cats[c.key] / global_.kg) * 100 : 0,
      densityRef: f[c.key].densidad_kg_m3,
      aprov: f[c.key].aprovechamiento,
      co2e: global_.cats[c.key] * f[c.key].aprovechamiento * f[c.key].factor_co2e_kg_por_kg
    }));

    result.groups = Object.keys(GROUPS).map((g) => {
      const kg = sum(result.composition.filter((c) => c.group === g).map((c) => c.kg));
      return { key: g, label: GROUPS[g], kg, pct: global_.kg > 0 ? (kg / global_.kg) * 100 : 0 };
    });

    const pct = (g) => result.groups.find((x) => x.key === g).pct;
    // Potencial aprovechable = orgánicos compostables + reciclables inorgánicos
    result.aprovechablePct = pct('organicos') + pct('reciclables');
    // Aprovechamiento efectivo = sum(P_k * a_k) / P
    result.aprovechamientoEfectivoPct =
      global_.kg > 0 ? (sum(result.composition.map((c) => c.kg * c.aprov)) / global_.kg) * 100 : 0;
    result.co2e = sum(result.composition.map((c) => c.co2e));

    result.byPoint = [...groupBy(valid, (i) => i.p.code)].map(([code, items]) => {
      const p = items[0].p;
      const a = aggregate(items);
      const org = a.kg > 0 ? (a.cats.organico / a.kg) * 100 : 0;
      const rec = a.kg > 0 ? (sum(CATEGORIES.filter((c) => c.group === 'reciclables').map((c) => a.cats[c.key])) / a.kg) * 100 : 0;
      return { code, type: p.type, stratum: p.stratum, habitantes: p.habitantes, orgPct: org, recPct: rec, ...a };
    }).sort((x, y) => x.code.localeCompare(y.code, 'es', { numeric: true }));

    result.byStratum = [...groupBy(valid, (i) => i.p.stratum)].map(([stratum, items]) => {
      const a = aggregate(items);
      return { stratum, points: new Set(items.map((i) => i.p.code)).size, ...a };
    }).sort((x, y) => x.stratum.localeCompare(y.stratum, 'es'));

    result.gpcMin = Math.min(...valid.map((i) => i.gpc));
    result.gpcMax = Math.max(...valid.map((i) => i.gpc));
    return result;
  }

  global.Calculator = { CATEGORIES, GROUPS, loadFactors, compute, totalKg, num, getFactors: () => factors };
})(window);
