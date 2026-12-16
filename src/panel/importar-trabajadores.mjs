import { busy, escape, feedback, table } from './ui.mjs';

export function mostrarImportacion(node, ctx) {
  if (ctx.rol === 'RRHH' && !ctx.empresaId) {
    node.textContent = 'Tu cuenta necesita una empresa asignada para importar trabajadores.';
    return;
  }
  node.innerHTML = `
    <form class="filter-grid">
      ${ctx.rol === 'SUPER_ADMIN'
        ? '<label>ID de empresa<input name="empresaId" value="' + escape(ctx.empresaId ?? '') + '" required></label>' : ''}
      <label>Archivo de trabajadores<input name="archivo" type="file" accept=".csv,.xlsx" required></label>
      <label class="check"><input type="checkbox" name="simular" checked>Solo validar el archivo</label>
      <button type="submit" class="primary">Procesar archivo</button>
      <p class="feedback" data-status aria-live="polite" hidden></p>
    </form>
    <p>En la columna <code>correoAcceso</code>, escribe el correo o <code>sin-correo</code> para crear una cuenta. Deja la celda vacía si solo quieres registrar al trabajador.</p>
    <div data-resultados></div>`;
  const form = node.querySelector('form');
  const resultados = node.querySelector('[data-resultados]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    busy(form, async (status) => {
      resultados.replaceChildren();
      const archivo = form.elements.archivo.files[0];
      if (!archivo?.size || archivo.size > 5 * 1024 * 1024) throw new Error('Selecciona un CSV o XLSX de hasta 5 MiB.');
      const simular = form.elements.simular.checked;
      const cuerpo = new FormData();
      cuerpo.set('archivo', archivo);
      cuerpo.set('empresaId', form.elements.empresaId?.value.trim() || ctx.empresaId);
      const resultado = await ctx.request('trabajadores/importar', { method: 'POST', query: { dryRun: simular }, body: cuerpo });
      feedback(status, `${resultado.validas} filas válidas · ${resultado.creadas} altas · ${resultado.rechazadas} rechazadas`, 'success');

      const errores = [...resultado.errores, ...(resultado.erroresAcceso ?? [])];
      if (errores.length) resultados.innerHTML = table(['Fila', 'Motivo'],
        errores.map(({ fila, motivo }) => '<tr><th scope="row">' + escape(fila) + '</th><td>' + escape(motivo) + '</td></tr>'),
        'Filas que requieren revisión');
      if (resultado.accesos?.length) {
        const salida = document.createElement('section');
        salida.innerHTML = '<p>Entrega estos códigos en privado. Vencen a los 30 minutos.</p>'
          + table(['Fila', 'Usuario', 'Código de acceso'], resultado.accesos.map(({ fila, usuario, codigo }) =>
            '<tr><th scope="row">' + escape(fila) + '</th><td>' + escape(usuario) + '</td><td>' + escape(codigo) + '</td></tr>'),
          'Cuentas creadas')
          + '<button type="button" class="secondary">Ocultar códigos</button>';
        salida.querySelector('button').onclick = () => salida.remove();
        resultados.append(salida);
      }
      if (!simular) form.reset();
    }, 'Procesando archivo…');
  });
}
