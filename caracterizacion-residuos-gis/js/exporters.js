/* Exportación de resultados: CSV, PNG de gráficos y reporte técnico en PDF */
(function (global) {
  'use strict';

  const TEMPLATE_CSV = [
    'codigo,lat,lng,tipo,estrato,habitantes,dia,organico,papel_carton,plasticos,vidrio,metales,sanitarios,no_aprovechables,peligrosos,volumen_litros',
    'M-01,-12.0464,-77.0428,Vivienda,Medio,4,0,1.68,0.42,0.32,0.15,0.10,0.28,0.33,0.06,19',
    'M-01,-12.0464,-77.0428,Vivienda,Medio,4,1,0.92,0.22,0.22,0.07,0.06,0.19,0.21,0.04,11',
    'M-02,-12.0520,-77.0350,Comercio,Comercial,3,0,2.10,1.05,0.60,0.30,0.12,0.20,0.35,0.02,32',
    'M-02,-12.0520,-77.0350,Comercio,Comercial,3,1,1.40,0.70,0.41,0.20,0.08,0.14,0.25,0.01,21'
  ].join('\r\n') + '\r\n';

  const fmt = (n, d = 2) =>
    Number.isFinite(n) ? n.toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '-';

  function download(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function downloadTemplate() {
    download('plantilla_ecrs.csv', new Blob(['\ufeff' + TEMPLATE_CSV], { type: 'text/csv;charset=utf-8' }));
  }

  function stamp() {
    return new Date().toISOString().slice(0, 10);
  }

  function exportCSV(results, state) {
    const C = global.Calculator;
    if (results.empty) throw new Error('No hay muestras válidas para exportar.');
    const t = results.total;
    const sections = [];
    const block = (title, rows) => sections.push(title + '\r\n' + global.Papa.unparse(rows));

    block('RESULTADOS GLOBALES', [
      { indicador: 'Estudio', valor: state.title },
      { indicador: 'Descarta Día 0', valor: state.discardDay0 ? 'Sí' : 'No' },
      { indicador: 'Muestras válidas', valor: results.validCount },
      { indicador: 'Muestras descartadas (Día 0)', valor: results.discarded },
      { indicador: 'GPC ponderada (kg/hab.día)', valor: t.gpc.toFixed(4) },
      { indicador: 'Desviación estándar GPC', valor: t.sd.toFixed(4) },
      { indicador: 'Aprovechable potencial (%)', valor: results.aprovechablePct.toFixed(2) },
      { indicador: 'Aprovechamiento efectivo estimado (%)', valor: results.aprovechamientoEfectivoPct.toFixed(2) },
      { indicador: 'Densidad suelta (kg/m3)', valor: t.density.toFixed(2) + ' (' + t.method + ')' },
      { indicador: 'Emisiones evitadas (kg CO2e)', valor: results.co2e.toFixed(2) }
    ]);
    block('COMPOSICION FISICA', results.composition.map((c) => ({
      categoria: c.label, grupo: C.GROUPS[c.group], peso_kg: c.kg.toFixed(3), porcentaje: c.pct.toFixed(2),
      aprovechamiento: c.aprov, co2e_evitado_kg: c.co2e.toFixed(3)
    })));
    block('POTENCIAL DE GESTION', results.groups.map((g) => ({
      grupo: g.label, peso_kg: g.kg.toFixed(3), porcentaje: g.pct.toFixed(2)
    })));
    block('RESUMEN POR ESTRATO', results.byStratum.map((s) => ({
      estrato: s.stratum, puntos: s.points, muestras: s.n, gpc_kg_hab_dia: s.gpc.toFixed(4), desv_est: s.sd.toFixed(4),
      peso_kg: s.kg.toFixed(3), densidad_kg_m3: s.density.toFixed(2)
    })));
    block('RESUMEN POR PUNTO', results.byPoint.map((p) => ({
      codigo: p.code, tipo: p.type, estrato: p.stratum, habitantes: p.habitantes, dias_validos: p.n,
      peso_kg: p.kg.toFixed(3), gpc_kg_hab_dia: p.gpc.toFixed(4), desv_est: p.sd.toFixed(4),
      organicos_pct: p.orgPct.toFixed(2), reciclables_pct: p.recPct.toFixed(2),
      densidad_kg_m3: p.density.toFixed(2), metodo_densidad: p.method
    })));
    const pmap = new Map(state.points.map((p) => [p.code, p]));
    block('DATOS PROCESADOS (por punto y dia)', state.records.map((r) => {
      const p = pmap.get(r.code) || {};
      const row = {
        codigo: r.code, lat: p.lat, lng: p.lng, tipo: p.type, estrato: p.stratum, habitantes: p.habitantes,
        dia: r.day, incluido: state.discardDay0 && Number(r.day) === 0 ? 'No' : 'Sí'
      };
      C.CATEGORIES.forEach((c) => (row[c.key] = C.num(r[c.key])));
      row.total_kg = C.totalKg(r).toFixed(3);
      row.gpc_dia = p.habitantes > 0 ? (C.totalKg(r) / p.habitantes).toFixed(4) : '';
      row.volumen_litros = r.volume_l || '';
      return row;
    }));

    download('ecrs_resultados_' + stamp() + '.csv',
      new Blob(['\ufeff' + sections.join('\r\n\r\n')], { type: 'text/csv;charset=utf-8' }));
  }

  // Devuelve {url, ratio} del gráfico con fondo blanco
  function chartImage(chart) {
    const src = chart.canvas;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, 0, 0);
    return { url: c.toDataURL('image/png'), ratio: c.height / c.width };
  }

  function exportPNG(charts) {
    const list = [['composicion', charts.composition], ['gpc_por_estrato', charts.gpc]].filter((x) => x[1]);
    if (!list.length) throw new Error('No hay gráficos para exportar.');
    list.forEach(([name, chart], i) => {
      setTimeout(() => {
        const img = chartImage(chart);
        const a = document.createElement('a');
        a.href = img.url;
        a.download = 'ecrs_' + name + '_' + stamp() + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, i * 400);
    });
  }

  function exportPDF(results, state, charts) {
    if (results.empty) throw new Error('No hay muestras válidas para el reporte.');
    if (!global.jspdf) throw new Error('No se cargó jsPDF. Revisa tu conexión a internet.');
    const C = global.Calculator;
    const doc = new global.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const M = 15;
    const t = results.total;
    const green = [47, 93, 58];
    let y = M;

    const ensure = (h) => { if (y + h > H - 18) { doc.addPage(); y = M; } };
    const heading = (text) => {
      ensure(14);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...green);
      doc.text(text, M, y);
      y += 5;
      doc.setTextColor(30, 30, 30);
    };
    const table = (head, body, extra) => {
      doc.autoTable(Object.assign({
        startY: y, head: [head], body, margin: { left: M, right: M },
        styles: { fontSize: 8, cellPadding: 1.6 },
        headStyles: { fillColor: green, textColor: 255 },
        alternateRowStyles: { fillColor: [240, 244, 238] }
      }, extra));
      y = doc.lastAutoTable.finalY + 8;
    };

    doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.setTextColor(...green);
    const titleLines = doc.splitTextToSize(state.title || 'Estudio de Caracterización de Residuos Sólidos', W - 2 * M);
    doc.text(titleLines, M, y + 4);
    y += titleLines.length * 7 + 3;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90, 90, 90);
    doc.text('Reporte técnico generado el ' + new Date().toLocaleDateString('es-PE') +
      '  |  Puntos de muestreo: ' + state.points.length +
      '  |  Muestras válidas: ' + results.validCount, M, y);
    y += 9;

    heading('1. Indicadores principales');
    table(['Indicador', 'Valor'], [
      ['GPC promedio ponderada (kg/hab.día)', fmt(t.gpc, 3) + '  (desv. est. ' + fmt(t.sd, 3) + ')'],
      ['Rango GPC por muestra (kg/hab.día)', fmt(results.gpcMin, 3) + ' a ' + fmt(results.gpcMax, 3)],
      ['Potencial aprovechable (orgánicos + reciclables)', fmt(results.aprovechablePct, 1) + ' %'],
      ['Aprovechamiento efectivo estimado', fmt(results.aprovechamientoEfectivoPct, 1) + ' %'],
      ['Densidad suelta promedio (' + t.method + ')', fmt(t.density, 1) + ' kg/m³'],
      ['Emisiones evitadas estimadas', fmt(results.co2e, 2) + ' kg CO2e'],
      ['Día 0 descartado', state.discardDay0 ? 'Sí (' + results.discarded + ' registros)' : 'No']
    ]);

    heading('2. Composición física por tipo de residuo');
    table(['Categoría', 'Grupo', 'Peso (kg)', '%', 'CO2e evitado (kg)'],
      results.composition.map((c) => [c.label, C.GROUPS[c.group], fmt(c.kg, 2), fmt(c.pct, 1), fmt(c.co2e, 2)]),
      { columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } } });

    heading('3. Potencial de gestión');
    table(['Grupo', 'Peso (kg)', '%'],
      results.groups.map((g) => [g.label, fmt(g.kg, 2), fmt(g.pct, 1)]),
      { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } } });

    heading('4. Generación per cápita por estrato / zona');
    table(['Estrato', 'Puntos', 'Muestras', 'GPC (kg/hab.día)', 'Desv. est.', 'Densidad (kg/m³)'],
      results.byStratum.map((s) => [s.stratum, s.points, s.n, fmt(s.gpc, 3), fmt(s.sd, 3), fmt(s.density, 1)]));

    heading('5. Resumen por punto de muestreo');
    table(['Código', 'Tipo', 'Estrato', 'Hab.', 'Días', 'Peso (kg)', 'GPC', 'Desv.', 'Org. %', 'Recicl. %'],
      results.byPoint.map((p) => [p.code, p.type, p.stratum, p.habitantes, p.n, fmt(p.kg, 2), fmt(p.gpc, 3),
        fmt(p.sd, 3), fmt(p.orgPct, 1), fmt(p.recPct, 1)]));

    if (charts && (charts.composition || charts.gpc)) {
      doc.addPage(); y = M;
      heading('6. Gráficos');
      const place = (chart, w) => {
        if (!chart) return;
        const img = chartImage(chart);
        const h = w * img.ratio;
        ensure(h + 4);
        doc.addImage(img.url, 'PNG', M + (W - 2 * M - w) / 2, y, w, h);
        y += h + 6;
      };
      place(charts.composition, 120);
      place(charts.gpc, 150);
    }

    ensure(70);
    heading('Nota metodológica y supuestos aplicados');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(40, 40, 40);
    const notes = [
      'Metodología base: Guía para la caracterización de residuos sólidos municipales (MINAM) y procedimientos OPS/CEPIS, con muestreo diario durante ocho días (Día 0 a Día 7).',
      (state.discardDay0
        ? 'El Día 0 se consideró día de estabilización y se descartó del cálculo.'
        : 'El Día 0 se incluyó en el cálculo por decisión del usuario.'),
      'GPC por muestra = peso total diario del punto (kg) / número de habitantes o generadores del punto. La GPC promedio es ponderada: suma de pesos / suma de habitantes-día. La desviación estándar es muestral (n-1) sobre las GPC individuales.',
      'Composición (%) = peso de la categoría / peso total de las muestras válidas x 100. Potencial aprovechable = orgánicos compostables + reciclables inorgánicos.',
      'Densidad suelta = suma de pesos / suma de volúmenes medidos (m³). Si no se registró volumen, se estima con densidades referenciales por categoría: rho = P / suma(Pk / rho_k).',
      'Emisiones evitadas = suma(Pk x aprovechamiento_k x factor_k), con factores referenciales basados en IPCC 2006 (Vol. 5) y EPA WARM, editables en data/waste_factors.json. Son estimaciones indicativas, no un inventario certificado.',
      'Los residuos peligrosos y los de disposición final no se contabilizan como valorizables.'
    ];
    notes.forEach((n) => {
      const lines = doc.splitTextToSize('- ' + n, W - 2 * M);
      ensure(lines.length * 4 + 2);
      doc.text(lines, M, y);
      y += lines.length * 4 + 1.5;
    });

    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8); doc.setTextColor(120, 120, 120);
      doc.text('ECRS - Página ' + i + ' de ' + pages, W / 2, H - 8, { align: 'center' });
    }
    doc.save('ecrs_reporte_' + stamp() + '.pdf');
  }

  global.Exporters = { downloadTemplate, exportCSV, exportPNG, exportPDF, TEMPLATE_CSV };
})(window);
