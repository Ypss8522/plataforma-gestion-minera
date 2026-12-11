async function vigilarVersion() {
  const registro = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  const aviso = document.querySelector('#actualizacion');
  const boton = document.querySelector('#actualizar');
  let actualizar = false;
  function mostrar() { aviso.hidden = !registro.waiting || !navigator.serviceWorker.controller; }
  registro.addEventListener('updatefound', () => registro.installing?.addEventListener('statechange', mostrar));
  boton.onclick = () => {
    if (!registro.waiting) return location.reload();
    actualizar = true;
    registro.waiting.postMessage('ACTUALIZAR');
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (actualizar) location.reload();
    else mostrar();
  });
  const comprobar = () => { if (!document.hidden && navigator.onLine) registro.update().catch(() => {}); };
  document.addEventListener('visibilitychange', comprobar);
  setInterval(comprobar, 60 * 60 * 1000);
  mostrar();
}
if ('serviceWorker' in navigator) vigilarVersion().catch(() => {
  document.querySelector('#mensaje').textContent = 'No se pudo preparar la app para abrirla sin conexión.';
});
