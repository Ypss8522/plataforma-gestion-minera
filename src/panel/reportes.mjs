import { busy, date, empty, escape, number, options, percent, table, values } from './ui.mjs';

export function reportes(container, ctx) {
  container.innerHTML = `
    <div class="page-heading"><h1>Reportes de Gerencia</h1><p>Consulta el avance de acreditación y los tiempos de habilitación.</p></div>
    <section class="card report-filters" aria-label="Filtros de reportes">
      <form id="filtrar-reportes" class="filter-grid">
        <label>Cargo<select name="cargoId">${options(ctx.cargos, '', 'Todos los cargos')}</select></label>
        <label data-historico hidden>Desde<input name="desde" type="date" disabled></label>
        <label data-historico hidden>Hasta<input name="hasta" type="date" disabled></label>
        <button class="secondary" type="submit">Actualizar reportes</button>
        <p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
    </section>
    <div id="graficos"></div>`;

  const form = container.querySelector('form');
  const output = container.querySelector('#graficos');
  let detenerGraficos = () => {};
  ctx.signal.addEventListener('abort', () => detenerGraficos(), { once: true });

  async function cargar() {
    const query = { ...values(form), mineraId: ctx.mineraId };
    if (query.desde && query.hasta && query.desde > query.hasta) throw new Error('El rango de fechas no es válido.');
    const [avance, lead] = await Promise.all([
      ctx.request('reportes/personal-100-porciento', { query }),
      ctx.request('reportes/lead-time-habilitacion', { query }),
    ]);
    const historico = Array.isArray(avance.tendenciaHistorica) && Array.isArray(lead.serie);
    for (const label of form.querySelectorAll('[data-historico]')) {
      label.hidden = !historico;
      const input = label.querySelector('input');
      input.disabled = !historico;
      if (historico) input.value = avance.rango?.[input.name] ?? input.value;
    }
    detenerGraficos();
    detenerGraficos = render(output, avance, lead, historico);
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(form, cargar, 'Actualizando reportes…');
  });
  busy(form, cargar, 'Cargando reportes…');
}

function render(node, avance, lead, historico) {
  const { resumen } = avance;
  const cards = [
    [historico ? 'Trabajadores evaluados' : 'Contextos evaluados', number(resumen.totalTrabajadores)],
    [historico ? 'Personal al 100 %' : 'Contextos al 100 %', percent(resumen.porcentaje100)],
    ['Avance promedio', percent(resumen.avancePromedio)],
  ];
  if (!historico) cards.pop();
  node.innerHTML = `
    <div class="stats" aria-label="Indicadores de acreditación">
      ${cards.map(([label, value]) => '<div class="metric"><span>' + label + '</span><strong>' + value + '</strong></div>').join('')}
    </div>
    ${historico ? `<section class="card chart">
      <header class="card-heading"><h2>Tendencia de acreditación</h2></header>
      ${seriesMarkup('avance', avance.tendenciaHistorica, ['Personal al 100 %', 'Avance promedio'],
        [point => percent(point.porcentaje100), point => percent(point.avancePromedio)])}
    </section>` : '<p class="feedback">La versión actual de la API entrega el estado vigente. El histórico y los filtros por fechas estarán disponibles con la actualización de reportes.</p>'}
    <div class="report-columns">
      ${barras('Distribución por minera', 'minera', avance.distribucionPorMinera)}
      ${historico ? barras('Distribución por cargo', 'cargo', avance.distribucionPorCargo) : ''}
    </div>
    <section class="card chart">
      <header class="card-heading"><div><h2>Tiempo de habilitación</h2><p>${number(lead.muestra)} contextos en la muestra</p></div></header>
      <div class="stats time-stats">
        ${[['Promedio', lead.leadTimePromedioDias], ['Mediana', lead.leadTimeMedianaDias], ['P90', lead.leadTimeP90Dias]]
          .map(([label, value]) => '<div class="metric"><span>' + label + '</span><strong>' +
            (lead.muestra ? number(value) + ' <small>días</small>' : '—') + '</strong></div>').join('')}
      </div>
      ${historico ? seriesMarkup('lead', lead.serie, ['Promedio', 'Mediana', 'P90'], [
        point => number(point.leadTimePromedioDias), point => number(point.leadTimeMedianaDias), point => number(point.leadTimeP90Dias),
      ]) : ''}
    </section>`;
  const disconnect = [];
  if (node.querySelector('#avance')) disconnect.push(linea(node.querySelector('#avance'), avance.tendenciaHistorica,
    ['porcentaje100', 'avancePromedio'], 100, '%'));
  if (node.querySelector('#lead')) disconnect.push(linea(node.querySelector('#lead'), lead.serie,
    ['leadTimePromedioDias', 'leadTimeMedianaDias', 'leadTimeP90Dias'], null, ''));
  return () => disconnect.forEach((observer) => observer.disconnect());
}

function barras(title, key, datos = []) {
  return '<section class="card chart"><header class="card-heading"><h2>' + title + '</h2></header>' +
    (datos.length ? '<ul class="bars">' + datos.map((row) => '<li><div><span>' + escape(row[key]) +
      '</span><strong>' + percent(row.porcentaje) + '</strong></div><progress aria-label="' + escape(row[key]) +
      '" value="' + Math.min(100, Math.max(0, Number(row.porcentaje) || 0)) +
      '" max="100"></progress><small>' + number(row.al100) + ' de ' + number(row.total) + ' al 100 %</small></li>').join('') +
      '</ul>' : empty('No hay datos con estos filtros.')) + '</section>';
}

function seriesMarkup(id, points, labels, valuesForRows) {
  if (!points.length) return empty('El periodo seleccionado no registra datos.');
  return '<canvas id="' + id + '" class="trend" aria-hidden="true"></canvas><ul class="legend" aria-hidden="true">' +
    labels.map((label) => '<li>' + label + '</li>').join('') + '</ul><details><summary>Ver datos del gráfico</summary>' +
    table(['Fecha', ...labels], points.map((point) => '<tr><th scope="row">' + date(point.fecha) + '</th>' +
      valuesForRows.map((render) => '<td>' + render(point) + '</td>').join('') + '</tr>'), 'Datos del gráfico') + '</details>';
}

function linea(canvas, points, keys, fixedMax, unit) {
  const draw = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const graph = canvas.getContext('2d');
    graph.scale(ratio, ratio);
    const theme = getComputedStyle(canvas);
    const palette = ['--graph-1', '--graph-2', '--graph-3'].map((property) => theme.getPropertyValue(property).trim());
    const padding = { left: 46, right: 14, top: 10, bottom: 27 };
    const max = fixedMax ?? Math.max(1, Math.ceil(Math.max(...points.flatMap((point) => keys.map((key) => point[key]))) / 4) * 4);
    const xs = points.map((point) => Date.parse(point.fecha));
    const span = xs.at(-1) - xs[0];
    const x = (index) => padding.left + (span ? (xs[index] - xs[0]) / span : 0.5) * (width - padding.left - padding.right);
    const y = (value) => height - padding.bottom - (value / max) * (height - padding.bottom - padding.top);
    graph.font = '12px system-ui';
    graph.fillStyle = theme.getPropertyValue('--muted').trim();
    graph.strokeStyle = theme.getPropertyValue('--border').trim();
    for (let tick = 0; tick <= 4; tick++) {
      const value = (max / 4) * tick;
      graph.beginPath();
      graph.moveTo(padding.left, y(value));
      graph.lineTo(width - padding.right, y(value));
      graph.stroke();
      graph.fillText(number(value) + unit, 2, y(value) + 4);
    }
    const indices = [...new Set([0, ...(width > 480 ? [Math.floor((points.length - 1) / 2)] : []), points.length - 1])];
    for (const index of indices) {
      const label = new Intl.DateTimeFormat('es-PE', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(xs[index]);
      graph.fillText(label, Math.min(width - graph.measureText(label).width, Math.max(0, x(index) - 20)), height - 4);
    }
    keys.forEach((key, seriesIndex) => {
      graph.beginPath();
      graph.lineWidth = 2;
      graph.strokeStyle = palette[seriesIndex];
      points.forEach((point, index) => {
        if (index === 0) graph.moveTo(x(index), y(point[key]));
        else graph.lineTo(x(index), y(point[key]));
      });
      graph.stroke();
      if (points.length < 20) {
        graph.fillStyle = palette[seriesIndex];
        points.forEach((point, index) => {
          graph.beginPath();
          graph.arc(x(index), y(point[key]), 3, 0, Math.PI * 2);
          graph.fill();
        });
      }
    });
  };
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  return observer;
}
