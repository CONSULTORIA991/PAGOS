// Cierre fiscal anual — Odesa Caribe. Un solo módulo con todo lo que trae el taller de cierre fiscal:
// caja y cierres, depuración de gastos y control de retenciones (más adelante: conciliación de ingresos y
// liquidación de renta). El computador de contabilidad (proyectos-siigo.js) publica los datos reales de
// Siigo; lo que registra la administradora (clasificaciones, certificados, saldos) se guarda aparte, cifrado.
(() => {
  const A = window.ODESA;
  if (!A) return;
  const { $, esc, fmt, fmtDate, toast, msgGitHub, todayISO } = A;
  const isAdmin = () => !!A.isAdmin;
  const CF = { tab: 'caja' };
  const TABS = [['caja', 'Caja y cierres'], ['ing', 'Conciliación de ingresos'], ['dep', 'Depuración de gastos'], ['ret', 'Control de retenciones'], ['renta', 'Liquidación de renta']];

  // ============================================================
  // CAJA Y CIERRES (semanal o diario, con alerta de meta mínima)
  // ============================================================
  const R_BANCOS = 'datos/bancos.enc', R_CONC = 'datos/conciliacion.enc';
  const CUENTAS_BASE = [{ id: '2278', numero: '548-820522-78', nombre: 'Bancolombia ···2278', siigo: ['11100501'], formas: [3687, 3685, 3684] }];
  const concBase = () => ({ cuentas: CUENTAS_BASE.map((c) => ({ ...c })), movs: {}, cargues: [], reg: {} });
  const KC = { siigo: null, conc: null, cuenta: '', mes: '', periodo: 'semana', leido: 0 };
  const finMes = (mes) => { const [y, m] = mes.split('-').map(Number); return `${mes}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };
  const fCorta = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d)).replace('.', ''); };
  const suma = (a, f) => a.reduce((s, x) => s + f(x), 0);

  async function leerCaja(forzar) {
    if (KC.conc && !forzar && Date.now() - KC.leido < 5 * 60e3) return;
    const [fb, fc] = await Promise.all([GH.leer(R_BANCOS), GH.leer(R_CONC)]);
    KC.siigo = fb ? await Cripto.descifrarJSON(A.maestra, fb.bytes) : null;
    KC.conc = Object.assign(concBase(), fc ? await Cripto.descifrarJSON(A.maestra, fc.bytes) : {});
    KC.conc.cuentas = (KC.conc.cuentas || []).map((c) => ({ ...(CUENTAS_BASE.find((b) => b.id === c.id) || {}), ...c }));
    KC.leido = Date.now();
  }
  async function mutarCaja(fn) {
    for (let i = 0; i < 4; i++) {
      const fc = await GH.leer(R_CONC);
      const c = Object.assign(concBase(), fc ? await Cripto.descifrarJSON(A.maestra, fc.bytes) : {});
      if (fn(c) === false) return false;
      c.editado = { en: new Date().toISOString(), por: A.uid };
      try { await GH.escribir(R_CONC, await Cripto.cifrarJSON(A.maestra, c), fc ? fc.sha : null); KC.conc = { ...c, cuentas: (c.cuentas || []).map((x) => ({ ...(CUENTAS_BASE.find((b) => b.id === x.id) || {}), ...x })) }; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }
  // Semanas fijas del mes (1-7, 8-14, 15-21, 22-fin), como se maneja en los cierres de tesorería; no semanas ISO.
  function bloquesSemana(mes) {
    const fin = finMes(mes), ultDia = Number(fin.slice(8, 10));
    const cortes = [1, 8, 15, 22].filter((d) => d <= ultDia);
    return cortes.map((d, i) => {
      const d2 = i < cortes.length - 1 ? Math.min(cortes[i + 1] - 1, ultDia) : ultDia;
      return { ini: `${mes}-${String(d).padStart(2, '0')}`, fin: `${mes}-${String(d2).padStart(2, '0')}`, nombre: `${d}–${d2}` };
    });
  }
  function bloquesDias(mes) {
    const fin = finMes(mes), ultDia = Number(fin.slice(8, 10));
    const out = [];
    for (let d = 1; d <= ultDia; d++) { const f = `${mes}-${String(d).padStart(2, '0')}`; out.push({ ini: f, fin: f, nombre: fCorta(f) }); }
    return out;
  }
  // Arranca del saldo inicial que configura la administradora y va sumando entradas/salidas de cada bloque.
  // Si algún movimiento trae saldo real (lo trae un PDF de extracto), Cuadra se autocorrige con ese dato.
  function construirCierres(movs, bloques, saldoInicial, metaMinima) {
    const ordenados = movs.slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
    let saldo = saldoInicial || 0;
    return bloques.map((b) => {
      const en = ordenados.filter((m) => m.fecha >= b.ini && m.fecha <= b.fin);
      const entradas = suma(en.filter((m) => m.valor > 0), (m) => m.valor);
      const salidas = -suma(en.filter((m) => m.valor < 0), (m) => m.valor);
      const inicial = saldo;
      saldo = saldo + entradas - salidas;
      const real = en.slice().reverse().find((m) => m.saldo != null);
      const saldoReal = real ? real.saldo : null;
      const diferencia = saldoReal != null ? Math.round(saldo - saldoReal) : null;
      if (saldoReal != null) saldo = saldoReal;
      return { ...b, n: en.length, saldoInicial: inicial, entradas, salidas, flujoNeto: entradas - salidas, saldoFinal: saldo, saldoReal, diferencia, alerta: saldo < (metaMinima || 0) };
    });
  }
  function renderCaja() {
    const cuentas = KC.conc.cuentas || [];
    if (!cuentas.some((c) => c.id === KC.cuenta)) KC.cuenta = (cuentas[0] || {}).id || '';
    const cta = cuentas.find((c) => c.id === KC.cuenta);
    const tabsCuentas = cuentas.length > 1 ? `<nav class="proy-tabs" role="tablist" aria-label="Cuentas de banco">${cuentas.map((c) => `<button type="button" role="tab" class="proy-tab" data-cf-cta="${esc(c.id)}" aria-selected="${c.id === KC.cuenta}">${esc(c.nombre)}</button>`).join('')}</nav>` : '';
    if (!cta) return '<div class="empty"><p>Aún no hay cuentas de banco cargadas (se configuran en Conciliación bancaria).</p></div>';
    const movs = KC.conc.movs[cta.id] || [];
    const barra = `<div class="rh-barra"><div class="field"><label for="cf-mes">Mes</label><input type="month" id="cf-mes" value="${esc(KC.mes)}" max="${todayISO().slice(0, 7)}"></div>
        <div class="field"><label for="cf-periodo">Ver por</label><select id="cf-periodo"><option value="semana"${KC.periodo !== 'dia' ? ' selected' : ''}>Semana (1-7, 8-14, 15-21, 22-fin)</option><option value="dia"${KC.periodo === 'dia' ? ' selected' : ''}>Día</option></select></div>
        ${isAdmin() ? '<button class="btn" type="button" data-cf="cargar-extracto">Cargar extracto bancario (PDF)</button>' : ''}
        ${isAdmin() ? '<button class="btn" type="button" data-cf="cierre-config">Saldo inicial y meta mínima</button>' : ''}</div>`;
    if (!movs.length) return tabsCuentas + barra + '<div class="empty"><p>Carga el extracto del banco o movimientos en Conciliación bancaria para ver los cierres de caja.</p></div>';
    const bloques = KC.periodo === 'dia' ? bloquesDias(KC.mes) : bloquesSemana(KC.mes);
    const meta = cta.metaMinima || 0;
    const filas = construirCierres(movs, bloques, cta.saldoInicial || 0, meta);
    const hayAlerta = filas.some((f) => f.alerta);
    const conDiferencia = filas.filter((f) => f.diferencia);
    return tabsCuentas + barra + `
      <p class="proy-nota">Saldo inicial${cta.saldoInicialFecha ? ` al ${esc(fmtDate(cta.saldoInicialFecha))}` : ' (sin configurar)'}: ${fmt(cta.saldoInicial || 0)}${meta ? ` · meta mínima de caja: ${fmt(meta)}` : ' · aún no hay una meta mínima configurada'}.</p>
      ${conDiferencia.length ? `<p class="proy-aviso">${conDiferencia.length} ${conDiferencia.length === 1 ? 'periodo tiene' : 'periodos tienen'} diferencia contra el extracto del banco: ${conDiferencia.map((f) => `${esc(f.nombre)} (${fmt(f.diferencia)})`).join(', ')}. Revisa que no falten movimientos por cargar.</p>` : (filas.some((f) => f.saldoReal != null) ? '<p class="proy-nota">✓ El saldo calculado cuadra con el extracto del banco en todos los periodos con dato real.</p>' : '')}
      <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Periodo</th><th class="n">Saldo inicial</th><th class="n">Entradas</th><th class="n">Salidas</th><th class="n">Flujo neto</th><th class="n">Saldo final</th><th class="n">Según el banco</th><th></th></tr></thead><tbody>${filas.map((f) => `<tr${f.alerta || f.diferencia ? ' class="mal"' : ''}><td>${esc(f.nombre)}</td><td class="n">${fmt(f.saldoInicial)}</td><td class="n okv">${fmt(f.entradas)}</td><td class="n neg">${fmt(f.salidas)}</td><td class="n">${fmt(f.flujoNeto)}</td><td class="n">${fmt(f.saldoFinal)}</td><td class="n">${f.saldoReal != null ? fmt(f.saldoReal) + (f.diferencia ? ` (dif. ${fmt(f.diferencia)})` : '') : '—'}</td><td>${f.alerta ? '<span class="proy-estado rojo">Déficit de caja</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
      ${hayAlerta ? '<p class="proy-aviso">Uno o más periodos quedan por debajo de la meta mínima de caja.</p>' : ''}
      <p class="proy-nota">El saldo final se calcula sumando entradas y restando salidas desde el saldo inicial. Al cargar un extracto en PDF con el saldo de cada movimiento, Cuadra se autocorrige con ese dato real ("Según el banco") y avisa si hay diferencia.</p>`;
  }
  // ---------- cargar extracto bancario (PDF): mismo lector que usa Conciliación bancaria ----------
  async function leerExtractoPDF(file, anio) {
    if (typeof Lector === 'undefined' || !Lector.pdfjs) throw new Error('No cargó el lector de PDF. Recarga la página.');
    const lib = await Lector.pdfjs();
    const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const lineas = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 40); i++) {
      const items = (await (await pdf.getPage(i)).getTextContent()).items.filter((it) => String(it.str).trim());
      const filas = [];
      for (const it of items) {
        const y = it.transform[5], x = it.transform[4];
        let f = filas.find((r) => Math.abs(r.y - y) < 2.5);
        if (!f) { f = { y, partes: [] }; filas.push(f); }
        f.partes.push({ x, s: String(it.str).trim() });
      }
      filas.sort((a, b) => b.y - a.y).forEach((f) => lineas.push(f.partes.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')));
    }
    const num = (s) => { let t = s.replace(/[$\s]/g, ''); const neg = /^-|\(.*\)$|-$/.test(t); t = t.replace(/[()-]/g, ''); if (/,\d{2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, ''); const v = Number(t); return isFinite(v) ? (neg ? -v : v) : NaN; };
    const out = [];
    for (const l of lineas) {
      const m = l.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\s+(.+)$/) || l.match(/^(\d{4})[/-](\d{2})[/-](\d{2})\s+(.+)$/);
      if (!m) continue;
      let d, mes, y;
      if (m[1].length === 4) { y = m[1]; mes = m[2]; d = m[3]; } else { d = m[1]; mes = m[2]; y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(anio); }
      const resto = m[4];
      const montos = [...resto.matchAll(/-?\(?\$?\s?\d{1,3}(?:[.,]\d{3})*[.,]\d{2}\)?-?/g)].map((x) => x[0]);
      if (!montos.length) continue;
      const desc = resto.slice(0, resto.indexOf(montos[0])).replace(/\s+/g, ' ').trim();
      const valor = num(montos[0]);
      if (!isFinite(valor) || !desc) continue;
      out.push({ cuentaNum: '', fecha: `${y}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`, valor, cod: '', desc: desc.slice(0, 60), saldo: montos.length > 1 ? num(montos[montos.length - 1]) : null });
    }
    return out;
  }
  let extractoLeido = null;
  function abrirCargarExtracto() {
    extractoLeido = null;
    $('#cf-caja-dlg-titulo').textContent = 'Cargar extracto bancario (PDF)';
    $('#cf-caja-dlg-res').innerHTML = `<p class="proy-nota">Sube el PDF del extracto o movimientos del banco de esta cuenta. Antes de guardar te muestro lo que leí; lo repetido no se duplica.</p>
      <div class="field"><label for="cf-extracto-file">Archivo PDF</label><input id="cf-extracto-file" type="file" accept="application/pdf,.pdf"></div>
      <div id="cf-extracto-previa"></div>`;
    $('#cf-extracto-file').addEventListener('change', async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      const box = $('#cf-extracto-previa'); box.innerHTML = '<p class="proy-nota">Leyendo…</p>';
      try {
        const movs = await leerExtractoPDF(f, Number(KC.mes.slice(0, 4)));
        if (!movs.length) { box.innerHTML = '<p class="proy-aviso">No encontré movimientos en el archivo. Este formato de PDF todavía no lo conozco: mándaselo a Claude para agregarlo.</p>'; return; }
        const fechas = movs.map((m) => m.fecha).sort();
        extractoLeido = movs;
        box.innerHTML = `<p class="proy-nota"><b>${movs.length} movimientos</b> del ${esc(fmtDate(fechas[0]))} al ${esc(fmtDate(fechas[fechas.length - 1]))} · entradas ${fmt(suma(movs.filter((m) => m.valor > 0), (m) => m.valor))} · salidas ${fmt(-suma(movs.filter((m) => m.valor < 0), (m) => m.valor))}.</p>
          <p class="proy-aviso">Revisa que las fechas y los valores estén bien antes de guardar.</p>
          <div class="rh-tabla-wrap" style="max-height:280px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Fecha</th><th>Descripción</th><th class="n">Valor</th><th class="n">Saldo</th></tr></thead><tbody>${movs.slice(0, 200).map((m) => `<tr><td>${esc(fmtDate(m.fecha))}</td><td>${esc(m.desc)}</td><td class="n ${m.valor < 0 ? 'neg' : 'okv'}">${fmt(m.valor)}</td><td class="n">${m.saldo != null ? fmt(m.saldo) : '—'}</td></tr>`).join('')}</tbody></table></div>
          <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="extracto-guardar">Guardar movimientos</button></div>`;
      } catch (e) { box.innerHTML = `<p class="proy-aviso">${esc(e.message || 'No se pudo leer el archivo.')}</p>`; }
    });
    if (!$('#dlg-cf-caja').open) $('#dlg-cf-caja').showModal();
  }
  async function guardarExtracto() {
    if (!extractoLeido) return;
    const cid = KC.cuenta;
    let nuevos = 0;
    await mutarCaja((c) => {
      const ya = c.movs[cid] || [];
      const vistos = new Map(), cuenta = new Map();
      for (const m of ya) { const k = [m.fecha, m.valor, m.cod, m.desc].join('|'); cuenta.set(k, (cuenta.get(k) || 0) + 1); }
      for (const m of extractoLeido) {
        const k = [m.fecha, m.valor, m.cod, m.desc].join('|');
        const n = (vistos.get(k) || 0) + 1; vistos.set(k, n);
        if (n > (cuenta.get(k) || 0)) { ya.push({ id: A.nuevoId(), fecha: m.fecha, valor: m.valor, cod: m.cod, desc: m.desc, ...(m.saldo != null ? { saldo: m.saldo } : {}), origen: 'pdf' }); nuevos++; }
      }
      c.movs[cid] = ya;
    });
    $('#dlg-cf-caja').close();
    toast(nuevos ? `Listo: ${nuevos} ${nuevos === 1 ? 'movimiento nuevo' : 'movimientos nuevos'}.` : 'Esos movimientos ya estaban cargados.');
    extractoLeido = null;
    render();
  }
  function abrirConfigCierre() {
    const cta = (KC.conc.cuentas || []).find((c) => c.id === KC.cuenta);
    if (!cta) return;
    $('#cf-caja-dlg-titulo').textContent = 'Saldo inicial y meta mínima · ' + cta.nombre;
    $('#cf-caja-dlg-res').innerHTML = `<p class="proy-nota">El saldo inicial es el saldo real del banco en la fecha que escojas; desde ahí Cuadra calcula el saldo de cada cierre sumando entradas y restando salidas.</p>
      <div class="field"><label for="cz-fecha">Fecha del saldo inicial</label><input type="date" id="cz-fecha" value="${esc(cta.saldoInicialFecha || '')}"></div>
      <div class="field"><label for="cz-saldo">Saldo inicial</label><input id="cz-saldo" inputmode="numeric" value="${cta.saldoInicial ? Math.round(cta.saldoInicial) : ''}" placeholder="Ej. 130000000"></div>
      <div class="field"><label for="cz-meta">Meta mínima de caja</label><input id="cz-meta" inputmode="numeric" value="${cta.metaMinima ? Math.round(cta.metaMinima) : ''}" placeholder="Ej. 80000000"></div>
      <p class="proy-aviso" id="cf-caja-err" hidden></p>
      <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="cierre-guardar">Guardar</button></div>`;
    if (!$('#dlg-cf-caja').open) $('#dlg-cf-caja').showModal();
  }
  async function guardarConfigCierre() {
    const fecha = $('#cz-fecha').value, saldo = Number(($('#cz-saldo').value || '').replace(/[^\d]/g, '')) || 0, meta = Number(($('#cz-meta').value || '').replace(/[^\d]/g, '')) || 0;
    await mutarCaja((c) => { c.cuentas = (c.cuentas || []).map((x) => (x.id === KC.cuenta ? { ...x, saldoInicial: saldo, saldoInicialFecha: fecha, metaMinima: meta } : x)); });
    $('#dlg-cf-caja').close();
    render();
  }

  // ============================================================
  // CONCILIACIÓN DE INGRESOS (facturado electrónicamente vs. registrado por comprobante)
  // ============================================================
  const R_ING_SIIGO = 'datos/ingresos-siigo.enc', R_ING_CFG = 'datos/ingresos.enc', R_EMIT_SIIGO = 'datos/emitidos-siigo.enc';
  const ingCfgBase = () => ({ mapa: {}, nombres: {}, emitidos: {} });
  const KI = { siigo: { actualizado: '', anios: [] }, emitSiigo: { actualizado: '', documentos: [] }, cfg: null, anio: '', modo: 'cuentas', leido: 0 };
  const TIPO_ING = { operativa: 'Operativa (venta o servicio)', no_fe: 'No es factura electrónica', temporaria: 'Diferencia temporaria', corte: 'Corte documental (NC de otro mes)' };
  async function leerIng(forzar) {
    if (KI.cfg && !forzar && Date.now() - KI.leido < 10 * 60e3) return;
    const [fs, fc, fe] = await Promise.all([GH.leer(R_ING_SIIGO), GH.leer(R_ING_CFG), GH.leer(R_EMIT_SIIGO)]);
    KI.siigo = fs ? await Cripto.descifrarJSON(A.maestra, fs.bytes) : { actualizado: '', anios: [] };
    KI.emitSiigo = fe ? await Cripto.descifrarJSON(A.maestra, fe.bytes) : { actualizado: '', documentos: [] };
    KI.cfg = Object.assign(ingCfgBase(), fc ? await Cripto.descifrarJSON(A.maestra, fc.bytes) : {});
    KI.leido = Date.now();
  }
  async function mutarIng(fn) {
    for (let i = 0; i < 4; i++) {
      const fc = await GH.leer(R_ING_CFG);
      const d = Object.assign(ingCfgBase(), fc ? await Cripto.descifrarJSON(A.maestra, fc.bytes) : {});
      if (fn(d) === false) return false;
      try { await GH.escribir(R_ING_CFG, await Cripto.cifrarJSON(A.maestra, d), fc ? fc.sha : null); KI.cfg = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }
  const nombreIngDe = (cuenta) => (KI.cfg.nombres || {})[cuenta] || '';
  function renderIng() {
    const pestanas = `<div class="quick" role="group" aria-label="Sección"><button class="qbtn" type="button" data-cf-ing-modo="cuentas" aria-pressed="${KI.modo !== 'emitidos'}">Por cuenta</button><button class="qbtn" type="button" data-cf-ing-modo="emitidos" aria-pressed="${KI.modo === 'emitidos'}">Documentos emitidos (DIAN)</button></div>`;
    return pestanas + (KI.modo === 'emitidos' ? renderIngEmitidos() : renderIngCuentas());
  }
  function renderIngCuentas() {
    if (!KI.siigo.anios.length) return '<div class="empty"><p>Aún no hay datos de ingresos de Siigo. El computador de contabilidad los publica con "Informes de proyectos".</p></div>';
    if (!KI.anio || !KI.siigo.anios.some((a) => a.anio === KI.anio)) KI.anio = (KI.siigo.anios[0] || {}).anio || '';
    const anioDatos = KI.siigo.anios.find((a) => a.anio === KI.anio) || KI.siigo.anios[0];
    const cuentas = (anioDatos.cuentas || []).map((c) => { const cfg = KI.cfg.mapa[c.cuenta] || {}; return { ...c, nombre: nombreIngDe(c.cuenta), tipo: cfg.tipo || '', nota: cfg.nota || '' }; });
    const sinClasificar = cuentas.filter((c) => !c.tipo);
    const totalContable = anioDatos.totalFE + anioDatos.totalCuentas;
    const barra = `<div class="rh-barra"><div class="field"><label for="cf-ing-anio">Año</label><select id="cf-ing-anio">${KI.siigo.anios.map((a) => `<option value="${esc(a.anio)}"${a.anio === KI.anio ? ' selected' : ''}>${esc(a.anio)}</option>`).join('')}</select></div>
        ${isAdmin() && cuentas.length ? `<button class="btn primary" type="button" data-cf="clasificar-ing">Clasificar cuentas${sinClasificar.length ? ` <span class="rh-alerta">(${sinClasificar.length})</span>` : ''}</button>` : ''}</div>
      <p class="proy-nota">Actualizado el ${esc(new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(KI.siigo.actualizado)).replace(/\.$/, ''))}. En Siigo, las ventas y notas crédito no traen cuenta PUC propia (solo producto), así que se comparan contra lo que se registra aparte por comprobante (rendimientos, recuperaciones, diferencia en cambio…).</p>
      <section class="pk-grid">
        <div class="pk"><span class="pk-t">Facturado electrónicamente</span><span class="pk-v">${fmt(anioDatos.totalFE)}</span></div>
        <div class="pk"><span class="pk-t">Por comprobante</span><span class="pk-v">${fmt(anioDatos.totalCuentas)}</span><span class="pk-a">${cuentas.length} cuentas</span></div>
        <div class="pk"><span class="pk-t">Ingreso contable total</span><span class="pk-v">${fmt(totalContable)}</span></div>
        <div class="pk ${sinClasificar.length ? 'mal' : ''}"><span class="pk-t">Sin clasificar</span><span class="pk-v">${sinClasificar.length}</span></div>
      </section>`;
    if (!cuentas.length) return barra + '<p class="proy-nota">Este año no hay ingresos registrados por comprobante (todo fue facturado electrónicamente).</p>';
    const ordenadas = cuentas.slice().sort((a, b) => b.total - a.total);
    return barra + `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Cuenta</th><th>Nombre</th><th class="n">Total</th><th>Tipo de diferencia</th><th>Nota</th></tr></thead><tbody>${ordenadas.map((c) => `<tr${!c.tipo ? ' class="mal"' : ''}><td>${esc(c.cuenta)}</td><td>${esc(c.nombre) || '<span class="sub">(sin nombre)</span>'}</td><td class="n">${fmt(c.total)}</td><td>${c.tipo ? esc(TIPO_ING[c.tipo]) : '<span class="sub">Sin clasificar</span>'}</td><td>${esc(c.nota)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  // ---------- documentos emitidos: sube el reporte de Siigo/DIAN y cruza por CUFE/CUDE ----------
  const TIPOS_EMITIDOS = /factura electr[oó]nica|nota de cr[eé]dito electr[oó]nica/i;
  function fechaEmitidos(s) {
    const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(s || '').trim());
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
  }
  function parseEmitidosExcel(rows) {
    const h = rows[0] || [];
    const idx = (nombre) => h.indexOf(nombre);
    const iTipo = idx('Tipo de documento'), iCufe = idx('CUFE/CUDE'), iFolio = idx('Folio'), iPrefijo = idx('Prefijo'), iFecha = idx('Fecha Emisión'), iNit = idx('NIT Receptor'), iNom = idx('Nombre Receptor'), iTotal = idx('Total'), iEstado = idx('Estado');
    if (iTipo < 0 || iCufe < 0 || iTotal < 0) throw new Error('No reconocí las columnas. ¿Es el reporte de documentos emitidos de Siigo/DIAN?');
    const out = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i]; if (!r || !r[0]) continue;
      if (!TIPOS_EMITIDOS.test(String(r[iTipo]))) continue;
      const cufe = String(r[iCufe] || '').trim(); if (!cufe) continue;
      out.push({ cufe, tipo: /nota/i.test(r[iTipo]) ? 'NC' : 'FV', folio: `${r[iPrefijo] || ''}${r[iPrefijo] ? '-' : ''}${r[iFolio] || ''}`, fecha: fechaEmitidos(r[iFecha]), nit: String(r[iNit] || '').trim(), nombre: String(r[iNom] || '').trim(), total: Number(r[iTotal]) || 0, estado: r[iEstado] || '' });
    }
    if (!out.length) throw new Error('No encontré facturas ni notas crédito electrónicas en el archivo.');
    return out;
  }
  function cruceEmitidos() {
    const porCufe = new Map((KI.emitSiigo.documentos || []).map((d) => [d.cufe, d]));
    const excel = Object.values(KI.cfg.emitidos || {});
    const cruzados = [], difValor = [], faltanEnSiigo = [];
    for (const e of excel) {
      const s = porCufe.get(e.cufe);
      if (!s) { faltanEnSiigo.push(e); continue; }
      if (Math.abs(s.total - e.total) < 1) cruzados.push({ e, s }); else difValor.push({ e, s });
    }
    // Y al revés: lo que Siigo tiene timbrado en fechas que ya cubre el Excel subido, pero no aparece en él
    const fechas = excel.map((e) => e.fecha).filter(Boolean).sort();
    const desde = fechas[0], hasta = fechas[fechas.length - 1];
    const cufesExcel = new Set(excel.map((e) => e.cufe));
    const faltanEnExcel = desde ? (KI.emitSiigo.documentos || []).filter((d) => d.fecha >= desde && d.fecha <= hasta && !cufesExcel.has(d.cufe)) : [];
    return { excel, cruzados, difValor, faltanEnSiigo, faltanEnExcel, desde, hasta };
  }
  function renderIngEmitidos() {
    const hayExcel = Object.keys(KI.cfg.emitidos || {}).length > 0;
    const barra = `<div class="rh-barra">${isAdmin() ? '<button class="btn primary" type="button" data-cf="subir-emitidos">Subir documentos emitidos (Excel)</button>' : ''}</div>
      <p class="proy-nota">Sube el reporte de documentos emitidos (de Siigo o de la DIAN, columnas: Tipo de documento, CUFE/CUDE, Folio, Fecha Emisión, NIT/Nombre Receptor, Total). Cuadra lo cruza por CUFE/CUDE contra lo que ya tiene de Siigo.</p>`;
    if (!hayExcel) return barra + '<div class="empty"><p>Aún no has subido el reporte de documentos emitidos.</p></div>';
    const r = cruceEmitidos();
    const totalExcel = r.excel.reduce((s, e) => s + e.total, 0);
    return barra + `
      <section class="pk-grid">
        <div class="pk"><span class="pk-t">Documentos en el Excel</span><span class="pk-v">${r.excel.length}</span><span class="pk-a">${fmt(totalExcel)}</span></div>
        <div class="pk"><span class="pk-t">Cruzan exacto</span><span class="pk-v pos">${r.cruzados.length}</span></div>
        <div class="pk ${r.difValor.length ? 'mal' : ''}"><span class="pk-t">Con diferencia de valor</span><span class="pk-v">${r.difValor.length}</span></div>
        <div class="pk ${r.faltanEnSiigo.length ? 'mal' : ''}"><span class="pk-t">Faltan en Siigo</span><span class="pk-v">${r.faltanEnSiigo.length}</span></div>
      </section>
      ${r.difValor.length ? `<section class="proy-caja"><h3>Con diferencia de valor · ${r.difValor.length}</h3><div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Documento</th><th>Fecha</th><th>Receptor</th><th class="n">Según el Excel</th><th class="n">Según Siigo</th><th class="n">Diferencia</th></tr></thead><tbody>${r.difValor.map(({ e, s }) => `<tr><td>${esc(e.folio)}</td><td>${esc(fmtDate(e.fecha))}</td><td>${esc(e.nombre)}</td><td class="n">${fmt(e.total)}</td><td class="n">${fmt(s.total)}</td><td class="n">${fmt(e.total - s.total)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      ${r.faltanEnSiigo.length ? `<section class="proy-caja"><h3>Faltan en Siigo · ${r.faltanEnSiigo.length}</h3><p class="proy-nota">Están en el Excel (facturados ante la DIAN) pero no aparecen con ese CUFE/CUDE en Siigo.</p><div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Documento</th><th>Fecha</th><th>Receptor</th><th class="n">Valor</th></tr></thead><tbody>${r.faltanEnSiigo.map((e) => `<tr><td>${esc(e.folio)}</td><td>${esc(fmtDate(e.fecha))}</td><td>${esc(e.nombre)}</td><td class="n">${fmt(e.total)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      ${r.faltanEnExcel.length ? `<section class="proy-caja"><h3>En Siigo y no en el Excel · ${r.faltanEnExcel.length}</h3><p class="proy-nota">Entre ${esc(fmtDate(r.desde))} y ${esc(fmtDate(r.hasta))}, Siigo tiene estos documentos timbrados que no aparecen en el Excel que subiste (puede ser que el reporte no cubriera ese rango completo).</p><div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Documento</th><th>Fecha</th><th>Tercero</th><th class="n">Valor</th></tr></thead><tbody>${r.faltanEnExcel.map((d) => `<tr><td>${esc(d.numero)}</td><td>${esc(fmtDate(d.fecha))}</td><td>${esc(d.nombre || d.nit)}</td><td class="n">${fmt(d.total)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      ${!r.difValor.length && !r.faltanEnSiigo.length && !r.faltanEnExcel.length ? '<p class="proy-nota">✓ Todo lo que subiste cruza exacto contra Siigo.</p>' : ''}`;
  }
  let emitidosLeido = null;
  function abrirSubirEmitidos() {
    emitidosLeido = null;
    $('#cf-ing-dlg-titulo').textContent = 'Subir documentos emitidos (Excel)';
    $('#cf-ing-dlg-res').innerHTML = `<p class="proy-nota">Sube el Excel tal como lo exportas de Siigo o de la DIAN. Antes de guardar te muestro un resumen.</p>
      <div class="field"><label for="cf-emit-file">Archivo Excel</label><input id="cf-emit-file" type="file" accept=".xls,.xlsx"></div>
      <div id="cf-emit-previa"></div>`;
    $('#cf-emit-file').addEventListener('change', async (ev) => {
      const file = ev.target.files[0]; const box = $('#cf-emit-previa'); emitidosLeido = null;
      if (!file) { box.innerHTML = ''; return; }
      if (!window.XLSX) { box.innerHTML = '<p class="rh-asis-falta">No se pudo cargar el lector de Excel. Recarga la página.</p>'; return; }
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: false });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
        const filas = parseEmitidosExcel(rows);
        emitidosLeido = filas;
        const porCufe = new Map((KI.emitSiigo.documentos || []).map((d) => [d.cufe, d]));
        const nuevos = filas.filter((f) => !(KI.cfg.emitidos || {})[f.cufe]).length;
        box.innerHTML = `<p class="proy-nota"><b>${filas.length} documentos</b> (facturas y notas crédito electrónicas) · ${nuevos} nuevos o actualizados · total ${fmt(filas.reduce((s, f) => s + f.total, 0))}.</p>
          <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="emitidos-excel-guardar">Guardar y cruzar</button></div>`;
      } catch (e) { box.innerHTML = `<p class="rh-asis-falta">${esc(e.message || 'No se pudo leer el archivo.')}</p>`; }
    });
    if (!$('#dlg-cf-ing').open) $('#dlg-cf-ing').showModal();
  }
  async function guardarEmitidosExcel() {
    if (!emitidosLeido) return;
    await mutarIng((d) => { d.emitidos = { ...(d.emitidos || {}) }; for (const f of emitidosLeido) d.emitidos[f.cufe] = f; });
    $('#dlg-cf-ing').close();
    toast('Documentos guardados y cruzados.');
    emitidosLeido = null;
    render();
  }
  function abrirClasificarIng() {
    const anioDatos = KI.siigo.anios.find((a) => a.anio === KI.anio) || KI.siigo.anios[0];
    const cuentas = (anioDatos.cuentas || []).slice().sort((a, b) => b.total - a.total);
    $('#cf-ing-dlg-titulo').textContent = `Clasificar cuentas de ingreso · Año ${KI.anio}`;
    $('#cf-ing-dlg-res').innerHTML = `<p class="full proy-nota" style="margin:0">Para cada cuenta registrada por comprobante (no es factura electrónica): nombre y tipo de diferencia frente a lo facturado.</p>
      <div class="rh-tabla-wrap" style="max-height:480px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Cuenta</th><th class="n">Total</th><th>Nombre</th><th>Tipo</th><th>Nota</th></tr></thead><tbody>${cuentas.map((c) => {
        const cfg = KI.cfg.mapa[c.cuenta] || {}; const nom = nombreIngDe(c.cuenta);
        return `<tr data-cf-ing-cta="${esc(c.cuenta)}"><td>${esc(c.cuenta)}</td><td class="n">${fmt(c.total)}</td>
          <td><input data-ic-nombre value="${esc(nom)}" placeholder="Ej. Rendimientos bancarios" style="width:170px"></td>
          <td><select data-ic-tipo style="width:170px"><option value="">Sin clasificar</option>${Object.entries(TIPO_ING).map(([k, t]) => `<option value="${k}"${cfg.tipo === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></td>
          <td><input data-ic-nota value="${esc(cfg.nota || '')}" placeholder="Ej. E.T. 288" style="width:200px"></td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="proy-aviso" id="cf-ing-err" hidden></p>
      <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="clasificar-ing-guardar">Guardar</button></div>`;
    if (!$('#dlg-cf-ing').open) $('#dlg-cf-ing').showModal();
  }
  async function guardarClasificarIng() {
    const filas = [...document.querySelectorAll('#cf-ing-dlg-res tr[data-cf-ing-cta]')];
    const cambios = {}, nombres = {};
    for (const tr of filas) {
      const cuenta = tr.dataset.cfIngCta;
      const nombre = tr.querySelector('[data-ic-nombre]').value.trim();
      const tipo = tr.querySelector('[data-ic-tipo]').value;
      const nota = tr.querySelector('[data-ic-nota]').value.trim();
      if (nombre) nombres[cuenta] = nombre;
      if (tipo) cambios[cuenta] = { tipo, ...(nota ? { nota } : {}) };
    }
    await mutarIng((d) => { d.mapa = { ...(d.mapa || {}), ...cambios }; d.nombres = { ...(d.nombres || {}), ...nombres }; });
    $('#dlg-cf-ing').close();
    toast('Clasificación guardada.');
    render();
  }

  // ============================================================
  // DEPURACIÓN DE GASTOS (deducibilidad de costos y gastos, por cuenta)
  // ============================================================
  const R_GASTOS = 'datos/gastos-siigo.enc', R_DEP = 'datos/depuracion.enc';
  const depBase = () => ({ mapa: {}, nombres: {} });
  const KD = { siigo: { actualizado: '', anios: [] }, dep: null, anio: '', leido: 0 };
  const REGLAS = { deducible: '100 % deducible', parcial: '% limitado', no_deducible: 'No deducible', temporaria: 'Diferencia temporaria' };
  async function leerDep(forzar) {
    if (KD.dep && !forzar && Date.now() - KD.leido < 10 * 60e3) return;
    const [fs, fd] = await Promise.all([GH.leer(R_GASTOS), GH.leer(R_DEP)]);
    KD.siigo = fs ? await Cripto.descifrarJSON(A.maestra, fs.bytes) : { actualizado: '', anios: [] };
    KD.dep = Object.assign(depBase(), fd ? await Cripto.descifrarJSON(A.maestra, fd.bytes) : {});
    KD.leido = Date.now();
  }
  async function mutarDep(fn) {
    for (let i = 0; i < 4; i++) {
      const fd = await GH.leer(R_DEP);
      const d = Object.assign(depBase(), fd ? await Cripto.descifrarJSON(A.maestra, fd.bytes) : {});
      if (fn(d) === false) return false;
      try { await GH.escribir(R_DEP, await Cripto.cifrarJSON(A.maestra, d), fd ? fd.sha : null); KD.dep = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }
  function pctDe(regla, cfg) {
    if (regla === 'deducible') return 100;
    if (regla === 'no_deducible') return 0;
    return Math.max(0, Math.min(100, Number((cfg || {}).pct) || 0));
  }
  function calcularDep(cuenta, total) {
    const cfg = KD.dep.mapa[cuenta];
    if (!cfg || !cfg.regla) return { clasificada: false };
    const pct = pctDe(cfg.regla, cfg), deducible = Math.round(total * pct / 100);
    return { clasificada: true, regla: cfg.regla, pct, deducible, noDeducible: total - deducible, nota: cfg.nota || '', articulo: cfg.articulo || '' };
  }
  const nombreDepDe = (cuenta) => (KD.dep.nombres || {})[cuenta] || '';
  function renderDep() {
    if (!KD.siigo.anios.length) return '<div class="empty"><p>Aún no hay saldos de gastos de Siigo. El computador de contabilidad los publica con "Informes de proyectos".</p></div>';
    if (!KD.anio || !KD.siigo.anios.some((a) => a.anio === KD.anio)) KD.anio = (KD.siigo.anios[0] || {}).anio || '';
    const anioDatos = KD.siigo.anios.find((a) => a.anio === KD.anio) || KD.siigo.anios[0];
    const cuentas = anioDatos.cuentas || [];
    const filas = cuentas.map((c) => ({ ...c, nombre: nombreDepDe(c.cuenta), ...calcularDep(c.cuenta, c.total) }));
    const totalContable = filas.reduce((s, f) => s + f.total, 0);
    const totalDeducible = filas.reduce((s, f) => s + (f.clasificada ? f.deducible : 0), 0);
    const totalNoDeducible = filas.reduce((s, f) => s + (f.clasificada ? f.noDeducible : 0), 0);
    const sinClasificar = filas.filter((f) => !f.clasificada);
    const barra = `<div class="rh-barra"><div class="field"><label for="cf-dep-anio">Año gravable</label><select id="cf-dep-anio">${KD.siigo.anios.map((a) => `<option value="${esc(a.anio)}"${a.anio === KD.anio ? ' selected' : ''}>${esc(a.anio)}</option>`).join('')}</select></div>
        ${isAdmin() ? `<button class="btn primary" type="button" data-cf="clasificar">Clasificar cuentas${sinClasificar.length ? ` <span class="rh-alerta">(${sinClasificar.length})</span>` : ''}</button>` : ''}</div>
      <p class="proy-nota">Saldos de costos y gastos (cuentas 5 y 6) de Siigo, actualizados el ${esc(new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(KD.siigo.actualizado)).replace(/\.$/, ''))}. Esto es apoyo para el cierre fiscal: la clasificación de cada cuenta es tu criterio profesional.</p>
      <section class="pk-grid">
        <div class="pk"><span class="pk-t">Total contable</span><span class="pk-v">${fmt(totalContable)}</span><span class="pk-a">${filas.length} cuentas</span></div>
        <div class="pk"><span class="pk-t">Total deducible</span><span class="pk-v pos">${fmt(totalDeducible)}</span></div>
        <div class="pk"><span class="pk-t">Total no deducible</span><span class="pk-v">${fmt(totalNoDeducible)}</span></div>
        <div class="pk ${sinClasificar.length ? 'mal' : ''}"><span class="pk-t">Sin clasificar</span><span class="pk-v">${sinClasificar.length}</span></div>
      </section>`;
    const ordenadas = filas.slice().sort((a, b) => b.total - a.total);
    return barra + `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Cuenta</th><th>Nombre</th><th class="n">Total contable</th><th>Regla</th><th class="n">Deducible</th><th class="n">No deducible</th><th>Nota / artículo</th></tr></thead><tbody>${ordenadas.map((f) => `<tr${!f.clasificada ? ' class="mal"' : ''}><td>${esc(f.cuenta)}</td><td>${esc(f.nombre) || '<span class="sub">(sin nombre)</span>'}</td><td class="n">${fmt(f.total)}</td><td>${f.clasificada ? esc(REGLAS[f.regla]) + (f.regla === 'parcial' || f.regla === 'temporaria' ? ` (${f.pct}%)` : '') : '<span class="sub">Sin clasificar</span>'}</td><td class="n">${f.clasificada ? fmt(f.deducible) : '—'}</td><td class="n">${f.clasificada ? fmt(f.noDeducible) : '—'}</td><td>${esc([f.articulo, f.nota].filter(Boolean).join(' · '))}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function abrirClasificar() {
    const anioDatos = KD.siigo.anios.find((a) => a.anio === KD.anio) || KD.siigo.anios[0];
    const cuentas = (anioDatos.cuentas || []).slice().sort((a, b) => b.total - a.total);
    $('#cf-dep-dlg-titulo').textContent = `Clasificar cuentas · Año ${KD.anio}`;
    $('#cf-dep-dlg-res').innerHTML = `<p class="full proy-nota" style="margin:0">Para cada cuenta: nombre (para reconocerla), regla fiscal y, si aplica, el % deducible. Se guarda para todas las usuarias.</p>
      <div class="rh-tabla-wrap" style="max-height:480px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Cuenta</th><th class="n">Total</th><th>Nombre</th><th>Regla</th><th>%</th><th>Nota / artículo</th></tr></thead><tbody>${cuentas.map((c) => {
        const cfg = KD.dep.mapa[c.cuenta] || {}; const nom = nombreDepDe(c.cuenta);
        return `<tr data-cf-cta2="${esc(c.cuenta)}"><td>${esc(c.cuenta)}</td><td class="n">${fmt(c.total)}</td>
          <td><input data-dc-nombre value="${esc(nom)}" placeholder="Ej. GMF 4x1000" style="width:150px"></td>
          <td><select data-dc-regla style="width:150px"><option value="">Sin clasificar</option>${Object.entries(REGLAS).map(([k, t]) => `<option value="${k}"${cfg.regla === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></td>
          <td><input data-dc-pct type="number" min="0" max="100" value="${cfg.pct != null ? cfg.pct : ''}" style="width:60px" ${cfg.regla === 'parcial' || cfg.regla === 'temporaria' ? '' : 'disabled'}></td>
          <td><input data-dc-nota value="${esc([cfg.articulo, cfg.nota].filter(Boolean).join(' · '))}" placeholder="Ej. E.T. 115 · GMF 50%" style="width:220px"></td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="proy-aviso" id="cf-dep-err" hidden></p>
      <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="clasificar-guardar">Guardar</button></div>`;
    if (!$('#dlg-cf-dep').open) $('#dlg-cf-dep').showModal();
  }
  async function guardarClasificar() {
    const filas = [...document.querySelectorAll('#cf-dep-dlg-res tr[data-cf-cta2]')];
    const cambios = {}, nombres = {};
    for (const tr of filas) {
      const cuenta = tr.dataset.cfCta2;
      const nombre = tr.querySelector('[data-dc-nombre]').value.trim();
      const regla = tr.querySelector('[data-dc-regla]').value;
      const pct = tr.querySelector('[data-dc-pct]').value;
      const nota = tr.querySelector('[data-dc-nota]').value.trim();
      if (nombre) nombres[cuenta] = nombre;
      if (regla) cambios[cuenta] = { regla, ...(regla === 'parcial' || regla === 'temporaria' ? { pct: Math.max(0, Math.min(100, Number(pct) || 0)) } : {}), ...(nota ? { nota } : {}) };
    }
    await mutarDep((d) => { d.mapa = { ...(d.mapa || {}), ...cambios }; d.nombres = { ...(d.nombres || {}), ...nombres }; });
    $('#dlg-cf-dep').close();
    toast('Clasificación guardada.');
    render();
  }

  // ============================================================
  // CONTROL DE RETENCIONES (a favor de clientes / a cargo de proveedores)
  // ============================================================
  const R_RET_SIIGO = 'datos/retenciones-siigo.enc', R_RET_CFG = 'datos/retenciones.enc';
  const retCfgBase = () => ({ favor: {}, cargo: {} });
  const KR = { siigo: { actualizado: '', anios: [] }, cfg: null, anio: '', modo: 'favor', leido: 0 };
  async function leerRet(forzar) {
    if (KR.cfg && !forzar && Date.now() - KR.leido < 10 * 60e3) return;
    const [fs, fc] = await Promise.all([GH.leer(R_RET_SIIGO), GH.leer(R_RET_CFG)]);
    KR.siigo = fs ? await Cripto.descifrarJSON(A.maestra, fs.bytes) : { actualizado: '', anios: [] };
    KR.cfg = Object.assign(retCfgBase(), fc ? await Cripto.descifrarJSON(A.maestra, fc.bytes) : {});
    KR.leido = Date.now();
  }
  async function mutarRet(fn) {
    for (let i = 0; i < 4; i++) {
      const fc = await GH.leer(R_RET_CFG);
      const d = Object.assign(retCfgBase(), fc ? await Cripto.descifrarJSON(A.maestra, fc.bytes) : {});
      if (fn(d) === false) return false;
      try { await GH.escribir(R_RET_CFG, await Cripto.cifrarJSON(A.maestra, d), fc ? fc.sha : null); KR.cfg = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }
  function renderRet() {
    if (!KR.siigo.anios.length) return '<div class="empty"><p>Aún no hay datos de retenciones de Siigo. El computador de contabilidad los publica con "Informes de proyectos".</p></div>';
    if (!KR.anio || !KR.siigo.anios.some((a) => a.anio === KR.anio)) KR.anio = (KR.siigo.anios[0] || {}).anio || '';
    const pestanas = `<div class="quick" role="group" aria-label="Sección"><button class="qbtn" type="button" data-cf-ret-modo="favor" aria-pressed="${KR.modo === 'favor'}">Retención a favor (clientes)</button><button class="qbtn" type="button" data-cf-ret-modo="cargo" aria-pressed="${KR.modo === 'cargo'}">Retención a cargo (proveedores)</button></div>`;
    const sel = `<div class="rh-barra"><div class="field"><label for="cf-ret-anio">Año</label><select id="cf-ret-anio">${KR.siigo.anios.map((a) => `<option value="${esc(a.anio)}"${a.anio === KR.anio ? ' selected' : ''}>${esc(a.anio)}</option>`).join('')}</select></div>
      ${isAdmin() ? (KR.modo === 'favor' ? '<button class="btn primary" type="button" data-cf="certificados">Registrar certificados recibidos</button>' : '<button class="btn primary" type="button" data-cf="emitidos">Marcar certificados emitidos</button>') : ''}</div>`;
    const anioDatos = KR.siigo.anios.find((a) => a.anio === KR.anio) || KR.siigo.anios[0];
    return pestanas + sel + (KR.modo === 'favor' ? renderRetFavor(anioDatos) : renderRetCargo(anioDatos));
  }
  function renderRetFavor(anioDatos) {
    const cfg = KR.cfg.favor[KR.anio] || {};
    const filas = (anioDatos.favor || []).map((f) => {
      const c = cfg[f.nit] || {};
      const cert = c.certificado != null ? c.certificado : null;
      const diferencia = cert != null ? f.total - cert : null;
      const estado = cert == null ? 'pendiente' : Math.abs(diferencia) < 1000 ? 'ok' : 'corregir';
      return { ...f, certificado: cert, diferencia, estado, nota: c.nota || '' };
    });
    const totalContab = filas.reduce((s, f) => s + f.total, 0);
    const totalCert = filas.reduce((s, f) => s + (f.certificado || 0), 0);
    const pendientes = filas.filter((f) => f.estado === 'pendiente');
    const corregir = filas.filter((f) => f.estado === 'corregir');
    return `<p class="proy-nota">Lo que tus clientes te retuvieron (cuenta 1355xx en Siigo), actualizado el ${esc(new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(KR.siigo.actualizado)).replace(/\.$/, ''))}. Compáralo contra el certificado que cada cliente te envía al cierre del año.</p>
      <section class="pk-grid">
        <div class="pk"><span class="pk-t">Según Siigo</span><span class="pk-v">${fmt(totalContab)}</span><span class="pk-a">${filas.length} clientes</span></div>
        <div class="pk"><span class="pk-t">Según certificados</span><span class="pk-v">${fmt(totalCert)}</span></div>
        <div class="pk ${pendientes.length ? 'mal' : ''}"><span class="pk-t">Sin certificado</span><span class="pk-v">${pendientes.length}</span><span class="pk-a">${fmt(pendientes.reduce((s, f) => s + f.total, 0))}</span></div>
        <div class="pk ${corregir.length ? 'mal' : ''}"><span class="pk-t">Con diferencia</span><span class="pk-v">${corregir.length}</span></div>
      </section>
      <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Cliente</th><th>NIT</th><th class="n">Según Siigo</th><th class="n">Certificado</th><th class="n">Diferencia</th><th>Estado</th><th>Nota</th></tr></thead><tbody>${filas.map((f) => `<tr${f.estado !== 'ok' ? ' class="mal"' : ''}><td>${esc(f.nombre || '(sin nombre)')}</td><td>${esc(f.nit)}</td><td class="n">${fmt(f.total)}</td><td class="n">${f.certificado != null ? fmt(f.certificado) : '—'}</td><td class="n">${f.diferencia != null ? fmt(f.diferencia) : '—'}</td><td><span class="pr-chip ${f.estado === 'ok' ? 'verde' : f.estado === 'corregir' ? 'rojo' : 'gris'}">${{ ok: 'Sin diferencia', corregir: 'Solicitar corrección', pendiente: 'Pendiente certificado' }[f.estado]}</span></td><td>${esc(f.nota)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function renderRetCargo(anioDatos) {
    const cfg = KR.cfg.cargo[KR.anio] || {};
    const filas = (anioDatos.cargo || []).map((f) => ({ ...f, emitido: !!(cfg[f.nit] || {}).emitido, fecha: (cfg[f.nit] || {}).fecha || '' }));
    const total = filas.reduce((s, f) => s + f.total, 0);
    const sinEmitir = filas.filter((f) => !f.emitido);
    const empresa = KR.cfg.empresa || {};
    return `<p class="proy-nota">Lo que ODESA le retuvo a cada proveedor (impuesto Retefuente en las compras), actualizado el ${esc(new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(KR.siigo.actualizado)).replace(/\.$/, ''))}. Aquí ODESA es quien debe emitir el certificado al proveedor.</p>
      ${!empresa.nit ? `<p class="proy-aviso">Antes de generar certificados, escribe los datos de ODESA como agente retenedor. <button class="rh-link" type="button" data-cf="empresa-config">Completarlos →</button></p>` : `<p class="proy-nota">Agente retenedor: ${esc(empresa.razonSocial || '')} · NIT ${esc(empresa.nit || '')}. <button class="rh-link" type="button" data-cf="empresa-config">Cambiar</button></p>`}
      <section class="pk-grid">
        <div class="pk"><span class="pk-t">Total retenido</span><span class="pk-v">${fmt(total)}</span><span class="pk-a">${filas.length} proveedores</span></div>
        <div class="pk ${sinEmitir.length ? 'mal' : ''}"><span class="pk-t">Certificado sin emitir</span><span class="pk-v">${sinEmitir.length}</span><span class="pk-a">${fmt(sinEmitir.reduce((s, f) => s + f.total, 0))}</span></div>
      </section>
      <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Proveedor</th><th>NIT</th><th class="n">Retenido</th><th>Certificado emitido</th><th></th></tr></thead><tbody>${filas.map((f) => `<tr${!f.emitido ? ' class="mal"' : ''}><td>${esc(f.nombre || '(sin nombre)')}</td><td>${esc(f.nit)}</td><td class="n">${fmt(f.total)}</td><td>${f.emitido ? `Sí${f.fecha ? ' · ' + esc(fmtDate(f.fecha)) : ''}` : '<span class="sub">No</span>'}</td><td><button class="btn sm" type="button" data-cf-certificado="${esc(f.nit)}">Certificado</button></td></tr>`).join('')}</tbody></table></div>`;
  }
  // ---------- certificado de retención (PDF) por proveedor, con base y valor por concepto ----------
  function abrirConfigEmpresa() {
    const e = KR.cfg.empresa || {};
    $('#cf-ret-dlg-titulo').textContent = 'Datos de ODESA como agente retenedor';
    $('#cf-ret-dlg-res').innerHTML = `<p class="full proy-nota" style="margin:0">Van en el encabezado de cada certificado de retención.</p>
      <div class="field"><label for="re-razon">Razón social</label><input id="re-razon" value="${esc(e.razonSocial || '')}"></div>
      <div class="field"><label for="re-nit">NIT</label><input id="re-nit" value="${esc(e.nit || '')}" placeholder="Ej. 900123456-7"></div>
      <div class="field full"><label for="re-dir">Dirección</label><input id="re-dir" value="${esc(e.direccion || '')}" placeholder="Ciudad y dirección"></div>
      <p class="proy-aviso" id="cf-ret-err" hidden></p>
      <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="empresa-guardar">Guardar</button></div>`;
    if (!$('#dlg-cf-ret').open) $('#dlg-cf-ret').showModal();
  }
  async function guardarConfigEmpresa() {
    const razonSocial = $('#re-razon').value.trim(), nit = $('#re-nit').value.trim(), direccion = $('#re-dir').value.trim();
    if (!razonSocial || !nit) { const err = $('#cf-ret-err'); err.textContent = 'Escribe la razón social y el NIT.'; err.hidden = false; return; }
    await mutarRet((d) => { d.empresa = { razonSocial, nit, direccion }; });
    $('#dlg-cf-ret').close();
    render();
  }
  function generarCertificado(nit) {
    const anioDatos = KR.siigo.anios.find((a) => a.anio === KR.anio) || KR.siigo.anios[0];
    const f = (anioDatos.cargo || []).find((x) => x.nit === nit);
    if (!f) return;
    const empresa = KR.cfg.empresa || {};
    if (!empresa.nit) { toast('Completa primero los datos de ODESA como agente retenedor.'); return; }
    const conceptos = f.conceptos || [];
    const totalBase = conceptos.reduce((s, c) => s + c.base, 0), totalValor = conceptos.reduce((s, c) => s + c.valor, 0);
    const hoy = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
    const cuerpo = `
      <p>${esc(empresa.razonSocial)}, identificado con NIT ${esc(empresa.nit)}${empresa.direccion ? ', con dirección ' + esc(empresa.direccion) : ''}, en calidad de <b>agente retenedor</b>, certifica que durante el año gravable <b>${esc(KR.anio)}</b> practicó a:</p>
      <table><tbody>
        <tr><td><b>Nombre o razón social</b></td><td>${esc(f.nombre || '(sin nombre)')}</td></tr>
        <tr><td><b>NIT</b></td><td>${esc(f.nit)}</td></tr>
      </tbody></table>
      <h2>Retenciones en la fuente a título de renta</h2>
      <table><thead><tr><th>Concepto</th><th class="n">Tarifa</th><th class="n">Base</th><th class="n">Valor retenido</th></tr></thead><tbody>
        ${conceptos.map((c) => `<tr><td>${esc(c.concepto)}</td><td class="n">${c.tarifa}%</td><td class="n">${fmt(c.base)}</td><td class="n">${fmt(c.valor)}</td></tr>`).join('')}
        <tr class="tot"><td>Total</td><td></td><td class="n">${fmt(totalBase)}</td><td class="n">${fmt(totalValor)}</td></tr>
      </tbody></table>
      <p class="nota">Este certificado se expide de acuerdo con el artículo 381 del Estatuto Tributario, a partir de la información registrada en el sistema contable de ${esc(empresa.razonSocial)}. Generado el ${esc(hoy)}.</p>
      <p style="margin-top:40px">_______________________________<br>Firma autorizada<br>${esc(empresa.razonSocial)} · NIT ${esc(empresa.nit)}</p>`;
    InformePDF.abrir({ titulo: 'Certificado de retención en la fuente', subtitulo: [`Año gravable ${KR.anio}`, f.nombre || f.nit], cuerpo, archivo: `Certificado retencion ${f.nit} ${KR.anio}` });
  }
  function abrirCertificados() {
    const anioDatos = KR.siigo.anios.find((a) => a.anio === KR.anio) || KR.siigo.anios[0];
    const cfg = KR.cfg.favor[KR.anio] || {};
    const lista = (anioDatos.favor || []).slice();
    $('#cf-ret-dlg-titulo').textContent = `Certificados recibidos · ${KR.anio}`;
    $('#cf-ret-dlg-res').innerHTML = `<p class="full proy-nota" style="margin:0">Escribe el valor del certificado de retención que te envió cada cliente al cierre del año.</p>
      <div class="rh-tabla-wrap" style="max-height:480px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Cliente</th><th>NIT</th><th class="n">Según Siigo</th><th class="n">Certificado</th><th>Nota</th></tr></thead><tbody>${lista.map((f) => {
        const c = cfg[f.nit] || {};
        return `<tr data-cf-ret-nit="${esc(f.nit)}"><td>${esc(f.nombre || '(sin nombre)')}</td><td>${esc(f.nit)}</td><td class="n">${fmt(f.total)}</td>
          <td><input data-rc-valor inputmode="numeric" value="${c.certificado != null ? Math.round(c.certificado) : ''}" style="width:130px"></td>
          <td><input data-rc-nota value="${esc(c.nota || '')}" placeholder="Ej. pendiente de solicitar" style="width:220px"></td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="proy-aviso" id="cf-ret-err" hidden></p>
      <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="certificados-guardar">Guardar</button></div>`;
    if (!$('#dlg-cf-ret').open) $('#dlg-cf-ret').showModal();
  }
  async function guardarCertificados() {
    const filas = [...document.querySelectorAll('#cf-ret-dlg-res tr[data-cf-ret-nit]')];
    const cambios = {};
    for (const tr of filas) {
      const nit = tr.dataset.cfRetNit;
      const valorTxt = tr.querySelector('[data-rc-valor]').value.replace(/[^\d]/g, '');
      const nota = tr.querySelector('[data-rc-nota]').value.trim();
      if (valorTxt || nota) cambios[nit] = { ...(valorTxt ? { certificado: Number(valorTxt) } : {}), ...(nota ? { nota } : {}) };
    }
    await mutarRet((d) => { d.favor = d.favor || {}; d.favor[KR.anio] = { ...(d.favor[KR.anio] || {}), ...cambios }; });
    $('#dlg-cf-ret').close();
    toast('Certificados guardados.');
    render();
  }
  function abrirEmitidos() {
    const anioDatos = KR.siigo.anios.find((a) => a.anio === KR.anio) || KR.siigo.anios[0];
    const cfg = KR.cfg.cargo[KR.anio] || {};
    const lista = (anioDatos.cargo || []).slice();
    $('#cf-ret-dlg-titulo').textContent = `Certificados emitidos a proveedores · ${KR.anio}`;
    $('#cf-ret-dlg-res').innerHTML = `<p class="full proy-nota" style="margin:0">Marca a quién ya le enviaste el certificado de retención de este año.</p>
      <div class="rh-tabla-wrap" style="max-height:480px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Proveedor</th><th>NIT</th><th class="n">Retenido</th><th>Emitido</th><th>Fecha</th></tr></thead><tbody>${lista.map((f) => {
        const c = cfg[f.nit] || {};
        return `<tr data-cf-ret-nit="${esc(f.nit)}"><td>${esc(f.nombre || '(sin nombre)')}</td><td>${esc(f.nit)}</td><td class="n">${fmt(f.total)}</td>
          <td><input type="checkbox" data-re-emitido${c.emitido ? ' checked' : ''}></td>
          <td><input type="date" data-re-fecha value="${esc(c.fecha || '')}"></td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="proy-aviso" id="cf-ret-err" hidden></p>
      <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="emitidos-guardar">Guardar</button></div>`;
    if (!$('#dlg-cf-ret').open) $('#dlg-cf-ret').showModal();
  }
  async function guardarEmitidos() {
    const filas = [...document.querySelectorAll('#cf-ret-dlg-res tr[data-cf-ret-nit]')];
    const cambios = {};
    for (const tr of filas) {
      const nit = tr.dataset.cfRetNit;
      const emitido = tr.querySelector('[data-re-emitido]').checked;
      const fecha = tr.querySelector('[data-re-fecha]').value;
      cambios[nit] = { emitido, ...(emitido && fecha ? { fecha } : {}) };
    }
    await mutarRet((d) => { d.cargo = d.cargo || {}; d.cargo[KR.anio] = { ...(d.cargo[KR.anio] || {}), ...cambios }; });
    $('#dlg-cf-ret').close();
    toast('Guardado.');
    render();
  }

  // ============================================================
  // LIQUIDACIÓN DE RENTA (esqueleto, a partir de lo clasificado en Ingresos y Gastos)
  // ============================================================
  const R_RENTA_CFG = 'datos/renta.enc';
  const rentaCfgBase = () => ({ anios: {} });
  const KL = { cfg: null, anio: '', leido: 0 };
  async function leerRenta(forzar) {
    if (KL.cfg && !forzar && Date.now() - KL.leido < 10 * 60e3) return;
    const fc = await GH.leer(R_RENTA_CFG);
    KL.cfg = Object.assign(rentaCfgBase(), fc ? await Cripto.descifrarJSON(A.maestra, fc.bytes) : {});
    KL.leido = Date.now();
  }
  async function mutarRenta(fn) {
    for (let i = 0; i < 4; i++) {
      const fc = await GH.leer(R_RENTA_CFG);
      const d = Object.assign(rentaCfgBase(), fc ? await Cripto.descifrarJSON(A.maestra, fc.bytes) : {});
      if (fn(d) === false) return false;
      try { await GH.escribir(R_RENTA_CFG, await Cripto.cifrarJSON(A.maestra, d), fc ? fc.sha : null); KL.cfg = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }
  // Toma lo ya calculado/clasificado en las pestañas de Ingresos y Gastos: no hace ninguna llamada nueva.
  function datosRenta(anio) {
    const ingAnio = (KI.siigo.anios || []).find((a) => a.anio === anio);
    const depAnio = (KD.siigo.anios || []).find((a) => a.anio === anio);
    const ingresoContable = ingAnio ? ingAnio.totalFE + ingAnio.totalCuentas : 0;
    const ingCuentas = (ingAnio ? ingAnio.cuentas : []).map((c) => ({ ...c, tipo: (KI.cfg.mapa[c.cuenta] || {}).tipo || '' }));
    const ingSinClasificar = ingCuentas.filter((c) => !c.tipo);
    const ajusteTemporariaIng = ingCuentas.filter((c) => c.tipo === 'temporaria').reduce((s, c) => s + c.total, 0);
    const ingresoFiscal = ingresoContable - ajusteTemporariaIng;
    const gastoCuentas = (depAnio ? depAnio.cuentas : []).map((c) => ({ ...c, ...calcularDep(c.cuenta, c.total) }));
    const gastoContableTotal = gastoCuentas.reduce((s, c) => s + c.total, 0);
    const gastoSinClasificar = gastoCuentas.filter((c) => !c.clasificada);
    const costos = gastoCuentas.filter((c) => c.clasificada && /^6/.test(c.cuenta)).reduce((s, c) => s + c.deducible, 0);
    const deducciones = gastoCuentas.filter((c) => c.clasificada && /^5/.test(c.cuenta)).reduce((s, c) => s + c.deducible, 0);
    const totalDeducible = costos + deducciones;
    const utilidadNIIF = ingresoContable - gastoContableTotal;
    const rentaLiquidaOrdinaria = ingresoFiscal - totalDeducible;
    const cfg = (KL.cfg.anios || {})[anio] || {};
    const tarifa = cfg.tarifa != null ? cfg.tarifa : 35;
    const compensaciones = cfg.compensaciones || 0, descuentos = cfg.descuentos || 0;
    const rentaLiquidaGravable = rentaLiquidaOrdinaria - compensaciones;
    const impuestoBasico = Math.max(0, rentaLiquidaGravable) * tarifa / 100;
    const impuestoNeto = Math.max(0, impuestoBasico - descuentos);
    return { ingresoContable, ingresoFiscal, ajusteTemporariaIng, ingSinClasificar, gastoContableTotal, costos, deducciones, totalDeducible, gastoSinClasificar, utilidadNIIF, rentaLiquidaOrdinaria, tarifa, compensaciones, rentaLiquidaGravable, impuestoBasico, descuentos, impuestoNeto };
  }
  function renderRenta() {
    const anios = [...new Set([...(KI.siigo.anios || []).map((a) => a.anio), ...(KD.siigo.anios || []).map((a) => a.anio)])].sort().reverse();
    if (!anios.length) return '<div class="empty"><p>Aún no hay datos. Clasifica primero Ingresos y Gastos.</p></div>';
    if (!KL.anio || !anios.includes(KL.anio)) KL.anio = anios[0];
    const r = datosRenta(KL.anio);
    const incompleto = r.ingSinClasificar.length || r.gastoSinClasificar.length;
    const barra = `<div class="rh-barra"><div class="field"><label for="cf-renta-anio">Año gravable</label><select id="cf-renta-anio">${anios.map((a) => `<option value="${esc(a)}"${a === KL.anio ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select></div>
      ${isAdmin() ? '<button class="btn" type="button" data-cf="renta-config">Tarifa, compensaciones y descuentos</button>' : ''}</div>`;
    const aviso = incompleto ? `<p class="proy-aviso">Cifra provisional: faltan ${r.ingSinClasificar.length} ${r.ingSinClasificar.length === 1 ? 'cuenta' : 'cuentas'} de ingreso y ${r.gastoSinClasificar.length} ${r.gastoSinClasificar.length === 1 ? 'cuenta' : 'cuentas'} de gasto por clasificar (pestañas "Conciliación de ingresos" y "Depuración de gastos").</p>` : '';
    const fila = (t, v, tot) => `<tr${tot ? ' class="tot"' : ''}><td>${esc(t)}</td><td class="n">${fmt(v)}</td></tr>`;
    return barra + aviso + `
      <div class="rh-tabla-wrap"><table class="rh-tabla"><tbody>
        ${fila('Ingresos contables (NIIF)', r.ingresoContable)}
        ${fila('(−) Ajustes no fiscales (diferencias temporarias de ingreso)', -r.ajusteTemporariaIng)}
        ${fila('Ingresos fiscales netos', r.ingresoFiscal, true)}
        ${fila('Costos procedentes (deducibles, cuentas 6xxx)', r.costos)}
        ${fila('Deducciones procedentes (deducibles, cuentas 5xxx)', r.deducciones)}
        ${fila('Costos + deducciones procedentes', r.totalDeducible, true)}
        ${fila('Utilidad NIIF antes de impuestos', r.utilidadNIIF)}
        ${fila('Renta líquida ordinaria', r.rentaLiquidaOrdinaria, true)}
        ${fila('(−) Compensaciones fiscales (pérdidas de años anteriores)', -r.compensaciones)}
        ${fila('Renta líquida gravable', r.rentaLiquidaGravable, true)}
        <tr><td>Tarifa general de renta</td><td class="n">${r.tarifa}%</td></tr>
        ${fila('Impuesto básico de renta', r.impuestoBasico)}
        ${fila('(−) Descuentos tributarios', -r.descuentos)}
        ${fila('Impuesto neto de renta', r.impuestoNeto, true)}
      </tbody></table></div>
      <p class="proy-nota">Esqueleto de apoyo para la liquidación de renta: no es el Formulario 110 oficial ni reemplaza tu criterio profesional ni el de revisoría fiscal. No incluye renta presuntiva, rentas exentas, ganancias ocasionales ni la Tasa de Tributación Depurada (TTD) mínima del parágrafo 6 del artículo 240 del E.T.</p>`;
  }
  function abrirConfigRenta() {
    const cfg = (KL.cfg.anios || {})[KL.anio] || {};
    $('#cf-renta-dlg-titulo').textContent = `Parámetros de renta · ${KL.anio}`;
    $('#cf-renta-dlg-res').innerHTML = `
      <div class="field"><label for="rf-tarifa">Tarifa general de renta (%)</label><input id="rf-tarifa" type="number" min="0" max="100" step="0.1" value="${cfg.tarifa != null ? cfg.tarifa : 35}"></div>
      <div class="field"><label for="rf-comp">Compensaciones fiscales (pérdidas de años anteriores)</label><input id="rf-comp" inputmode="numeric" value="${cfg.compensaciones ? Math.round(cfg.compensaciones) : ''}" placeholder="0"></div>
      <div class="field"><label for="rf-desc">Descuentos tributarios</label><input id="rf-desc" inputmode="numeric" value="${cfg.descuentos ? Math.round(cfg.descuentos) : ''}" placeholder="0"></div>
      <p class="proy-aviso" id="cf-renta-err" hidden></p>
      <div class="form-actions"><button class="btn" type="button" data-close>Cancelar</button><button class="btn primary" type="button" data-cf="renta-guardar">Guardar</button></div>`;
    if (!$('#dlg-cf-renta').open) $('#dlg-cf-renta').showModal();
  }
  async function guardarConfigRenta() {
    const tarifa = Number($('#rf-tarifa').value) || 0;
    const compensaciones = Number(($('#rf-comp').value || '').replace(/[^\d]/g, '')) || 0;
    const descuentos = Number(($('#rf-desc').value || '').replace(/[^\d]/g, '')) || 0;
    await mutarRenta((d) => { d.anios = d.anios || {}; d.anios[KL.anio] = { tarifa, compensaciones, descuentos }; });
    $('#dlg-cf-renta').close();
    render();
  }

  // ============================================================
  // ORQUESTACIÓN: pestañas, carga y eventos
  // ============================================================
  async function abrir(forzar) {
    $('#cf-cuerpo').innerHTML = '<div class="empty"><h3>Cargando…</h3></div>';
    try {
      if (!KC.mes) KC.mes = todayISO().slice(0, 7);
      await Promise.all([leerCaja(forzar), leerIng(forzar), leerDep(forzar), leerRet(forzar), leerRenta(forzar)]);
      render();
    } catch (e) { $('#cf-cuerpo').innerHTML = `<div class="empty"><h3>No se pudo cargar</h3><p>${esc(msgGitHub(e))}</p></div>`; }
  }
  function render() {
    const pestanas = `<nav class="proy-tabs" role="tablist" aria-label="Cierre fiscal">${TABS.map(([k, t]) => `<button type="button" role="tab" class="proy-tab" data-cf-tab="${k}" aria-selected="${CF.tab === k}">${t}</button>`).join('')}</nav>`;
    const cuerpo = CF.tab === 'caja' ? renderCaja() : CF.tab === 'ing' ? renderIng() : CF.tab === 'dep' ? renderDep() : CF.tab === 'ret' ? renderRet() : renderRenta();
    $('#cf-cuerpo').innerHTML = pestanas + cuerpo;
  }

  $('#view-cierrefiscal').addEventListener('click', (ev) => {
    const tab = ev.target.closest('[data-cf-tab]');
    if (tab) { CF.tab = tab.dataset.cfTab; render(); return; }
    const cta = ev.target.closest('[data-cf-cta]');
    if (cta) { KC.cuenta = cta.dataset.cfCta; render(); return; }
    const modo = ev.target.closest('[data-cf-ret-modo]');
    if (modo) { KR.modo = modo.dataset.cfRetModo; render(); return; }
    const modoIng = ev.target.closest('[data-cf-ing-modo]');
    if (modoIng) { KI.modo = modoIng.dataset.cfIngModo; render(); return; }
    const certBtn = ev.target.closest('[data-cf-certificado]');
    if (certBtn) { generarCertificado(certBtn.dataset.cfCertificado); return; }
    const t = ev.target.closest('[data-cf]');
    if (!t) return;
    const a = t.dataset.cf;
    if (a === 'cierre-config') abrirConfigCierre();
    else if (a === 'cargar-extracto') abrirCargarExtracto();
    else if (a === 'subir-emitidos') abrirSubirEmitidos();
    else if (a === 'clasificar-ing') abrirClasificarIng();
    else if (a === 'clasificar') abrirClasificar();
    else if (a === 'certificados') abrirCertificados();
    else if (a === 'emitidos') abrirEmitidos();
    else if (a === 'empresa-config') abrirConfigEmpresa();
    else if (a === 'renta-config') abrirConfigRenta();
  });
  $('#view-cierrefiscal').addEventListener('change', (ev) => {
    if (ev.target.id === 'cf-mes') { KC.mes = ev.target.value; render(); }
    if (ev.target.id === 'cf-periodo') { KC.periodo = ev.target.value; render(); }
    if (ev.target.id === 'cf-ing-anio') { KI.anio = ev.target.value; render(); }
    if (ev.target.id === 'cf-dep-anio') { KD.anio = ev.target.value; render(); }
    if (ev.target.id === 'cf-ret-anio') { KR.anio = ev.target.value; render(); }
    if (ev.target.id === 'cf-renta-anio') { KL.anio = ev.target.value; render(); }
  });
  const runDlg = (t, fn, errSel) => { if (t.disabled) return; t.disabled = true; const txt = t.textContent; t.textContent = 'Guardando…'; Promise.resolve().then(fn).catch((e) => { const err = $(errSel); if (err) { err.textContent = msgGitHub(e); err.hidden = false; } toast(msgGitHub(e)); }).finally(() => { t.disabled = false; t.textContent = txt; }); };
  $('#dlg-cf-caja').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-cf]'); if (!t) return;
    if (t.dataset.cf === 'cierre-guardar') runDlg(t, guardarConfigCierre, '#cf-caja-err');
    if (t.dataset.cf === 'extracto-guardar') runDlg(t, guardarExtracto, '#cf-caja-err');
  });
  $('#dlg-cf-ing').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-cf]'); if (!t) return;
    if (t.dataset.cf === 'clasificar-ing-guardar') runDlg(t, guardarClasificarIng, '#cf-ing-err');
    if (t.dataset.cf === 'emitidos-excel-guardar') runDlg(t, guardarEmitidosExcel, '#cf-ing-err');
  });
  $('#dlg-cf-renta').addEventListener('click', (ev) => { const t = ev.target.closest('[data-cf]'); if (t && t.dataset.cf === 'renta-guardar') runDlg(t, guardarConfigRenta, '#cf-renta-err'); });
  $('#dlg-cf-dep').addEventListener('click', (ev) => { const t = ev.target.closest('[data-cf]'); if (t && t.dataset.cf === 'clasificar-guardar') runDlg(t, guardarClasificar, '#cf-dep-err'); });
  $('#dlg-cf-ret').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-cf]'); if (!t) return;
    if (t.dataset.cf === 'certificados-guardar') runDlg(t, guardarCertificados, '#cf-ret-err');
    if (t.dataset.cf === 'emitidos-guardar') runDlg(t, guardarEmitidos, '#cf-ret-err');
    if (t.dataset.cf === 'empresa-guardar') runDlg(t, guardarConfigEmpresa, '#cf-ret-err');
  });

  window.CIERREFISCAL = { abrir };
})();
