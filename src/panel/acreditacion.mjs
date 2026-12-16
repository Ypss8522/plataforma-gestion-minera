import { badge, busy, date, empty, escape, feedback, idPath, nameOf, options, percent, table, values } from './ui.mjs';
import { mostrarImportacion } from './importar-trabajadores.mjs';

const tiposPermitidos = ['application/pdf', 'image/jpeg', 'image/png'];
const cargaPermitida = (rol) => ['RRHH', 'SUPER_ADMIN'].includes(rol);
const formatoFechaSemaforo = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima',
});

function archivoBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(file);
  });
}

export function acreditacion(container, ctx) {
  const rrhh = cargaPermitida(ctx.rol);
  container.innerHTML = `
    <div class="page-heading"><h1>Acreditación</h1><p>Consulta el semáforo documental y el cumplimiento por cargo.</p></div>
    <section class="card" aria-labelledby="buscar-trabajador">
      <header class="card-heading"><h2 id="buscar-trabajador">Buscar trabajadores</h2></header>
      <form id="buscar" class="filter-grid">
        <label>${rrhh ? 'Apellido' : 'Competencia'}<input name="${rrhh ? 'apellido' : 'tag'}"
          maxlength="120" required placeholder="${rrhh ? 'Ej. Quispe' : 'Ej. Supervisor'}"></label>
        ${rrhh ? '<label class="check"><input type="checkbox" name="inactivos">Incluir inactivos</label>'
          : '<label>Minera<select name="mineraId" required>' + options(ctx.mineras, ctx.mineraId) + '</select></label>'}
        <button class="primary" type="submit">Buscar</button>
        <p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
      <div id="resultados">${empty('Ingresa un criterio para buscar trabajadores.')}</div>
    </section>
    <section id="persona" hidden></section>
    ${rrhh ? '<details class="card"><summary>Importar trabajadores y crear accesos</summary><div id="importar-trabajadores"></div></details>' : ''}`;

  if (rrhh) mostrarImportacion(container.querySelector('#importar-trabajadores'), ctx);

  const buscar = container.querySelector('#buscar');
  const resultados = container.querySelector('#resultados');
  const persona = container.querySelector('#persona');
  let filtros;
  let pagina = 1;
  const limite = 15;

  async function buscarPagina(p) {
    const result = await ctx.request(rrhh ? 'trabajadores/buscar' : 'operaciones/trabajadores/buscar-por-competencia', {
      query: rrhh ? { ...filtros, pagina: p, limite } : { ...filtros, soloDisponibles100: false },
    });
    pagina = p;
    const { trabajadores } = result;
    const total = result.total ?? trabajadores.length;
    resultados.innerHTML = trabajadores.length ? table(
      rrhh ? ['Trabajador', 'Cargos', 'Semáforo', 'Fecha más antigua del semáforo', 'Alertas', 'Acción']
        : ['Trabajador', 'Competencias', 'Acreditación', 'Acción'],
      trabajadores.map((worker, index) => {
        const tags = (worker.cargos ?? worker.tags ?? []).join(', ') || '—';
        return '<tr><th scope="row">' + escape(nameOf(worker)) + '</th><td>' + escape(tags) + '</td><td>' +
          (rrhh ? badge(worker.peorEstado) : badge(worker.es100Porciento ? 'VERDE' : null, 'Por validar')) + '</td>' +
          (rrhh ? '<td>' + (worker.estadoActualizadoEn
            ? escape(formatoFechaSemaforo.format(new Date(worker.estadoActualizadoEn))) : 'Sin fecha') + '</td>' +
            '<td>' + escape(worker.documentosAmarillos) + ' por vencer · ' + escape(worker.documentosRojos) + ' vencidos</td>' : '') +
          '<td><button type="button" class="secondary compact" data-persona="' + index + '">Ver ficha</button></td></tr>';
      }), 'Trabajadores encontrados') : empty('No se encontraron trabajadores.');
    if (rrhh && total > limite) {
      resultados.insertAdjacentHTML('beforeend', `<div class="pagination">
        <span>Página ${pagina} de ${Math.ceil(total / limite)} · ${total} trabajadores</span>
        <div><button type="button" class="secondary compact" data-page="-1" ${pagina <= 1 ? 'disabled' : ''}>Anterior</button>
          <button type="button" class="secondary compact" data-page="1" ${pagina * limite >= total ? 'disabled' : ''}>Siguiente</button></div></div>`);
    }
    resultados.querySelectorAll('[data-persona]').forEach((button) => {
      button.addEventListener('click', () => ficha(persona, trabajadores[Number(button.dataset.persona)], ctx, rrhh));
    });
    resultados.querySelectorAll('[data-page]').forEach((button) => {
      button.addEventListener('click', () => busy(buscar, () => buscarPagina(pagina + Number(button.dataset.page)), 'Buscando…'));
    });
  }

  buscar.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(buscar, async () => {
      const data = values(buscar);
      filtros = rrhh ? { apellido: data.apellido, incluirInactivos: Boolean(data.inactivos) } : data;
      persona.hidden = true;
      persona.replaceChildren();
      await buscarPagina(1);
    }, 'Buscando…');
  });
}

function ficha(node, worker, ctx, rrhh) {
  let ultimaMatriz = null;
  node.hidden = false;
  node.innerHTML = `
    <div class="card">
      <header class="card-heading"><h2>${escape(nameOf(worker))}</h2>${rrhh ? badge(worker.estadoGeneral) : ''}</header>
      <form class="filter-grid" id="matriz">
        <label>Minera<select name="mineraId" required>${options(ctx.mineras, ctx.mineraId)}</select></label>
        <label>Cargo<select name="cargoId" required>${options(ctx.cargos)}</select></label>
        <button type="submit" class="primary">Consultar matriz</button>
        <p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
      <div id="matriz-result">${empty('Selecciona la minera y el cargo para ver la matriz.')}</div>
    </div>
    ${rrhh ? `<section class="card" aria-labelledby="cargar-titulo">
      <header class="card-heading"><h2 id="cargar-titulo">Cargar documento</h2></header>
      <form id="carga" class="filter-grid">
        <label>Tipo de documento<select name="documentoTipoId" required>${options(ctx.tipos)}</select></label>
        <label>Documento anterior (opcional)<select name="reemplazaDocumentoId" disabled>
          <option value="">Selecciona primero el tipo de documento</option>
        </select></label>
        <label>Fecha de emisión<input name="fechaEmision" type="date"></label>
        <label>Fecha de vencimiento<input name="fechaVencimiento" type="date"></label>
        <label class="wide">Archivo<input name="archivo" type="file" accept="application/pdf,image/jpeg,image/png"
          aria-describedby="formatos" required><small id="formatos">PDF, JPG o PNG. Hasta 10 MB.</small></label>
        <button type="submit" class="primary" ${ctx.tipos.length ? '' : 'disabled'}>Cargar documento</button>
        <p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
    </section>
    <section class="card" aria-labelledby="cuenta-titulo">
      <header class="card-heading"><h2 id="cuenta-titulo">Acceso del trabajador</h2></header>
      <form id="crear-cuenta" class="filter-grid">
        <label>Correo del trabajador (opcional)<input type="email" name="correo" maxlength="254"></label>
        <button class="primary" type="submit">Crear acceso</button>
        <p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
      <form id="recuperar-cuenta" class="filter-grid">
        <button class="secondary" type="submit">Emitir código de recuperación</button>
        <p class="feedback" data-status aria-live="polite" hidden></p>
      </form>
      <div id="entrega-cuenta" aria-live="polite" hidden></div>
    </section>` : ''}`;
  const matrixForm = node.querySelector('#matriz');
  const matrixOutput = node.querySelector('#matriz-result');

  async function consultar(params) {
    const matrix = await ctx.request('matriz-cumplimiento', { query: { trabajadorId: worker.id, ...params } });
    ultimaMatriz = params;
    matrixOutput.innerHTML = `<div class="summary"><strong>${percent(matrix.porcentajeAvance)}</strong>
      <span>${escape(matrix.cumplidosEnVerde)} de ${escape(matrix.requisitosObligatorios)} obligatorios en verde · Versión ${escape(matrix.versionMatriz)}</span></div>` +
      (matrix.requisitos.length ? table(
        rrhh ? ['Documento', 'Tipo de requisito', 'Estado', 'Vencimiento', 'Archivo'] : ['Documento', 'Tipo de requisito', 'Estado', 'Vencimiento'],
        matrix.requisitos.map((item, index) => '<tr><th scope="row">' + escape(item.documentoTipo) +
          '</th><td>' + (item.obligatorio ? 'Obligatorio' : 'Opcional') + '</td><td>' + badge(item.estado) +
          '</td><td>' + date(item.fechaVencimiento) + '</td>' + (rrhh ?
            '<td>' + (item.documentoId ? '<button type="button" class="secondary compact" data-documento="' + index +
            '">Obtener enlace</button>' : '—') + '</td>' : '') + '</tr>'), 'Matriz de cumplimiento')
      : empty('No hay requisitos vigentes para esta combinación.'));
    matrixOutput.insertAdjacentHTML('beforeend', '<p class="feedback" id="documento-estado" aria-live="polite" hidden></p>');
    matrixOutput.querySelectorAll('[data-documento]').forEach((button) => {
      button.addEventListener('click', async () => {
        const status = matrixOutput.querySelector('#documento-estado');
        button.disabled = true;
        feedback(status, 'Obteniendo enlace…');
        try {
          const documentId = matrix.requisitos[Number(button.dataset.documento)].documentoId;
          const resultado = await ctx.request('documentos/' + idPath(documentId) + '/url');
          const url = new URL(resultado.url);
          if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('URL de documento inválida.');
          const link = document.createElement('a');
          link.href = url.href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = 'Ver o descargar documento';
          status.replaceChildren(link);
          link.focus();
        } catch (error) {
          if (error.name !== 'AbortError') feedback(status, error.message, 'error');
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  matrixForm.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(matrixForm, () => consultar(values(matrixForm)), 'Consultando matriz…');
  });

  if (rrhh) {
    gestionarCuenta(node, worker, ctx);
    const form = node.querySelector('#carga');
    const tipo = form.elements.documentoTipoId;
    const anterior = form.elements.reemplazaDocumentoId;
    let consultaRevision = 0;
    async function cargarRenovables() {
      const revision = ++consultaRevision;
      const tipoId = tipo.value;
      form.elements.fechaVencimiento.required = Boolean(ctx.tipos.find((item) => item.id === tipo.value)?.requiereVencimiento);
      anterior.disabled = true;
      anterior.innerHTML = options([], '', tipoId ? 'Buscando documentos…' : 'Selecciona primero el tipo');
      if (!tipoId) return;
      try {
        const documentos = await ctx.request('trabajadores/' + idPath(worker.id) + '/documentos-renovables/' + idPath(tipoId));
        if (revision !== consultaRevision) return;
        anterior.innerHTML = options(documentos.map((doc) => ({
          id: doc.id,
          nombre: 'Carga ' + date(doc.createdAt) + ' · emisión ' + date(doc.fechaEmision) +
            ' · vence ' + date(doc.fechaVencimiento) + ' · ' + doc.estadoSemaforo + ' · ' + doc.id.slice(-8),
        })), '', 'Registrar como documento independiente');
        anterior.disabled = false;
      } catch (error) {
        if (revision === consultaRevision && error.name !== 'AbortError') {
          anterior.innerHTML = options([], '', 'No se pudo listar. Cambia el tipo para reintentar.');
        }
      }
    }
    tipo.addEventListener('change', cargarRenovables);
    void cargarRenovables();
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      busy(form, async (status) => {
        const { archivo, ...data } = values(form);
        if (!archivo?.size || !tiposPermitidos.includes(archivo.type)) throw new Error('Selecciona un PDF, JPG o PNG válido.');
        if (archivo.size > 10 * 1024 * 1024) throw new Error('El archivo excede los 10 MB.');
        if (data.fechaEmision && data.fechaVencimiento && data.fechaEmision > data.fechaVencimiento) {
          throw new Error('La emisión debe ser anterior o igual al vencimiento.');
        }
        const info = await ctx.request('documentos', { method: 'POST', body: {
          ...data, trabajadorId: worker.id, archivoMimeType: archivo.type, archivoBase64: await archivoBase64(archivo),
        } });
        form.reset();
        void cargarRenovables();
        form.elements.fechaVencimiento.required = false;
        if (ultimaMatriz) {
          try {
            await consultar(ultimaMatriz);
          } catch {
            if (!ctx.signal.aborted) feedback(status, 'Documento cargado. Vuelve a consultar la matriz para actualizarla.', 'success');
            return;
          }
        }
        feedback(status, info.mensaje ?? 'Documento cargado.', 'success');
      }, 'Cargando documento…');
    });
  }
  node.querySelector('h2').tabIndex = -1;
  node.querySelector('h2').focus();
}

function gestionarCuenta(node, worker, ctx) {
  const alta = node.querySelector('#crear-cuenta');
  const recuperacion = node.querySelector('#recuperar-cuenta');
  const salida = node.querySelector('#entrega-cuenta');
  const ruta = 'trabajadores/' + idPath(worker.id) + '/cuenta';
  let emitiendo = false;
  for (const form of [alta, recuperacion]) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (emitiendo) return;
      const crear = form === alta;
      salida.replaceChildren();
      salida.hidden = true;
      emitiendo = true;
      busy(form, async () => {
        const datos = await ctx.request(crear ? ruta : ruta + '/recuperar', {
          method: 'POST', body: crear ? { correoAcceso: alta.elements.correo.value.trim() || 'sin-correo' } : undefined,
        });
        const texto = document.createElement('p');
        texto.textContent = 'Usuario: ' + datos.usuario + ' · Código: ' + datos.codigo;
        const instruccion = document.createElement('p');
        instruccion.textContent = 'Entrégalo en privado después de verificar la identidad. El código vence en 30 minutos.';
        const ocultar = document.createElement('button');
        ocultar.type = 'button';
        ocultar.className = 'secondary';
        ocultar.textContent = 'Ocultar código';
        ocultar.onclick = () => { salida.replaceChildren(); salida.hidden = true; };
        salida.replaceChildren(texto, instruccion, ocultar);
        salida.hidden = false;
        form.reset();
      }, 'Emitiendo código…').finally(() => { emitiendo = false; });
    });
  }
}
