import { badge, busy, date, dayValue, empty, escape, feedback, idPath, nameOf, options, table, values } from './ui.mjs';

const estados = [
  { id: 'PLANIFICADO', nombre: 'Planificado' }, { id: 'ACTIVO', nombre: 'Activo' }, { id: 'CERRADO', nombre: 'Cerrado' },
];
const rolesEnFrente = [{ id: 'AYUDANTE', nombre: 'Ayudante' }, { id: 'LIDER', nombre: 'Líder' }];
const tiposAsignacion = [{ id: 'FIJO', nombre: 'Fija' }, { id: 'INTERMITENTE', nombre: 'Intermitente' }];
const ruta = 'frentes-trabajo';

function camposAsignacion(miembro) {
  return `<label>Rol<select name="rolEnFrente" required>${options(rolesEnFrente, miembro?.rolEnFrente ?? 'AYUDANTE')}</select></label>
    <label>Asignación<select name="tipoAsignacion" required>${options(tiposAsignacion, miembro?.tipoAsignacion ?? 'FIJO')}</select></label>`;
}

function camposFrente(frente) {
  return `<label>Nombre del frente<input name="nombre" required maxlength="120" value="${escape(frente?.nombre)}"></label>
    <label>Inicio<input type="date" name="fechaInicio" required value="${escape(dayValue(frente?.fechaInicio))}"></label>
    <label>Fin<input type="date" name="fechaFin" value="${escape(dayValue(frente?.fechaFin))}"></label>
    <label>Estado<select name="estado" required>${options(estados, frente?.estado ?? 'PLANIFICADO')}</select></label>`;
}

export function frentes(container, ctx) {
  const editable = ctx.rol !== 'RRHH';
  container.innerHTML = `
    <div class="page-heading"><h1>Frentes de trabajo</h1><p>Programa equipos y revisa alertas antes de asignar personal.</p></div>
    ${editable ? `<details class="card" id="nuevo-frente"><summary>Programar un frente</summary>
      <form id="crear" class="filter-grid">
        <label>Minera<select name="mineraId" required>${options(ctx.mineras, ctx.mineraId)}</select></label>
        ${camposFrente()}
        <button class="primary" type="submit">Crear frente</button><p class="feedback" data-status aria-live="polite" hidden></p>
      </form></details>` : ''}
    <section class="card" aria-labelledby="programacion">
      <header class="card-heading"><h2 id="programacion">Programación</h2></header>
      <form id="filtrar" class="filter-grid">
        <label>Estado<select name="estado">${options(estados, '', 'Todos')}</select></label>
        <label>Inicio desde<input type="date" name="desde"></label>
        <label>Inicio hasta<input type="date" name="hasta"></label>
        <button class="secondary" type="submit">Filtrar</button><p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
      <div id="frentes-lista"></div>
    </section>
    <section id="frente-detalle" hidden></section>`;
  const filtro = container.querySelector('#filtrar');
  const lista = container.querySelector('#frentes-lista');
  const detalle = container.querySelector('#frente-detalle');
  let solicitudDetalle = 0;

  async function cargarFrentes() {
    const query = values(filtro);
    if (query.desde && query.hasta && query.desde > query.hasta) throw new Error('El rango de fechas no es válido.');
    const data = await ctx.request(ruta, { query: { mineraId: ctx.mineraId, ...query } });
    lista.innerHTML = data.length ? table(['Frente', 'Minera', 'Inicio', 'Fin', 'Estado', 'Equipo', 'Acción'],
      data.map((frente, index) => '<tr><th scope="row">' + escape(frente.nombre) + '</th><td>' +
        escape(frente.minera.nombre) + '</td><td>' + date(frente.fechaInicio) + '</td><td>' + date(frente.fechaFin) +
        '</td><td>' + badge(frente.estado) + '</td><td>' + escape(frente._count?.miembros ?? 0) +
        '</td><td><button type="button" class="secondary compact" data-frente="' + index + '">Ver frente</button></td></tr>'),
      'Frentes programados') : empty('No hay frentes con estos filtros.');
    lista.querySelectorAll('[data-frente]').forEach((button) => {
      button.addEventListener('click', () => mostrarFrente(data[Number(button.dataset.frente)].id));
    });
  }

  async function mostrarFrente(id) {
    const requestId = ++solicitudDetalle;
    detalle.hidden = false;
    detalle.innerHTML = '<p class="feedback" role="status">Cargando el frente…</p>';
    try {
      const url = ruta + '/' + idPath(id);
      const [frente, deficit] = await Promise.all([
        ctx.request(url), ctx.request(url + '/reporte-deficit').catch((error) => {
          if (error.name === 'AbortError') throw error;
          return null;
        }),
      ]);
      if (requestId !== solicitudDetalle) return;
      renderDetalle(detalle, frente, deficit, ctx, editable, async () => cargarFrentes(), mostrarFrente);
      detalle.querySelector('h2').focus();
    } catch (error) {
      if (requestId === solicitudDetalle && error.name !== 'AbortError') {
        detalle.innerHTML = '<p class="feedback error" role="alert">' + escape(error.message) + '</p>';
      }
    }
  }

  filtro.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(filtro, cargarFrentes, 'Cargando frentes…');
  });
  busy(filtro, cargarFrentes, 'Cargando frentes…');

  if (editable) {
    const crear = container.querySelector('#crear');
    crear.addEventListener('submit', (event) => {
      event.preventDefault();
      busy(crear, async (status) => {
        const frente = await ctx.request(ruta, { method: 'POST', body: values(crear) });
        crear.reset();
        feedback(status, 'Frente creado.', 'success');
        // Mantiene visible el frente recién creado aunque el listado tenga otros filtros.
        await mostrarFrente(frente.id);
        await cargarFrentes();
      }, 'Creando frente…');
    });
  }
}

function renderDetalle(node, frente, deficit, ctx, editable, actualizarLista, refrescar) {
  const url = ruta + '/' + idPath(frente.id);
  node.innerHTML = `
    <section class="card">
      <header class="card-heading"><div><h2 tabindex="-1">${escape(frente.nombre)}</h2>
        <p>${escape(frente.minera.nombre)} · ${date(frente.fechaInicio)}${frente.fechaFin ? ' a ' + date(frente.fechaFin) : ''}</p></div>
        ${badge(frente.estado)}</header>
      ${editable ? `<details><summary>Editar programación</summary>
        <form id="editar-frente" class="filter-grid">${camposFrente(frente)}
          <button class="primary" type="submit">Guardar cambios</button><p class="feedback" data-status aria-live="polite" hidden></p>
        </form></details>` : ''}
      <h3>Equipo asignado</h3>
      ${frente.miembros.length ? table(['Trabajador', 'Rol', 'Asignación', 'Autorización', ...(editable ? ['Acción'] : [])],
        frente.miembros.map((member, index) => '<tr><th scope="row">' + escape(nameOf(member.trabajador)) +
          '</th><td>' + escape(member.rolEnFrente) + '</td><td>' + escape(member.tipoAsignacion) +
          '</td><td>' + (member.fueOverride ? escape(member.overrideMotivo || 'Excepción registrada') : 'Ordinaria') + '</td>' +
          (editable ? '<td><button type="button" class="secondary compact" data-miembro="' + index +
            '">Gestionar</button></td>' : '') + '</tr>'),
        'Equipo asignado') : empty('El frente todavía no tiene personal asignado.')}
      <div id="gestion-miembro"></div>
      <h3>Cobertura de personal</h3>
      ${deficit ? cobertura(deficit) : empty('No se pudo consultar la cobertura.')}
    </section>
    ${editable ? `<section class="card">
      <header class="card-heading"><h3>Asignar personal</h3></header>
      <form id="candidatos" class="filter-grid">
        <label>Competencia o tag<input name="tag" required maxlength="120" placeholder="Ej. Transportista"></label>
        <button type="submit" class="secondary">Buscar candidatos</button>
        <p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
      <form id="asignar" class="filter-grid">
        <label>Trabajador<select name="trabajadorId" required>${options([], '', 'Busca candidatos')}</select></label>
        ${camposAsignacion()}
        <button type="submit" class="primary" disabled>Validar y asignar</button>
        <p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
      <div id="alerta-asignacion" aria-live="polite"></div>
    </section>` : ''}`;
  if (!editable) return;

  const gestion = node.querySelector('#gestion-miembro');
  node.querySelectorAll('[data-miembro]').forEach((button) => {
    button.addEventListener('click', () => {
      const member = frente.miembros[Number(button.dataset.miembro)];
      gestionarMiembro(gestion, member, ctx, url, async () => {
        await refrescar(frente.id);
        await actualizarLista();
      });
    });
  });

  const editar = node.querySelector('#editar-frente');
  editar.insertAdjacentHTML('afterend', '<div data-alerta-fechas></div>');
  const alertaFechas = node.querySelector('[data-alerta-fechas]');
  editar.addEventListener('change', () => alertaFechas.replaceChildren());
  editar.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(editar, async (status) => {
      alertaFechas.replaceChildren();
      const formData = new FormData(editar);
      const datos = { ...values(editar), fechaFin: formData.get('fechaFin') || null };
      const guardar = async (body) => {
        await ctx.request(url, { method: 'PATCH', body });
        await refrescar(frente.id);
        await actualizarLista();
      };
      try {
        await guardar(datos);
      } catch (error) {
        if (error.status !== 409 || !error.detail?.miembrosAfectados) throw error;
        mostrarAlerta(alertaFechas, error, (motivo) => guardar({
          ...datos, forzarOverride: true, overrideMotivo: motivo,
        }), 'Autorizar cambio de fechas');
        feedback(status, 'El rango requiere autorización.', 'error');
      }
    }, 'Guardando frente…');
  });

  const candidatos = node.querySelector('#candidatos');
  const asignar = node.querySelector('#asignar');
  const alerta = node.querySelector('#alerta-asignacion');
  const selector = asignar.elements.trabajadorId;
  const boton = asignar.querySelector('button');
  candidatos.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(candidatos, async (status) => {
      alerta.replaceChildren();
      selector.innerHTML = options([], '', 'Cargando candidatos');
      boton.disabled = true;
      const { trabajadores } = await ctx.request('operaciones/trabajadores/buscar-por-competencia', { query: {
        ...values(candidatos), mineraId: frente.minera.id, soloDisponibles100: false,
      } });
      selector.innerHTML = options(trabajadores.map((worker) => ({ id: worker.id, nombre: nameOf(worker) })),
        '', 'Selecciona un trabajador');
      boton.disabled = trabajadores.length === 0;
      if (!trabajadores.length) feedback(status, 'No se encontraron candidatos.');
    }, 'Buscando candidatos…');
  });

  asignar.addEventListener('change', () => alerta.replaceChildren());
  asignar.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(asignar, async (status) => {
      alerta.replaceChildren();
      const datos = values(asignar);
      try {
        await ctx.request(url + '/miembros', { method: 'POST', body: datos });
      } catch (error) {
        if (error.status !== 409 || !error.detail?.requiereOverride) throw error;
        mostrarAlerta(alerta, error, async (motivo) => {
          await ctx.request(url + '/miembros', { method: 'POST', body: {
            ...datos, forzarOverride: true, overrideMotivo: motivo,
          } });
          await terminar('Asignación excepcional registrada.');
        });
        feedback(status, 'La asignación quedó bloqueada.', 'error');
        return;
      }
      await terminar('Trabajador asignado.');
    }, 'Validando requisitos…');
  });

  async function terminar(message) {
    await refrescar(frente.id);
    const status = node.querySelector('#asignar [data-status]');
    if (status) feedback(status, message, 'success');
    await actualizarLista();
  }
}

function gestionarMiembro(node, member, ctx, frenteUrl, actualizar) {
  const nombre = nameOf(member.trabajador);
  const url = frenteUrl + '/miembros/' + idPath(member.id);
  node.innerHTML = `<h4 tabindex="-1">${escape(nombre)}</h4><form class="filter-grid">
    ${camposAsignacion(member)}
    <button type="submit" class="primary" value="guardar">Guardar asignación</button>
    <button type="submit" class="secondary" value="retirar">Retirar del frente</button>
    <p class="feedback" data-status aria-live="polite" hidden></p></form>`;
  const form = node.querySelector('form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const retirar = event.submitter?.value === 'retirar';
    if (retirar && !window.confirm('¿Retirar a ' + nombre + ' de este frente?')) return;
    busy(form, async () => {
      await ctx.request(url, retirar ? { method: 'DELETE' } : { method: 'PATCH', body: values(form) });
      await actualizar();
    }, retirar ? 'Retirando personal…' : 'Guardando asignación…');
  });
  node.querySelector('h4').focus();
}

function cobertura({ detallePorRequerimiento }) {
  if (!detallePorRequerimiento.length) return empty('Este frente no tiene requerimientos configurados.');
  return table(['Requerimiento', 'Personal requerido', 'Habilitado al 100 %', 'Déficit'],
    detallePorRequerimiento.map((item) => '<tr><th scope="row">' +
      escape([item.rolEnFrente, item.tag?.nombre].filter(Boolean).join(' · ') || 'General') + '</th><td>' +
      escape(item.requerido) + '</td><td>' + escape(item.asignadoAl100) + '</td><td>' + escape(item.deficit) + '</td></tr>'),
    'Cobertura del frente');
}

function listaAlertas({ documentosBloqueantes = [], documentosFaltantes = [] }) {
  return documentosBloqueantes.length || documentosFaltantes.length ? '<ul>' +
      documentosBloqueantes.map((doc) => '<li>' + escape(doc.documentoTipo) + ' · ' +
        date(doc.fechaVencimiento) + ' ' + badge(doc.estado) + '</li>').join('') +
      documentosFaltantes.map((doc) => '<li>' + escape(doc.documentoTipo) + ' ' + badge('FALTANTE') + '</li>').join('') + '</ul>' : '';
}

function mostrarAlerta(node, error, confirmar, etiquetaBoton = 'Autorizar asignación excepcional') {
  const afectados = error.detail.miembrosAfectados;
  node.innerHTML = `<div class="warning-block"><h4>Alerta de acreditación</h4><p>${escape(error.message)}</p>
    ${afectados ? afectados.map((miembro) => '<p><strong>' + escape(nameOf(miembro.trabajador)) +
      '</strong> · ' + date(miembro.desde) + ' a ' + date(miembro.hasta) + '</p>'
      + (listaAlertas(miembro) || '<p>Revisa el cargo o los requisitos de acreditación del trabajador.</p>')).join('')
      : listaAlertas(error.detail)}
    <form class="filter-grid">
      <label class="wide">Motivo de la excepción<textarea name="motivo" required maxlength="500"></textarea></label>
      <button type="submit" class="secondary">${escape(etiquetaBoton)}</button>
      <p class="feedback" data-status aria-live="polite" hidden></p>
    </form></div>`;
  const form = node.querySelector('form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(form, async () => {
      const { motivo } = values(form);
      if (!motivo) throw new Error('Escribe el motivo de la excepción.');
      await confirmar(motivo);
    }, 'Registrando autorización…');
  });
  form.elements.motivo.focus();
}
