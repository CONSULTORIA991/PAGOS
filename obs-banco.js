// Movimientos de banco de Odesa Bienes y Servicios: el libro auxiliar que exporta World Office Escritorio
// (Cuenta, Tercero, Fecha, Nota, Débitos, Créditos, Saldo) y, para conciliar, el extracto del banco en PDF.
// La conciliación es contra el libro auxiliar (lo que World Office tiene registrado), no contra Siigo: en
// Bienes y Servicios no hay conexión automática, así que lo que falte hay que registrarlo en World Office.
(() => {
  const A = window.ODESA;
  if (!A) return;
  const { $, esc, fmt, fmtDate, dtFmt, nuevoId, toast } = A;
  const R = 'datos/obs-banco.enc';
  const BASE = () => ({ periodos: [], extractos: [], conciliados: {} });
  const V = { datos: null, leido: 0, q: '', periodo: '', cuenta: '', modo: 'movs', mesConc: '', mesCierre: '', periodoCierre: 'semana' };
  const nf = (n) => Math.round(Number(n) || 0).toLocaleString('es-CO');

  async function leer(forzar) {
    if (V.datos && !forzar && Date.now() - V.leido < 10 * 60e3) return;
    const f = await GH.leer(R);
    V.datos = f ? Object.assign(BASE(), await Cripto.descifrarJSON(A.maestra, f.bytes)) : BASE();
    V.leido = Date.now();
  }
  async function mutar(fn) {
    for (let i = 0; i < 4; i++) {
      const f = await GH.leer(R);
      const d = f ? Object.assign(BASE(), await Cripto.descifrarJSON(A.maestra, f.bytes)) : BASE();
      if (fn(d) === false) return false;
      try { await GH.escribir(R, await Cripto.cifrarJSON(A.maestra, d), f ? f.sha : null); V.datos = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }

  const MESES_ABR = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function fechaISO(txt) {
    const s = String(txt || '').trim();
    let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    // Algunas exportaciones de World Office usan "DD-Mon-AA" (08-Jan-26) en vez de DD/MM/AAAA.
    m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/.exec(s);
    if (m) {
      const mes = MESES_ABR[m[2].toLowerCase()]; if (!mes) return '';
      let anio = Number(m[3]); if (anio < 100) anio += 2000;
      return `${anio}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    return '';
  }
  const numero = (s) => Number(String(s || '0').replace(/[^\d.-]/g, '')) || 0;

  // Formato del libro auxiliar de World Office: una fila con "...entre DD/MM/AAAA y DD/MM/AAAA" y, más abajo,
  // una fila de encabezados con una celda "Cuenta" (a veces con columnas en blanco antes, según la versión del
  // reporte). A partir de esa columna, siempre en el mismo orden relativo: Cuenta, Tercero, Fecha, Nota, Cheque,
  // Doc Num, Débitos, Créditos, Saldo. Luego vienen las filas de movimientos (solo la primera de cada cuenta trae
  // el nombre de la cuenta) y, al final, filas de "Total ..." o de totales generales sin fecha, que no son movimientos.
  function parseLibroAuxiliar(rows) {
    let desde = '', hasta = '';
    for (let i = 0; i < Math.min(5, rows.length); i++) {
      const mr = /entre\s+(?:el\s+)?(\d{1,2}\/\d{1,2}\/\d{4})\s+y\s+(?:el\s+)?(\d{1,2}\/\d{1,2}\/\d{4})/i.exec((rows[i] || []).join(' '));
      if (mr) { desde = fechaISO(mr[1]); hasta = fechaISO(mr[2]); break; }
    }
    let headerRow = -1, colCuenta = -1;
    for (let i = 0; i < Math.min(6, rows.length); i++) {
      const idx = (rows[i] || []).findIndex((c) => String(c || '').trim().toLowerCase() === 'cuenta');
      if (idx >= 0) { headerRow = i; colCuenta = idx; break; }
    }
    if (headerRow < 0) throw new Error('No reconocí el formato del Libro Auxiliar (no encontré la columna "Cuenta"). ¿Es el Libro Auxiliar exportado de World Office?');
    const colTercero = colCuenta + 1, colFecha = colCuenta + 2, colNota = colCuenta + 3, colCheque = colCuenta + 4, colDoc = colCuenta + 5, colDebito = colCuenta + 6, colCredito = colCuenta + 7, colSaldo = colCuenta + 8;
    const cuentas = new Map();
    let cuentaAct = null;
    for (let i = headerRow + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const c0 = String(r[colCuenta] || '').trim();
      if (/^Total\b/i.test(c0)) continue;
      if (c0) { cuentaAct = c0; if (!cuentas.has(c0)) cuentas.set(c0, []); }
      if (!cuentaAct) continue;
      const tercero = String(r[colTercero] || '').trim(), fecha = fechaISO(r[colFecha]), nota = String(r[colNota] || '').trim();
      const cheque = String(r[colCheque] || '').trim(), doc = String(r[colDoc] || '').trim();
      const debito = numero(r[colDebito]), credito = numero(r[colCredito]), saldo = numero(r[colSaldo]);
      if (!fecha) continue; // sin fecha no es un movimiento real (totales generales, filas en blanco)
      cuentas.get(cuentaAct).push({ tercero, fecha, nota, cheque, doc, debito, credito, saldo });
    }
    const lista = [...cuentas.entries()].map(([cuenta, movimientos]) => ({ cuenta, movimientos }));
    if (!lista.some((c) => c.movimientos.length)) throw new Error('No encontré movimientos. ¿Es el Libro Auxiliar exportado de World Office?');
    return { desde, hasta, cuentas: lista };
  }

  function abrirSubir() {
    let leido = null;
    OBSForm.abrir('Subir libro auxiliar', `
      <div class="field full"><label for="ob-file">Libro auxiliar (Excel de World Office)</label><input type="file" id="ob-file" accept=".xls,.xlsx"></div>
      <div class="full" id="ob-res"></div>`,
    async () => {
      if (!leido) throw new Error('Escoge el archivo del libro auxiliar.');
      await mutar((d) => {
        d.periodos = (d.periodos || []).filter((p) => !(p.desde === leido.desde && p.hasta === leido.hasta));
        d.periodos.push({ id: nuevoId(), desde: leido.desde, hasta: leido.hasta, archivo: leido.archivoNombre, subido: new Date().toISOString(), por: A.uid, cuentas: leido.cuentas });
      });
      V.periodo = leido.desde + '|' + leido.hasta;
      const mes = leido.hasta.slice(0, 7);
      if ((V.datos.extractos || []).some((e) => e.desde <= mes + '-31' && e.hasta >= mes + '-01')) { V.modo = 'conc'; V.mesConc = mes; }
    }, 'Guardar movimientos', () => render());
    $('#obs-go').disabled = true;
    $('#ob-file').addEventListener('change', async (ev) => {
      const file = ev.target.files[0]; const res = $('#ob-res'); leido = null; $('#obs-go').disabled = true;
      if (!file) { res.innerHTML = ''; return; }
      if (!window.XLSX) { res.innerHTML = '<p class="rh-asis-falta">No se pudo cargar el lector de Excel. Recarga la página.</p>'; return; }
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: false });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
        const r = parseLibroAuxiliar(rows);
        leido = { desde: r.desde, hasta: r.hasta, cuentas: r.cuentas, archivoNombre: file.name };
        const movs = r.cuentas.flatMap((c) => c.movimientos);
        const deb = movs.reduce((s, m) => s + m.debito, 0), cred = movs.reduce((s, m) => s + m.credito, 0);
        const yaExiste = (V.datos.periodos || []).some((p) => p.desde === r.desde && p.hasta === r.hasta);
        res.innerHTML = `<p class="proy-nota">Del <b>${r.desde ? esc(fmtDate(r.desde)) : '?'}</b> al <b>${r.hasta ? esc(fmtDate(r.hasta)) : '?'}</b> · ${r.cuentas.length} ${r.cuentas.length === 1 ? 'cuenta' : 'cuentas'} · ${movs.length} movimientos · entradas ${nf(deb)} · salidas ${nf(cred)}.${yaExiste ? ' <b>Ya había un periodo con este rango; se reemplaza.</b>' : ''}</p>`;
        $('#obs-go').disabled = false;
      } catch (e) { res.innerHTML = `<p class="rh-asis-falta">${esc(e.message || 'No se pudo leer el archivo.')}</p>`; }
    });
  }

  // ---------- extracto del banco (PDF) ----------
  // Cargos que el banco mismo cobra o retiene (4x1000, comisiones, intereses, retenciones por ventas con
  // datáfono) y que normalmente no se escriben uno a uno en World Office: se reconocen solos y aparte,
  // sin bloquear la conciliación del mes.
  const GASTOS_BANCO = [
    [/4X1000|GRAVAMEN|\bGMF\b/, 'Impuesto 4x1000'],
    [/INTERES/, 'Intereses de la cuenta'],
    [/MANEJO TARJETA/, 'Manejo de tarjeta'],
    [/RTE\s*FUENTE/, 'Retefuente (datáfono)'],
    [/RTE\s*ICA/, 'ReteICA (datáfono)'],
    [/RTE\s*IVA|COBRO IVA/, 'IVA sobre servicios del banco'],
    [/COMISION|SERVICIO\b/, 'Comisiones y servicios del banco'],
  ];
  function gastoBanco(desc) {
    const s = String(desc || '').toUpperCase();
    for (const [re, t] of GASTOS_BANCO) if (re.test(s)) return t;
    return null;
  }
  const montoExtracto = (s) => {
    let t = String(s || '').replace(/[$\s]/g, '');
    const neg = /^-|\(.*\)$|-$/.test(t);
    t = t.replace(/[()-]/g, '');
    t = /,\d{2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    const v = Number(t);
    return isFinite(v) ? (neg ? -v : v) : NaN;
  };

  // Extracto de Bancolombia: encabezado "DESDE: AAAA/MM/DD HASTA: AAAA/MM/DD" y un RESUMEN (saldo anterior,
  // total abonos, total cargos, saldo actual); luego renglones "D/MM DESCRIPCIÓN VALOR SALDO" (puede repetir
  // el encabezado de columnas en cada página).
  async function leerExtracto(file) {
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
    const tx = lineas.join('\n');
    const mr = /DESDE:\s*(\d{4})\/(\d{2})\/(\d{2})\s*HASTA:\s*(\d{4})\/(\d{2})\/(\d{2})/i.exec(tx);
    if (!mr) throw new Error('No reconocí este extracto. ¿Es el estado de cuenta del banco en PDF?');
    const desde = `${mr[1]}-${mr[2]}-${mr[3]}`, hasta = `${mr[4]}-${mr[5]}-${mr[6]}`;
    const tomar = (re) => { const m = re.exec(tx); return m ? montoExtracto(m[1]) : null; };
    const resumen = {
      saldoAnterior: tomar(/SALDO ANTERIOR\s*\$?\s*([\d.,]+)/i),
      totalAbonos: tomar(/TOTAL ABONOS\s*\$?\s*([\d.,]+)/i),
      totalCargos: tomar(/TOTAL CARGOS\s*\$?\s*([\d.,]+)/i),
      saldoActual: tomar(/SALDO ACTUAL\s*\$?\s*([\d.,]+)/i),
    };
    const out = [];
    for (const l of lineas) {
      const m = /^(\d{1,2})\/(\d{1,2})\s+(.+)$/.exec(l);
      if (!m) continue;
      const resto = m[3];
      const montos = [...resto.matchAll(/-?\$?\s?\d{1,3}(?:[.,]\d{3})*\.\d{2}-?/g)].map((x) => x[0]);
      if (montos.length < 2) continue; // se espera valor y saldo
      const desc = resto.slice(0, resto.indexOf(montos[0])).replace(/\s+/g, ' ').trim();
      const valor = montoExtracto(montos[0]), saldo = montoExtracto(montos[montos.length - 1]);
      if (!isFinite(valor) || !desc) continue;
      // El mes puede incluir un día o dos del mes anterior (el extracto empieza en SALDO ANTERIOR del día de corte previo)
      const mesLinea = Number(m[2]) === Number(hasta.slice(5, 7)) ? hasta.slice(0, 7) : `${hasta.slice(0, 4)}-${m[2].padStart(2, '0')}`;
      out.push({ fecha: `${mesLinea}-${m[1].padStart(2, '0')}`, desc, valor, saldo });
    }
    if (!out.length) throw new Error('No encontré movimientos en el extracto.');
    return { desde, hasta, resumen, lineas: out };
  }

  function abrirSubirExtracto() {
    let leido = null;
    OBSForm.abrir('Subir extracto del banco', `
      <div class="field full"><label for="oe-file">Extracto del banco (PDF)</label><input type="file" id="oe-file" accept="application/pdf,.pdf"></div>
      <div class="full" id="oe-res"></div>`,
    async () => {
      if (!leido) throw new Error('Escoge el PDF del extracto.');
      await mutar((d) => {
        d.extractos = (d.extractos || []).filter((p) => !(p.desde === leido.desde && p.hasta === leido.hasta));
        d.extractos.push({ id: nuevoId(), desde: leido.desde, hasta: leido.hasta, archivo: leido.archivoNombre, subido: new Date().toISOString(), por: A.uid, resumen: leido.resumen, lineas: leido.lineas });
      });
      V.modo = 'conc'; V.mesConc = leido.hasta.slice(0, 7);
    }, 'Guardar extracto', () => render());
    $('#obs-go').disabled = true;
    $('#oe-file').addEventListener('change', async (ev) => {
      const file = ev.target.files[0]; const res = $('#oe-res'); leido = null; $('#obs-go').disabled = true;
      if (!file) { res.innerHTML = ''; return; }
      try {
        const r = await leerExtracto(file);
        leido = { ...r, archivoNombre: file.name };
        const yaExiste = (V.datos.extractos || []).some((p) => p.desde === r.desde && p.hasta === r.hasta);
        res.innerHTML = `<p class="proy-nota">Del <b>${esc(fmtDate(r.desde))}</b> al <b>${esc(fmtDate(r.hasta))}</b> · ${r.lineas.length} movimientos · saldo anterior ${fmt(r.resumen.saldoAnterior)} · saldo actual ${fmt(r.resumen.saldoActual)}.${yaExiste ? ' <b>Ya había un extracto con este rango; se reemplaza.</b>' : ''}</p>`;
        $('#obs-go').disabled = false;
      } catch (e) { res.innerHTML = `<p class="rh-asis-falta">${esc(e.message || 'No se pudo leer el archivo.')}</p>`; }
    });
  }

  // ---------- conciliación: cruza el libro auxiliar contra el extracto, mes a mes ----------
  // Partidas que no cruzan solas (fecha/valor distinto, cheques pendientes, notas débito del banco que ya
  // se revisaron a mano) se pueden marcar como conciliadas manualmente, mes por mes.
  const claveLibro = (m) => ['L', m.fecha, m.tercero, m.nota, m.debito, m.credito, m.doc].join('|');
  const claveExtracto = (l) => ['E', l.fecha, l.desc, l.valor].join('|');
  async function marcarConciliado(mes, clave, on) {
    await mutar((d) => {
      d.conciliados = d.conciliados || {};
      d.conciliados[mes] = d.conciliados[mes] || {};
      if (on) d.conciliados[mes][clave] = { fecha: new Date().toISOString(), por: A.uid };
      else delete d.conciliados[mes][clave];
    });
  }
  const diasEntre = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  function mesesDisponibles(d) {
    const s = new Set();
    for (const p of d.periodos || []) for (const c of p.cuentas) for (const m of c.movimientos) if (m.fecha) s.add(m.fecha.slice(0, 7));
    for (const e of d.extractos || []) for (const l of e.lineas) if (l.fecha) s.add(l.fecha.slice(0, 7));
    return [...s].sort().reverse();
  }
  function datosMes(d, mes, cuentaFiltro) {
    const ini = mes + '-01', fin = mes + '-31';
    const libro = [];
    for (const p of d.periodos || []) for (const c of p.cuentas) { if (cuentaFiltro && c.cuenta !== cuentaFiltro) continue; for (const m of c.movimientos) if (m.fecha >= ini && m.fecha <= fin) libro.push({ ...m, valor: m.debito - m.credito }); }
    // Bancolombia pone el "DESDE" del extracto en el último día del mes anterior (saldo anterior), así que el
    // extracto del mes siguiente también "solapa" por un día con este mes. Por eso primero se busca el extracto
    // que de verdad TERMINA en este mes (sin ambigüedad); solo si no hay ninguno así se usa el solapamiento simple.
    const extracto = (d.extractos || []).find((e) => e.hasta.slice(0, 7) === mes) || (d.extractos || []).find((e) => e.desde <= fin && e.hasta >= ini) || null;
    const lineas = extracto ? extracto.lineas.filter((l) => l.fecha >= ini && l.fecha <= fin) : [];
    const gastosBanco = [], normales = [];
    for (const l of lineas) { const t = gastoBanco(l.desc); if (t) gastosBanco.push({ ...l, tipo: t }); else normales.push({ ...l, usado: false }); }
    const cruzados = [], faltaEnExtracto = [];
    for (const m of libro.slice().sort((a, b) => a.fecha.localeCompare(b.fecha))) {
      const c = normales.filter((l) => !l.usado && Math.abs(l.valor - m.valor) < 1 && m.fecha >= diasEntre(l.fecha, -4) && m.fecha <= diasEntre(l.fecha, 4))
        .sort((a, b) => Math.abs(Date.parse(a.fecha) - Date.parse(m.fecha)) - Math.abs(Date.parse(b.fecha) - Date.parse(m.fecha)))[0];
      if (c) { c.usado = true; cruzados.push({ m, l: c }); } else faltaEnExtracto.push(m);
    }
    const faltaEnLibro = normales.filter((l) => !l.usado);
    const marcas = (d.conciliados && d.conciliados[mes]) || {};
    for (const m of faltaEnExtracto) { m.clave = claveLibro(m); m.marcado = !!marcas[m.clave]; }
    for (const l of faltaEnLibro) { l.clave = claveExtracto(l); l.marcado = !!marcas[l.clave]; }
    const gruposGasto = new Map();
    for (const g of gastosBanco) gruposGasto.set(g.tipo, (gruposGasto.get(g.tipo) || 0) + g.valor);
    return { extracto, cruzados, faltaEnExtracto, faltaEnLibro, gastosBanco, gruposGasto, libroTotal: libro.reduce((s, m) => s + m.valor, 0) };
  }

  // ---------- cierres de caja (semanal o diario, con alerta de meta mínima) ----------
  const finMes = (mes) => { const [y, m] = mes.split('-').map(Number); return `${mes}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`; };
  const fCorta = (iso) => { const [y, m, dd] = iso.split('-').map(Number); return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, dd)).replace('.', ''); };
  // Semanas fijas del mes (1-7, 8-14, 15-21, 22-fin); no semanas ISO.
  function bloquesSemana(mes) {
    const fin = finMes(mes), ultDia = Number(fin.slice(8, 10));
    const cortes = [1, 8, 15, 22].filter((dd) => dd <= ultDia);
    return cortes.map((dd, i) => {
      const d2 = i < cortes.length - 1 ? Math.min(cortes[i + 1] - 1, ultDia) : ultDia;
      return { ini: `${mes}-${String(dd).padStart(2, '0')}`, fin: `${mes}-${String(d2).padStart(2, '0')}`, nombre: `${dd}–${d2}` };
    });
  }
  function bloquesDias(mes) {
    const fin = finMes(mes), ultDia = Number(fin.slice(8, 10));
    const out = [];
    for (let dd = 1; dd <= ultDia; dd++) { const f = `${mes}-${String(dd).padStart(2, '0')}`; out.push({ ini: f, fin: f, nombre: fCorta(f) }); }
    return out;
  }
  // El libro auxiliar de World Office ya trae el saldo real de cada movimiento: el saldo final de cada
  // cierre es ese dato exacto (el último movimiento del bloque), no una suma calculada por Cuadra.
  function mesesDisponiblesCierre(d, cuentaFiltro) {
    const s = new Set();
    for (const p of d.periodos || []) for (const c of p.cuentas) { if (cuentaFiltro && c.cuenta !== cuentaFiltro) continue; for (const m of c.movimientos) if (m.fecha) s.add(m.fecha.slice(0, 7)); }
    return [...s].sort().reverse();
  }
  function construirCierres(movs, bloques) {
    const ordenados = movs.slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
    // Ancla: el saldo real justo antes de que empiece el primer bloque (del libro auxiliar de meses anteriores
    // ya cargados); si no hay nada anterior, se calcula hacia atrás desde el primer movimiento del mes.
    const antes = bloques.length ? ordenados.filter((m) => m.fecha < bloques[0].ini) : [];
    let saldoPrevio = antes.length ? antes[antes.length - 1].saldo : ordenados.length ? ordenados[0].saldo - (ordenados[0].debito - ordenados[0].credito) : 0;
    return bloques.map((b) => {
      const en = ordenados.filter((m) => m.fecha >= b.ini && m.fecha <= b.fin);
      const entradas = en.reduce((s, m) => s + m.debito, 0), salidas = en.reduce((s, m) => s + m.credito, 0);
      const saldoInicial = saldoPrevio, saldoFinal = en.length ? en[en.length - 1].saldo : saldoPrevio;
      saldoPrevio = saldoFinal;
      return { ...b, n: en.length, saldoInicial, entradas, salidas, flujoNeto: entradas - salidas, saldoFinal };
    });
  }
  function renderCierres(d) {
    const meses = mesesDisponiblesCierre(d, V.cuenta);
    if (!meses.length) return '<div class="empty"><p>Sube el libro auxiliar para poder ver los cierres de caja.</p></div>';
    if (!V.mesCierre || !meses.includes(V.mesCierre)) V.mesCierre = meses[0];
    const cuentas = [...new Set((d.periodos || []).flatMap((p) => p.cuentas.map((c) => c.cuenta)))];
    const movsCuenta = (d.periodos || []).flatMap((p) => p.cuentas.filter((c) => !V.cuenta || c.cuenta === V.cuenta).flatMap((c) => c.movimientos));
    const bloques = V.periodoCierre === 'dia' ? bloquesDias(V.mesCierre) : bloquesSemana(V.mesCierre);
    const meta = d.metaMinima || 0;
    const filas = construirCierres(movsCuenta, bloques);
    const conAlerta = filas.map((f) => ({ ...f, alerta: meta > 0 && f.saldoFinal < meta }));
    const hayAlerta = conAlerta.some((f) => f.alerta);
    const mesTxt = (m) => { const [y, mm] = m.split('-').map(Number); return new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(new Date(y, mm - 1, 15)); };
    const barra = `<div class="rh-barra">
        <div class="field"><label for="ob-mescierre">Mes</label><select id="ob-mescierre">${meses.map((m) => `<option value="${esc(m)}"${m === V.mesCierre ? ' selected' : ''}>${esc(mesTxt(m))}</option>`).join('')}</select></div>
        ${cuentas.length > 1 ? `<div class="field"><label for="ob-cuenta">Cuenta</label><select id="ob-cuenta"><option value="">Todas</option>${cuentas.map((c) => `<option value="${esc(c)}"${c === V.cuenta ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>` : ''}
        <div class="field"><label for="ob-periodocierre">Ver por</label><select id="ob-periodocierre"><option value="semana"${V.periodoCierre !== 'dia' ? ' selected' : ''}>Semana (1-7, 8-14, 15-21, 22-fin)</option><option value="dia"${V.periodoCierre === 'dia' ? ' selected' : ''}>Día</option></select></div>
        ${A.isAdmin ? '<button class="btn" type="button" data-obsbanco="cierre-config">Meta mínima de caja</button>' : ''}
      </div>`;
    return barra + `<p class="proy-nota">Saldo real al cierre, según el libro auxiliar de World Office.${meta ? ` Meta mínima de caja: ${fmt(meta)}.` : ' Aún no hay una meta mínima de caja configurada.'}</p>
      <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Periodo</th><th class="n">Saldo inicial</th><th class="n">Entradas</th><th class="n">Salidas</th><th class="n">Flujo neto</th><th class="n">Saldo final</th><th></th></tr></thead><tbody>${conAlerta.map((f) => `<tr${f.alerta ? ' class="mal"' : ''}><td>${esc(f.nombre)}</td><td class="n">${fmt(f.saldoInicial)}</td><td class="n okv">${fmt(f.entradas)}</td><td class="n neg">${fmt(f.salidas)}</td><td class="n">${fmt(f.flujoNeto)}</td><td class="n">${fmt(f.saldoFinal)}</td><td>${f.alerta ? '<span class="proy-estado rojo">Déficit de caja</span>' : ''}</td></tr>`).join('')}</tbody></table></div>
      ${hayAlerta ? '<p class="proy-aviso">Uno o más periodos quedan por debajo de la meta mínima de caja.</p>' : ''}`;
  }
  function abrirConfigCierre(d) {
    OBSForm.abrir('Meta mínima de caja', `
      <p class="proy-nota">Si el saldo al final de un periodo queda por debajo de esta meta, Cuadra lo marca como déficit de caja.</p>
      <div class="field"><label for="cz-meta">Meta mínima de caja</label><input id="cz-meta" inputmode="numeric" value="${d.metaMinima ? Math.round(d.metaMinima) : ''}" placeholder="Ej. 80000000"></div>`,
    async () => {
      const meta = Number((document.getElementById('cz-meta').value || '').replace(/[^\d]/g, '')) || 0;
      await mutar((x) => { x.metaMinima = meta; });
    }, 'Guardar', () => render());
  }

  function renderConciliacion(d) {
    const meses = mesesDisponibles(d);
    if (!meses.length) return '<div class="empty"><p>Sube el libro auxiliar y el extracto del banco para poder conciliar.</p></div>';
    if (!V.mesConc || !meses.includes(V.mesConc)) V.mesConc = meses[0];
    const cuentas = [...new Set((d.periodos || []).flatMap((p) => p.cuentas.map((c) => c.cuenta)))];
    const r = datosMes(d, V.mesConc, V.cuenta);
    const mesTxt = (m) => { const [y, mm] = m.split('-').map(Number); return new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(new Date(y, mm - 1, 15)); };
    const barra = `<div class="rh-barra">
        <div class="field"><label for="oc-mes">Mes a conciliar</label><select id="oc-mes">${meses.map((m) => `<option value="${esc(m)}"${m === V.mesConc ? ' selected' : ''}>${esc(mesTxt(m))}</option>`).join('')}</select></div>
        ${cuentas.length > 1 ? `<div class="field"><label for="ob-cuenta">Cuenta</label><select id="ob-cuenta"><option value="">Todas</option>${cuentas.map((c) => `<option value="${esc(c)}"${c === V.cuenta ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>` : ''}
        ${A.isAdmin ? '<button class="btn" type="button" data-obsbanco="subir-extracto">Subir extracto del banco</button>' : ''}
        ${r.extracto ? '<button class="btn primary" type="button" data-obsbanco="conciliar">Conciliar</button>' : ''}
      </div>`;
    if (!r.extracto) {
      return barra + `<div class="empty"><h3>Aún no hay extracto de ${esc(mesTxt(V.mesConc))}</h3><p>${A.isAdmin ? 'Sube el PDF del extracto de ese mes para poder conciliarlo.' : 'La administradora debe subir el extracto de ese mes.'}</p></div>`;
    }
    const pendLibro = r.faltaEnLibro.filter((l) => !l.marcado), pendExtracto = r.faltaEnExtracto.filter((m) => !m.marcado);
    const marcadasLibro = r.faltaEnLibro.length - pendLibro.length, marcadasExtracto = r.faltaEnExtracto.length - pendExtracto.length;
    const conciliado = !pendLibro.length && !pendExtracto.length;
    const totalGastoBanco = [...r.gruposGasto.values()].reduce((s, v) => s + v, 0);
    const totalPend = pendLibro.length + pendExtracto.length;
    return barra + `
      <section class="proy-caja"><h3>${conciliado ? '✔ Mes conciliado' : `Falta por conciliar · ${totalPend} ${totalPend === 1 ? 'pendiente' : 'pendientes'}`}</h3>
        <p class="proy-nota">Según el libro auxiliar (en el mes): ${fmt(r.libroTotal)} · según el extracto: abonos ${fmt(r.extracto.resumen.totalAbonos)} − cargos ${fmt(r.extracto.resumen.totalCargos)} = ${fmt((r.extracto.resumen.totalAbonos || 0) - (r.extracto.resumen.totalCargos || 0))} · saldo anterior ${fmt(r.extracto.resumen.saldoAnterior)} → saldo actual ${fmt(r.extracto.resumen.saldoActual)}.</p>
        <p class="proy-nota">${r.cruzados.length} movimientos cruzan exactos entre el libro y el extracto.${marcadasLibro + marcadasExtracto ? ` ${marcadasLibro + marcadasExtracto} marcadas por ti como conciliadas a mano.` : ''}</p>
        ${conciliado ? `<button class="btn primary" type="button" data-obsbanco="informe">Generar informe de conciliación</button>` : '<p class="proy-aviso">Revisa y marca las partidas pendientes de abajo para poder cerrar el mes.</p>'}
      </section>
      <section class="proy-caja"><h3>Gastos del banco (reconocidos automáticamente) · ${fmt(totalGastoBanco)}</h3>
        <p class="proy-nota">4x1000, comisiones, intereses y retenciones del datáfono: el banco los cobra solo, normalmente no se escriben uno a uno en World Office.</p>
        ${r.gruposGasto.size ? `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Tipo</th><th class="n">Valor</th></tr></thead><tbody>${[...r.gruposGasto.entries()].sort((a, b) => a[1] - b[1]).map(([t, v]) => `<tr><td>${esc(t)}</td><td class="n">${fmt(v)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="proy-nota"><i>No hubo este mes.</i></p>'}
      </section>
      <section class="proy-caja"><h3>Falta registrar en World Office · ${pendLibro.length}${marcadasLibro ? ` (+${marcadasLibro} ya conciliadas a mano)` : ''}</h3>
        <p class="proy-nota">Movimientos del extracto del banco que no aparecen (por ese valor y esa fecha) en el libro auxiliar. Si ya lo revisaste y está bien así (por ejemplo, ya lo registraste en World Office o no aplica), márcalo como conciliado.</p>
        ${r.faltaEnLibro.length ? `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Fecha</th><th>Descripción</th><th class="n">Valor</th><th></th></tr></thead><tbody>${r.faltaEnLibro.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).map((l) => `<tr${l.marcado ? ' class="bien"' : ''}><td>${esc(fmtDate(l.fecha))}</td><td>${esc(l.desc)}</td><td class="n">${fmt(l.valor)}</td><td><label class="check"><input type="checkbox" data-obsbanco-marcar="${esc(l.clave)}"${l.marcado ? ' checked' : ''}> Conciliado</label></td></tr>`).join('')}</tbody></table></div>` : '<p class="proy-nota"><i>No hay pendientes.</i></p>'}
      </section>
      <section class="proy-caja"><h3>Falta en el banco · ${pendExtracto.length}${marcadasExtracto ? ` (+${marcadasExtracto} ya conciliadas a mano)` : ''}</h3>
        <p class="proy-nota">Movimientos del libro auxiliar que no aparecen (por ese valor y esa fecha) en el extracto. Revisa la fecha o el valor con que quedaron registrados en World Office; si ya lo revisaste, márcalo como conciliado.</p>
        ${r.faltaEnExtracto.length ? `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Fecha</th><th>Tercero</th><th>Nota</th><th class="n">Valor</th><th></th></tr></thead><tbody>${r.faltaEnExtracto.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).map((m) => `<tr${m.marcado ? ' class="bien"' : ''}><td>${esc(fmtDate(m.fecha))}</td><td>${esc(m.tercero)}</td><td>${esc(m.nota)}</td><td class="n">${fmt(m.valor)}</td><td><label class="check"><input type="checkbox" data-obsbanco-marcar="${esc(m.clave)}"${m.marcado ? ' checked' : ''}> Conciliado</label></td></tr>`).join('')}</tbody></table></div>` : '<p class="proy-nota"><i>No hay pendientes.</i></p>'}
      </section>`;
  }

  function abrirInforme(d) {
    const r = datosMes(d, V.mesConc, V.cuenta);
    if (!r.extracto) return;
    const totalGastoBanco = [...r.gruposGasto.values()].reduce((s, v) => s + v, 0);
    const mesTxt = (m) => { const [y, mm] = m.split('-').map(Number); return new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(new Date(y, mm - 1, 15)); };
    OBSForm.abrir(`Informe de conciliación · ${mesTxt(V.mesConc)}`, `
      <div class="full">
        <p><b>Odesa Bienes y Servicios</b> · Conciliación bancaria de ${esc(mesTxt(V.mesConc))}</p>
        <table class="rh-tabla"><tbody>
          <tr><td>Saldo según libro auxiliar al inicio del mes</td><td class="n">${fmt(r.extracto.resumen.saldoAnterior)}</td></tr>
          <tr><td>Movimientos del mes según el libro auxiliar</td><td class="n">${fmt(r.libroTotal)}</td></tr>
          <tr><td>Gastos del banco no registrados en World Office</td><td class="n">${fmt(totalGastoBanco)}</td></tr>
          <tr class="tot"><td>Saldo según el banco al cierre del mes</td><td class="n">${fmt(r.extracto.resumen.saldoActual)}</td></tr>
        </tbody></table>
        <p class="proy-nota">Conciliado el ${esc(dtFmt.format(new Date()))}${r.faltaEnExtracto.length || r.faltaEnLibro.length ? ' · aún con partidas pendientes, revísalas antes de usar este informe.' : ' · sin partidas pendientes.'}</p>
      </div>`,
    async () => {}, 'Cerrar', null, '');
  }

  function render() {
    const d = V.datos || BASE();
    const periodos = (d.periodos || []).slice().sort((a, b) => b.hasta.localeCompare(a.hasta));
    const cuerpo = $('#obsbanco-cuerpo');
    if (!periodos.length) {
      cuerpo.innerHTML = `<div class="empty"><h3>Aún no hay movimientos cargados</h3><p>${A.isAdmin ? 'Sube el libro auxiliar que exportas de World Office.' : 'La administradora debe subir el libro auxiliar.'}</p>${A.isAdmin ? '<button class="btn primary" type="button" data-obsbanco="subir">Subir libro auxiliar</button>' : ''}</div>`;
      return;
    }
    const pestanas = `<div class="quick" role="group" aria-label="Sección"><button class="qbtn" type="button" data-obsbanco-modo="movs" aria-pressed="${V.modo === 'movs'}">Movimientos</button><button class="qbtn" type="button" data-obsbanco-modo="conc" aria-pressed="${V.modo === 'conc'}">Conciliación</button><button class="qbtn" type="button" data-obsbanco-modo="cierres" aria-pressed="${V.modo === 'cierres'}">Cierres de caja</button></div>`;
    if (V.modo === 'conc') { cuerpo.innerHTML = pestanas + renderConciliacion(d); return; }
    if (V.modo === 'cierres') { cuerpo.innerHTML = pestanas + renderCierres(d); return; }
    const clave = (p) => p.desde + '|' + p.hasta;
    if (!V.periodo || !periodos.some((p) => clave(p) === V.periodo)) V.periodo = clave(periodos[0]);
    const per = periodos.find((p) => clave(p) === V.periodo) || periodos[0];
    if (!V.cuenta || !per.cuentas.some((c) => c.cuenta === V.cuenta)) V.cuenta = per.cuentas[0] ? per.cuentas[0].cuenta : '';
    const cuentasSel = V.cuenta ? per.cuentas.filter((c) => c.cuenta === V.cuenta) : per.cuentas;
    const movs = cuentasSel.flatMap((c) => c.movimientos).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const q = V.q.trim().toLowerCase();
    const filtrados = movs.filter((m) => !q || (m.tercero + ' ' + m.nota + ' ' + m.doc).toLowerCase().includes(q));
    const deb = filtrados.reduce((s, m) => s + m.debito, 0), cred = filtrados.reduce((s, m) => s + m.credito, 0);
    // Top terceros por salida (créditos: pagos/egresos) — responde "en qué se gastaron los recursos"
    const porTercero = new Map();
    for (const m of filtrados) { if (!m.credito) continue; const t = m.tercero || '(sin tercero)'; porTercero.set(t, (porTercero.get(t) || 0) + m.credito); }
    const topTerceros = [...porTercero.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    // Totales por mes
    const porMes = new Map();
    for (const m of filtrados) { const k = m.fecha.slice(0, 7); if (!k) continue; const x = porMes.get(k) || { deb: 0, cred: 0 }; x.deb += m.debito; x.cred += m.credito; porMes.set(k, x); }
    const meses = [...porMes.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    cuerpo.innerHTML = pestanas + `
      <div class="rh-barra">
        <div class="field"><label for="ob-periodo">Periodo</label><select id="ob-periodo">${periodos.map((p) => `<option value="${esc(clave(p))}"${clave(p) === V.periodo ? ' selected' : ''}>${esc(fmtDate(p.desde))} a ${esc(fmtDate(p.hasta))}</option>`).join('')}</select></div>
        ${per.cuentas.length > 1 ? `<div class="field"><label for="ob-cuenta">Cuenta</label><select id="ob-cuenta">${per.cuentas.map((c) => `<option value="${esc(c.cuenta)}"${c.cuenta === V.cuenta ? ' selected' : ''}>${esc(c.cuenta)}</option>`).join('')}</select></div>` : ''}
        <div class="field"><label for="ob-buscar">Buscar</label><input id="ob-buscar" value="${esc(V.q)}" placeholder="Tercero, nota o documento" autocomplete="off"></div>
        ${A.isAdmin ? '<button class="btn" type="button" data-obsbanco="subir">Subir nuevo periodo</button>' : ''}
      </div>
      <p class="proy-nota">${filtrados.length} movimientos${q ? ' (filtrados)' : ''} · entradas ${nf(deb)} · salidas ${nf(cred)} · neto ${nf(deb - cred)} · subido el ${esc(dtFmt.format(new Date(per.subido)))}${per.archivo ? ' · ' + esc(per.archivo) : ''}</p>
      <section class="proy-caja"><h3>En qué se gastaron los recursos (top terceros por salida)</h3>
        ${topTerceros.length ? `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Tercero</th><th class="n">Total salidas</th></tr></thead><tbody>${topTerceros.map(([t, v]) => `<tr><td>${esc(t)}</td><td class="n">${nf(v)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="proy-nota"><i>No hay salidas en este filtro.</i></p>'}
      </section>
      <section class="proy-caja"><h3>Totales por mes</h3>
        <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Mes</th><th class="n">Entradas</th><th class="n">Salidas</th><th class="n">Neto</th></tr></thead><tbody>${meses.map(([k, x]) => `<tr><td>${esc(k)}</td><td class="n">${nf(x.deb)}</td><td class="n">${nf(x.cred)}</td><td class="n">${nf(x.deb - x.cred)}</td></tr>`).join('')}</tbody></table></div>
      </section>
      <section class="proy-caja"><h3>Movimientos</h3>
        <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Fecha</th><th>Tercero</th><th>Nota</th><th>Documento</th><th class="n">Débito</th><th class="n">Crédito</th><th class="n">Saldo</th></tr></thead><tbody>${filtrados.slice(0, 500).map((m) => `<tr><td>${esc(fmtDate(m.fecha) || m.fecha)}</td><td>${esc(m.tercero)}</td><td>${esc(m.nota)}</td><td>${esc(m.doc)}</td><td class="n">${m.debito ? nf(m.debito) : ''}</td><td class="n">${m.credito ? nf(m.credito) : ''}</td><td class="n">${nf(m.saldo)}</td></tr>`).join('')}</tbody></table></div>
        ${filtrados.length > 500 ? `<p class="proy-nota">Mostrando los primeros 500 de ${filtrados.length}. Usa el buscador para acotar.</p>` : ''}
      </section>`;
  }

  async function abrir() {
    $('#obsbanco-cuerpo').innerHTML = '<div class="empty"><h3>Cargando…</h3></div>';
    try { await leer(); render(); }
    catch (e) { $('#obsbanco-cuerpo').innerHTML = `<div class="empty"><h3>No se pudo cargar</h3><p>${esc(A.msgGitHub(e))}</p></div>`; }
  }

  document.addEventListener('click', (ev) => {
    if (!$('#view-obsbanco') || $('#view-obsbanco').hidden) return;
    if (ev.target.closest('[data-obsbanco="subir"]')) { abrirSubir(); return; }
    if (ev.target.closest('[data-obsbanco="subir-extracto"]')) { abrirSubirExtracto(); return; }
    if (ev.target.closest('[data-obsbanco="conciliar"]')) {
      const d = V.datos || BASE();
      const r = datosMes(d, V.mesConc, V.cuenta);
      if (!r.extracto) { toast('Sube primero el extracto de ese mes.'); return; }
      const pend = r.faltaEnLibro.filter((l) => !l.marcado).length + r.faltaEnExtracto.filter((m) => !m.marcado).length;
      toast(pend ? `Concilié automáticamente: ${r.cruzados.length} cruzan, ${pend} ${pend === 1 ? 'queda' : 'quedan'} pendiente${pend === 1 ? '' : 's'}.` : `Concilié automáticamente: los ${r.cruzados.length} movimientos cruzan. Mes conciliado.`);
      render();
      return;
    }
    if (ev.target.closest('[data-obsbanco="informe"]')) { abrirInforme(V.datos || BASE()); return; }
    if (ev.target.closest('[data-obsbanco="cierre-config"]')) { abrirConfigCierre(V.datos || BASE()); return; }
    const m = ev.target.closest('[data-obsbanco-modo]');
    if (m) { V.modo = m.dataset.obsbancoModo; V.cuenta = ''; render(); }
  });
  document.addEventListener('change', (ev) => {
    if (!$('#view-obsbanco') || $('#view-obsbanco').hidden) return;
    if (ev.target.id === 'ob-periodo') { V.periodo = ev.target.value; V.cuenta = ''; render(); }
    if (ev.target.id === 'ob-cuenta') { V.cuenta = ev.target.value; render(); }
    if (ev.target.id === 'oc-mes') { V.mesConc = ev.target.value; render(); }
    if (ev.target.id === 'ob-mescierre') { V.mesCierre = ev.target.value; render(); }
    if (ev.target.id === 'ob-periodocierre') { V.periodoCierre = ev.target.value; render(); }
    if (ev.target.matches('[data-obsbanco-marcar]')) {
      const clave = ev.target.dataset.obsbancoMarcar, on = ev.target.checked, mes = V.mesConc;
      ev.target.disabled = true;
      marcarConciliado(mes, clave, on).then(render).catch((e) => { toast(A.msgGitHub(e)); ev.target.disabled = false; ev.target.checked = !on; });
    }
  });
  document.addEventListener('input', (ev) => {
    if (!$('#view-obsbanco') || $('#view-obsbanco').hidden) return;
    if (ev.target.id === 'ob-buscar') { V.q = ev.target.value; render(); }
  });

  window.OBSBANCO = { abrir };
})();
