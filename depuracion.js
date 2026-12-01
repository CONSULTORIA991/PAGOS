// Depuración de gastos (cierre fiscal anual) — Odesa Caribe.
// Los saldos anuales por cuenta de costo y gasto (5 y 6) los trae el computador de contabilidad de Siigo
// (proyectos-siigo.js, comando "gastos"): datos/gastos-siigo.enc. La administradora clasifica cada cuenta
// como deducible, parcialmente deducible, no deducible o diferencia temporaria: datos/depuracion.enc (cifrado).
// Esto es apoyo para el cierre fiscal, no una declaración de renta: la clasificación es responsabilidad
// profesional de la contadora.
(() => {
  const A = window.ODESA;
  if (!A) return;
  const { $, esc, fmt, fmtDate, toast, msgGitHub } = A;
  const R_SIIGO = 'datos/gastos-siigo.enc', R_DEP = 'datos/depuracion.enc';
  const isAdmin = () => !!A.isAdmin;
  const K = { siigo: null, dep: null, sha: null, anio: '', leido: 0, cargando: false };
  const depBase = () => ({ mapa: {}, nombres: {} });

  async function leer(forzar) {
    if (K.siigo && !forzar && Date.now() - K.leido < 10 * 60e3) return;
    const [fs, fd] = await Promise.all([GH.leer(R_SIIGO), GH.leer(R_DEP)]);
    K.siigo = fs ? await Cripto.descifrarJSON(A.maestra, fs.bytes) : { actualizado: '', anios: [] };
    K.sha = fd ? fd.sha : null;
    K.dep = Object.assign(depBase(), fd ? await Cripto.descifrarJSON(A.maestra, fd.bytes) : {});
    K.leido = Date.now();
  }
  async function mutar(fn) {
    for (let i = 0; i < 4; i++) {
      const fd = await GH.leer(R_DEP);
      const d = Object.assign(depBase(), fd ? await Cripto.descifrarJSON(A.maestra, fd.bytes) : {});
      if (fn(d) === false) return false;
      try { K.sha = await GH.escribir(R_DEP, await Cripto.cifrarJSON(A.maestra, d), fd ? fd.sha : null); K.dep = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }

  // ---------- reglas de deducibilidad ----------
  const REGLAS = { deducible: '100 % deducible', parcial: '% limitado', no_deducible: 'No deducible', temporaria: 'Diferencia temporaria' };
  function pctDe(regla, cfg) {
    if (regla === 'deducible') return 100;
    if (regla === 'no_deducible') return 0;
    return Math.max(0, Math.min(100, Number((cfg || {}).pct) || 0));
  }
  function calcular(cuenta, total) {
    const cfg = K.dep.mapa[cuenta];
    if (!cfg || !cfg.regla) return { clasificada: false, pct: null, deducible: 0, noDeducible: 0 };
    const pct = pctDe(cfg.regla, cfg);
    const deducible = Math.round(total * pct / 100);
    return { clasificada: true, regla: cfg.regla, pct, deducible, noDeducible: total - deducible, nota: cfg.nota || '', articulo: cfg.articulo || '' };
  }
  const nombreDe = (cuenta) => (K.dep.nombres || {})[cuenta] || '';

  // ---------- pantalla ----------
  async function abrir(forzar) {
    if (K.cargando) return;
    K.cargando = true;
    $('#dep-cuerpo').innerHTML = '<div class="empty"><h3>Cargando…</h3></div>';
    try {
      await leer(forzar);
      if (!K.anio || !K.siigo.anios.some((a) => a.anio === K.anio)) K.anio = (K.siigo.anios[0] || {}).anio || '';
      render();
    } catch (e) { $('#dep-cuerpo').innerHTML = `<div class="empty"><h3>No se pudo cargar</h3><p>${esc(msgGitHub(e))}</p></div>`; }
    K.cargando = false;
  }

  function render() {
    if (!K.siigo.anios.length) { $('#dep-cuerpo').innerHTML = '<div class="empty"><h3>Aún no hay saldos de gastos de Siigo</h3><p>El computador de contabilidad los publica con "Informes de proyectos". Avisa si llevan rato sin aparecer.</p></div>'; return; }
    const anioDatos = K.siigo.anios.find((a) => a.anio === K.anio) || K.siigo.anios[0];
    const cuentas = anioDatos.cuentas || [];
    const filas = cuentas.map((c) => ({ ...c, nombre: nombreDe(c.cuenta), ...calcular(c.cuenta, c.total) }));
    const totalContable = filas.reduce((s, f) => s + f.total, 0);
    const totalDeducible = filas.reduce((s, f) => s + (f.clasificada ? f.deducible : 0), 0);
    const totalNoDeducible = filas.reduce((s, f) => s + (f.clasificada ? f.noDeducible : 0), 0);
    const sinClasificar = filas.filter((f) => !f.clasificada);
    const sinClasificarTotal = sinClasificar.reduce((s, f) => s + f.total, 0);
    const cab = `
      <div class="rh-barra"><div class="grupo"><div class="field"><label for="dep-anio">Año gravable</label><select id="dep-anio">${K.siigo.anios.map((a) => `<option value="${esc(a.anio)}"${a.anio === K.anio ? ' selected' : ''}>${esc(a.anio)}</option>`).join('')}</select></div></div>
        <div class="grupo"><button class="btn" type="button" data-dep="actualizar">Actualizar</button>${isAdmin() ? `<button class="btn primary" type="button" data-dep="clasificar">Clasificar cuentas${sinClasificar.length ? ` <span class="rh-alerta">(${sinClasificar.length})</span>` : ''}</button>` : ''}</div></div>
      <p class="proy-nota">Saldos de costos y gastos (cuentas 5 y 6) de Siigo, actualizados el ${esc(new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(K.siigo.actualizado)).replace(/\.$/, ''))}. Esto es apoyo para el cierre fiscal: la clasificación de cada cuenta (deducible o no) es tu criterio profesional.</p>
      <section class="pk-grid">
        <div class="pk"><span class="pk-t">Total contable</span><span class="pk-v">${fmt(totalContable)}</span><span class="pk-a">${filas.length} cuentas</span></div>
        <div class="pk"><span class="pk-t">Total deducible</span><span class="pk-v pos">${fmt(totalDeducible)}</span></div>
        <div class="pk"><span class="pk-t">Total no deducible</span><span class="pk-v">${fmt(totalNoDeducible)}</span></div>
        <div class="pk ${sinClasificar.length ? 'mal' : ''}"><span class="pk-t">Sin clasificar</span><span class="pk-v">${sinClasificar.length}</span><span class="pk-a">${fmt(sinClasificarTotal)}</span></div>
      </section>`;
    const filasOrdenadas = filas.slice().sort((a, b) => b.total - a.total);
    const cuerpo = `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Cuenta</th><th>Nombre</th><th class="n">Total contable</th><th>Regla</th><th class="n">Deducible</th><th class="n">No deducible</th><th>Nota / artículo</th></tr></thead><tbody>${filasOrdenadas.map((f) => `<tr${!f.clasificada ? ' class="mal"' : ''}><td>${esc(f.cuenta)}</td><td>${esc(f.nombre) || '<span class="sub">(sin nombre)</span>'}</td><td class="n">${fmt(f.total)}</td><td>${f.clasificada ? esc(REGLAS[f.regla]) + (f.regla === 'parcial' || f.regla === 'temporaria' ? ` (${f.pct}%)` : '') : '<span class="sub">Sin clasificar</span>'}</td><td class="n">${f.clasificada ? fmt(f.deducible) : '—'}</td><td class="n">${f.clasificada ? fmt(f.noDeducible) : '—'}</td><td>${esc([f.articulo, f.nota].filter(Boolean).join(' · '))}</td></tr>`).join('')}</tbody></table></div>`;
    $('#dep-cuerpo').innerHTML = cab + cuerpo;
  }

  // ---------- clasificar (todas las cuentas del año) ----------
  function abrirClasificar() {
    const anioDatos = K.siigo.anios.find((a) => a.anio === K.anio) || K.siigo.anios[0];
    const cuentas = (anioDatos.cuentas || []).slice().sort((a, b) => b.total - a.total);
    $('#dep-dlg-titulo').textContent = `Clasificar cuentas · Año ${K.anio}`;
    $('#dep-dlg-res').innerHTML = `<p class="full proy-nota" style="margin:0">Para cada cuenta: nombre (para reconocerla), regla fiscal y, si aplica, el % deducible. Se guarda para todas las usuarias.</p>
      <div class="rh-tabla-wrap" style="max-height:480px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Cuenta</th><th class="n">Total</th><th>Nombre</th><th>Regla</th><th>%</th><th>Nota / artículo</th></tr></thead><tbody>${cuentas.map((c) => {
        const cfg = K.dep.mapa[c.cuenta] || {}; const nom = nombreDe(c.cuenta);
        return `<tr data-dep-cta="${esc(c.cuenta)}"><td>${esc(c.cuenta)}</td><td class="n">${fmt(c.total)}</td>
          <td><input data-dc-nombre value="${esc(nom)}" placeholder="Ej. GMF 4x1000" style="width:150px"></td>
          <td><select data-dc-regla style="width:150px"><option value="">Sin clasificar</option>${Object.entries(REGLAS).map(([k, t]) => `<option value="${k}"${cfg.regla === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></td>
          <td><input data-dc-pct type="number" min="0" max="100" value="${cfg.pct != null ? cfg.pct : ''}" style="width:60px" ${cfg.regla === 'parcial' || cfg.regla === 'temporaria' ? '' : 'disabled'}></td>
          <td><input data-dc-nota value="${esc([cfg.articulo, cfg.nota].filter(Boolean).join(' · '))}" placeholder="Ej. E.T. 115 · GMF 50%" style="width:220px"></td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="proy-aviso" id="dep-err" hidden></p>
      <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-dep="clasificar-guardar">Guardar</button></div>`;
    if (!$('#dlg-dep').open) $('#dlg-dep').showModal();
  }
  async function guardarClasificar() {
    const filas = [...document.querySelectorAll('#dep-dlg-res tr[data-dep-cta]')];
    const cambios = {}, nombres = {};
    for (const tr of filas) {
      const cuenta = tr.dataset.depCta;
      const nombre = tr.querySelector('[data-dc-nombre]').value.trim();
      const regla = tr.querySelector('[data-dc-regla]').value;
      const pct = tr.querySelector('[data-dc-pct]').value;
      const nota = tr.querySelector('[data-dc-nota]').value.trim();
      if (nombre) nombres[cuenta] = nombre;
      if (regla) cambios[cuenta] = { regla, ...(regla === 'parcial' || regla === 'temporaria' ? { pct: Math.max(0, Math.min(100, Number(pct) || 0)) } : {}), ...(nota ? { nota } : {}) };
    }
    await mutar((d) => { d.mapa = { ...(d.mapa || {}), ...cambios }; d.nombres = { ...(d.nombres || {}), ...nombres }; });
    $('#dlg-dep').close();
    toast('Clasificación guardada.');
    render();
  }

  // ---------- eventos ----------
  $('#view-depuracion').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-dep]');
    if (!t) return;
    const a = t.dataset.dep;
    if (a === 'actualizar') { t.disabled = true; const txt = t.textContent; t.textContent = 'Actualizando…'; abrir(true).finally(() => { t.disabled = false; t.textContent = txt; }); }
    else if (a === 'clasificar') abrirClasificar();
  });
  $('#view-depuracion').addEventListener('change', (ev) => {
    if (ev.target.id === 'dep-anio') { K.anio = ev.target.value; render(); }
  });
  $('#dlg-dep').addEventListener('change', (ev) => {
    if (ev.target.matches('[data-dc-regla]')) {
      const tr = ev.target.closest('tr'); const pctEl = tr.querySelector('[data-dc-pct]');
      const habilita = ev.target.value === 'parcial' || ev.target.value === 'temporaria';
      pctEl.disabled = !habilita; if (habilita && !pctEl.value) pctEl.value = ev.target.value === 'parcial' ? 50 : 100;
    }
  });
  $('#dlg-dep').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-dep]');
    if (!t) return;
    if (t.dataset.dep === 'clasificar-guardar') {
      if (t.disabled) return; t.disabled = true; const txt = t.textContent; t.textContent = 'Guardando…';
      guardarClasificar().catch((e) => { const err = $('#dep-err'); err.textContent = msgGitHub(e); err.hidden = false; toast(msgGitHub(e)); }).finally(() => { t.disabled = false; t.textContent = txt; });
    }
  });

  window.DEPURACION = { abrir };
})();
