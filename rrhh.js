// Recursos humanos: empleados, nómina quincenal, novedades del mes y borrador de planilla (PILA).
// Todo se guarda cifrado en datos/rrhh.enc con la misma llave de la app. Cada cambio queda registrado
// (quién, cuándo, campo, antes y después). Lo pueden ver y editar todos los usuarios de la app
// (administradora y jefes); cerrar o reabrir una quincena es solo de la administradora.
(() => {
  const A = window.ODESA;
  if (!A) return;
  const { $, esc, fmt, fmtDate, dtFmt, toast, mostrarError, msgGitHub, nuevoId, personName, parseMonto, todayISO } = A;
  const R_RRHH = 'datos/rrhh.enc';

  // Parámetros 2026 (se pueden ajustar en los datos; recargos según Ley 2466 de 2025: dominical 90 % desde jul-2026)
  const PARAM_DEF = {
    smmlv: 1750905, aux: 249095, horasMes: 210,
    rec: { hed: 25, hen: 75, rn: 35, rdf: 90, hedf: 115, henf: 165 },
    saludEmp: 4, pensionEmp: 4, pension: 16, saludEmpresa: 8.5, ccf: 4, sena: 2, icbf: 3, exonerado: true,
    arl: { 1: 0.522, 2: 1.044, 3: 2.436, 4: 4.35, 5: 6.96 }, incapacidadPct: 66.67,
  };
  const EMPRESA_DEF = 'ODESA CARIBE S.A.S.';
  // Campos editables de cada quincena
  const DIAS = [['dias', 'Días quincena'], ['inc', 'Incap.'], ['vac', 'Vacac.'], ['lr', 'Lic. rem.'], ['lnr', 'Lic. no rem.'], ['sus', 'Suspens.']];
  const HORAS = [['hed', 'HE diur.'], ['hen', 'HE noct.'], ['rn', 'Rec. noct.'], ['rdf', 'Rec. dom/fest'], ['hedf', 'HE dom diur.'], ['henf', 'HE dom noct.']];
  const DINERO = [['otros', 'Otros pagos (no salariales)'], ['prestamos', 'Préstamos'], ['otrasDed', 'Otras deducciones']];
  const NOMBRE_CAMPO = Object.fromEntries([...DIAS, ...HORAS, ...DINERO, ['nota', 'Nota']]);
  // Ayudas "?" de cada columna: [título, explicación, ejemplo]
  const AYUDA = {
    dias: ['Días quincena', 'Días que la persona estuvo vinculada en la quincena. Casi siempre 15. La app los calcula sola con la fecha de ingreso o de retiro.', 'No los bajes por vacaciones, incapacidad o licencias: cada una tiene su columna.'],
    inc: ['Incapacidad', 'Días de incapacidad médica dentro de la quincena. Se pagan al 66,67 % (nunca menos del salario mínimo diario).', 'Ej.: incapacidad del 3 al 5 → pon 3 y escribe las fechas.'],
    vac: ['Vacaciones', 'Días de vacaciones dentro de la quincena. Se pagan como un día normal y cotizan a seguridad social.', 'Ej.: Karen se tomó 1 día → pon 1 aquí y deja "Días quincena" en 15. Días trabajados queda en 14.'],
    lr: ['Licencia remunerada', 'Permisos pagados: luto, calamidad, matrimonio, maternidad o paternidad. Se pagan como un día normal.', 'Ej.: 5 días de licencia de luto → pon 5 y escribe las fechas.'],
    lnr: ['Licencia no remunerada', 'Permiso sin sueldo pedido por el trabajador. Esos días no se pagan y en la planilla salen como SLN.', 'Ej.: pidió 2 días sin sueldo → pon 2.'],
    sus: ['Suspensión', 'Días de suspensión disciplinaria. No se pagan. La primera vez que la marcas, la app pide la fecha y hace el memorando para firmar.', 'Ej.: suspensión de 3 días → pon 3.'],
    diasTrab: ['Días trabajados', 'Lo calcula la app: días de la quincena menos incapacidad, vacaciones, licencias y suspensión.', 'Ej.: 15 − 1 de vacaciones = 14.'],
    horas: ['Horas extra y recargos', 'Número de horas (no pesos). La app calcula el valor con el salario: hora = salario ÷ 210.', 'Ej.: 4 horas extra diurnas → pon 4 en "HE diur.".'],
    otros: ['Otros pagos (no salariales)', 'Bonificaciones u otros pagos que no son salario. No cotizan a seguridad social ni suman para prestaciones.', 'Escríbelo en pesos.'],
    prestamos: ['Préstamos', 'Cuota de un préstamo de la empresa que se descuenta en esta quincena.', 'Escríbelo en pesos.'],
    otrasDed: ['Otras deducciones', 'Otros descuentos autorizados por el trabajador (libranzas, embargos, etc.).', 'Escríbelo en pesos.'],
    neto: ['Neto a pagar', 'Lo que se le consigna: devengado menos salud 4 %, pensión 4 % y las deducciones.', ''],
    diasCot: ['Días cotizados', 'Días que se pagan a seguridad social en el mes (máximo 30). Las licencias no remuneradas y las suspensiones no cuentan para pensión y salud.', ''],
    ibc: ['IBC (ingreso base de cotización)', 'Sobre este valor se calculan los aportes: salario de los días + vacaciones, licencias, incapacidades y horas extra. No incluye auxilio de transporte ni otros pagos.', ''],
    pension: ['Pensión 16 %', '12 % lo paga la empresa y 4 % el trabajador (se le descuenta en la nómina).', ''],
    salud: ['Salud', 'El trabajador paga 4 %. La empresa está exonerada del 8,5 % para quienes ganan menos de 10 salarios mínimos.', ''],
    arl: ['ARL', 'Riesgos laborales. Lo paga toda la empresa; el porcentaje depende del riesgo del cargo (I = 0,522 %, V = 6,96 %).', ''],
    ccf: ['Caja de compensación 4 %', 'Lo paga toda la empresa.', ''],
    sena: ['SENA e ICBF', 'Exonerados para quienes ganan menos de 10 salarios mínimos.', ''],
    descontado: ['Descontado', 'La parte del trabajador (salud 4 % + pensión 4 %) que ya se le descontó en la nómina.', ''],
    empresa: ['Empresa', 'Lo que le cuesta a la empresa: total de la planilla menos lo descontado al trabajador.', ''],
  };
  const ayu = (k) => (AYUDA[k] ? `<button class="rh-ayuda" type="button" data-rh-ayuda="${k}" aria-label="¿Qué es ${esc(AYUDA[k][0])}?">?</button>` : '');

  const R = { datos: null, sha: null, tab: 'menu', ver: 'activos', mes: '', q: 1, mesPla: '', cargando: false, empresa: '', leido: 0, asisDesde: '', asisHasta: '', asisQ: '' };
  // Asistencia (la app del compañero de Karen, datos/asistencia.enc): se lee aparte, no es parte de R.datos
  const ASIS = { datos: null, leido: 0 };
  // Filtro por empresa (ambas, ODESA CARIBE u OBS) para empleados, nómina, planilla y sus Excel
  const deEmpresa = (e) => !R.empresa || (e.empresa || EMPRESA_DEF) === R.empresa;
  function selEmpresa() {
    const todas = [...new Set((R.datos.empleados || []).map((e) => e.empresa || EMPRESA_DEF))].sort();
    if (todas.length < 2) return '';
    if (R.empresa && !todas.includes(R.empresa)) R.empresa = '';
    return `<div class="quick" role="group" aria-label="Empresa"><button class="qbtn" type="button" data-rh-empresa="" aria-pressed="${!R.empresa}">Ambas</button>${todas.map((x) => `<button class="qbtn" type="button" data-rh-empresa="${esc(x)}" aria-pressed="${R.empresa === x}">${esc(x.replace(/ S\.A\.S\.?$/i, ''))}</button>`).join('')}</div>`;
  }
  const sufijoEmp = () => (R.empresa ? ' ' + R.empresa.replace(/ S\.A\.S\.?$/i, '') : '');

  // ---------- datos ----------
  function base() { return { param: { ...PARAM_DEF }, empleados: [], periodos: {}, cambios: [] }; }
  async function leer() {
    const f = await GH.leer(R_RRHH);
    R.sha = f ? f.sha : null;
    R.datos = f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : base();
    const d = R.datos;
    d.param = { ...PARAM_DEF, ...(d.param || {}), rec: { ...PARAM_DEF.rec, ...((d.param || {}).rec || {}) }, arl: { ...PARAM_DEF.arl, ...((d.param || {}).arl || {}) } };
    d.empleados = d.empleados || []; d.periodos = d.periodos || {}; d.cambios = d.cambios || [];
    d.documentos = d.documentos || []; d.suspensiones = d.suspensiones || []; d.certificados = d.certificados || [];
    R.leido = Date.now();
  }
  async function mutar(fn) {
    for (let i = 0; i < 4; i++) {
      await leer();
      if (fn(R.datos) === false) return false;
      try { R.sha = await GH.escribir(R_RRHH, await Cripto.cifrarJSON(A.maestra, R.datos), R.sha); return true; }
      catch (e) { if (i === 3) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }
  const quien = (id) => (id === A.uid ? (((A.conf.usuarios || {})[id] || {}).nombre || 'Tú') : personName(id));
  function anotar(d, c) { d.cambios.push({ en: new Date().toISOString(), por: A.uid, ...c }); if (d.cambios.length > 3000) d.cambios = d.cambios.slice(-3000); }

  // ---------- fechas y quincenas ----------
  const hoy = () => todayISO();
  const mesActual = () => hoy().slice(0, 7);
  const claveQ = (mes, q) => `${mes}-Q${q}`;
  const nombreMes = (mes) => { const [y, m] = mes.split('-').map(Number); const s = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 15)); return s.charAt(0).toUpperCase() + s.slice(1); };
  const nombreQ = (mes, q) => `${q === 1 ? '1 al 15' : '16 al 30'} de ${nombreMes(mes).toLowerCase()}`;
  const activo = (e) => !e.retiro || e.retiro >= hoy();
  // Días de la quincena según ingreso y retiro (mes comercial de 30 días)
  function diasBase(e, mes, q) {
    const ini = q === 1 ? 1 : 16, fin = q === 1 ? 15 : 30;
    let desde = ini, hasta = fin;
    if (e.ingreso) { if (e.ingreso.slice(0, 7) > mes) return 0; if (e.ingreso.slice(0, 7) === mes) desde = Math.max(ini, Math.min(30, Number(e.ingreso.slice(8)))); }
    if (e.retiro) { if (e.retiro.slice(0, 7) < mes) return 0; if (e.retiro.slice(0, 7) === mes) hasta = Math.min(fin, Math.min(30, Number(e.retiro.slice(8)))); }
    return Math.max(0, hasta - desde + 1);
  }
  // Empleados de una quincena: si está cerrada, los que quedaron guardados; si no, los que tienen días
  function empleadosDe(mes, q) {
    const p = R.datos.periodos[claveQ(mes, q)];
    if (p && p.estado === 'cerrado' && p.snap) return Object.values(p.snap);
    return R.datos.empleados.filter((e) => diasBase(e, mes, q) > 0);
  }
  function filaDe(e, mes, q) {
    const p = R.datos.periodos[claveQ(mes, q)] || {};
    const f = (p.filas || {})[e.id] || {};
    const out = { dias: diasBase(e, mes, q) };
    for (const [k] of [...DIAS, ...HORAS, ...DINERO]) if (k !== 'dias') out[k] = 0;
    return { ...out, ...f };
  }

  // ---------- cálculo (igual al Excel de nómina) ----------
  function calcular(e, f) {
    const P = R.datos.param, sal = Number(e.salario) || 0;
    const n = (k) => Number(f[k]) || 0;
    const diasTrab = Math.max(0, n('dias') - n('inc') - n('vac') - n('lr') - n('lnr') - n('sus'));
    const dia = sal / 30, hora = sal / (P.horasMes || 210);
    const salario = dia * diasTrab, vac = dia * n('vac'), lr = dia * n('lr');
    const inc = Math.max(dia * P.incapacidadPct / 100, P.smmlv / 30) * n('inc');
    // Valor de cada tipo de hora extra o recargo, por separado (para la nómina y los desprendibles)
    const heTipos = {
      hed: hora * n('hed') * (1 + P.rec.hed / 100), hen: hora * n('hen') * (1 + P.rec.hen / 100),
      hedf: hora * n('hedf') * (1 + P.rec.hedf / 100), henf: hora * n('henf') * (1 + P.rec.henf / 100),
      rn: hora * n('rn') * P.rec.rn / 100, rdf: hora * n('rdf') * P.rec.rdf / 100,
    };
    const he = Object.values(heTipos).reduce((s, v) => s + v, 0);
    const aux = e.aux !== false && sal <= 2 * P.smmlv ? (P.aux / 30) * diasTrab : 0;
    const ibc = salario + vac + lr + inc + he;
    const devengado = ibc + aux + n('otros');
    const salud = Math.round(ibc * P.saludEmp / 100), pension = Math.round(ibc * P.pensionEmp / 100);
    const fsp = sal >= 4 * P.smmlv ? Math.round(ibc * 0.01) : 0;
    // Como en el Excel: el total se redondea una sola vez (no la suma de valores ya redondeados)
    const deducciones = Math.round(ibc * (P.saludEmp + P.pensionEmp) / 100 + (sal >= 4 * P.smmlv ? ibc * 0.01 : 0)) + n('prestamos') + n('otrasDed');
    return { diasTrab, salario: Math.round(salario), vac: Math.round(vac), lr: Math.round(lr), inc: Math.round(inc), he: Math.round(he),
      heTipos: Object.fromEntries(Object.entries(heTipos).map(([k, v]) => [k, Math.round(v)])), aux: Math.round(aux), otros: n('otros'),
      ibc: Math.round(ibc), ibcX: ibc, devengado: Math.round(devengado), salud, pension, fsp, prestamos: n('prestamos'), otrasDed: n('otrasDed'), deducciones, neto: Math.round(devengado) - deducciones };
  }
  const arriba100 = (v) => Math.ceil(v / 100) * 100;
  // Planilla del mes: suma las dos quincenas
  function planillaMes(mes) {
    const P = R.datos.param, porEmp = new Map();
    for (const q of [1, 2]) for (const e of empleadosDe(mes, q)) {
      const f = filaDe(e, mes, q), c = calcular(e, f);
      const x = porEmp.get(e.cedula || e.id) || { e, dias: [0, 0], ibc: [0, 0], inc: 0, vac: 0, lr: 0, lnr: 0, sus: 0, he: 0 };
      x.dias[q - 1] = Math.max(0, (Number(f.dias) || 0) - (Number(f.lnr) || 0) - (Number(f.sus) || 0)); x.ibc[q - 1] = c.ibc; x.ibcX = (x.ibcX || 0) + c.ibcX;
      x.inc += Number(f.inc) || 0; x.vac += Number(f.vac) || 0; x.lr += Number(f.lr) || 0; x.lnr += Number(f.lnr) || 0; x.sus += Number(f.sus) || 0; x.he += c.he;
      // Fechas de las novedades de cada quincena (para la planilla de Aportes)
      x.fechas = x.fechas || {};
      for (const k of ['inc', 'vac', 'lr', 'lnr']) if (Number(f[k]) > 0) { const r = (f.fechas || {})[k]; (x.fechas[k] = x.fechas[k] || []).push(r ? { ...r, q } : { q, sin: true }); }
      if (Number(f.sus) > 0 && !x.susQ) x.susQ = q;
      porEmp.set(e.cedula || e.id, x);
    }
    return [...porEmp.values()].map((x) => {
      const e = x.e, sal = Number(e.salario) || 0, dias = Math.min(30, x.dias[0] + x.dias[1]);
      // IBC del mes: se suma sin redondear cada quincena (ej. 875.452,5 × 2 = 1.750.905, como liquida el operador)
      const ibc = Math.max(Math.round(x.ibcX || x.ibc[0] + x.ibc[1]), Math.round(P.smmlv / 30 * dias));
      const exon = P.exonerado && sal < 10 * P.smmlv;
      const pension = arriba100(ibc * P.pension / 100);
      const salud = arriba100(ibc * (exon ? P.saludEmp : P.saludEmp + P.saludEmpresa) / 100);
      const arl = arriba100(ibc * (P.arl[e.riesgo || 1] || 0) / 100);
      const ccf = arriba100(ibc * P.ccf / 100);
      const sena = exon ? 0 : arriba100(ibc * P.sena / 100), icbf = exon ? 0 : arriba100(ibc * P.icbf / 100);
      const total = pension + salud + arl + ccf + sena + icbf;
      const descontado = Math.round(ibc * (P.pensionEmp + P.saludEmp) / 100);
      const ing = e.ingreso && e.ingreso.slice(0, 7) === mes ? e.ingreso : '', ret = e.retiro && e.retiro.slice(0, 7) === mes ? e.retiro : '';
      return { e, diasQ1: x.dias[0], diasQ2: x.dias[1], dias, ibcQ1: x.ibc[0], ibcQ2: x.ibc[1], ibc, pension, salud, arl, ccf, sena, icbf, total, descontado, empresa: total - descontado,
        inc: x.inc, vac: x.vac, lr: x.lr, lnr: x.lnr, sus: x.sus, he: x.he, ing, ret, fechas: x.fechas || {} };
    });
  }

  // ---------- libro de vacaciones ----------
  // Días de vacaciones causados por ley: 15 días por cada 365 días calendario trabajados (CST art. 186).
  const diasCalendario = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5));
  function vacDe(e) {
    // El corte es por empleado (e.vacCorte): solo lo tiene quien se encontró por nombre al importar un libro.
    // Si nunca se le importó un saldo inicial (no estaba en el Excel, como un empleado nuevo), no hay corte y se
    // cuenta todo lo que ya tenga registrado en "Registrar novedad" desde siempre, para no perder esos días.
    // (Compatibilidad con la primera importación, que solo guardó el corte global): si el empleado ya tiene
    // saldo inicial pero no corte propio, se usa el corte global de esa importación.
    const corte = e.vacCorte || (Object.prototype.hasOwnProperty.call(e, 'vacIni') ? (R.datos.param.vacCorte || '') : '');
    const diasTrab = e.ingreso ? diasCalendario(e.ingreso, hoy()) : 0;
    const causados = Math.round(diasTrab * 15 / 365 * 10) / 10;
    const corteClave = corte ? claveQ(corte.slice(0, 7), Number(corte.slice(8)) <= 15 ? 1 : 2) : '';
    let auto = 0;
    for (const [clave, p] of Object.entries(R.datos.periodos)) {
      if (corteClave && clave <= corteClave) continue;
      auto += Number((p.filas || {})[e.id]?.vac) || 0;
    }
    const tomados = Math.round(((Number(e.vacIni) || 0) + auto) * 10) / 10;
    const pendientes = Math.round((causados - tomados) * 10) / 10;
    return { diasTrab, causados, tomados, pendientes };
  }
  function renderVacaciones() {
    const d = R.datos;
    if (!d.empleados.length) { $('#rh-cuerpo').innerHTML = sinEmpleados(); return; }
    const corte = d.param.vacCorte || '';
    const activos = d.empleados.filter(deEmpresa).filter(activo).sort((a, b) => String(a.empresa).localeCompare(String(b.empresa)) || String(a.nombre).localeCompare(String(b.nombre)));
    const grupos = [...new Set(activos.map((e) => e.empresa || EMPRESA_DEF))];
    const fila = (e) => { const v = vacDe(e); return `<tr><td><span class="emp">${esc(e.nombre)}</span></td><td>${esc(fmtDate(e.ingreso))}</td><td class="n">${v.diasTrab}</td><td class="n">${v.causados.toFixed(1)}</td><td class="n">${v.tomados.toFixed(1)}</td><td class="n${v.pendientes < 0 ? ' neg' : ''}">${v.pendientes.toFixed(1)}</td></tr>`; };
    const tabla = (lista) => `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Empleado</th><th>Ingreso</th><th class="n">Días trabajados</th><th class="n">Días de vacaciones</th><th class="n">Días tomados</th><th class="n">Días pendientes</th></tr></thead><tbody>${lista.map(fila).join('')}</tbody></table></div>`;
    $('#rh-cuerpo').innerHTML = `
      <div class="rh-barra"><div class="grupo">${selEmpresa()}</div><div class="grupo">${A.isAdmin ? '<button class="btn" type="button" data-rh="imp-vac">Importar libro de vacaciones</button>' : ''}<button class="btn" type="button" data-rh="xls-vac">Descargar Excel</button></div></div>
      ${guia(`💡 Días de vacaciones = días trabajados (desde el ingreso hasta hoy) × 15 ÷ 365. Días tomados se suma solo cada vez que registras una vacación en <b>Registrar novedad</b>${corte ? `, contando desde el ${esc(fmtDate(corte))}, cuando se cargó el último libro` : ''}.`)}
      ${!activos.length ? '<div class="empty"><p>No hay empleados activos.</p></div>'
        : (grupos.length > 1 && !R.empresa ? grupos.map((g) => `<h3 class="rh-empresa">${esc(g)}</h3>${tabla(activos.filter((e) => (e.empresa || EMPRESA_DEF) === g))}`).join('') : tabla(activos))}`;
  }
  function excelVacaciones() {
    const grupos = [...new Set(R.datos.empleados.filter(activo).map((e) => e.empresa || EMPRESA_DEF))].sort();
    const out = [['LIBRO DE VACACIONES'], []];
    for (const g of grupos) {
      const lista = R.datos.empleados.filter(activo).filter((e) => (e.empresa || EMPRESA_DEF) === g).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
      if (!lista.length) continue;
      out.push([`VACACIONES ${g.replace(/ S\.A\.S\.?$/i, '').toUpperCase()}`]);
      out.push(['NOMBRES', 'FECHA DE INGRESO', 'FECHA FINAL', 'DIAS TRABAJADOS', 'DIAS DE VACACIONES', 'DIAS TOMADOS DE VACACIONES', 'DIAS PENDIENTES']);
      for (const e of lista) { const v = vacDe(e); out.push([e.nombre, e.ingreso || '', hoy(), v.diasTrab, v.causados, v.tomados, v.pendientes]); }
      out.push([]);
    }
    libro([{ titulo: 'Vacaciones', filas: out, anchos: [26, 14, 12, 14, 16, 24, 14] }], `Libro de vacaciones ${hoy()}.xlsx`);
  }

  // ---------- liquidaciones: prima de servicios, cesantías e intereses ----------
  // Base = salario fijo + auxilio de transporte (arts. 249 y 306 CST). No se promedian horas extra, comisiones
  // ni otros pagos variables: solo lo fijo. Días: los mismos de la nómina (diasBase por quincena), restando
  // licencia no remunerada y suspensión (no causan prestaciones); incapacidad, licencia remunerada y
  // vacaciones sí cuentan, igual que en el IBC.
  function diasPrestacionesDe(e, meses, anio) {
    let total = 0;
    for (const m of meses) {
      const mes = `${anio}-${pad2(m)}`;
      for (const q of [1, 2]) {
        const base = diasBase(e, mes, q);
        if (base <= 0) continue;
        const f = filaDe(e, mes, q);
        total += Math.max(0, base - (Number(f.lnr) || 0) - (Number(f.sus) || 0));
      }
    }
    return total;
  }
  function rangoSemestre(periodo) {
    const [y, s] = periodo.split('-'), anio = Number(y);
    return s === '1' ? { anio, meses: [1, 2, 3, 4, 5, 6], desde: `${anio}-01-01`, hasta: `${anio}-06-30` }
      : { anio, meses: [7, 8, 9, 10, 11, 12], desde: `${anio}-07-01`, hasta: `${anio}-12-31` };
  }
  // Semestres disponibles (desde el ingreso más antiguo hasta el semestre actual), del más reciente al más viejo
  function periodosLiq() {
    const anioActual = Number(hoy().slice(0, 4)), semActual = Number(hoy().slice(5, 7)) <= 6 ? 1 : 2;
    const ingresos = R.datos.empleados.map((e) => Number((e.ingreso || hoy()).slice(0, 4))).filter(Boolean);
    const minA = Math.min(anioActual, ...(ingresos.length ? ingresos : [anioActual]));
    const out = [];
    for (let y = minA; y <= anioActual; y++) for (const s of [1, 2]) { if (y === anioActual && s > semActual) continue; out.push(`${y}-${s}`); }
    return out.reverse();
  }
  function baseLiq(e) {
    const sal = Number(e.salario) || 0, P = R.datos.param;
    return sal + (e.aux !== false && sal <= 2 * P.smmlv ? P.aux : 0);
  }
  function liqDe(e, periodo) {
    const { anio, meses } = rangoSemestre(periodo);
    const dias = diasPrestacionesDe(e, meses, anio);
    const base = baseLiq(e);
    const prima = Math.round(base * dias / 360);
    // Cesantías e intereses se calculan siempre con el año completo (son anuales), aunque se esté viendo un semestre.
    const diasAnio = diasPrestacionesDe(e, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], anio);
    const cesantias = Math.round(base * diasAnio / 360);
    const intereses = Math.round(cesantias * diasAnio / 360 * 0.12);
    return { dias, base, prima, diasAnio, cesantias, intereses };
  }
  function liqOpciones() {
    const periodosSem = periodosLiq();
    const anios = [...new Set(periodosSem.map((p) => p.split('-')[0]))];
    return { periodosSem, anios };
  }
  function liqLabel(p) { return R.liqTipo === 'prima' ? `${p.endsWith('-1') ? '1er' : '2do'} semestre ${p.split('-')[0]}` : p; }
  function renderLiquidaciones() {
    const d = R.datos;
    if (!d.empleados.length) { $('#rh-cuerpo').innerHTML = sinEmpleados(); return; }
    if (!R.liqTipo) R.liqTipo = 'prima';
    const { periodosSem, anios } = liqOpciones(), opciones = R.liqTipo === 'prima' ? periodosSem : anios;
    if (!R.liqPeriodo || !opciones.includes(R.liqPeriodo)) R.liqPeriodo = opciones[0];
    const periodo = R.liqTipo === 'prima' ? R.liqPeriodo : `${R.liqPeriodo}-2`;
    const { desde, hasta } = rangoSemestre(periodo);
    const lista = d.empleados.filter(deEmpresa).filter(activo).map((e) => ({ e, L: liqDe(e, periodo) })).filter((x) => (R.liqTipo === 'prima' ? x.L.dias > 0 : x.L.diasAnio > 0))
      .sort((a, b) => String(a.e.empresa).localeCompare(String(b.e.empresa)) || String(a.e.nombre).localeCompare(String(b.e.nombre)));
    const cols = R.liqTipo === 'prima'
      ? ['Empleado', 'Ingreso', 'Días del semestre', 'Base (salario + aux.)', 'Prima a pagar']
      : ['Empleado', 'Ingreso', 'Días del año', 'Base (salario + aux.)', 'Cesantías causadas', 'Intereses (12 %, referencia)'];
    const fila = (e, L) => R.liqTipo === 'prima'
      ? `<tr><td><span class="emp">${esc(e.nombre)}</span></td><td>${esc(fmtDate(e.ingreso))}</td><td class="n">${L.dias}</td><td class="n">${fmt(L.base)}</td><td class="n"><b>${fmt(L.prima)}</b></td></tr>`
      : `<tr><td><span class="emp">${esc(e.nombre)}</span></td><td>${esc(fmtDate(e.ingreso))}</td><td class="n">${L.diasAnio}</td><td class="n">${fmt(L.base)}</td><td class="n"><b>${fmt(L.cesantias)}</b></td><td class="n">${fmt(L.intereses)}</td></tr>`;
    const totPrincipal = lista.reduce((s, x) => s + (R.liqTipo === 'prima' ? x.L.prima : x.L.cesantias), 0);
    const totIntereses = lista.reduce((s, x) => s + x.L.intereses, 0);
    $('#rh-cuerpo').innerHTML = `
      <div class="rh-barra"><div class="grupo">${selEmpresa()}
        <div class="quick" role="group" aria-label="Tipo"><button class="qbtn" type="button" data-rh-liqtipo="prima" aria-pressed="${R.liqTipo === 'prima'}">Prima de servicios</button><button class="qbtn" type="button" data-rh-liqtipo="cesantias" aria-pressed="${R.liqTipo === 'cesantias'}">Cesantías</button></div>
        <div class="field"><label for="rh-liqperiodo">${R.liqTipo === 'prima' ? 'Semestre' : 'Año'}</label><select id="rh-liqperiodo">${opciones.map((p) => `<option value="${esc(p)}"${p === R.liqPeriodo ? ' selected' : ''}>${esc(liqLabel(p))}</option>`).join('')}</select></div>
      </div><div class="grupo"><button class="btn" type="button" data-rh="xls-liq">Descargar Excel</button></div></div>
      ${guia(R.liqTipo === 'prima'
        ? `💡 Prima = (salario + auxilio de transporte) × días trabajados del semestre (${esc(fmtDate(desde))} al ${esc(fmtDate(hasta))}) ÷ 360 (art. 306 CST). Se paga antes del 20 de diciembre (o 30 de junio). Solo salen los empleados activos.`
        : `💡 Cesantías = (salario + auxilio de transporte) × días trabajados en el año ÷ 360 (art. 249 CST); se consignan al fondo antes del 14 de febrero. Intereses = cesantías × días ÷ 360 × 12 % (Ley 52 de 1975); se pagan directo al trabajador antes del 31 de enero. Solo salen los empleados activos.`)}
      ${!lista.length ? '<div class="empty"><p>Nadie tuvo días en este periodo.</p></div>' : `
      <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr>${cols.map((c, i) => `<th${i >= 2 ? ' class="n"' : ''}>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${lista.map((x) => fila(x.e, x.L)).join('')}</tbody>
        <tfoot><tr class="tot">${R.liqTipo === 'prima' ? `<td colspan="4">Total</td><td class="n">${fmt(totPrincipal)}</td>` : `<td colspan="4">Total</td><td class="n">${fmt(totPrincipal)}</td><td class="n">${fmt(totIntereses)}</td>`}</tr></tfoot>
      </table></div>`}`;
  }
  function excelLiquidaciones() {
    const { periodosSem, anios } = liqOpciones();
    const periodoSel = R.liqTipo === 'prima' ? (R.liqPeriodo || periodosSem[0]) : (R.liqPeriodo || anios[0]);
    const periodo = R.liqTipo === 'prima' ? periodoSel : `${periodoSel}-2`;
    const grupos = [...new Set(R.datos.empleados.map((e) => e.empresa || EMPRESA_DEF))].sort();
    const titulo = R.liqTipo === 'prima' ? `PRIMA DE SERVICIOS — ${liqLabel(periodoSel).toUpperCase()}` : `CESANTÍAS E INTERESES — ${periodoSel}`;
    const out = [[titulo], []];
    for (const g of grupos) {
      const lista = R.datos.empleados.filter((e) => (e.empresa || EMPRESA_DEF) === g).filter(activo).map((e) => ({ e, L: liqDe(e, periodo) }))
        .filter((x) => (R.liqTipo === 'prima' ? x.L.dias > 0 : x.L.diasAnio > 0)).sort((a, b) => String(a.e.nombre).localeCompare(String(b.e.nombre)));
      if (!lista.length) continue;
      out.push([g.replace(/ S\.A\.S\.?$/i, '').toUpperCase()]);
      out.push(R.liqTipo === 'prima'
        ? ['NOMBRE', 'INGRESO', 'DIAS DEL SEMESTRE', 'BASE', 'PRIMA']
        : ['NOMBRE', 'INGRESO', 'DIAS DEL AÑO', 'BASE', 'CESANTIAS', 'INTERESES']);
      for (const { e, L } of lista) out.push(R.liqTipo === 'prima' ? [e.nombre, e.ingreso || '', L.dias, L.base, L.prima] : [e.nombre, e.ingreso || '', L.diasAnio, L.base, L.cesantias, L.intereses]);
      out.push([]);
    }
    const nombreArch = R.liqTipo === 'prima' ? `Prima de servicios ${periodoSel}` : `Cesantías ${periodoSel}`;
    libro([{ titulo: titulo.slice(0, 31), filas: out, anchos: [32, 14, 16, 16, 16, 26], pesos: [3, 4, 5] }], `${nombreArch} ${hoy()}.xlsx`);
  }

  // ---------- desprendibles de pago (PDF con el logo de ODESA) ----------
  const HE_NOMBRE = { hed: 'Horas extra diurnas', hen: 'Horas extra nocturnas', rn: 'Recargo nocturno', rdf: 'Recargo dominical o festivo', hedf: 'Horas extra dom/fest diurnas', henf: 'Horas extra dom/fest nocturnas' };
  function filaDesp(tit, cant, valor) { return `<tr><td>${esc(tit)}</td><td class="n">${cant || ''}</td><td class="n">${fmt(valor)}</td></tr>`; }
  function desprendibleHTML(e, mes, q, primero) {
    const f = filaDe(e, mes, q), c = calcular(e, f);
    const ingresos = [filaDesp('Sueldo', c.diasTrab, c.salario)];
    if (c.aux) ingresos.push(filaDesp('Auxilio de transporte', c.diasTrab, c.aux));
    if (c.otros) ingresos.push(filaDesp('Bonificación o auxilio no constitutivo de salario', '', c.otros));
    for (const [k, nom] of Object.entries(HE_NOMBRE)) if (c.heTipos[k]) ingresos.push(filaDesp(nom, Number(f[k]) || 0, c.heTipos[k]));
    if (c.vac) ingresos.push(filaDesp('Vacaciones', Number(f.vac) || 0, c.vac));
    if (c.lr) ingresos.push(filaDesp('Licencia remunerada', Number(f.lr) || 0, c.lr));
    if (c.inc) ingresos.push(filaDesp('Incapacidad', Number(f.inc) || 0, c.inc));
    const deducciones = [filaDesp('Salud (4 %)', c.diasTrab, c.salud), filaDesp('Pensión (4 %)', c.diasTrab, c.pension + c.fsp)];
    if (c.prestamos) deducciones.push(filaDesp('Préstamos', '', c.prestamos));
    if (c.otrasDed) deducciones.push(filaDesp('Otras deducciones', '', c.otrasDed));
    return `<div class="desp${primero ? '' : ' salto'}">
      <h2>${esc(e.nombre)} — Comprobante de nómina</h2>
      <table><tbody>
        <tr><td style="width:32%"><b>Período de pago</b></td><td>${esc(nombreQ(mes, q))}</td></tr>
        <tr><td><b>Identificación</b></td><td>C.C. ${esc(e.cedula || '—')}</td></tr>
        <tr><td><b>Cargo</b></td><td>${esc(e.cargo || '—')}</td></tr>
        <tr><td><b>Salario básico</b></td><td>${fmt(e.salario)}</td></tr>
        <tr><td><b>Tipo de vinculación</b></td><td>Nómina</td></tr>
      </tbody></table>
      <div style="display:flex;gap:16px;align-items:flex-start">
        <table style="flex:1"><thead><tr class="sec"><td colspan="3">Ingresos</td></tr><tr><th>Concepto</th><th class="n">Cant.</th><th class="n">Valor</th></tr></thead>
          <tbody>${ingresos.join('')}<tr class="tot"><td>Total ingresos</td><td></td><td class="n">${fmt(c.devengado)}</td></tr></tbody></table>
        <table style="flex:1"><thead><tr class="sec"><td colspan="3">Deducciones</td></tr><tr><th>Concepto</th><th class="n">Cant.</th><th class="n">Valor</th></tr></thead>
          <tbody>${deducciones.join('')}<tr class="tot"><td>Total deducciones</td><td></td><td class="n">${fmt(c.deducciones)}</td></tr></tbody></table>
      </div>
      <p class="frase" style="margin-top:10px"><span>Neto a pagar</span><b class="n">${fmt(c.neto)}</b></p>
      <div style="margin-top:34px">______________________________<br>${esc(e.nombre)}<br><span class="sub">Recibí conforme</span></div>
    </div>`;
  }
  // Listado de todos los que tienen vacaciones con fechas en el mes (las dos quincenas), para repartir o archivar
  function listadoVacacionesPDF() {
    const vistos = new Set(), filas = [];
    for (const q of [1, 2]) for (const e of empleadosDe(R.mes, q).filter(deEmpresa)) {
      const f = filaDe(e, R.mes, q), r = (f.fechas || {}).vac;
      if (!(Number(f.vac) > 0 && r && r.ini)) continue;
      const k = e.id + '|' + r.ini + '|' + r.fin; if (vistos.has(k)) continue; vistos.add(k);
      filas.push({ e, r });
    }
    if (!filas.length) return toast('No hay vacaciones con fechas registradas en este mes.');
    filas.sort((a, b) => a.r.ini.localeCompare(b.r.ini) || String(a.e.nombre).localeCompare(String(b.e.nombre)));
    const cuerpo = `<table><thead><tr><th>Empleado</th><th>Cédula</th><th>Desde</th><th>Hasta</th><th>Reintegro</th></tr></thead><tbody>
      ${filas.map((x) => `<tr><td>${esc(x.e.nombre)}</td><td>${esc(x.e.cedula || '—')}</td><td>${esc(fmtDate(x.r.ini))}</td><td>${esc(fmtDate(x.r.fin))}</td><td>${x.r.reintegro ? esc(fmtDate(x.r.reintegro)) : '—'}</td></tr>`).join('')}
      </tbody></table>`;
    window.InformePDF.abrir({ titulo: 'Listado de vacaciones', subtitulo: [R.empresa || EMPRESA_DEF, nombreMes(R.mes)], cuerpo, archivo: `Listado de vacaciones ${nombreMes(R.mes)}` });
  }
  function descargarDesprendibles() {
    const emps = empleadosDe(R.mes, R.q).filter(deEmpresa).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    if (!emps.length) return toast('No hay nadie con días en esta quincena.');
    const cuerpo = emps.map((e, i) => desprendibleHTML(e, R.mes, R.q, i === 0)).join('');
    window.InformePDF.abrir({ titulo: 'Comprobantes de nómina', subtitulo: [R.empresa || EMPRESA_DEF, 'Quincena del ' + nombreQ(R.mes, R.q)], cuerpo, archivo: `Desprendibles ${nombreQ(R.mes, R.q)}` });
  }

  // ---------- pantalla ----------
  async function abrir() {
    if (R.cargando) return;
    if (!R.mes) { const d = new Date(); R.mes = mesActual(); R.q = d.getDate() <= 15 ? 1 : 2; R.mesPla = mesActual(); }
    R.cargando = true;
    $('#rh-cuerpo').innerHTML = '<div class="empty"><h3>Cargando…</h3></div>';
    try { await leer(); render(); }
    catch (e) { $('#rh-cuerpo').innerHTML = `<div class="empty"><h3>No se pudo cargar</h3><p>${esc(msgGitHub(e))}</p></div>`; }
    R.cargando = false;
  }
  function render() {
    // Solo botones grandes: en el menú se ve "← Inicio"; dentro de cada sección, "← Volver al menú" y su título
    const enMenu = R.tab === 'menu';
    $('#rh-volver-inicio').hidden = !enMenu; $('#rh-volver-menu').hidden = enMenu;
    $('#rh-titulo').textContent = { menu: 'Recursos humanos', emp: 'Empleados', nom: 'Nómina quincenal', pla: 'Planilla de aportes', doc: 'Contratos y documentos', log: 'Historial de cambios', asis: 'Asistencia', vac: 'Libro de vacaciones', liq: 'Liquidaciones' }[R.tab] || 'Recursos humanos';
    if (!R.datos) return;
    if (R.tab === 'menu') renderMenu();
    else if (R.tab === 'emp') renderEmpleados();
    else if (R.tab === 'nom') renderNomina();
    else if (R.tab === 'pla') renderPlanilla();
    else if (R.tab === 'doc') renderContratos();
    else if (R.tab === 'asis') renderAsistencia();
    else if (R.tab === 'vac') renderVacaciones();
    else if (R.tab === 'liq') renderLiquidaciones();
    else renderCambios();
    pintarCampana();
  }
  function sinEmpleados() {
    return `<div class="empty"><h3>Aún no hay empleados</h3><p>${A.isAdmin ? 'Impórtalos desde el Excel de nómina o agrégalos uno por uno.' : 'Cuando la administradora cargue los empleados aparecerán aquí.'}</p>${A.isAdmin ? '<div class="top-actions"><button class="btn" type="button" data-rh="importar">Importar desde Excel</button><button class="btn primary" type="button" data-rh="nuevo">+ Agregar empleado</button></div>' : ''}</div>`;
  }

  // ---------- menú (pantalla de entrada, con botones grandes) ----------
  const ICONO = {
    emp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2c3 .2 5.5 2.6 5.5 5.8"/></svg>',
    nom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 14h3M8 17h6"/></svg>',
    pla: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>',
    cert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="5"/><path d="M8.5 12.5 7 21l5-2.5L17 21l-1.5-8.5"/></svg>',
    log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    asis: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M7 13h2M11 13h2M15 13h2M7 17h2M11 17h2"/></svg>',
    vac: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11c3-6 13-6 16 0"/><path d="M12 11v9M8 20h8"/><circle cx="12" cy="6" r="2.2"/></svg>',
    liq: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M9 9.5c0-1.4 1.3-2.5 3-2.5s3 .8 3 2-1.3 2-3 2-3 1-3 2.5 1.3 2.5 3 2.5 3-1.1 3-2.5"/></svg>',
  };
  const guia = (html) => `<p class="rh-guia">${html}</p>`;
  const quincenaHoy = () => ({ mes: mesActual(), q: Number(hoy().slice(8)) <= 15 ? 1 : 2 });
  const mesAnterior = (mes) => { const [y, m] = mes.split('-').map(Number); return `${m === 1 ? y - 1 : y}-${pad2(m === 1 ? 12 : m - 1)}`; };
  // Lo que falta en una quincena: fechas de novedades y memorandos de suspensión
  function pendientesQ(mes, q) {
    const clave = claveQ(mes, q), out = [];
    for (const e of empleadosDe(mes, q).filter(deEmpresa)) {
      const f = filaDe(e, mes, q);
      for (const k of Object.keys(NOV)) if (Number(f[k]) > 0 && !(f.fechas || {})[k]) out.push({ e, k, tipo: 'fechas', texto: `${e.nombre}: faltan las fechas de ${NOV[k].toLowerCase()}` });
      if (Number(f.sus) > 0 && !(R.datos.suspensiones || []).some((s) => s.empId === e.id && s.docId && (s.periodos || []).includes(clave))) out.push({ e, k: 'sus', tipo: 'memo', texto: `${e.nombre}: suspensión sin memorando` });
    }
    return out;
  }
  function renderMenu() {
    const d = R.datos;
    if (!d.empleados.length) { $('#rh-cuerpo').innerHTML = sinEmpleados(); return; }
    const todos = d.empleados.filter(deEmpresa), act = todos.filter(activo);
    const { mes, q } = quincenaHoy(), pq = d.periodos[claveQ(mes, q)] || {}, pend = pendientesQ(mes, q);
    const mesPla = mesAnterior(mes), pla = planillaMes(mesPla).filter((x) => deEmpresa(x.e)), totPla = pla.reduce((s, x) => s + x.total, 0);
    const venc = vencimientos().filter((v) => deEmpresa(v.e) && v.estado !== 'notificado' && v.estado !== 'ok'), contratos = vencimientos().filter((v) => deEmpresa(v.e));
    const ult = d.cambios[d.cambios.length - 1];
    const b = (ir, txt, prim) => `<button class="btn${prim ? ' primary' : ''}" type="button" data-rh-ir="${ir}">${txt}</button>`;
    const card = (cls, titulo, desc, dato, botones) => `<article class="rh-card ${cls}"><div class="rh-card-top"><span class="rh-ico" aria-hidden="true">${ICONO[cls]}</span><div><h3>${titulo}</h3><p>${desc}</p></div></div><p class="rh-card-dato">${dato}</p><div class="rh-card-acc">${botones}</div></article>`;
    $('#rh-cuerpo').innerHTML = `
      <div class="rh-barra"><div class="grupo">${selEmpresa()}</div></div>
      <section class="rh-menu">
        ${card('emp', 'Empleados', 'Datos personales, salario, afiliaciones (EPS, pensión, caja, ARL) y documentos de cada persona.',
          `<b>${act.length}</b> ${act.length === 1 ? 'activo' : 'activos'} · <b>${todos.length - act.length}</b> ${todos.length - act.length === 1 ? 'retirado' : 'retirados'}`,
          `${b('emp:activos', 'Activos', true)}${b('emp:retirados', 'Retirados')}${b('emp:todos', 'Todos')}${b('nuevo', '+ Agregar')}`)}
        ${card('nom', 'Nómina quincenal', 'Días, vacaciones, incapacidades, licencias, horas extra y lo que se paga a cada uno.',
          `Quincena del ${esc(nombreQ(mes, q))}: <b>${pq.estado === 'cerrado' ? 'cerrada' : 'abierta'}</b>${pend.length ? ` · <span class="rh-alerta">${pend.length} ${pend.length === 1 ? 'pendiente' : 'pendientes'}</span>` : ''}`,
          `${b('nom:hoy', 'Abrir quincena', true)}${b('novedad', 'Registrar novedad')}`)}
        ${card('pla', 'Planilla de aportes', 'Seguridad social del mes (pensión, salud, ARL, caja) y el archivo para subir a Aportes en Línea.',
          `${esc(nombreMes(mesPla))}: <b>${fmt(totPla)}</b> · ${pla.length} cotizantes`,
          `${b('pla:ant', 'Ver planilla', true)}${b('pla:archivo', 'Revisar y descargar archivo')}`)}
        ${card('vac', 'Libro de vacaciones', 'Días causados, tomados y pendientes de cada empleado. Se descuenta solo cuando registras una vacación en novedades.',
          `${act.length} ${act.length === 1 ? 'activo' : 'activos'}`,
          b('vac', 'Ver libro', true))}
        ${card('liq', 'Liquidaciones', 'Prima de servicios, cesantías e intereses de cada empleado, con los días reales de la nómina.',
          'Prima y cesantías por semestre o por año',
          b('liq', 'Ver liquidaciones', true))}
        ${card('doc', 'Contratos y documentos', 'Fechas de vencimiento, preavisos, cartas de terminación, memorandos y certificados.',
          venc.length ? `<span class="rh-alerta">🔔 ${venc.length} ${venc.length === 1 ? 'contrato por notificar' : 'contratos por notificar'}</span>` : `${contratos.length} ${contratos.length === 1 ? 'contrato' : 'contratos'} a término fijo · todo al día`,
          b('doc', 'Ver contratos', true))}
        ${card('cert', 'Certificados y soportes', 'Sube una vez el certificado de ARL, EPS, pensión, caja de un empleado, o la planilla pagada, y descárgalo cuando te lo pidan.',
          `${(d.certificados || []).length} ${(d.certificados || []).length === 1 ? 'archivo guardado' : 'archivos guardados'}`,
          '<button class="btn primary" type="button" data-rh="cert">Ver y subir</button>')}
        ${card('log', 'Historial de cambios', 'Quién cambió qué y cuándo, en empleados y en la nómina.',
          ult ? `Último: ${esc(quien(ult.por))}, ${esc(dtFmt.format(new Date(ult.en)))}` : 'Sin cambios todavía',
          b('log', 'Ver historial', true))}
        ${card('asis', 'Asistencia', 'Lo que marca cada persona en la app de asistencia: día por día, en qué obra estuvo y cuántas horas.',
          'Por mes o por el periodo que escojas',
          b('asis', 'Ver asistencia', true))}
      </section>
      <section class="rh-como">
        <h3>¿Cómo se hace cada mes?</h3>
        <ol>
          <li><b>Cada quincena, revisa los empleados.</b> Si alguien entró o salió, ponle la fecha de ingreso o retiro en su ficha. ${b('emp:activos', 'Ir a empleados')}</li>
          <li><b>Registra las novedades</b> (vacaciones, incapacidades, licencias, suspensiones) con sus fechas. ${b('novedad', 'Registrar novedad')}</li>
          <li><b>Revisa la nómina y ciérrala.</b> Los pasos de arriba de la nómina te dicen qué falta. ${b('nom:hoy', 'Abrir quincena')}</li>
          <li><b>A comienzo de mes, la planilla del mes anterior:</b> revisa y descarga el archivo, y súbelo en Aportes en Línea → Liquidaciones → Transmisión de Planilla Integrada Excel. ${b('pla:archivo', 'Revisar y descargar')}</li>
        </ol>
      </section>`;
  }

  // Empleados
  function renderEmpleados() {
    const d = R.datos, P = d.param;
    if (!d.empleados.length) { $('#rh-cuerpo').innerHTML = sinEmpleados(); return; }
    const lista = d.empleados.filter(deEmpresa).filter((e) => R.ver === 'todos' || (R.ver === 'activos' ? activo(e) : !activo(e)))
      .sort((a, b) => String(a.empresa).localeCompare(String(b.empresa)) || String(a.nombre).localeCompare(String(b.nombre)));
    const todos = d.empleados.filter(deEmpresa), act = todos.filter(activo);
    const nomina = act.reduce((s, e) => s + (Number(e.salario) || 0) + (e.aux !== false && e.salario <= 2 * P.smmlv ? P.aux : 0), 0);
    const empresas = [...new Set(lista.map((e) => e.empresa || EMPRESA_DEF))];
    $('#rh-cuerpo').innerHTML = `
      <section class="rep-sum">
        <div class="tile main"><span class="lbl">Empleados activos</span><span class="val">${act.length}</span><span>${[...new Set(act.map((e) => e.empresa || EMPRESA_DEF))].map((x) => `${esc(x)}: ${act.filter((e) => (e.empresa || EMPRESA_DEF) === x).length}`).join(' · ')}</span></div>
        <div class="tile"><span class="lbl">Nómina mensual</span><span class="val">${fmt(nomina)}</span><span>Salarios + auxilio de transporte</span></div>
        <div class="tile"><span class="lbl">Retirados</span><span class="val">${todos.length - act.length}</span></div>
      </section>
      <div class="rh-barra"><div class="grupo">${selEmpresa()}
        <div class="quick"><button class="qbtn" type="button" data-rh-ver="activos" aria-pressed="${R.ver === 'activos'}">Activos</button><button class="qbtn" type="button" data-rh-ver="retirados" aria-pressed="${R.ver === 'retirados'}">Retirados</button><button class="qbtn" type="button" data-rh-ver="todos" aria-pressed="${R.ver === 'todos'}">Todos</button></div>
      </div><div class="grupo">${A.isAdmin ? '<button class="btn" type="button" data-rh="importar">Importar desde Excel</button>' : ''}<button class="btn" type="button" data-rh="imp-pila">Importar planilla de Aportes</button><button class="btn" type="button" data-rh="xls-emp">Descargar Excel</button><button class="btn primary" type="button" data-rh="nuevo">+ Agregar empleado</button></div></div>
      ${guia('💡 Toca el nombre de una persona para ver o cambiar sus datos. Con los botones <b>Activos</b>, <b>Retirados</b> y <b>Todos</b> escoges a quién ver. En <b>Documentos</b> están sus contratos, cartas y certificados.')}
      ${empresas.map((emp) => {
        const es = lista.filter((e) => (e.empresa || EMPRESA_DEF) === emp);
        return `<h3 class="rh-empresa">${esc(emp)} · ${es.length}</h3><div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Empleado</th><th>Cargo</th><th class="n">Salario</th><th>Riesgo ARL</th><th>Ingreso</th><th>EPS / Pensión</th><th>Estado</th><th></th></tr></thead><tbody>
          ${es.map((e) => { const nd = d.documentos.filter((x) => x.empId === e.id).length; return `<tr class="click" data-rh-emp="${esc(e.id)}"><td><span class="emp">${esc(e.nombre)}</span><br><span class="sub">C.C. ${esc(e.cedula)}${e.contrato ? ' · ' + esc(e.contrato) : ''}${e.contratoFin && tipoDe(e) === 'fijo' ? ' hasta ' + esc(fmtDate(e.contratoFin)) : ''}</span></td><td>${esc(e.cargo || '—')}</td><td class="n">${fmt(e.salario)}</td><td>${['', 'I', 'II', 'III', 'IV', 'V'][e.riesgo || 1]}</td><td>${e.ingreso ? esc(fmtDate(e.ingreso)) : '—'}</td><td>${esc([e.eps, e.afp].filter(Boolean).join(' / ') || '—')}</td><td>${activo(e) ? '<span class="chip sg-ok">Activo</span>' : `<span class="chip sg-no">Retirado ${esc(fmtDate(e.retiro))}</span>`}</td><td class="acc"><button class="btn" type="button" data-rh-docs="${esc(e.id)}">Documentos${nd ? ` (${nd})` : ''}</button></td></tr>`; }).join('')}
          <tr class="tot"><td>Total</td><td></td><td class="n">${fmt(es.reduce((s, e) => s + (Number(e.salario) || 0), 0))}</td><td colspan="5"></td></tr>
        </tbody></table></div>`;
      }).join('') || '<div class="empty"><p>No hay empleados en esta lista.</p></div>'}`;
  }

  // Nómina quincenal
  function renderNomina() {
    const d = R.datos;
    if (!d.empleados.length) { $('#rh-cuerpo').innerHTML = sinEmpleados(); return; }
    const p = d.periodos[claveQ(R.mes, R.q)] || {};
    const cerrado = p.estado === 'cerrado';
    const emps = empleadosDe(R.mes, R.q).filter(deEmpresa);
    const empresas = [...new Set(emps.map((e) => e.empresa || EMPRESA_DEF))];
    const dis = cerrado ? ' disabled' : '';
    const modificados = new Set(d.cambios.filter((c) => c.periodo === claveQ(R.mes, R.q)).map((c) => c.empId + '|' + c.campo));
    const inp = (e, f, k, cls) => `<input class="rh-in ${cls || ''}${modificados.has(e.id + '|' + k) ? ' mod' : ''}" data-rh-in="${k}" data-rh-e="${esc(e.id)}" value="${esc(k === 'nota' ? (f.nota || '') : (Number(f[k]) || 0) ? (cls === 'din' ? Math.round(f[k]).toLocaleString('es-CO') : String(f[k]).replace('.', ',')) : '')}" inputmode="${k === 'nota' ? 'text' : 'decimal'}" placeholder="${k === 'nota' ? '' : '0'}" title="${esc(NOMBRE_CAMPO[k])}"${dis}>`;
    // Debajo de vacaciones / incapacidad / licencias: las fechas (o un aviso si faltan)
    const corta = (x) => `${Number(x.slice(8))}/${Number(x.slice(5, 7))}`;
    const fch = (e, f, k) => {
      if (!NOV[k] || !(Number(f[k]) > 0)) return '';
      const r = (f.fechas || {})[k];
      const txt = r ? (r.ini === r.fin ? corta(r.ini) : `${corta(r.ini)}–${corta(r.fin)}`) : 'Poner fechas';
      return `<button class="rh-fch${r ? '' : ' falta'}" type="button" data-rh-fechas="${esc(e.id)}|${k}" title="${r ? esc(rangoTxt(r)) + ' · tocar para cambiar' : 'Faltan las fechas para la planilla de Aportes'}"${dis}>${esc(txt)}</button>`;
    };
    let granTotal = { devengado: 0, deducciones: 0, neto: 0 };
    const bloques = empresas.map((emp) => {
      const es = emps.filter((e) => (e.empresa || EMPRESA_DEF) === emp).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
      const tot = { salario: 0, aux: 0, he: 0, otros: 0, devengado: 0, salud: 0, pension: 0, deducciones: 0, neto: 0, nov: 0 };
      const filas = es.map((e) => {
        const f = filaDe(e, R.mes, R.q), c = calcular(e, f);
        for (const k of Object.keys(tot)) if (k !== 'nov') tot[k] += c[k] || 0;
        tot.nov += c.vac + c.lr + c.inc;
        const nDet = (f.horasDet || []).length + (f.otrosDet || []).length;
        return `<tr><td><span class="emp">${esc(e.nombre)}</span><br><span class="sub">${esc(e.cargo || '')} · ${fmt(e.salario)}</span>${nDet ? `<br><button class="rh-link" type="button" data-rh-noveddet="${esc(e.id)}">Ver detalle de novedades (${nDet})</button>` : ''}</td>
          ${DIAS.map(([k]) => `<td class="n">${inp(e, f, k)}${fch(e, f, k)}</td>`).join('')}<td class="n"><b>${c.diasTrab}</b></td>
          ${HORAS.map(([k]) => `<td class="n">${inp(e, f, k)}</td>`).join('')}
          <td class="n">${inp(e, f, 'otros', 'din')}</td>
          <td class="n">${fmt(c.salario)}</td><td class="n">${fmt(c.vac + c.lr + c.inc)}</td><td class="n">${fmt(c.he)}</td><td class="n">${fmt(c.aux)}</td><td class="n"><b>${fmt(c.devengado)}</b></td>
          <td class="n">${fmt(c.salud)}</td><td class="n">${fmt(c.pension + c.fsp)}</td><td class="n">${inp(e, f, 'prestamos', 'din')}</td><td class="n">${inp(e, f, 'otrasDed', 'din')}</td><td class="n"><b>${fmt(c.neto)}</b></td>
          <td>${inp(e, f, 'nota', 'nota')}</td></tr>`;
      }).join('');
      granTotal.devengado += tot.devengado; granTotal.deducciones += tot.deducciones; granTotal.neto += tot.neto;
      return `<h3 class="rh-empresa">${esc(emp)} · ${es.length} ${es.length === 1 ? 'empleado' : 'empleados'}</h3><div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Empleado</th>
        ${DIAS.map(([k, l]) => `<th class="n">${l}${ayu(k)}</th>`).join('')}<th class="n">Días trab.${ayu('diasTrab')}</th>${HORAS.map(([, l], i) => `<th class="n">${l}${i === 0 ? ayu('horas') : ''}</th>`).join('')}<th class="n">Otros pagos${ayu('otros')}</th>
        <th class="n">Salario</th><th class="n">Vac/Lic/Inc</th><th class="n">Horas extra</th><th class="n">Aux. transp.</th><th class="n">Devengado</th><th class="n">Salud 4%</th><th class="n">Pensión 4%</th><th class="n">Préstamos${ayu('prestamos')}</th><th class="n">Otras deduc.${ayu('otrasDed')}</th><th class="n">Neto a pagar${ayu('neto')}</th><th>Nota</th></tr></thead><tbody>${filas}
        <tr class="tot"><td>Total</td><td colspan="${DIAS.length + 1 + HORAS.length}"></td><td class="n">${fmt(tot.otros)}</td><td class="n">${fmt(tot.salario)}</td><td class="n">${fmt(tot.nov)}</td><td class="n">${fmt(tot.he)}</td><td class="n">${fmt(tot.aux)}</td><td class="n">${fmt(tot.devengado)}</td><td class="n">${fmt(tot.salud)}</td><td class="n">${fmt(tot.pension)}</td><td colspan="2"></td><td class="n">${fmt(tot.neto)}</td><td></td></tr>
        </tbody></table></div>`;
    }).join('');
    $('#rh-cuerpo').innerHTML = `
      <div class="rh-barra"><div class="grupo">${selEmpresa()}
        <div class="field"><label for="rh-mes">Mes</label><input type="month" id="rh-mes" value="${esc(R.mes)}"></div>
        <div class="quick"><button class="qbtn" type="button" data-rh-q="1" aria-pressed="${R.q === 1}">1 al 15</button><button class="qbtn" type="button" data-rh-q="2" aria-pressed="${R.q === 2}">16 al 30</button></div>
        <span class="rh-estado ${cerrado ? 'cerrado' : 'borrador'}">${cerrado ? `Cerrada${p.cerradoPor ? ' por ' + esc(quien(p.cerradoPor)) : ''}` : 'Borrador · se puede modificar'}</span>
      </div><div class="grupo">${cerrado ? '' : '<button class="btn primary" type="button" data-rh-ir="novedad">+ Registrar novedad</button><button class="btn" type="button" data-rh="imp-q">Importar quincenas desde Excel</button>'}<button class="btn" type="button" data-rh-ir="desprendibles">Desprendibles (PDF)</button><button class="btn" type="button" data-rh="xls-nom">Descargar Excel</button><button class="btn" type="button" data-rh="vacpdf">Listado de vacaciones (PDF)</button>${A.isAdmin ? `<button class="btn" type="button" data-rh="pagarnomina">Pagar nómina</button>${cerrado ? '<button class="btn" type="button" data-rh="reabrir">Reabrir quincena</button>' : '<button class="btn" type="button" data-rh="cerrar">Cerrar quincena</button>'}` : ''}</div></div>
      ${pasosNomina(emps, p, cerrado)}
      ${guia(`💡 Para vacaciones, incapacidades, licencias o suspensiones usa <b>Registrar novedad</b>: preguntas sencillas y la app pone los días y las fechas. También puedes escribir directo en las casillas; cada cambio se guarda solo y queda en <b>Cambios</b> con tu nombre (las casillas en amarillo fueron modificadas). Toca los <b>?</b> para saber qué va en cada columna.`)}
      ${bloques || '<div class="empty"><p>No hay empleados con días en esta quincena.</p></div>'}
      <section class="rep-sum"><div class="tile main"><span class="lbl">Neto a pagar quincena</span><span class="val">${fmt(granTotal.neto)}</span><span>Devengado ${fmt(granTotal.devengado)} − deducciones ${fmt(granTotal.deducciones)}</span></div></section>`;
  }

  // Detalle de novedades de una quincena (horasDet/otrosDet), con opción de borrar una por una:
  // la quita del detalle y le resta su valor a la casilla agregada de la nómina (hed, otros, etc).
  function abrirNovedadDet(empId) {
    const emp = R.datos.empleados.find((x) => x.id === empId);
    $('#novdet-titulo').textContent = `Detalle de novedades · ${(emp && emp.nombre) || ''}`;
    pintarNovedadDet(empId);
    $('#dlg-novdet').showModal();
  }
  function pintarNovedadDet(empId) {
    const clave = claveQ(R.mes, R.q);
    const p = R.datos.periodos[clave] || {};
    const cerrado = p.estado === 'cerrado';
    const fila = (p.filas || {})[empId] || {};
    const horas = (fila.horasDet || []).map((x, i) => ({ ...x, i }));
    const otros = (fila.otrosDet || []).map((x, i) => ({ ...x, i }));
    const filaHoras = (x) => `<li><span>${esc(HE_NOMBRE[x.tipo] || x.tipo)} · ${esc(fmtDate(x.fecha))} · ${esc(x.desde)}–${esc(x.hasta)} · ${String(x.horas).replace('.', ',')} h</span>${cerrado ? '' : `<button class="btn sm danger" type="button" data-novdet-borrar="horas|${esc(empId)}|${x.i}">Eliminar</button>`}</li>`;
    const filaOtros = (x) => `<li><span>${fmt(x.valor)}${x.concepto ? ' · ' + esc(x.concepto) : ''}${x.cc ? ' · ' + esc(A.compras ? A.compras.ccTexto(x.cc) : x.cc) : ''}${x.dias && x.dias.length ? ' · ' + x.dias.length + ' día(s)' : ''}</span>${cerrado ? '' : `<button class="btn sm danger" type="button" data-novdet-borrar="otros|${esc(empId)}|${x.i}">Eliminar</button>`}</li>`;
    $('#novdet-lista').innerHTML = `
      ${cerrado ? '<p class="rep-note">Esta quincena ya está cerrada: no se puede borrar nada aquí. Reábrela primero si hace falta.</p>' : ''}
      <h3 class="rh-empresa">Horas extra y recargos</h3>
      ${horas.length ? `<ul class="rh-docs">${horas.map(filaHoras).join('')}</ul>` : '<p class="rep-note">Ninguna en esta quincena.</p>'}
      <h3 class="rh-empresa">Otros pagos (no salariales)</h3>
      ${otros.length ? `<ul class="rh-docs">${otros.map(filaOtros).join('')}</ul>` : '<p class="rep-note">Ninguno en esta quincena.</p>'}`;
  }
  async function borrarNovedadDet(grupo, empId, idx) {
    const clave = claveQ(R.mes, R.q);
    let msg = '';
    await mutar((d) => {
      const p = d.periodos[clave];
      if (!p || p.estado === 'cerrado') { msg = 'Esta quincena ya está cerrada.'; return false; }
      const fila = (p.filas || {})[empId];
      if (!fila) { msg = 'Ya no encontré esta novedad.'; return false; }
      if (grupo === 'horas') {
        const det = fila.horasDet || []; const item = det[idx];
        if (!item) { msg = 'Ya no encontré esta novedad.'; return false; }
        fila.horasDet = det.filter((_, j) => j !== idx);
        const antes = Number(fila[item.tipo]) || 0, despues = Math.max(0, Math.round((antes - item.horas) * 10) / 10);
        fila[item.tipo] = despues;
        anotar(d, { tipo: 'nomina', periodo: clave, empId, campo: item.tipo, antes, despues, nota: 'Eliminó una novedad de detalle' });
      } else {
        const det = fila.otrosDet || []; const item = det[idx];
        if (!item) { msg = 'Ya no encontré esta novedad.'; return false; }
        fila.otrosDet = det.filter((_, j) => j !== idx);
        const antes = Number(fila.otros) || 0, despues = Math.max(0, antes - item.valor);
        fila.otros = despues;
        anotar(d, { tipo: 'nomina', periodo: clave, empId, campo: 'otros', antes, despues, nota: 'Eliminó una novedad de detalle' });
      }
    });
    if (msg) { toast(msg); return; }
    pintarNovedadDet(empId);
    render();
    toast('Novedad eliminada.');
  }
  $('#dlg-novdet').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-novdet-borrar]'); if (!b) return;
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '¿Eliminar? Toca de nuevo'; return; }
    const [grupo, empId, idx] = b.dataset.novdetBorrar.split('|');
    borrarNovedadDet(grupo, empId, Number(idx));
  });

  // Pagar nómina: deja en cola un comprobante de egreso en Siigo (débito 25050501, crédito banco) y, para quienes
  // se pagan por Bancolombia, descarga el archivo de la Sucursal Virtual. No usa mutar() de R_RRHH: escribe aparte
  // en datos/siigo-envios.enc, igual que hace Cartera con el cobro conjunto.
  const R_ENVIOS = 'datos/siigo-envios.enc';
  function colaConEnvio(lista, envio) {
    const l = (lista || []).filter((x) => x.id !== envio.id);
    const vivos = l.filter((x) => x.estado === 'pendiente' || x.estado === 'enviando');
    const fin = l.filter((x) => !(x.estado === 'pendiente' || x.estado === 'enviando')).slice(0, 40);
    const keep = new Set([...vivos, ...fin]);
    return [envio, ...l.filter((x) => keep.has(x))];
  }
  async function mutarEnviosSiigo(fn) {
    for (let i = 0; i < 4; i++) {
      const f = await GH.leer(R_ENVIOS);
      const d = f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : { envios: [] };
      d.envios = d.envios || [];
      if (fn(d) === false) return false;
      try { await GH.escribir(R_ENVIOS, await Cripto.cifrarJSON(A.maestra, d), f ? f.sha : null); return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }
  const BANCO_CODIGO = [[/nequi/i, '1507'], [/davi/i, '1019'], [/bogot/i, '1001'], [/bbva/i, '1013'], [/occidente/i, '1023'], [/popular/i, '1002'], [/agrario/i, '1040'], [/caja social|bcsc/i, '1032'], [/bancolombia/i, '1007']];
  const codigoBanco = (nombre) => { for (const [re, cod] of BANCO_CODIGO) if (re.test(nombre || '')) return cod; return '1007'; };
  // Formato "FORMATOPAB" de Bancolombia (Sucursal Virtual Negocios → pago a beneficiarios por ACH)
  function generarExcelBancolombia(items, mes, q) {
    const ref = sinTilde(nombreQ(mes, q) || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const hoy = todayISO().split('-').reverse().join('/');
    const aoa = [
      ['NIT PAGADOR', 'TIPO DE PAGO', 'APLICACIÓN', 'SECUENCIA DE ENVÍO', 'NRO CUENTA A DEBITAR', 'TIPO DE CUENTA A DEBITAR', 'DESCRIPCIÓN DEL PAGO'],
      ['900409543', '225', 'I', 'A1', '54882052278', 'D', `Nomina ${ref}`.slice(0, 30)],
      ['Tipo Documento Beneficiario', 'Nit Beneficiario', 'Nombre Beneficiario', 'Tipo Transaccion', 'Código Banco', 'No Cuenta Beneficiario', 'Email', 'Documento Autorizado', 'Referencia', 'Celular Beneficiario', 'ValorTransaccion', 'Fecha de aplicación'],
    ];
    for (const x of items) aoa.push(['1', x.e.cedula, x.e.nombre, '', codigoBanco(x.e.banco), x.e.numeroCuenta, '', '', ref, '', String(x.neto), hoy]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'FORMATOPAB');
    XLSX.writeFile(wb, `Nomina_Bancolombia_${mes}_Q${q}.xlsx`);
  }
  let PAGONOM = { items: [] };
  function abrirPagoNomina() {
    const emps = empleadosDe(R.mes, R.q).filter(deEmpresa);
    PAGONOM.items = emps.map((e) => {
      const f = filaDe(e, R.mes, R.q), c = calcular(e, f);
      return { e, neto: Math.round(c.neto), sel: true };
    }).filter((x) => x.neto > 0);
    mostrarError('#pagonom-err', '');
    const b = $('#pagonom-go'); delete b.dataset.sure; b.disabled = false; b.textContent = 'Pagar seleccionados';
    pintarPagoNomina();
    $('#dlg-pagonom').showModal();
  }
  function pintarPagoNomina() {
    const total = PAGONOM.items.filter((x) => x.sel).reduce((s, x) => s + x.neto, 0);
    const MEDIO = { bancolombia: 'Bancolombia', efectivo: 'Efectivo', otro: 'Otro' };
    $('#pagonom-lista').innerHTML = `
      <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th></th><th>Empleado</th><th>Cómo se paga</th><th>Banco / cuenta</th><th class="n">Neto</th></tr></thead><tbody>
      ${PAGONOM.items.map((x) => {
        const falta = x.e.medioPago === 'bancolombia' && !(x.e.banco && x.e.tipoCuenta && x.e.numeroCuenta);
        return `<tr><td><input type="checkbox" data-pagonom-sel="${esc(x.e.id)}"${x.sel ? ' checked' : ''}></td><td>${esc(x.e.nombre)}</td><td>${esc(MEDIO[x.e.medioPago] || 'Sin definir')}</td><td>${falta ? '<span class="rh-alerta">Faltan datos bancarios</span>' : esc([x.e.banco, x.e.numeroCuenta].filter(Boolean).join(' · '))}</td><td class="n">${fmt(x.neto)}</td></tr>`;
      }).join('')}
      <tr class="tot"><td colspan="4">Total seleccionado</td><td class="n">${fmt(total)}</td></tr>
      </tbody></table></div>`;
  }
  $('#pagonom-lista').addEventListener('change', (ev) => {
    const t = ev.target.closest('[data-pagonom-sel]'); if (!t) return;
    const x = PAGONOM.items.find((y) => y.e.id === t.dataset.pagonomSel); if (!x) return;
    x.sel = t.checked; pintarPagoNomina();
  });
  $('#pagonom-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    mostrarError('#pagonom-err', '');
    const sel = PAGONOM.items.filter((x) => x.sel);
    if (!sel.length) return mostrarError('#pagonom-err', 'Escoge al menos un empleado.');
    const faltan = sel.filter((x) => x.e.medioPago === 'bancolombia' && !(x.e.banco && x.e.tipoCuenta && x.e.numeroCuenta));
    if (faltan.length) return mostrarError('#pagonom-err', `A ${faltan.map((x) => x.e.nombre).join(', ')} le falta el banco, el tipo o el número de cuenta (edítalo en su ficha).`);
    const b = $('#pagonom-go');
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '¿Pagar? Se sube a Siigo. Toca de nuevo'; setTimeout(() => { if (b.dataset.sure) { delete b.dataset.sure; b.textContent = 'Pagar seleccionados'; } }, 7000); return; }
    delete b.dataset.sure;
    b.disabled = true;
    const total = sel.reduce((s, x) => s + x.neto, 0);
    const clave = claveQ(R.mes, R.q);
    const id = nuevoId(), ahora = new Date().toISOString();
    const yo = A.conf && A.conf.usuarios && A.conf.usuarios[A.uid];
    const envio = { id, estado: 'pendiente', pedido: ahora, porNombre: yo ? (yo.nombre || yo.usuario) : '', marca: 'pago-nomina', tipo: 'PAGO-NOMINA', hechos: [],
      pagoNomina: { periodo: clave, fecha: todayISO(), total, cuentaBanco: '11100501', cuentaNomina: '25050501', detalle: `Pago nómina ${nombreQ(R.mes, R.q)}`.slice(0, 100) } };
    try {
      await mutarEnviosSiigo((d) => { d.envios = colaConEnvio(d.envios, envio); });
      const bancolombia = sel.filter((x) => x.e.medioPago === 'bancolombia');
      if (bancolombia.length) generarExcelBancolombia(bancolombia, R.mes, R.q);
      $('#dlg-pagonom').close();
      toast('Pago en cola: el computador de la oficina lo sube a Siigo en 1–2 minutos.' + (bancolombia.length ? ' Se descargó el archivo para Bancolombia.' : ''));
    } catch (e) { mostrarError('#pagonom-err', e.message && !e.status ? e.message : msgGitHub(e)); }
    b.disabled = false; b.textContent = 'Pagar seleccionados';
  });

  // Novedades del mes y planilla
  function renderPlanilla() {
    const d = R.datos;
    if (!d.empleados.length) { $('#rh-cuerpo').innerHTML = sinEmpleados(); return; }
    const filas = planillaMes(R.mesPla).filter((x) => deEmpresa(x.e));
    const empresas = [...new Set(filas.map((x) => x.e.empresa || EMPRESA_DEF))];
    const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
    const novedad = (x) => [x.ing && `Ingreso ${fmtDate(x.ing)}`, x.ret && `Retiro ${fmtDate(x.ret)}`, x.inc && `Incapacidad ${x.inc} d`, x.vac && `Vacaciones ${x.vac} d`, x.lr && `Lic. remunerada ${x.lr} d`, x.lnr && `Lic. no remunerada ${x.lnr} d`, x.sus && `Suspensión ${x.sus} d`, x.he && `Horas extra ${fmt(x.he)}`].filter(Boolean).join(' · ');
    const qs = [1, 2].map((q) => (d.periodos[claveQ(R.mesPla, q)] || {}).estado === 'cerrado');
    $('#rh-cuerpo').innerHTML = `
      <div class="rh-barra"><div class="grupo">${selEmpresa()}<div class="field"><label for="rh-mespla">Mes</label><input type="month" id="rh-mespla" value="${esc(R.mesPla)}"></div>
        <span class="rh-estado ${qs[0] && qs[1] ? 'cerrado' : 'borrador'}">${qs[0] && qs[1] ? 'Las dos quincenas cerradas' : 'Borrador: falta cerrar ' + (qs[0] ? 'la 2.ª quincena' : qs[1] ? 'la 1.ª quincena' : 'las quincenas')}</span></div>
        <div class="grupo"><button class="btn" type="button" data-rh-ir="novedadesPDF">Imprimir informe de novedades</button><button class="btn" type="button" data-rh="xls-nov">Reporte de novedades (Excel)</button><button class="btn" type="button" data-rh="xls-pla">Borrador de planilla</button><button class="btn primary" type="button" data-rh="aportes">Archivo para Aportes en Línea</button></div></div>
      ${guia(`💡 Aquí está la seguridad social de <b>${esc(nombreMes(R.mesPla).toLowerCase())}</b> (suma de las dos quincenas). Pasos: <b>1.</b> cierra las dos quincenas del mes · <b>2.</b> toca <b>Archivo para Aportes en Línea</b>: la app revisa que no falte nada y lo descarga · <b>3.</b> súbelo en Aportes en Línea → Liquidaciones → Transmisión de Planilla Integrada Excel. Toca los <b>?</b> de la tabla para saber qué es cada columna.`)}
      <section class="rep-sum">
        <div class="tile main"><span class="lbl">Total planilla ${esc(nombreMes(R.mesPla).toLowerCase())}</span><span class="val">${fmt(sum(filas, 'total'))}</span><span>Descontado a empleados ${fmt(sum(filas, 'descontado'))}</span></div>
        <div class="tile"><span class="lbl">Costo empresa</span><span class="val">${fmt(sum(filas, 'empresa'))}</span></div>
        <div class="tile"><span class="lbl">Cotizantes</span><span class="val">${filas.length}</span></div>
      </section>
      ${empresas.map((emp) => {
        const fs = filas.filter((x) => (x.e.empresa || EMPRESA_DEF) === emp).sort((a, b) => String(a.e.nombre).localeCompare(String(b.e.nombre)));
        return `<h3 class="rh-empresa">${esc(emp)}</h3><div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Empleado</th><th class="n">Riesgo</th><th class="n">Días Q1</th><th class="n">Días Q2</th><th class="n">Días cot.${ayu('diasCot')}</th><th class="n">IBC mes${ayu('ibc')}</th><th class="n">Pensión 16%${ayu('pension')}</th><th class="n">Salud${ayu('salud')}</th><th class="n">ARL${ayu('arl')}</th><th class="n">Caja 4%${ayu('ccf')}</th><th class="n">SENA/ICBF${ayu('sena')}</th><th class="n">Total</th><th class="n">Descontado${ayu('descontado')}</th><th class="n">Empresa${ayu('empresa')}</th><th>Novedades</th></tr></thead><tbody>
          ${fs.map((x) => `<tr><td><span class="emp">${esc(x.e.nombre)}</span><br><span class="sub">C.C. ${esc(x.e.cedula)}</span></td><td class="n">${['', 'I', 'II', 'III', 'IV', 'V'][x.e.riesgo || 1]}</td><td class="n">${x.diasQ1}</td><td class="n">${x.diasQ2}</td><td class="n">${x.dias}</td><td class="n">${fmt(x.ibc)}</td><td class="n">${fmt(x.pension)}</td><td class="n">${fmt(x.salud)}</td><td class="n">${fmt(x.arl)}</td><td class="n">${fmt(x.ccf)}</td><td class="n">${fmt(x.sena + x.icbf)}</td><td class="n"><b>${fmt(x.total)}</b></td><td class="n">${fmt(x.descontado)}</td><td class="n">${fmt(x.empresa)}</td><td>${esc(novedad(x)) || '—'}</td></tr>`).join('')}
          <tr class="tot"><td>Subtotal</td><td colspan="4"></td><td class="n">${fmt(sum(fs, 'ibc'))}</td><td class="n">${fmt(sum(fs, 'pension'))}</td><td class="n">${fmt(sum(fs, 'salud'))}</td><td class="n">${fmt(sum(fs, 'arl'))}</td><td class="n">${fmt(sum(fs, 'ccf'))}</td><td class="n">${fmt(sum(fs, 'sena') + sum(fs, 'icbf'))}</td><td class="n">${fmt(sum(fs, 'total'))}</td><td class="n">${fmt(sum(fs, 'descontado'))}</td><td class="n">${fmt(sum(fs, 'empresa'))}</td><td></td></tr>
        </tbody></table></div>`;
      }).join('')}
      <p class="rep-note">Cálculo como en tu Excel: IBC = salario de los días + vacaciones, licencias, incapacidades y horas extra (sin auxilio ni otros pagos); aportes redondeados a la centena; empresa exonerada de salud 8,5 %, SENA e ICBF (art. 114-1 E.T.) para quienes ganan menos de 10 salarios mínimos. Es un <b>borrador</b>: revísalo antes de pagar la planilla.</p>`;
  }

  // Asistencia: lo que marca cada persona en la app del compañero de Karen (datos/asistencia.enc, cifrado
  // con la misma llave). Es independiente de R.datos (es de Informes de proyectos, no de RRHH), por eso se
  // lee aparte. Vista día por día: una fila por persona, una columna por día, la obra donde marcó ese día.
  async function leerAsis(forzar) {
    if (ASIS.datos && !forzar && Date.now() - ASIS.leido < 10 * 60e3) return;
    const f = await GH.leer('datos/asistencia.enc');
    ASIS.datos = f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : { filas: [] };
    ASIS.leido = Date.now();
  }
  const finMesISO = (mes) => { const [y, m] = mes.split('-').map(Number); return `${mes}-${pad2(new Date(y, m, 0).getDate())}`; };
  const sumarDiaISO = (iso) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); };
  function renderAsistencia() {
    if (!ASIS.datos) {
      $('#rh-cuerpo').innerHTML = '<div class="empty"><h3>Cargando asistencia…</h3></div>';
      leerAsis().then(() => { if (R.tab === 'asis') render(); })
        .catch((e) => { $('#rh-cuerpo').innerHTML = `<div class="empty"><h3>No se pudo cargar</h3><p>${esc(msgGitHub(e))}</p></div>`; });
      return;
    }
    const todas = ASIS.datos.filas || [];
    if (!todas.length) { $('#rh-cuerpo').innerHTML = '<div class="empty"><h3>Aún no hay datos de asistencia</h3><p>La conexión con la app de asistencia se configura desde Informes de proyectos → Personal.</p></div>'; return; }
    if (!R.asisDesde || !R.asisHasta) { R.asisDesde = mesActual() + '-01'; R.asisHasta = finMesISO(mesActual()); }
    const desde = R.asisDesde, hasta = R.asisHasta;
    const ced = (c) => String(c || '').replace(/\D/g, '');
    const nombrePorCed = new Map(R.datos.empleados.map((e) => [ced(e.cedula), e.nombre]));
    const q = (R.asisQ || '').trim().toLowerCase();
    const enRango = todas.filter((f) => f[0] >= desde && f[0] <= hasta);
    const porEmp = new Map();
    for (const f of enRango) {
      const c = ced(f[1]);
      const nombre = nombrePorCed.get(c) || `Cédula ${c || '?'} (sin coincidir)`;
      if (q && !nombre.toLowerCase().includes(q)) continue;
      if (!porEmp.has(c)) porEmp.set(c, { nombre, porDia: new Map() });
      const x = porEmp.get(c);
      const l = x.porDia.get(f[0]) || []; l.push({ obra: f[2], horas: Number(f[3]) || 0 }); x.porDia.set(f[0], l);
    }
    const emps = [...porEmp.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
    const dias = []; for (let d = desde; d <= hasta && dias.length < 120; d = sumarDiaISO(d)) dias.push(d);
    const corta = (iso) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
    const celda = (x, dia) => {
      const l = x.porDia.get(dia);
      if (!l || !l.length) return '<td></td>';
      const obras = [...new Set(l.map((y) => y.obra))].join(', ');
      const horas = l.reduce((s, y) => s + y.horas, 0);
      const corto = obras.length > 16 ? obras.slice(0, 15) + '…' : obras;
      return `<td class="asis-c" title="${esc(obras)} · ${String(horas).replace('.', ',')} h">${esc(corto)}</td>`;
    };
    $('#rh-cuerpo').innerHTML = `
      <div class="rh-barra"><div class="grupo">
        <div class="field"><label for="asisf-desde">Desde</label><input type="date" id="asisf-desde" value="${esc(desde)}" max="${esc(hasta)}"></div>
        <div class="field"><label for="asisf-hasta">Hasta</label><input type="date" id="asisf-hasta" value="${esc(hasta)}" min="${esc(desde)}"></div>
        <button class="rh-link" type="button" data-rh-asis="mes-ant">Mes anterior</button><button class="rh-link" type="button" data-rh-asis="mes-act">Este mes</button>
      </div><div class="grupo"><div class="field"><label for="asisf-buscar">Buscar</label><input id="asisf-buscar" value="${esc(R.asisQ || '')}" placeholder="Nombre del empleado" autocomplete="off"></div></div></div>
      <p class="proy-nota">${emps.length} ${emps.length === 1 ? 'persona' : 'personas'} con marcas entre ${esc(fmtDate(desde))} y ${esc(fmtDate(hasta))}${ASIS.datos.actualizado ? ' · actualizado el ' + esc(dtFmt.format(new Date(ASIS.datos.actualizado))) : ''}.</p>
      ${emps.length ? `<div class="rh-tabla-wrap"><table class="rh-tabla asis-tabla"><thead><tr><th>Empleado</th>${dias.map((d) => `<th class="n">${corta(d)}</th>`).join('')}</tr></thead><tbody>
        ${emps.map((x) => `<tr><td>${esc(x.nombre)}</td>${dias.map((d) => celda(x, d)).join('')}</tr>`).join('')}
      </tbody></table></div>` : '<div class="empty"><p>Nadie marcó asistencia en este rango, o con esa búsqueda.</p></div>'}`;
  }

  // Cambios
  function renderCambios() {
    const d = R.datos;
    const emp = new Map(d.empleados.map((e) => [e.id, e.nombre]));
    const lista = d.cambios.slice().reverse().slice(0, 400);
    const texto = (c) => {
      if (c.tipo === 'empleado') return `${c.accion === 'nuevo' ? 'Agregó al empleado' : c.accion === 'importar' ? 'Importó desde Excel a' : 'Modificó al empleado'} <b>${esc(emp.get(c.empId) || c.nombre || '')}</b>${c.campo ? `: ${esc(c.campo)} de <b>${esc(String(c.antes ?? '—'))}</b> a <b>${esc(String(c.despues ?? '—'))}</b>` : ''}`;
      if (c.tipo === 'documento') return `Generó <b>${esc(c.titulo || '')}</b> de <b>${esc(emp.get(c.empId) || c.nombre || '')}</b>`;
      if (c.tipo === 'firmado') return `Subió firmado: <b>${esc(c.titulo || '')}</b> de <b>${esc(emp.get(c.empId) || '')}</b>`;
      if (c.tipo === 'prorroga') return `Registró que <b>${esc(emp.get(c.empId) || '')}</b> continúa: contrato prorrogado del ${esc(fmtDate(c.antes))} al <b>${esc(fmtDate(c.despues))}</b>`;
      if (c.tipo === 'suspension') return `Registró suspensión de <b>${esc(emp.get(c.empId) || '')}</b>: ${esc(c.texto || '')}`;
      if (c.tipo === 'fechas') return `Quincena del ${esc(nombreQ(c.periodo.slice(0, 7), Number(c.periodo.slice(-1))))} · <b>${esc(emp.get(c.empId) || '')}</b>: ${esc(c.texto || '')}`;
      if (c.tipo === 'pila') return `Importó la planilla de Aportes en Línea (${esc(c.texto || '')})`;
      if (c.tipo === 'periodo') return `${c.accion === 'cerrar' ? 'Cerró' : c.accion === 'importar' ? 'Importó del Excel' : 'Reabrió'} la quincena del ${esc(nombreQ(c.periodo.slice(0, 7), Number(c.periodo.slice(-1))))}`;
      const v = (x) => (DINERO.some(([k]) => k === c.campo) ? fmt(x) : c.campo === 'nota' ? `“${x || ''}”` : String(x || 0));
      return `Quincena del ${esc(nombreQ(c.periodo.slice(0, 7), Number(c.periodo.slice(-1))))} · <b>${esc(emp.get(c.empId) || '')}</b>: ${esc(NOMBRE_CAMPO[c.campo] || c.campo)} de <b>${esc(v(c.antes))}</b> a <b>${esc(v(c.despues))}</b>`;
    };
    $('#rh-cuerpo').innerHTML = lista.length
      ? `<p class="rep-note" style="margin-top:14px">Todo cambio en empleados o en la nómina queda aquí con quién lo hizo y cuándo. Últimos ${lista.length}.</p><ul class="rh-log">${lista.map((c) => `<li>${texto(c)}${c.nota ? ` — <i>${esc(c.nota)}</i>` : ''}<small>${esc(quien(c.por))} · ${esc(dtFmt.format(new Date(c.en)))}</small></li>`).join('')}</ul>`
      : '<div class="empty"><h3>Sin cambios todavía</h3><p>Cuando alguien modifique un empleado o la nómina, quedará registrado aquí.</p></div>';
  }

  // ---------- edición de la quincena ----------
  async function guardarCampo(empId, campo, valorTxt, el) {
    const clave = claveQ(R.mes, R.q);
    const valor = campo === 'nota' ? String(valorTxt || '').trim() : (DINERO.some(([k]) => k === campo) ? (parseMonto(valorTxt) || 0) : (Number(String(valorTxt || '0').replace(',', '.')) || 0));
    if (campo !== 'nota' && (!isFinite(valor) || valor < 0)) { toast('Escribe un número válido.'); render(); return; }
    if (DIAS.some(([k]) => k === campo) && valor > 15) { toast('Una quincena tiene máximo 15 días.'); render(); return; }
    if (campo === 'sus' && !Number.isInteger(valor)) { toast('Los días de suspensión van en números enteros.'); render(); return; }
    el.disabled = true;
    let previo = null;
    try {
      let msg = '';
      await mutar((d) => {
        previo = null;
        const p = d.periodos[clave] = d.periodos[clave] || { estado: 'borrador', filas: {} };
        if (p.estado === 'cerrado') { msg = 'Esta quincena ya fue cerrada.'; return false; }
        const e = d.empleados.find((x) => x.id === empId);
        if (!e) { msg = 'El empleado ya no existe.'; return false; }
        p.filas = p.filas || {};
        const antes = filaDe(e, R.mes, R.q)[campo];
        if (String(antes ?? '') === String(valor)) return false;
        p.filas[empId] = { ...(p.filas[empId] || {}), [campo]: valor };
        // Si se borran los días de la novedad, también sus fechas
        if (NOV[campo] && !valor && p.filas[empId].fechas) { const fx = { ...p.filas[empId].fechas }; delete fx[campo]; p.filas[empId].fechas = fx; }
        anotar(d, { tipo: 'nomina', periodo: clave, empId, campo, antes: antes ?? '', despues: valor });
        previo = Number(antes) || 0;
      });
      if (msg) toast(msg);
    } catch (e) { toast('No se guardó: ' + msgGitHub(e)); }
    render();
    // Primera vez que se marcan días de suspensión en esta quincena: pedir datos y hacer el memorando
    if (campo === 'sus' && valor > 0 && previo === 0) abrirSuspension(empId, valor, clave);
    // Vacaciones, incapacidad o licencia: pedir desde y hasta cuándo (Aportes en Línea lo exige)
    if (NOV[campo] && valor > 0 && previo !== null) abrirFechas(empId, campo, clave);
  }

  // ---------- fechas de vacaciones, incapacidades y licencias ----------
  const NOV = { inc: 'Incapacidad', vac: 'Vacaciones', lr: 'Licencia remunerada', lnr: 'Licencia no remunerada' };
  const CLASES = { inc: [['ige', 'Enfermedad general (EPS)'], ['irl', 'Accidente o enfermedad laboral (ARL)']], lr: [['lr', 'Licencia remunerada (la paga la empresa)'], ['lma', 'Licencia de maternidad o paternidad (EPS)']] };
  const finQ = (clave) => `${clave.slice(0, 7)}-${clave.endsWith('Q1') ? '15' : pad2(diasMes(clave.slice(0, 7)))}`;
  const diasRango = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1; // incluye ambos días
  const rangoTxt = (r) => (r.ini === r.fin ? `el ${fmtDate(r.ini)}` : `del ${fmtDate(r.ini)} al ${fmtDate(r.fin)}`);
  let novFch = null; // { empId, k, clave, dias, finTocado }
  function abrirFechas(empId, k, clave) {
    const e = R.datos.empleados.find((x) => x.id === empId); if (!e || !NOV[k]) return;
    const p = R.datos.periodos[clave] || {};
    if (p.estado === 'cerrado') return toast('Esta quincena ya fue cerrada.');
    const f = filaDe(e, clave.slice(0, 7), Number(clave.slice(-1)));
    const dias = Number(f[k]) || 0, prev = (f.fechas || {})[k] || {};
    novFch = { empId, k, clave, dias, finTocado: !!prev.fin };
    $('#nov-titulo').textContent = `Fechas · ${NOV[k]}`;
    $('#nov-intro').innerHTML = `<b>${esc(e.nombre)}</b> tiene <b>${dias} ${dias === 1 ? 'día' : 'días'}</b> de ${esc(NOV[k].toLowerCase())} en la quincena del ${esc(nombreQ(clave.slice(0, 7), Number(clave.slice(-1))))}. La planilla de Aportes en Línea pide desde y hasta qué fecha.`;
    const cl = CLASES[k];
    $('#nov-clase-wrap').hidden = !cl;
    if (cl) {
      $('#nov-clase-lbl').textContent = k === 'inc' ? 'Origen de la incapacidad' : 'Tipo de licencia';
      $('#nov-clase').innerHTML = cl.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
      $('#nov-clase').value = prev.clase || cl[0][0];
    }
    $('#nov-ini').value = prev.ini || ''; $('#nov-fin').value = prev.fin || '';
    $('#nov-reintegro-wrap').hidden = k !== 'vac'; $('#nov-memo-wrap').hidden = k !== 'vac';
    if (k === 'vac') $('#nov-reintegro').value = prev.reintegro || '';
    mostrarError('#nov-err', ''); pintarFechas(); $('#dlg-nov').showModal();
    if (!prev.ini) $('#nov-ini').focus();
  }
  function pintarFechas() {
    if (!novFch) return;
    const { k, clave, dias } = novFch, ini = $('#nov-ini').value, fin = $('#nov-fin').value;
    const info = [];
    if (ini && fin && fin >= ini) {
      const total = diasRango(ini, fin);
      const a = ini < inicioQ(clave) ? inicioQ(clave) : ini, b = fin > finQ(clave) ? finQ(clave) : fin;
      const enQ = b >= a ? diasRango(a, b) : 0;
      info.push(`${total === 1 ? 'Es 1 día' : `Son ${total} días`} calendario${total !== enQ ? `, ${enQ} dentro de esta quincena` : ''}.`);
      if (k === 'vac') { if (enQ > dias) info.push('Las vacaciones se cuentan en días hábiles, así que el rango puede tener más días calendario que los marcados: está bien.'); }
      else if (enQ !== dias) info.push(`<b>Ojo:</b> marcaste ${dias} ${dias === 1 ? 'día' : 'días'} en la nómina y el rango tiene ${enQ} dentro de la quincena. Revisa uno de los dos.`);
      if (total > enQ) info.push('Si sigue en la otra quincena, márcale allá los días que correspondan y escribe el mismo rango.');
    } else info.push('Escribe el primer y el último día. Si es un solo día, pon la misma fecha en las dos casillas.');
    $('#nov-info').innerHTML = info.join(' ');
  }
  $('#dlg-nov').addEventListener('input', (ev) => {
    if (!novFch) return;
    if (ev.target.id === 'nov-fin') novFch.finTocado = !!ev.target.value;
    // Al escribir la fecha inicial se propone la final con los días marcados (si no la han escrito)
    if (ev.target.id === 'nov-ini' && ev.target.value && !novFch.finTocado && novFch.k !== 'vac') $('#nov-fin').value = Docs().sumarDias(ev.target.value, Math.max(1, novFch.dias) - 1);
    if (ev.target.id === 'nov-ini' && ev.target.value && !novFch.finTocado && novFch.k === 'vac' && novFch.dias === 1) $('#nov-fin').value = ev.target.value;
    pintarFechas();
  });
  $('#dlg-nov').addEventListener('change', pintarFechas);
  function rangoVacPeriodo(empId, claveActual) {
    const bloques = [];
    for (const [clave, p] of Object.entries(R.datos.periodos)) {
      const f = (p.filas || {})[empId]; const r = f && (f.fechas || {}).vac;
      if (r && r.ini && r.fin) bloques.push({ clave, ini: r.ini, fin: r.fin, dias: Number(f.vac) || 0 });
    }
    bloques.sort((a, b) => a.ini.localeCompare(b.ini));
    const grupos = [];
    for (const b of bloques) {
      const u = grupos[grupos.length - 1];
      if (u && b.ini <= Docs().sumarDias(u.fin, 1)) { if (b.fin > u.fin) u.fin = b.fin; u.dias += b.dias; u.claves.push(b.clave); }
      else grupos.push({ ini: b.ini, fin: b.fin, dias: b.dias, claves: [b.clave] });
    }
    return grupos.find((g) => g.claves.includes(claveActual)) || null;
  }
  $('#nov-memo').addEventListener('click', async () => {
    if (!novFch || novFch.k !== 'vac') return;
    const ini = $('#nov-ini').value, fin = $('#nov-fin').value, reintegro = $('#nov-reintegro').value;
    if (!ini || !fin) return mostrarError('#nov-err', 'Escribe las fechas de la vacación antes de generar el memorando.');
    if (!reintegro) return mostrarError('#nov-err', 'Escribe la fecha de reintegro antes de generar el memorando.');
    mostrarError('#nov-err', '');
    const g = rangoVacPeriodo(novFch.empId, novFch.clave);
    await generarDoc(novFch.empId, 'vacaciones', { ini: g ? g.ini : ini, fin: g ? g.fin : fin, reintegro, dias: g ? g.dias : novFch.dias });
  });
  $('#dlg-nov').addEventListener('close', () => { if (novFch && !novFch.listo) toast('Quedaron los días sin fechas. Puedes ponerlas luego tocando "Poner fechas" debajo de la casilla.'); novFch = null; });
  $('#nov-form').addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (!novFch) return;
    const s = novFch, ini = $('#nov-ini').value, fin = $('#nov-fin').value;
    if (!ini || !fin) return mostrarError('#nov-err', 'Escribe las dos fechas.');
    if (fin < ini) return mostrarError('#nov-err', 'La fecha final no puede ser antes de la inicial.');
    if (fin < inicioQ(s.clave) || ini > finQ(s.clave)) return mostrarError('#nov-err', 'El rango no cae dentro de esta quincena. Revisa las fechas.');
    if (diasRango(ini, fin) > 180) return mostrarError('#nov-err', 'El rango tiene más de 180 días. Revisa las fechas.');
    const clase = CLASES[s.k] ? $('#nov-clase').value : '';
    const reintegro = s.k === 'vac' ? $('#nov-reintegro').value : '';
    if (reintegro && reintegro <= fin) return mostrarError('#nov-err', 'El reintegro debe ser después del último día de vacaciones.');
    const b = $('#nov-go'); b.disabled = true;
    try {
      let msg = '';
      await mutar((d) => {
        const p = d.periodos[s.clave] = d.periodos[s.clave] || { estado: 'borrador', filas: {} };
        if (p.estado === 'cerrado') { msg = 'Esta quincena ya fue cerrada.'; return false; }
        p.filas = p.filas || {};
        const fila = p.filas[s.empId] = { ...(p.filas[s.empId] || {}) };
        const antes = (fila.fechas || {})[s.k];
        fila.fechas = { ...(fila.fechas || {}), [s.k]: { ini, fin, ...(clase ? { clase } : {}), ...(reintegro ? { reintegro } : {}) } };
        const nombreClase = clase ? ` (${(CLASES[s.k].find(([v]) => v === clase) || [, ''])[1]})` : '';
        anotar(d, { tipo: 'fechas', periodo: s.clave, empId: s.empId, texto: `${NOV[s.k]}${nombreClase} ${rangoTxt({ ini, fin })}${reintegro ? `, reintegro el ${fmtDate(reintegro)}` : ''}${antes ? ` (antes ${rangoTxt(antes)})` : ''}` });
      });
      if (msg) { mostrarError('#nov-err', msg); b.disabled = false; return; }
      s.listo = true; $('#dlg-nov').close(); toast('Fechas guardadas.'); render();
    } catch (err) { mostrarError('#nov-err', msgGitHub(err)); }
    b.disabled = false;
  });
  async function cerrarQuincena(cerrar) {
    const clave = claveQ(R.mes, R.q);
    try {
      await mutar((d) => {
        const p = d.periodos[clave] = d.periodos[clave] || { estado: 'borrador', filas: {} };
        if (cerrar) {
          // Se guarda una copia de los empleados para que la quincena no cambie si después cambia un salario
          p.snap = Object.fromEntries(empleadosDe(R.mes, R.q).map((e) => [e.id, { ...e }]));
          p.estado = 'cerrado'; p.cerradoPor = A.uid; p.cerradoEn = new Date().toISOString();
        } else { p.estado = 'borrador'; delete p.snap; }
        anotar(d, { tipo: 'periodo', periodo: clave, accion: cerrar ? 'cerrar' : 'reabrir' });
      });
      toast(cerrar ? 'Quincena cerrada.' : 'Quincena reabierta: ya se puede modificar.');
    } catch (e) { toast(msgGitHub(e)); }
    render();
  }

  // ---------- empleado: agregar / editar ----------
  let editando = null;
  const CAMPOS_EMP = { nombre: 'Nombre', cedula: 'Cédula', empresa: 'Empresa', cargo: 'Cargo', contrato: 'Tipo de contrato', salario: 'Salario', riesgo: 'Riesgo ARL', aux: 'Auxilio de transporte', ingreso: 'Ingreso', cc: 'Centro de costo', eps: 'EPS', afp: 'Pensión', retiro: 'Retiro', motivoRetiro: 'Motivo del retiro',
    sexo: 'Sexo', expedida: 'Cédula expedida en', telefono: 'Teléfono', direccion: 'Dirección', contratoFin: 'Fin del contrato', obra: 'Obra o labor', prueba: 'Período de prueba (días)', horario: 'Horario', lugar: 'Lugar de trabajo', funciones: 'Funciones', arl: 'ARL', ccf: 'Caja de compensación', cesantias: 'Fondo de cesantías',
    ap1: 'Primer apellido', ap2: 'Segundo apellido', n1: 'Primer nombre', n2: 'Segundo nombre', ciudad: 'Ciudad', centro: 'Centro de trabajo',
    medioPago: 'Cómo se le paga', banco: 'Banco', tipoCuenta: 'Tipo de cuenta', numeroCuenta: 'Número de cuenta' };
  const TEXTOS_EMP = ['sexo', 'expedida', 'telefono', 'direccion', 'contratoFin', 'obra', 'prueba', 'horario', 'lugar', 'funciones', 'arl', 'ccf', 'cesantias', 'ap1', 'ap2', 'n1', 'n2', 'ciudad', 'centro', 'medioPago', 'banco', 'tipoCuenta', 'numeroCuenta'];
  const ID_CAMPO = { contratoFin: 'emp-fin' };
  function mostrarCamposContrato() {
    const t = Docs().tipoContrato({ contrato: $('#emp-contrato').value });
    $('#emp-fin-wrap').hidden = t !== 'fijo'; $('#emp-obra-wrap').hidden = t !== 'obra';
  }
  function abrirEmpleado(id) {
    const e = id ? R.datos.empleados.find((x) => x.id === id) : null;
    editando = e ? e.id : null;
    for (const k of TEXTOS_EMP) $('#' + (ID_CAMPO[k] || 'emp-' + k)).value = e ? e[k] || '' : '';
    $('#emp-gen-wrap').hidden = !!e; $('#emp-gen').checked = true; $('#emp-docs').hidden = !e;
    $('#emp-salcontrato-wrap').hidden = !!e; $('#emp-salcontrato').value = '';
    $('#emp-smmlvcontrato-wrap').hidden = !!e; $('#emp-auxcontrato-wrap').hidden = !!e; $('#emp-smmlvcontrato').value = ''; $('#emp-auxcontrato').value = '';
    $('#emp-otrosi-wrap').hidden = !e; $('#emp-otrosi-motivo-wrap').hidden = !e; $('#emp-otrosi').checked = true; $('#emp-otrosi-motivo').value = '';
    $('#emp-titulo').textContent = e ? e.nombre : 'Agregar empleado';
    $('#emp-nombre').value = e ? e.nombre : ''; $('#emp-cedula').value = e ? e.cedula : '';
    $('#emp-empresa').value = e ? e.empresa || '' : EMPRESA_DEF; $('#emp-cargo').value = e ? e.cargo || '' : '';
    $('#emp-contrato').value = e ? e.contrato || '' : ''; $('#emp-salario').value = e ? Math.round(e.salario).toLocaleString('es-CO') : '';
    $('#emp-riesgo').value = String(e ? e.riesgo || 1 : 1); $('#emp-aux').checked = e ? e.aux !== false : true;
    $('#emp-ingreso').value = e ? e.ingreso || '' : ''; $('#emp-cc').value = e ? e.cc || '' : '';
    $('#emp-eps').value = e ? e.eps || '' : ''; $('#emp-afp').value = e ? e.afp || '' : '';
    $('#emp-retiro').value = e ? e.retiro || '' : ''; $('#emp-motivo').value = e ? e.motivoRetiro || '' : ''; $('#emp-nota').value = '';
    $('#emp-empresas').innerHTML = [...new Set([EMPRESA_DEF, 'OBS', ...R.datos.empleados.map((x) => x.empresa).filter(Boolean)])].map((x) => `<option value="${esc(x)}"></option>`).join('');
    mostrarError('#emp-err', '');
    mostrarCamposContrato();
    $('#dlg-emp').showModal();
  }
  $('#emp-contrato').addEventListener('change', mostrarCamposContrato);
  $('#emp-sug-aux').addEventListener('click', () => sugerirSmmlv($('#emp-ingreso'), $('#emp-smmlvcontrato'), $('#emp-auxcontrato')));
  $('#emp-docs').addEventListener('click', () => { const id = editando; $('#dlg-emp').close(); abrirDocs(id); });
  $('#emp-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const nuevo = {
      nombre: $('#emp-nombre').value.trim().toUpperCase(), cedula: $('#emp-cedula').value.replace(/\D/g, ''), empresa: $('#emp-empresa').value.trim() || EMPRESA_DEF,
      cargo: $('#emp-cargo').value.trim(), contrato: $('#emp-contrato').value, salario: Math.round(parseMonto($('#emp-salario').value) || 0), riesgo: Number($('#emp-riesgo').value) || 1,
      aux: $('#emp-aux').checked, ingreso: $('#emp-ingreso').value, cc: $('#emp-cc').value.trim(), eps: $('#emp-eps').value.trim(), afp: $('#emp-afp').value.trim(),
      retiro: $('#emp-retiro').value, motivoRetiro: $('#emp-motivo').value.trim(),
    };
    for (const k of TEXTOS_EMP) nuevo[k] = $('#' + (ID_CAMPO[k] || 'emp-' + k)).value.trim();
    nuevo.prueba = nuevo.prueba ? String(Number(nuevo.prueba.replace(/\D/g, '')) || '') : '';
    const tipo = Docs().tipoContrato(nuevo);
    if (tipo !== 'fijo') nuevo.contratoFin = '';
    if (tipo !== 'obra') nuevo.obra = '';
    const nota = $('#emp-nota').value.trim();
    const generar = !editando && $('#emp-gen').checked;
    if (!nuevo.nombre) return mostrarError('#emp-err', 'Escribe el nombre.');
    if (!nuevo.cedula) return mostrarError('#emp-err', 'Escribe la cédula.');
    if (!(nuevo.salario > 0)) return mostrarError('#emp-err', 'Escribe el salario mensual.');
    if (nuevo.retiro && nuevo.ingreso && nuevo.retiro < nuevo.ingreso) return mostrarError('#emp-err', 'La fecha de retiro no puede ser antes del ingreso.');
    if (nuevo.contratoFin && nuevo.ingreso && nuevo.contratoFin <= nuevo.ingreso) return mostrarError('#emp-err', 'La fecha de terminación del contrato debe ser después del ingreso.');
    if (generar) {
      if (!tipo) return mostrarError('#emp-err', 'Para generar el contrato escoge el tipo: término indefinido, término fijo u obra o labor. (O quita el visto de “Generar el contrato”.)');
      if (!nuevo.ingreso) return mostrarError('#emp-err', 'Para el contrato falta la fecha de ingreso.');
      if (tipo === 'fijo' && !nuevo.contratoFin) return mostrarError('#emp-err', 'Para el contrato a término fijo falta la fecha de terminación.');
      if (tipo === 'obra' && !nuevo.obra) return mostrarError('#emp-err', 'Para el contrato por obra o labor describe la obra o labor contratada.');
      if (!nuevo.sexo) return mostrarError('#emp-err', 'Escoge el sexo: el contrato dice “EL TRABAJADOR” o “LA TRABAJADORA”.');
    }
    const generarOtrosi = !!editando && $('#emp-otrosi').checked;
    const motivoOtrosi = $('#emp-otrosi-motivo').value.trim();
    const b = $('#emp-guardar'); b.disabled = true;
    let idGuardado = editando, retiroNuevo = false, otrosi = null;
    try {
      let msg = '';
      await mutar((d) => {
        retiroNuevo = false; otrosi = null;
        if (d.empleados.some((x) => x.cedula === nuevo.cedula && x.id !== editando)) { msg = 'Ya hay un empleado con esa cédula.'; return false; }
        if (editando) {
          const e = d.empleados.find((x) => x.id === editando);
          if (!e) { msg = 'El empleado ya no existe.'; return false; }
          let hubo = false;
          const cambiaCargo = String(e.cargo ?? '') !== String(nuevo.cargo ?? ''), cambiaSalario = Number(e.salario) !== Number(nuevo.salario);
          if (generarOtrosi && (cambiaCargo || cambiaSalario)) otrosi = { antesCargo: e.cargo || '', despuesCargo: nuevo.cargo || '', cambiaCargo, antesSalario: Number(e.salario) || 0, despuesSalario: Number(nuevo.salario) || 0, cambiaSalario, motivo: motivoOtrosi };
          for (const k of Object.keys(CAMPOS_EMP)) {
            const a = e[k] ?? '', n = nuevo[k] ?? '';
            if (String(a) !== String(n)) { anotar(d, { tipo: 'empleado', accion: 'editar', empId: e.id, campo: CAMPOS_EMP[k], antes: k === 'salario' ? fmt(a) : a, despues: k === 'salario' ? fmt(n) : n, nota }); hubo = true; }
          }
          if (!hubo) return false;
          retiroNuevo = !!nuevo.retiro && nuevo.retiro !== (e.retiro || '');
          Object.assign(e, nuevo, { modificado: new Date().toISOString() });
        } else {
          const e = { id: idGuardado || nuevoId(), ...nuevo, creado: new Date().toISOString() };
          idGuardado = e.id;
          d.empleados.push(e);
          anotar(d, { tipo: 'empleado', accion: 'nuevo', empId: e.id, nombre: e.nombre, nota });
        }
      });
      if (msg) { mostrarError('#emp-err', msg); b.disabled = false; return; }
      $('#dlg-emp').close(); toast('Empleado guardado.'); render();
      if (generar) {
        const salarioContrato = Math.round(parseMonto($('#emp-salcontrato').value) || 0);
        const smmlvContrato = Math.round(parseMonto($('#emp-smmlvcontrato').value) || 0);
        const auxContrato = Math.round(parseMonto($('#emp-auxcontrato').value) || 0);
        await generarDoc(idGuardado, 'contrato', { tipo, ...(salarioContrato > 0 ? { salarioContrato } : {}), ...(smmlvContrato > 0 ? { smmlv: smmlvContrato } : {}), ...(auxContrato > 0 ? { aux: auxContrato } : {}) });
      }
      if (otrosi) await generarDoc(idGuardado, 'otrosi', { otrosi });
      if (retiroNuevo) abrirRetiro(idGuardado);
    } catch (e) { mostrarError('#emp-err', msgGitHub(e)); }
    b.disabled = false;
  });

  // ---------- documentos (Word) ----------
  const Docs = () => window.RRHHDocs;
  const URL_DOCX = 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js';
  let cargaDocx = null;
  function cargarDocx() {
    if (window.docx) return Promise.resolve();
    if (!cargaDocx) cargaDocx = new Promise((ok, mal) => { const s = document.createElement('script'); s.src = URL_DOCX; s.onload = () => ok(); s.onerror = () => { cargaDocx = null; mal(new Error('No cargó el generador de Word. Revisa el internet y vuelve a intentar.')); }; document.head.appendChild(s); });
    return cargaDocx;
  }
  function bajar(blob, nombre) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre.replace(/[\\/:*?"<>|]/g, '-'); document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  const tipoDe = (e) => Docs().tipoContrato(e);
  const TITULO_DOC = () => Object.fromEntries(Object.entries(Docs().TIPOS).map(([k, t]) => [k, t.titulo]));
  // Genera el documento, lo guarda en el expediente del empleado (los datos con que se hizo) y lo descarga.
  // alGuardar(d, e, docId) permite guardar en la misma escritura la suspensión, el retiro o el preaviso.
  async function generarDoc(empId, tipo, extra, alGuardar) {
    try {
      await cargarDocx();
      const e0 = R.datos.empleados.find((x) => x.id === empId);
      if (!e0) throw new Error('No encontré al empleado.');
      const { documentos, prorrogas, ...copia } = e0;
      const datos = { fechaDoc: hoy(), smmlv: R.datos.param.smmlv, aux: R.datos.param.aux, ...(extra || {}), e: { ...copia, ...((extra || {}).e || {}) } };
      const { nombre, blob } = await Docs().blob(tipo, datos);
      const id = nuevoId();
      await mutar((d) => {
        const e = d.empleados.find((x) => x.id === empId);
        d.documentos.push({ id, empId, tipo, titulo: nombre, en: new Date().toISOString(), por: A.uid, datos });
        anotar(d, { tipo: 'documento', empId, titulo: nombre });
        if (alGuardar && e) alGuardar(d, e, id);
      });
      bajar(blob, nombre + '.docx');
      toast(`Listo: ${nombre}. Quedó guardado en Documentos.`);
      render();
      return id;
    } catch (err) { toast('No se generó el documento: ' + (err && err.message ? err.message : msgGitHub(err))); return null; }
  }
  async function bajarDoc(docId) {
    const doc = R.datos.documentos.find((x) => x.id === docId); if (!doc) return;
    try { await cargarDocx(); const { nombre, blob } = await Docs().blob(doc.tipo, doc.datos); bajar(blob, nombre + '.docx'); }
    catch (err) { toast(err.message || 'No se pudo descargar.'); }
  }

  // Expediente del empleado
  let docsDe = null, firmandoDoc = null;
  const rutaFirmado = (docId) => `datos/rrhh-firmados/${docId}.enc`;
  function abrirDocs(empId) {
    docsDe = empId; pintarDocs(); mostrarError('#docs-err', ''); $('#dlg-docs').showModal();
  }
  function pintarDocs() {
    const e = R.datos.empleados.find((x) => x.id === docsDe); if (!e) return;
    $('#docs-titulo').textContent = `Documentos · ${e.nombre}`;
    const lista = R.datos.documentos.filter((x) => x.empId === docsDe).sort((a, b) => String(b.en).localeCompare(String(a.en)));
    $('#docs-lista').innerHTML = lista.length
      ? `<ul class="rh-docs">${lista.map((x) => `<li><div><div class="tit">${esc(x.titulo)}</div><div class="sub">${esc(dtFmt.format(new Date(x.en)))} · ${esc(quien(x.por))}${x.firmado ? ' · <span class="chip sg-ok">Firmado</span>' : ' · <span class="chip sg-no">Sin firmar</span>'}</div></div>
          <div class="acc"><button class="btn" type="button" data-doc-bajar="${esc(x.id)}">Descargar Word</button>${x.firmado ? `<button class="btn" type="button" data-doc-ver="${esc(x.id)}">Ver firmado</button>` : `<button class="btn" type="button" data-doc-subir="${esc(x.id)}">Subir firmado</button>`}</div></li>`).join('')}</ul>`
      : '<p class="rep-note" style="margin:0">Aún no hay documentos de este empleado. Genera el primero abajo.</p>';
    const t = tipoDe(e);
    $('#docs-tipo').value = t ? 'contrato' : $('#docs-tipo').value;
    $('#docs-salcontrato').value = ''; $('#docs-smmlvcontrato').value = ''; $('#docs-auxcontrato').value = '';
    $('#docs-llamado-hechos').value = '';
    pintarSalContrato();
  }
  $('#docs-sug-aux').addEventListener('click', () => {
    const e = R.datos.empleados.find((x) => x.id === docsDe); if (!e) return;
    sugerirSmmlv({ value: e.ingreso || '' }, $('#docs-smmlvcontrato'), $('#docs-auxcontrato'));
  });
  // Salario mínimo y auxilio de transporte histórico, por año (para contratos con fecha de ingreso de años anteriores)
  const SMMLV_HIST = {
    2019: [828116, 97032], 2020: [877803, 102854], 2021: [908526, 106454], 2022: [1000000, 117172],
    2023: [1160000, 140606], 2024: [1300000, 162000], 2025: [1423500, 200000], 2026: [1750905, 249095],
  };
  function sugerirSmmlv(ingresoInput, smmlvInput, auxInput) {
    const anio = Number(String(ingresoInput.value || '').slice(0, 4));
    const par = SMMLV_HIST[anio];
    if (!par) { toast(anio ? `No tengo el salario mínimo de ${anio} guardado; escríbelo a mano.` : 'Escribe primero la fecha de ingreso.'); return; }
    smmlvInput.value = par[0].toLocaleString('es-CO'); auxInput.value = par[1].toLocaleString('es-CO');
  }
  function pintarSalContrato() {
    const esContrato = $('#docs-tipo').value === 'contrato';
    $('#docs-salcontrato-wrap').hidden = !esContrato; $('#docs-smmlvcontrato-wrap').hidden = !esContrato; $('#docs-auxcontrato-wrap').hidden = !esContrato;
    $('#docs-llamado-wrap').hidden = $('#docs-tipo').value !== 'llamado';
  }
  $('#docs-tipo').addEventListener('change', pintarSalContrato);
  $('#dlg-docs').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-doc-bajar], [data-doc-ver], [data-doc-subir]'); if (!b) return;
    if (b.dataset.docBajar) bajarDoc(b.dataset.docBajar);
    else if (b.dataset.docSubir) { firmandoDoc = b.dataset.docSubir; $('#docs-firmado').value = ''; $('#docs-firmado').click(); }
    else if (b.dataset.docVer) {
      const doc = R.datos.documentos.find((x) => x.id === b.dataset.docVer); if (!doc || !doc.firmado) return;
      const w = window.open('', '_blank');
      try {
        const f = await GH.leer(doc.firmado.ruta); if (!f) throw new Error('No encontré el archivo.');
        const url = URL.createObjectURL(new Blob([await Cripto.descifrar(A.maestra, f.bytes)], { type: doc.firmado.tipo || 'application/pdf' }));
        if (w) w.location.href = url; else bajar(new Blob([await Cripto.descifrar(A.maestra, f.bytes)], { type: doc.firmado.tipo }), doc.firmado.nombre || 'firmado.pdf');
      } catch (err) { if (w) w.close(); mostrarError('#docs-err', 'No se pudo abrir: ' + (err.message || msgGitHub(err))); }
    }
  });
  $('#docs-firmado').addEventListener('change', async () => {
    const f = $('#docs-firmado').files[0]; if (!f || !firmandoDoc) return;
    if (f.size > 15 * 1024 * 1024) return mostrarError('#docs-err', 'El archivo pesa más de 15 MB. Escanéalo con menos resolución.');
    mostrarError('#docs-err', '');
    const docId = firmandoDoc; firmandoDoc = null;
    try {
      toast('Subiendo el documento firmado…');
      const ruta = rutaFirmado(docId);
      const prev = await GH.leer(ruta).catch(() => null);
      await GH.escribir(ruta, await Cripto.cifrar(A.maestra, new Uint8Array(await f.arrayBuffer())), prev && prev.sha);
      await mutar((d) => {
        const doc = d.documentos.find((x) => x.id === docId); if (!doc) return false;
        doc.firmado = { ruta, nombre: f.name, tipo: f.type || 'application/pdf', en: new Date().toISOString(), por: A.uid };
        anotar(d, { tipo: 'firmado', empId: doc.empId, titulo: doc.titulo });
      });
      toast('Documento firmado guardado.'); pintarDocs(); render();
    } catch (err) { mostrarError('#docs-err', 'No se subió: ' + msgGitHub(err)); }
  });
  $('#docs-generar').addEventListener('click', async () => {
    const tipo = $('#docs-tipo').value, e = R.datos.empleados.find((x) => x.id === docsDe); if (!e) return;
    mostrarError('#docs-err', '');
    if (tipo === 'suspension') { $('#dlg-docs').close(); abrirSuspension(e.id, 0, null); return; }
    if (tipo === 'terminacion') { $('#dlg-docs').close(); abrirRetiro(e.id); return; }
    if (tipo === 'contrato' && !tipoDe(e)) return mostrarError('#docs-err', 'Primero escoge el tipo de contrato del empleado (tócalo en la lista y edítalo).');
    if (tipo === 'noprorroga') { if (tipoDe(e) !== 'fijo' || !e.contratoFin) return mostrarError('#docs-err', 'El preaviso de no prórroga es para contratos a término fijo con fecha de terminación.'); await notificarNoProrroga(e.id); pintarDocs(); return; }
    let extra = {};
    if (tipo === 'contrato') {
      const salarioContrato = Math.round(parseMonto($('#docs-salcontrato').value) || 0);
      const smmlvContrato = Math.round(parseMonto($('#docs-smmlvcontrato').value) || 0);
      const auxContrato = Math.round(parseMonto($('#docs-auxcontrato').value) || 0);
      extra = { ...(salarioContrato > 0 ? { salarioContrato } : {}), ...(smmlvContrato > 0 ? { smmlv: smmlvContrato } : {}), ...(auxContrato > 0 ? { aux: auxContrato } : {}) };
    }
    if (tipo === 'llamado') {
      const hechos = $('#docs-llamado-hechos').value.trim();
      if (!hechos) return mostrarError('#docs-err', 'Escribe los hechos del llamado de atención.');
      extra = { hechos };
    }
    if (tipo === 'citacion' || tipo === 'acta') {
      const s = R.datos.suspensiones.filter((x) => x.empId === e.id).slice(-1)[0];
      extra = { susp: s && !s.docId ? s : {} };
    }
    const b = $('#docs-generar'); b.disabled = true;
    await generarDoc(e.id, tipo, extra);
    b.disabled = false; pintarDocs();
  });

  // ---------- certificados y soportes: un solo lugar para subir cualquier archivo ya existente ----------
  // (certificado de ARL/EPS/pensión/caja de un empleado, o un soporte de toda la empresa como la planilla pagada o un paz y salvo)
  const rutaCert = (id) => `datos/rrhh-soportes/${id}.enc`;
  function abrirCertificados() {
    $('#cert-emp').innerHTML = '<option value="">Toda la empresa (no es de un empleado)</option>' +
      R.datos.empleados.filter(deEmpresa).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).map((e) => `<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join('');
    $('#cert-titulo').value = ''; $('#cert-buscar').value = '';
    mostrarError('#cert-err', '');
    pintarCertificados();
    $('#dlg-cert').showModal();
  }
  function pintarCertificados() {
    const q = ($('#cert-buscar').value || '').toLowerCase().trim();
    const nombreEmp = (empId) => { const e = R.datos.empleados.find((x) => x.id === empId); return e ? e.nombre : ''; };
    let lista = (R.datos.certificados || []).filter((x) => x.empId ? deEmpresa(R.datos.empleados.find((e) => e.id === x.empId) || {}) : deEmpresa({ empresa: x.empresa }));
    if (q) lista = lista.filter((x) => x.titulo.toLowerCase().includes(q) || nombreEmp(x.empId).toLowerCase().includes(q));
    lista = lista.sort((a, b) => String(b.en).localeCompare(String(a.en)));
    $('#cert-lista').innerHTML = lista.length
      ? `<ul class="rh-docs">${lista.map((x) => `<li><div><div class="tit">${esc(x.titulo)}</div><div class="sub">${esc(x.empId ? nombreEmp(x.empId) : 'Toda la empresa')} · ${esc(dtFmt.format(new Date(x.en)))} · ${esc(quien(x.por))}</div></div>
          <div class="acc"><button class="btn" type="button" data-cert-ver="${esc(x.id)}">Descargar</button>${A.isAdmin ? `<button class="btn" type="button" data-cert-borrar="${esc(x.id)}">Eliminar</button>` : ''}</div></li>`).join('')}</ul>`
      : '<p class="rep-note" style="margin:0">Aún no has subido nada aquí. Súbelo una vez y luego lo descargas cuando lo necesites.</p>';
  }
  $('#dlg-cert').addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-cert-ver], [data-cert-borrar]'); if (!b) return;
    if (b.dataset.certVer) {
      const x = (R.datos.certificados || []).find((s) => s.id === b.dataset.certVer); if (!x) return;
      const w = window.open('', '_blank');
      try {
        const f = await GH.leer(x.archivo.ruta); if (!f) throw new Error('No encontré el archivo.');
        const url = URL.createObjectURL(new Blob([await Cripto.descifrar(A.maestra, f.bytes)], { type: x.archivo.tipo || 'application/pdf' }));
        if (w) w.location.href = url; else bajar(new Blob([await Cripto.descifrar(A.maestra, f.bytes)], { type: x.archivo.tipo }), x.archivo.nombre || 'documento.pdf');
      } catch (err) { if (w) w.close(); mostrarError('#cert-err', 'No se pudo abrir: ' + (err.message || msgGitHub(err))); }
    } else if (b.dataset.certBorrar) {
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = '¿Eliminar? Toca de nuevo'; return; }
      try { await mutar((d) => { d.certificados = (d.certificados || []).filter((s) => s.id !== b.dataset.certBorrar); }); pintarCertificados(); }
      catch (err) { mostrarError('#cert-err', msgGitHub(err)); }
    }
  });
  $('#cert-buscar').addEventListener('input', pintarCertificados);
  $('#cert-subir').addEventListener('click', () => {
    const titulo = $('#cert-titulo').value.trim();
    if (!titulo) return mostrarError('#cert-err', 'Escribe un título, por ejemplo "Certificado de afiliación ARL".');
    mostrarError('#cert-err', '');
    $('#cert-archivo').value = ''; $('#cert-archivo').click();
  });
  $('#cert-archivo').addEventListener('change', async () => {
    const f = $('#cert-archivo').files[0]; if (!f) return;
    const titulo = $('#cert-titulo').value.trim(); if (!titulo) return;
    if (f.size > 15 * 1024 * 1024) return mostrarError('#cert-err', 'El archivo pesa más de 15 MB. Escanéalo con menos resolución.');
    mostrarError('#cert-err', '');
    const id = nuevoId(), empId = $('#cert-emp').value || null, empresa = R.empresa || EMPRESA_DEF;
    try {
      toast('Subiendo…');
      const ruta = rutaCert(id);
      await GH.escribir(ruta, await Cripto.cifrar(A.maestra, new Uint8Array(await f.arrayBuffer())));
      await mutar((d) => {
        d.certificados = d.certificados || [];
        d.certificados.push({ id, empId, titulo, empresa, archivo: { ruta, nombre: f.name, tipo: f.type || 'application/pdf' }, en: new Date().toISOString(), por: A.uid });
      });
      $('#cert-titulo').value = '';
      toast('Guardado.'); pintarCertificados();
    } catch (err) { mostrarError('#cert-err', 'No se subió: ' + msgGitHub(err)); }
  });

  // ---------- pasos de la quincena ----------
  function pasosNomina(emps, p, cerrado) {
    const clave = claveQ(R.mes, R.q), ini = inicioQ(clave), fin = finQ(clave);
    const ing = emps.filter((e) => e.ingreso && e.ingreso >= ini && e.ingreso <= fin).length;
    const ret = emps.filter((e) => e.retiro && e.retiro >= ini && e.retiro <= fin).length;
    const conNov = emps.filter((e) => { const f = filaDe(e, R.mes, R.q); return [...DIAS.slice(1), ...HORAS].some(([k]) => Number(f[k]) > 0); }).length;
    const pend = pendientesQ(R.mes, R.q);
    const neto = emps.reduce((s, e) => s + calcular(e, filaDe(e, R.mes, R.q)).neto, 0);
    const paso = (n, estado, titulo, detalle, accion) => `<li class="${estado}"><span class="rh-num">${estado === 'ok' ? '✓' : estado === 'warn' ? '!' : n}</span><div><b>${titulo}</b><span>${detalle}</span>${accion || ''}</div></li>`;
    const plural = (k, s, pl) => `${k} ${k === 1 ? s : pl}`;
    return `<ol class="rh-pasos" aria-label="Pasos de la quincena">
      ${paso(1, 'info', 'Ingresos y retiros', ing || ret ? `${[ing && plural(ing, 'ingreso', 'ingresos'), ret && plural(ret, 'retiro', 'retiros')].filter(Boolean).join(' y ')} en esta quincena` : 'Nadie entró ni salió', '<button class="rh-link" type="button" data-rh-ir="emp:activos">Ver empleados</button>')}
      ${paso(2, 'info', 'Novedades', conNov ? `${plural(conNov, 'persona', 'personas')} con novedades u horas extra` : 'Sin novedades todavía', cerrado ? '' : '<button class="rh-link" type="button" data-rh-ir="novedad">Registrar novedad</button>')}
      ${paso(3, pend.length ? 'warn' : 'ok', 'Fechas y memorandos', pend.length ? pend.slice(0, 3).map((x) => esc(x.texto)).join('<br>') + (pend.length > 3 ? `<br>y ${pend.length - 3} más` : '') : 'Todo completo', pend.length && !cerrado ? '<button class="rh-link" type="button" data-rh-pend="1">Completar ahora</button>' : '')}
      ${paso(4, 'info', 'Revisar totales', `Neto a pagar: <b>${fmt(neto)}</b>`, '<button class="rh-link" type="button" data-rh="xls-nom">Descargar Excel</button>')}
      ${paso(5, cerrado ? 'ok' : 'info', 'Cerrar quincena', cerrado ? 'Cerrada: ya no se puede modificar' : A.isAdmin ? 'Cuando todo esté bien, toca <b>Cerrar quincena</b>' : 'La cierra la administradora', '')}
    </ol>`;
  }
  function completarPendiente() {
    const x = pendientesQ(R.mes, R.q)[0]; if (!x) return;
    const clave = claveQ(R.mes, R.q);
    if (x.tipo === 'fechas') abrirFechas(x.e.id, x.k, clave);
    else abrirSuspension(x.e.id, Number(filaDe(x.e, R.mes, R.q).sus) || 0, clave);
  }

  // ---------- asistente "Registrar novedad" ----------
  const TIPO_AYUDA = {
    vac: 'Escribe el primer y el último día de vacaciones. La app cuenta los días hábiles de lunes a viernes; si trabaja los sábados o hay un festivo, corrige el número abajo.',
    'inc|ige': 'Las fechas están en la incapacidad que expide la EPS.',
    'inc|irl': 'Para accidentes o enfermedades de trabajo; la paga la ARL.',
    'lr|lr': 'Luto, calamidad doméstica, matrimonio u otro permiso pagado.',
    'lr|lma': 'Las fechas están en la licencia que expide la EPS.',
    lnr: 'Permiso sin sueldo que pidió el trabajador. Esos días no se pagan.',
    sus: 'Después de guardar se abre el memorando de suspensión para escribir los hechos y generarlo.',
  };
  const NOMBRE_TIPO = { vac: 'Vacaciones', 'inc|ige': 'Incapacidad (enfermedad general)', 'inc|irl': 'Incapacidad (laboral, ARL)', 'lr|lr': 'Licencia remunerada', 'lr|lma': 'Licencia de maternidad o paternidad', lnr: 'Licencia no remunerada', sus: 'Suspensión' };
  const PILA_TIPO = { vac: 'VAC', 'inc|ige': 'IGE', 'inc|irl': 'IRL', 'lr|lr': 'VAC-LR (licencia remunerada)', 'lr|lma': 'LMA', lnr: 'SLN', sus: 'SLN' };
  const mesSiguiente = (mes) => { const [y, m] = mes.split('-').map(Number); return `${m === 12 ? y + 1 : y}-${pad2(m === 12 ? 1 : m + 1)}`; };
  const corta = (x) => `${Number(x.slice(8))}/${Number(x.slice(5, 7))}`;
  function habiles(a, b) {
    let n = 0;
    for (let t = Date.parse(a + 'T12:00:00Z'), fin = Date.parse(b + 'T12:00:00Z'); t <= fin; t += 864e5) { const d = new Date(t).getUTCDay(); if (d >= 1 && d <= 5) n++; }
    return n;
  }
  // Reparte un rango de fechas en quincenas (mes comercial de 30 días)
  function partesRango(k, ini, fin) {
    const out = [];
    let mes = ini.slice(0, 7), q = Number(ini.slice(8)) <= 15 ? 1 : 2;
    for (let i = 0; i < 26; i++) {
      const clave = claveQ(mes, q), a0 = inicioQ(clave), b0 = finQ(clave);
      if (a0 > fin) break;
      const a = ini > a0 ? ini : a0, b = fin < b0 ? fin : b0;
      if (b >= a) {
        let dias;
        if (k === 'vac') dias = habiles(a, b);
        else {
          dias = diasRango(a, b) - (b.slice(8) === '31' ? 1 : 0);
          if (q === 2 && b === b0 && diasMes(mes) < 30) dias += 30 - diasMes(mes); // febrero cuenta como 30
        }
        out.push({ mes, q, clave, a, b, dias: Math.max(0, Math.min(15, dias)) });
      }
      if (q === 1) q = 2; else { q = 1; mes = mesSiguiente(mes); }
    }
    return out;
  }
  // Tipos "simples" (un número por quincena, sin rango de fechas): horas extra, recargos, o un pago no salarial.
  const HEP_TIPOS = { hed: 1, hen: 1, rn: 1, rdf: 1, hedf: 1, henf: 1, otros: 1 };
  const HEP_TIPO_AYUDA = {
    hed: 'Trabajó más de las horas normales, de día (6 a.m. a 9 p.m.).', hen: 'Trabajó más de las horas normales, de noche (9 p.m. a 6 a.m.).',
    rn: 'Trabajó su horario normal, pero de noche: se le paga el recargo, no una hora completa extra.',
    rdf: 'Trabajó su horario normal un domingo o festivo: se le paga el recargo.',
    hedf: 'Trabajó horas extra de día, un domingo o festivo.', henf: 'Trabajó horas extra de noche, un domingo o festivo.',
    otros: 'Un pago que no es salario: no cotiza a seguridad social ni cuenta para vacaciones o cesantías. Ej.: auxilio no constitutivo de salario, bonificación ocasional.',
  };
  // Horas entre dos horas del día (HH:MM), cruzando medianoche si la hora final es menor
  function horasEntre(hd, hh) {
    const m = (t) => { const [h, mi] = t.split(':').map(Number); return h * 60 + mi; };
    let d = m(hh) - m(hd); if (d <= 0) d += 1440;
    return Math.round(d / 60 * 10) / 10;
  }
  let asis = null; // { edit: {clave: días}, partes: [], problemas: n, finTocado }
  function abrirAsistente(empId) {
    const ref = R.tab === 'nom' ? R.mes : mesActual();
    const desde = `${mesAnterior(ref)}-01`;
    const emps = R.datos.empleados.filter(deEmpresa).filter((e) => !e.retiro || e.retiro >= desde).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
    $('#asis-emp').innerHTML = '<option value="">Escoge una persona…</option>' + emps.map((e) => `<option value="${esc(e.id)}">${esc(e.nombre)}${R.empresa ? '' : ' · ' + esc((e.empresa || EMPRESA_DEF).replace(/ S\.A\.S\.?$/i, ''))}</option>`).join('');
    $('#asis-emp').value = empId || '';
    $('#asis-tipo').value = 'vac'; $('#asis-ini').value = ''; $('#asis-fin').value = '';
    $('#asis-mes2').value = R.tab === 'nom' ? R.mes : mesActual(); $('#asis-mes2').max = mesActual();
    $('#asis-q2').value = String(R.tab === 'nom' ? R.q : quincenaHoy().q);
    $('#asis-cant').value = ''; $('#asis-concepto').value = ''; $('#asis-obra').value = '';
    $('#asis-dia').value = ''; $('#asis-dia').max = todayISO(); $('#asis-horadesde').value = ''; $('#asis-horahasta').value = '';
    const centros = (A.compras && A.compras.centros()) || [];
    if (centros.length) $('#cc-lista').innerHTML = centros.map((c) => `<option value="${esc(c.codigo + ' · ' + c.nombre)}"></option>`).join('');
    asis = { edit: {}, partes: [], problemas: 0, finTocado: false, diasObra: [] };
    mostrarError('#asis-err', ''); pintarTipoAsis(); pintarAsis(); $('#dlg-asis').showModal();
  }
  // Muestra las fechas (licencias, incapacidades…), el día y horario (horas extra/recargos) o el mes/quincena, obra, calendario y valor (pagos), según el tipo
  function pintarTipoAsis() {
    const tipo = $('#asis-tipo').value, esHoras = !!HEP_TIPOS[tipo] && tipo !== 'otros', esPago = tipo === 'otros', simple = esHoras || esPago;
    $('#asis-ini-wrap').hidden = simple; $('#asis-fin-wrap').hidden = simple;
    $('#asis-ini').required = !simple; $('#asis-fin').required = !simple;
    $('#asis-mes2-wrap').hidden = !esPago; $('#asis-q2-wrap').hidden = !esPago;
    $('#asis-dia-wrap').hidden = !esHoras; $('#asis-horadesde-wrap').hidden = !esHoras; $('#asis-horahasta-wrap').hidden = !esHoras;
    $('#asis-cant-wrap').hidden = !esPago;
    $('#asis-obra-wrap').hidden = !esPago; $('#asis-dias-wrap').hidden = !esPago;
    $('#asis-concepto-wrap').hidden = !esPago;
    if (esPago) pintarDiasGrid();
  }
  // Calendario de la quincena escogida para el auxilio/bonificación: se tocan los días que correspondan
  function pintarDiasGrid() {
    if (!asis) return;
    const mes = $('#asis-mes2').value, q = Number($('#asis-q2').value);
    if (!mes) { $('#asis-dias-grid').innerHTML = ''; return; }
    const ini = q === 1 ? 1 : 16, fin = q === 1 ? 15 : diasMes(mes);
    const dias = []; for (let d = ini; d <= fin; d++) dias.push(d);
    $('#asis-dias-grid').innerHTML = dias.map((d) => `<button class="qbtn" type="button" data-asis-dia="${d}" aria-pressed="${asis.diasObra.includes(d)}">${d}</button>`).join('');
  }
  $('#dlg-asis').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-asis-dia]');
    if (!t || !asis) return;
    const d = Number(t.dataset.asisDia);
    if (asis.diasObra.includes(d)) asis.diasObra = asis.diasObra.filter((x) => x !== d); else asis.diasObra = [...asis.diasObra, d].sort((a, b) => a - b);
    pintarDiasGrid(); pintarAsis();
  });
  // "3, 7 y 9 de noviembre"
  function diasTexto(dias, mes) {
    if (!dias.length) return '';
    const ord = dias.slice().sort((a, b) => a - b);
    const lista = ord.length === 1 ? String(ord[0]) : ord.slice(0, -1).join(', ') + ' y ' + ord[ord.length - 1];
    return `${lista} de ${nombreMes(mes).toLowerCase()}`;
  }
  // Vista previa de un pago no salarial (p. ej. auxilio de transporte a una obra): cuánto queda y en qué quincena
  function pintarAsisPago() {
    const e = R.datos.empleados.find((x) => x.id === $('#asis-emp').value);
    const mes = $('#asis-mes2').value, q = Number($('#asis-q2').value), cant = parseMonto($('#asis-cant').value);
    const obraTxt = $('#asis-obra').value.trim(), dias = (asis && asis.diasObra) || [];
    const res = $('#asis-res'), go = $('#asis-go');
    go.disabled = true;
    if (!e || !mes || !isFinite(cant) || !(cant > 0)) { res.innerHTML = `<p class="rh-asis-falta">${!e ? 'Escoge a la persona.' : 'Escribe el valor del pago.'}</p>`; return; }
    const clave = claveQ(mes, q), p = R.datos.periodos[clave] || {};
    if (p.estado === 'cerrado') { res.innerHTML = `<p class="rh-asis-falta">La quincena del ${esc(nombreQ(mes, q))} ya está cerrada.</p>`; return; }
    if (obraTxt && A.compras && A.compras.centros().length && !A.compras.centros().some((c) => c.codigo === A.compras.ccDeInput(obraTxt))) {
      res.innerHTML = '<p class="rh-asis-falta">No encontré esa obra: escribe el nombre o el código y elígela de la lista.</p>'; return;
    }
    const f = filaDe(e, mes, q), antes = Number(f.otros) || 0, despues = antes + Math.round(cant);
    const obra = obraTxt && A.compras ? A.compras.ccTexto(A.compras.ccDeInput(obraTxt)) : '';
    res.innerHTML = `<p class="rh-asis-resumen">✔ <b>${esc(e.nombre)}</b>, quincena del ${esc(nombreQ(mes, q))}: ${antes ? `tenía ${fmt(antes)}, quedará en <b>${fmt(despues)}</b>` : `queda en <b>${fmt(despues)}</b>`} de bonificación o auxilio no constitutivo de salario${obra ? ` · obra ${esc(obra)}` : ''}${dias.length ? ` · ${esc(diasTexto(dias, mes))}` : ''}.</p>`;
    go.disabled = false;
  }
  // Vista previa de horas extra o un recargo: con el día y el horario calcula las horas y el valor
  function pintarAsisHoras(tipo) {
    const e = R.datos.empleados.find((x) => x.id === $('#asis-emp').value);
    const dia = $('#asis-dia').value, hd = $('#asis-horadesde').value, hh = $('#asis-horahasta').value;
    const res = $('#asis-res'), go = $('#asis-go');
    go.disabled = true;
    if (!e || !dia || !hd || !hh) { res.innerHTML = `<p class="rh-asis-falta">${!e ? 'Escoge a la persona.' : 'Escribe el día y de qué hora a qué hora.'}</p>`; return; }
    const horas = horasEntre(hd, hh);
    if (!(horas > 0)) { res.innerHTML = '<p class="rh-asis-falta">La hora final debe ser distinta de la inicial.</p>'; return; }
    const mes = dia.slice(0, 7), q = Number(dia.slice(8)) <= 15 ? 1 : 2, clave = claveQ(mes, q), p = R.datos.periodos[clave] || {};
    if (p.estado === 'cerrado') { res.innerHTML = `<p class="rh-asis-falta">La quincena del ${esc(nombreQ(mes, q))} ya está cerrada.</p>`; return; }
    const f = filaDe(e, mes, q), antes = Number(f[tipo]) || 0, despues = Math.round((antes + horas) * 10) / 10;
    const P = R.datos.param, sal = Number(e.salario) || 0, hora = sal / (P.horasMes || 210);
    const valor = Math.round(tipo === 'rn' ? hora * horas * P.rec.rn / 100 : tipo === 'rdf' ? hora * horas * P.rec.rdf / 100 : hora * horas * (1 + P.rec[tipo] / 100));
    res.innerHTML = `<p class="rh-asis-resumen">✔ <b>${esc(e.nombre)}</b>, el ${esc(fmtDate(dia))} de ${esc(hd)} a ${esc(hh)}: <b>${horas} h</b> de ${esc((HORAS.find(([k]) => k === tipo) || [, ''])[1])}, <b>${fmt(valor)}</b>. Queda en la quincena del ${esc(nombreQ(mes, q))}${antes ? `, con <b>${despues} h</b> en total de este tipo` : ''}.</p>`;
    go.disabled = false;
  }
  function pintarAsis() {
    if (!asis) return;
    const tipo = $('#asis-tipo').value;
    $('#asis-tipo-ayuda').textContent = TIPO_AYUDA[tipo] || HEP_TIPO_AYUDA[tipo] || '';
    if (tipo === 'otros') { pintarAsisPago(); return; }
    if (HEP_TIPOS[tipo]) { pintarAsisHoras(tipo); return; }
    const [k, clase] = tipo.split('|');
    const e = R.datos.empleados.find((x) => x.id === $('#asis-emp').value);
    const ini = $('#asis-ini').value, fin = $('#asis-fin').value;
    const go = $('#asis-go');
    asis.partes = []; asis.problemas = 0; go.disabled = true;
    if (!e || !ini || !fin) { $('#asis-res').innerHTML = `<p class="rh-asis-falta">${!e ? 'Escoge a la persona.' : 'Escribe las fechas. Si es un solo día, pon la misma fecha en las dos casillas.'}</p>`; return; }
    if (fin < ini) { $('#asis-res').innerHTML = '<p class="rh-asis-falta">La fecha final no puede ser antes de la inicial.</p>'; return; }
    if (diasRango(ini, fin) > 180) { $('#asis-res').innerHTML = '<p class="rh-asis-falta">El rango tiene más de 180 días. Revisa las fechas.</p>'; return; }
    const partes = partesRango(k, ini, fin);
    const filas = partes.map((x) => {
      const f = filaDe(e, x.mes, x.q), p = R.datos.periodos[x.clave] || {}, base = diasBase(e, x.mes, x.q);
      if (asis.edit[x.clave] != null) x.dias = asis.edit[x.clave];
      const antes = Number(f[k]) || 0, prev = (f.fechas || {})[k];
      const mismo = !!(prev && prev.ini <= x.b && prev.fin >= x.a); // se cruza con lo ya registrado: se reemplaza
      x.nuevo = mismo || !antes ? x.dias : antes + x.dias;
      x.rango = mismo || !prev ? { ini: x.a, fin: x.b } : { ini: prev.ini < x.a ? prev.ini : x.a, fin: prev.fin > x.b ? prev.fin : x.b };
      const otros = DIAS.filter(([kk]) => kk !== 'dias' && kk !== k).reduce((s, [kk]) => s + (Number(f[kk]) || 0), 0);
      const problema = p.estado === 'cerrado' ? 'Esta quincena ya está cerrada.' : !base ? 'No tiene días en esta quincena (revisa ingreso o retiro).' : x.nuevo + otros > base ? `Pasa de los ${base} días de la quincena.` : '';
      if (problema) asis.problemas++;
      const queda = base - otros - x.nuevo;
      return `<tr class="${problema ? 'mal' : ''}"><td>${esc(nombreQ(x.mes, x.q))}</td><td>${esc(x.a === x.b ? corta(x.a) : `${corta(x.a)} al ${corta(x.b)}`)}</td>
        <td class="n"><input class="rh-in" data-asis-dias="${x.clave}" inputmode="numeric" value="${x.dias}" aria-label="Días en la quincena del ${esc(nombreQ(x.mes, x.q))}"></td>
        <td>${problema ? `<b>${esc(problema)}</b>` : `Días trabajados: <b>${Math.max(0, queda)}</b>${antes && !mismo ? `<br><small>Ya tenía ${antes}; quedará en ${x.nuevo}</small>` : antes && mismo ? `<br><small>Reemplaza lo registrado (${antes})</small>` : ''}`}</td></tr>`;
    }).join('');
    asis.partes = partes;
    const total = partes.reduce((s, x) => s + x.dias, 0);
    $('#asis-res').innerHTML = `<div class="rh-asis-res">
      <table class="rh-tabla"><thead><tr><th>Quincena</th><th>Fechas</th><th class="n">Días</th><th>Cómo queda</th></tr></thead><tbody>${filas}</tbody></table>
      <p class="rh-asis-resumen">✔ <b>${esc(e.nombre)}</b>: ${esc(NOMBRE_TIPO[tipo].toLowerCase())} ${esc(rangoTxt({ ini, fin }))} → <b>${total} ${total === 1 ? 'día' : 'días'}</b>${partes.length > 1 ? ` repartidos en ${partes.length} quincenas` : ''}. En la planilla sale como <b>${esc(PILA_TIPO[tipo])}</b>.${k === 'vac' || k === 'lr' ? ' Se paga como un día normal.' : k === 'inc' ? ' Se paga al 66,67 % (mínimo un día de salario mínimo).' : ' Esos días no se pagan.'}</p></div>`;
    go.disabled = !!asis.problemas || !total;
  }
  $('#dlg-asis').addEventListener('change', (ev) => {
    if (!asis) return;
    if (ev.target.dataset.asisDias) { const v = Math.max(0, Math.min(15, Math.round(Number(ev.target.value) || 0))); asis.edit[ev.target.dataset.asisDias] = v; }
    if (ev.target.id === 'asis-tipo') { asis.edit = {}; asis.diasObra = []; pintarTipoAsis(); }
    else if (ev.target.id === 'asis-ini' || ev.target.id === 'asis-fin') asis.edit = {};
    else if (ev.target.id === 'asis-mes2' || ev.target.id === 'asis-q2') { asis.diasObra = []; pintarDiasGrid(); }
    pintarAsis();
  });
  $('#dlg-asis').addEventListener('input', (ev) => {
    if (!asis) return;
    if (ev.target.id === 'asis-fin') asis.finTocado = !!ev.target.value;
    // Al escribir el primer día se propone el mismo como último (se puede cambiar)
    if (ev.target.id === 'asis-ini' && ev.target.value && (!asis.finTocado || $('#asis-fin').value < ev.target.value)) { $('#asis-fin').value = ev.target.value; asis.finTocado = false; }
    if (['asis-mes2', 'asis-q2', 'asis-cant', 'asis-concepto', 'asis-obra', 'asis-dia', 'asis-horadesde', 'asis-horahasta'].includes(ev.target.id)) pintarAsis();
  });
  $('#asis-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const tipo = $('#asis-tipo').value;
    const b = $('#asis-go'); b.disabled = true;
    const empId0 = $('#asis-emp').value;
    // Un pago no salarial: un valor en una quincena, se suma a lo que ya tenga
    if (tipo === 'otros') {
      const mes = $('#asis-mes2').value, q = Number($('#asis-q2').value);
      const cant = Math.round(parseMonto($('#asis-cant').value));
      const concepto = $('#asis-concepto').value.trim();
      const obraTxt = $('#asis-obra').value.trim(), dias = (asis && asis.diasObra && asis.diasObra.length) ? asis.diasObra.slice() : [];
      const cc = obraTxt && A.compras ? A.compras.ccDeInput(obraTxt) : '';
      if (!empId0) { mostrarError('#asis-err', 'Escoge a la persona.'); b.disabled = false; return; }
      if (!mes) { mostrarError('#asis-err', 'Escoge el mes.'); b.disabled = false; return; }
      if (!isFinite(cant) || !(cant > 0)) { mostrarError('#asis-err', 'Escribe el valor del pago.'); b.disabled = false; return; }
      if (obraTxt && A.compras && A.compras.centros().length && !A.compras.centros().some((c) => c.codigo === cc)) { mostrarError('#asis-err', 'No encontré esa obra: escríbela de la lista.'); b.disabled = false; return; }
      const clave = claveQ(mes, q);
      try {
        let msg = '';
        await mutar((d) => {
          const p = d.periodos[clave] = d.periodos[clave] || { estado: 'borrador', filas: {} };
          if (p.estado === 'cerrado') { msg = `La quincena del ${nombreQ(mes, q)} ya está cerrada.`; return false; }
          const e = d.empleados.find((x) => x.id === empId0);
          if (!e) { msg = 'El empleado ya no existe.'; return false; }
          p.filas = p.filas || {};
          const fila = p.filas[empId0] = { ...(p.filas[empId0] || {}) };
          const antes = Number(fila.otros) || 0, despues = antes + cant;
          fila.otros = despues;
          if (cc || dias.length) fila.otrosDet = (fila.otrosDet || []).concat([{ valor: cant, cc: cc || '', dias, concepto }]);
          if (concepto) fila.nota = [fila.nota, concepto].filter(Boolean).join(' · ');
          anotar(d, { tipo: 'nomina', periodo: clave, empId: empId0, campo: 'otros', antes, despues });
        });
        if (msg) { mostrarError('#asis-err', msg); b.disabled = false; return; }
        asis = null; $('#dlg-asis').close();
        R.tab = 'nom'; R.mes = mes; R.q = q; render();
        toast('Guardado. La nómina y la planilla ya quedan con el cálculo.');
      } catch (err) { mostrarError('#asis-err', msgGitHub(err)); }
      b.disabled = false;
      return;
    }
    // Horas extra o un recargo: el día y de qué hora a qué hora; la app calcula las horas y el valor
    if (HEP_TIPOS[tipo]) {
      const dia = $('#asis-dia').value, hd = $('#asis-horadesde').value, hh = $('#asis-horahasta').value;
      if (!empId0) { mostrarError('#asis-err', 'Escoge a la persona.'); b.disabled = false; return; }
      if (!dia || !hd || !hh) { mostrarError('#asis-err', 'Escribe el día y de qué hora a qué hora.'); b.disabled = false; return; }
      const horas = horasEntre(hd, hh);
      if (!(horas > 0)) { mostrarError('#asis-err', 'La hora final debe ser distinta de la inicial.'); b.disabled = false; return; }
      const mes = dia.slice(0, 7), q = Number(dia.slice(8)) <= 15 ? 1 : 2, clave = claveQ(mes, q);
      try {
        let msg = '';
        await mutar((d) => {
          const p = d.periodos[clave] = d.periodos[clave] || { estado: 'borrador', filas: {} };
          if (p.estado === 'cerrado') { msg = `La quincena del ${nombreQ(mes, q)} ya está cerrada.`; return false; }
          const e = d.empleados.find((x) => x.id === empId0);
          if (!e) { msg = 'El empleado ya no existe.'; return false; }
          p.filas = p.filas || {};
          const fila = p.filas[empId0] = { ...(p.filas[empId0] || {}) };
          const antes = Number(fila[tipo]) || 0, despues = Math.round((antes + horas) * 10) / 10;
          fila[tipo] = despues;
          fila.horasDet = (fila.horasDet || []).concat([{ tipo, fecha: dia, desde: hd, hasta: hh, horas }]);
          anotar(d, { tipo: 'nomina', periodo: clave, empId: empId0, campo: tipo, antes, despues });
        });
        if (msg) { mostrarError('#asis-err', msg); b.disabled = false; return; }
        asis = null; $('#dlg-asis').close();
        R.tab = 'nom'; R.mes = mes; R.q = q; render();
        toast('Guardado. La nómina y la planilla ya quedan con el cálculo.');
      } catch (err) { mostrarError('#asis-err', msgGitHub(err)); }
      b.disabled = false;
      return;
    }
    // Vacaciones, incapacidad, licencias o suspensión: un rango de fechas que se reparte en quincenas
    if (!asis || !asis.partes.length || asis.problemas) { b.disabled = false; return; }
    const [k, clase] = tipo.split('|');
    const empId = $('#asis-emp').value, ini = $('#asis-ini').value, fin = $('#asis-fin').value;
    const partes = asis.partes.filter((x) => x.dias > 0 || x.nuevo !== x.dias);
    if (!partes.length) { mostrarError('#asis-err', 'No hay días para guardar.'); b.disabled = false; return; }
    try {
      let msg = '';
      await mutar((d) => {
        for (const x of partes) if ((d.periodos[x.clave] || {}).estado === 'cerrado') { msg = `La quincena del ${nombreQ(x.mes, x.q)} ya está cerrada.`; return false; }
        for (const x of partes) {
          const p = d.periodos[x.clave] = d.periodos[x.clave] || { estado: 'borrador', filas: {} };
          p.filas = p.filas || {};
          const fila = p.filas[empId] = { ...(p.filas[empId] || {}) };
          const antes = Number(fila[k]) || 0;
          fila[k] = x.nuevo;
          if (antes !== x.nuevo) anotar(d, { tipo: 'nomina', periodo: x.clave, empId, campo: k, antes, despues: x.nuevo });
          if (NOV[k]) {
            fila.fechas = { ...(fila.fechas || {}), [k]: clase ? { ...x.rango, clase } : { ...x.rango } };
            anotar(d, { tipo: 'fechas', periodo: x.clave, empId, texto: `${NOMBRE_TIPO[tipo]} ${rangoTxt(x.rango)} (Registrar novedad)` });
          }
        }
      });
      if (msg) { mostrarError('#asis-err', msg); b.disabled = false; return; }
      asis = null; $('#dlg-asis').close();
      R.tab = 'nom'; R.mes = partes[0].mes; R.q = partes[0].q; render();
      toast('Novedad guardada.');
      if (k === 'sus') {
        abrirSuspension(empId, partes[0].nuevo, partes[0].clave);
        if (!$('#susp-inicio').closest('.field').hidden) { $('#susp-inicio').value = ini; $('#susp-dias').value = String(diasRango(ini, fin)); pintarSusp(); }
      }
    } catch (err) { mostrarError('#asis-err', msgGitHub(err)); }
    b.disabled = false;
  });

  // ---------- suspensión ----------
  let susp = null; // { empId, clave, dias }
  const inicioQ = (clave) => (clave ? `${clave.slice(0, 7)}-${clave.endsWith('Q1') ? '01' : '16'}` : hoy());
  function abrirSuspension(empId, dias, clave) {
    const e = R.datos.empleados.find((x) => x.id === empId); if (!e) return;
    susp = { empId, clave, dias };
    const previas = R.datos.suspensiones.filter((x) => x.empId === empId && x.docId).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
    const ultima = previas[previas.length - 1];
    $('#susp-intro').innerHTML = clave
      ? `Marcaste <b>${dias} ${dias === 1 ? 'día' : 'días'}</b> de suspensión a <b>${esc(e.nombre)}</b> en la quincena del ${esc(nombreQ(clave.slice(0, 7), Number(clave.slice(-1))))}.`
      : `Memorando de suspensión para <b>${esc(e.nombre)}</b>.`;
    // Si ya tiene una suspensión, preguntar si es la misma (no se hace otro memorando) o una nueva
    const pareceMisma = ultima && clave && Docs().sumarDias(ultima.fin, 1) >= inicioQ(clave);
    $('#susp-cual').innerHTML = ultima && clave ? `<div class="rh-cual">
        <label><input type="radio" name="susp-cual" value="misma"${pareceMisma ? ' checked' : ''}> <span><b>Es la misma suspensión</b> del ${esc(fmtDate(ultima.inicio))} al ${esc(fmtDate(ultima.fin))} (${ultima.dias} días). No se hace otro memorando.</span></label>
        <label><input type="radio" name="susp-cual" value="nueva"${pareceMisma ? '' : ' checked'}> <span><b>Es una suspensión nueva.</b> Se hace un memorando nuevo.</span></label></div>` : '';
    $('#susp-inicio').value = clave ? (pareceMisma ? '' : inicioQ(clave)) : hoy();
    $('#susp-dias').value = dias ? String(dias) : '';
    $('#susp-tipo').value = 'disciplinaria'; $('#susp-proyecto').value = '';
    $('#susp-hechos').value = ''; $('#susp-falta').value = ''; $('#susp-descargos').value = '';
    const pend = R.datos.suspensiones.filter((x) => x.empId === empId && !x.docId).slice(-1)[0];
    if (pend) { $('#susp-tipo').value = pend.tipo === 'obra' ? 'obra' : 'disciplinaria'; $('#susp-proyecto').value = pend.proyecto || ''; $('#susp-hechos').value = pend.hechos || ''; $('#susp-falta').value = pend.falta || ''; $('#susp-descargos').value = pend.descargosFecha || ''; }
    mostrarError('#susp-err', '');
    pintarSusp(); $('#dlg-susp').showModal();
  }
  function pintarSusp() {
    const misma = (document.querySelector('input[name="susp-cual"]:checked') || {}).value === 'misma';
    $('#susp-form').querySelectorAll('.field').forEach((f) => { f.hidden = misma; });
    const obra = $('#susp-tipo').value === 'obra';
    if (!misma) { $('#susp-campo-proyecto').hidden = !obra; $('#susp-campo-hechos').hidden = obra; $('#susp-campo-falta').hidden = obra; $('#susp-campo-descargos').hidden = obra; }
    $('#susp-go').textContent = misma ? 'Guardar (sin memorando nuevo)' : 'Guardar y generar memorando';
    const ini = $('#susp-inicio').value, n = Number($('#susp-dias').value) || 0;
    $('#susp-fin').textContent = ini && n ? `Termina el ${fmtDate(Docs().sumarDias(ini, n - 1))}; regresa el ${fmtDate(Docs().sumarDias(ini, n))}.` : obra ? 'Pon los días que ya sabes que va a durar (ajústalos después si se extiende).' : 'Primera vez: máximo 8 días; si reincide, hasta 2 meses (art. 112 CST).';
  }
  $('#dlg-susp').addEventListener('change', pintarSusp);
  $('#dlg-susp').addEventListener('input', (ev) => { if (ev.target.id === 'susp-dias' || ev.target.id === 'susp-inicio') pintarSusp(); });
  $('#dlg-susp').addEventListener('close', () => { if (susp && susp.clave && !susp.listo) toast('Quedaron los días de suspensión, pero sin memorando. Lo puedes hacer desde Documentos del empleado.'); susp = null; });
  $('#susp-form').addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (!susp) return;
    const s = susp, b = $('#susp-go');
    const misma = (document.querySelector('input[name="susp-cual"]:checked') || {}).value === 'misma';
    if (misma) {
      const ultima = R.datos.suspensiones.filter((x) => x.empId === s.empId && x.docId).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio))).slice(-1)[0];
      b.disabled = true;
      try {
        await mutar((d) => { const x = d.suspensiones.find((y) => y.id === ultima.id); if (!x) return false; x.periodos = [...new Set([...(x.periodos || []), s.clave])]; anotar(d, { tipo: 'suspension', empId: s.empId, texto: `continúa la suspensión del ${fmtDate(x.inicio)} en la quincena del ${nombreQ(s.clave.slice(0, 7), Number(s.clave.slice(-1)))}` }); });
        s.listo = true; $('#dlg-susp').close(); toast('Anotado: es la misma suspensión.');
      } catch (err) { mostrarError('#susp-err', msgGitHub(err)); }
      b.disabled = false; return;
    }
    const tipo = $('#susp-tipo').value === 'obra' ? 'obra' : 'disciplinaria';
    const inicio = $('#susp-inicio').value, dias = Number($('#susp-dias').value) || 0;
    if (!inicio) return mostrarError('#susp-err', 'Escribe la fecha inicial de la suspensión.');
    const maxDias = tipo === 'obra' ? 365 : 60;
    if (!(dias > 0 && dias <= maxDias)) return mostrarError('#susp-err', `Escribe los días de suspensión (máximo ${maxDias}).`);
    const reg = { id: nuevoId(), empId: s.empId, inicio, dias, fin: Docs().sumarDias(inicio, dias - 1), tipo, proyecto: $('#susp-proyecto').value.trim(), hechos: $('#susp-hechos').value.trim(), falta: $('#susp-falta').value.trim(), descargosFecha: $('#susp-descargos').value, periodos: s.clave ? [s.clave] : [], en: new Date().toISOString(), por: A.uid };
    b.disabled = true;
    const id = await generarDoc(s.empId, 'suspension', { susp: reg }, (d, e, docId) => {
      d.suspensiones = d.suspensiones.filter((x) => !(x.empId === s.empId && !x.docId));
      d.suspensiones.push({ ...reg, docId });
      anotar(d, { tipo: 'suspension', empId: s.empId, texto: `${dias} días desde el ${fmtDate(inicio)}` });
    });
    b.disabled = false;
    if (id) { s.listo = true; $('#dlg-susp').close(); }
  });

  // ---------- retiro ----------
  let retirando = null;
  function abrirRetiro(empId) {
    const e = R.datos.empleados.find((x) => x.id === empId); if (!e) return;
    retirando = empId;
    const t = tipoDe(e);
    $('#ret-titulo').textContent = `Retiro · ${e.nombre}`;
    $('#ret-motivo').innerHTML = Object.entries(Docs().MOTIVOS).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
    $('#ret-motivo').value = e.motivoRetiroCod || (t === 'fijo' ? 'vencimiento' : t === 'obra' ? 'obra' : 'renuncia');
    $('#ret-fecha').value = e.retiro || (t === 'fijo' && e.contratoFin) || '';
    $('#ret-preaviso').value = (e.preaviso && e.preaviso.fecha) || '';
    $('#ret-renuncia').value = ''; $('#ret-hechos').value = ''; $('#ret-causal').value = ''; $('#ret-descargos').value = '';
    const [y, m] = hoy().split('-').map(Number), ant = new Date(y, m - 2, 15);
    $('#ret-aportes').value = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric' }).format(ant).replace(' de ', ' de ');
    $('#ret-cert').checked = true;
    mostrarError('#ret-err', ''); pintarRetiro(); $('#dlg-retiro').showModal();
  }
  function pintarRetiro() {
    const m = $('#ret-motivo').value, e = R.datos.empleados.find((x) => x.id === retirando) || {};
    $('#ret-form').querySelectorAll('[data-ret]').forEach((f) => { f.hidden = f.dataset.ret !== m; });
    let nota = '';
    if (m === 'vencimiento' && !(e.preaviso && e.preaviso.fin === ($('#ret-fecha').value || e.contratoFin))) nota = 'No hay preaviso de no prórroga registrado para esta fecha. Si no se le avisó por escrito con 30 días de anticipación, el contrato ya se prorrogó solo: revisa antes de entregar la carta.';
    if (m === 'justa') nota = 'Antes del despido con justa causa debe hacerse la diligencia de descargos (citación y acta en Documentos).';
    if (m === 'sinjusta') nota = 'El despido sin justa causa genera indemnización (art. 64 CST). Confírmalo con gerencia.';
    if (m === 'mutuo') nota = 'La carta sale para que la firmen la empresa y el trabajador.';
    $('#ret-nota').textContent = nota;
  }
  $('#ret-motivo').addEventListener('change', pintarRetiro);
  $('#ret-fecha').addEventListener('change', pintarRetiro);
  $('#ret-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const empId = retirando, fecha = $('#ret-fecha').value, motivo = $('#ret-motivo').value;
    const e = R.datos.empleados.find((x) => x.id === empId); if (!e) return;
    if (!fecha) return mostrarError('#ret-err', 'Escribe la fecha de retiro.');
    if (e.ingreso && fecha < e.ingreso) return mostrarError('#ret-err', 'La fecha de retiro no puede ser antes del ingreso.');
    const retiro = { fecha, motivo, fechaRenuncia: $('#ret-renuncia').value, preaviso: $('#ret-preaviso').value, hechos: $('#ret-hechos').value.trim(), causal: $('#ret-causal').value.trim(), descargosFecha: $('#ret-descargos').value, aportesHasta: $('#ret-aportes').value.trim() };
    const b = $('#ret-go'); b.disabled = true;
    const id = await generarDoc(empId, 'terminacion', { retiro, e: { retiro: fecha } }, (d, x) => {
      const motivoTxt = Docs().MOTIVOS[motivo];
      if (x.retiro !== fecha) anotar(d, { tipo: 'empleado', accion: 'editar', empId, campo: 'Retiro', antes: x.retiro || '', despues: fecha });
      if (x.motivoRetiro !== motivoTxt) anotar(d, { tipo: 'empleado', accion: 'editar', empId, campo: 'Motivo del retiro', antes: x.motivoRetiro || '', despues: motivoTxt });
      x.retiro = fecha; x.motivoRetiro = motivoTxt; x.motivoRetiroCod = motivo;
    });
    if (id && $('#ret-cert').checked) await generarDoc(empId, 'certificado', { fechaDoc: fecha < hoy() ? hoy() : fecha });
    b.disabled = false;
    if (id) $('#dlg-retiro').close();
  });

  // ---------- contratos por vencer y campana ----------
  const diasEntre = (a, b) => Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5);
  function vencimientos() {
    if (!R.datos || !Docs()) return [];
    const h = hoy();
    return R.datos.empleados.filter((e) => activo(e) && tipoDe(e) === 'fijo' && e.contratoFin).map((e) => {
      const fin = e.contratoFin, limite = Docs().sumarDias(fin, -30);
      const notificado = !!(e.preaviso && e.preaviso.fin === fin);
      const faltan = diasEntre(h, limite);
      let estado = 'ok';
      if (notificado) estado = 'notificado';
      else if (h > fin) estado = 'vencido';
      else if (faltan < 0) estado = 'tarde';
      else if (faltan <= 15) estado = 'pronto';
      return { e, fin, limite, faltan, notificado, estado };
    }).sort((a, b) => a.fin.localeCompare(b.fin));
  }
  const alertas = () => vencimientos().filter((v) => ['pronto', 'tarde', 'vencido'].includes(v.estado));
  function pintarCampana() {
    const b = $('#rh-campana'); if (!b) return;
    const al = alertas();
    b.hidden = !al.length;
    if (al.length) {
      const urg = al.some((v) => v.estado !== 'pronto');
      b.classList.toggle('aviso', !urg);
      b.querySelector('span').textContent = al.length === 1 ? '1 contrato por notificar' : `${al.length} contratos por notificar`;
      b.title = al.map((v) => `${v.e.nombre}: notificar a más tardar el ${fmtDate(v.limite)} (vence ${fmtDate(v.fin)})`).join('\n');
    }
    const dato = $('#i-rh-dato');
    if (dato) dato.textContent = R.datos ? `${R.datos.empleados.filter(activo).length} empleados activos${al.length ? ` · 🔔 ${al.length} por notificar` : ''}` : '';
  }
  // Avisa al celular de los jefes una vez por contrato (sin nombres)
  async function avisarCelular() {
    if (!A.isAdmin || typeof A.avisar !== 'function') return;
    const nuevos = alertas().filter((v) => v.estado === 'pronto' && v.e.avisoPush !== v.fin);
    if (!nuevos.length) return;
    try {
      const primero = nuevos[0];
      const ok = await A.avisar('Contratos por vencer', `${nuevos.length === 1 ? 'Hay 1 contrato a término fijo' : `Hay ${nuevos.length} contratos a término fijo`} por notificar (a más tardar el ${fmtDate(primero.limite)}). Si no se avisa, se prorroga solo. Toca para abrir la app.`);
      if (!ok) return;
      const ids = new Map(nuevos.map((v) => [v.e.id, v.fin]));
      await mutar((d) => { for (const e of d.empleados) if (ids.has(e.id)) e.avisoPush = ids.get(e.id); });
    } catch (err) { /* se reintenta luego */ }
  }
  let revisando = false;
  async function revisarCampana() {
    if (revisando || !A.maestra || !Docs()) return;
    if (R.datos && Date.now() - R.leido < 10 * 60 * 1000) { pintarCampana(); return; }
    revisando = true;
    try { await leer(); pintarCampana(); avisarCelular(); } catch (err) { /* sin conexión: se intenta luego */ }
    revisando = false;
  }
  setInterval(revisarCampana, 60 * 1000);
  setTimeout(revisarCampana, 4000);
  $('#rh-campana').addEventListener('click', () => { R.tab = 'doc'; A.setView('rrhh'); });

  async function notificarNoProrroga(empId) {
    const e = R.datos.empleados.find((x) => x.id === empId); if (!e) return;
    const fin = e.contratoFin;
    await generarDoc(empId, 'noprorroga', { fin }, (d, x, docId) => { x.preaviso = { fin, fecha: hoy(), docId, por: A.uid }; });
  }
  async function continuaContrato(empId) {
    const e = R.datos.empleados.find((x) => x.id === empId); if (!e || !e.contratoFin) return;
    // Art. 46 CST: contratos menores a un año se prorrogan por períodos iguales hasta 3 veces; luego, mínimo un año
    const pr = e.prorrogas || [];
    const desde = pr.length ? pr[pr.length - 1].desde : e.ingreso;
    const duracion = desde ? diasEntre(desde, e.contratoFin) + 1 : 365;
    const nuevoIni = Docs().sumarDias(e.contratoFin, 1);
    const nuevoFin = pr.length >= 3 || duracion >= 360 ? Docs().sumarDias(Docs().sumarMeses(nuevoIni, 12), 0) : Docs().sumarDias(nuevoIni, duracion - 1);
    try {
      await mutar((d) => {
        const x = d.empleados.find((y) => y.id === empId); if (!x || x.contratoFin !== e.contratoFin) return false;
        x.prorrogas = [...(x.prorrogas || []), { desde: nuevoIni, hasta: nuevoFin, anterior: x.contratoFin, en: new Date().toISOString(), por: A.uid }];
        anotar(d, { tipo: 'prorroga', empId, antes: x.contratoFin, despues: nuevoFin });
        x.contratoFin = nuevoFin; delete x.preaviso;
      });
      toast(`Contrato prorrogado hasta el ${fmtDate(nuevoFin)}${pr.length >= 3 ? ' (desde la cuarta prórroga es mínimo un año)' : ''}.`);
    } catch (err) { toast(msgGitHub(err)); }
    render();
  }
  function renderContratos() {
    const d = R.datos;
    if (!d.empleados.length) { $('#rh-cuerpo').innerHTML = sinEmpleados(); return; }
    const venc = vencimientos().filter((v) => deEmpresa(v.e));
    const obras = d.empleados.filter((e) => activo(e) && deEmpresa(e) && tipoDe(e) === 'obra');
    const chip = (v) => {
      if (v.estado === 'notificado') return `<span class="chip sg-ok">Notificado el ${esc(fmtDate(v.e.preaviso.fecha))}</span>`;
      if (v.estado === 'vencido') return '<span class="chip sg-mal">Ya venció sin preaviso: se prorrogó solo</span>';
      if (v.estado === 'tarde') return '<span class="chip sg-mal">Pasó la fecha para notificar: se prorroga solo</span>';
      if (v.estado === 'pronto') return `<span class="chip sg-no">🔔 ${v.faltan === 0 ? 'Notificar hoy' : `Notificar en ${v.faltan} ${v.faltan === 1 ? 'día' : 'días'}`}</span>`;
      return `<span class="chip sg-va">Faltan ${v.faltan} días para notificar</span>`;
    };
    const docs = d.documentos.filter((x) => { const e = d.empleados.find((y) => y.id === x.empId); return e && deEmpresa(e); }).sort((a, b) => String(b.en).localeCompare(String(a.en))).slice(0, 60);
    const nom = new Map(d.empleados.map((e) => [e.id, e.nombre]));
    $('#rh-cuerpo').innerHTML = `
      <div class="rh-barra"><div class="grupo">${selEmpresa()}</div></div>
      <h3 class="rh-empresa">Contratos a término fijo · ${venc.length}</h3>
      <p class="rep-note" style="margin-top:0">El preaviso de no prórroga debe entregarse por escrito <b>mínimo 30 días antes</b> del vencimiento. Si no se entrega, el contrato se prorroga solo por el mismo tiempo (art. 46 CST). La campana 🔔 avisa desde 15 días antes de la fecha límite.</p>
      ${venc.length ? `<div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Empleado</th><th>Inicio</th><th>Vence</th><th>Notificar a más tardar</th><th>Estado</th><th></th></tr></thead><tbody>
        ${venc.map((v) => `<tr><td><span class="emp">${esc(v.e.nombre)}</span><br><span class="sub">${esc(v.e.empresa || EMPRESA_DEF)} · ${esc(v.e.cargo || '')}${(v.e.prorrogas || []).length ? ` · ${(v.e.prorrogas || []).length} prórroga(s)` : ''}</span></td><td>${esc(fmtDate(v.e.ingreso))}</td><td><b>${esc(fmtDate(v.fin))}</b></td><td>${esc(fmtDate(v.limite))}</td><td>${chip(v)}</td>
          <td class="acc">${v.notificado ? `<button class="btn" type="button" data-rh-retiro="${esc(v.e.id)}">Registrar retiro</button>` : `<button class="btn" type="button" data-rh-noprorroga="${esc(v.e.id)}">Notificar terminación</button> <button class="btn" type="button" data-rh-continua="${esc(v.e.id)}">Continúa</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty"><p>No hay contratos a término fijo activos con fecha de terminación.</p></div>'}
      ${obras.length ? `<h3 class="rh-empresa">Contratos por obra o labor · ${obras.length}</h3><p class="rep-note" style="margin-top:0">Terminan cuando acaba la obra o la labor; no necesitan preaviso. Cuando termine, registra el retiro y sale la carta.</p>
        <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Empleado</th><th>Obra o labor</th><th>Inicio</th><th></th></tr></thead><tbody>
        ${obras.map((e) => `<tr><td><span class="emp">${esc(e.nombre)}</span><br><span class="sub">${esc(e.empresa || EMPRESA_DEF)}</span></td><td>${esc(e.obra || '—')}</td><td>${esc(fmtDate(e.ingreso))}</td><td class="acc"><button class="btn" type="button" data-rh-retiro="${esc(e.id)}">Terminó la obra</button></td></tr>`).join('')}
        </tbody></table></div>` : ''}
      <h3 class="rh-empresa">Documentos generados · ${docs.length}</h3>
      ${docs.length ? `<ul class="rh-docs">${docs.map((x) => `<li><div><div class="tit">${esc(x.titulo)}</div><div class="sub">${esc(nom.get(x.empId) || '')} · ${esc(dtFmt.format(new Date(x.en)))} · ${esc(quien(x.por))}${x.firmado ? ' · <span class="chip sg-ok">Firmado</span>' : ' · <span class="chip sg-no">Sin firmar</span>'}</div></div><div class="acc"><button class="btn" type="button" data-doc-bajar="${esc(x.id)}">Descargar Word</button><button class="btn" type="button" data-rh-docs="${esc(x.empId)}">Expediente</button></div></li>`).join('')}</ul>`
        : '<div class="empty"><p>Aún no se han generado documentos. Se generan al agregar un empleado, al marcar una suspensión o un retiro, o desde el botón Documentos de cada empleado.</p></div>'}`;
  }

  // ---------- importar desde el Excel de nómina ----------
  let importados = [];
  const num = (v) => (typeof v === 'number' ? v : Number(String(v || '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0);
  const norm = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  function leerExcelNomina(wb) {
    const ultimas = new Map(); // empresa → última hoja de quincena
    const riesgos = new Map(), cargos = new Map();
    for (const n of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, blankrows: false });
      const h = rows.findIndex((r) => norm(r[0]) === 'NOMBRE' && norm(r[1]).startsWith('IDENTIFICACION') && norm(r[3]).startsWith('SALARIO'));
      if (h >= 0) { ultimas.set(/OBS/i.test(n) ? 'OBS' : EMPRESA_DEF, { hoja: n, rows, h }); continue; }
      // Planilla: No. | EMPRESA | NOMBRE | IDENTIFICACIÓN | CARGO | CLASE RIESGO
      const hp = rows.findIndex((r) => norm(r[1]) === 'EMPRESA' && norm(r[2]) === 'NOMBRE' && norm(r[5]).startsWith('CLASE RIESGO'));
      if (hp >= 0) for (const r of rows.slice(hp + 1)) { const ced = String(r[3] || '').replace(/\D/g, ''); if (!ced) continue; if (Number(r[5])) riesgos.set(ced, Number(r[5])); if (r[4]) cargos.set(ced, String(r[4]).trim()); }
    }
    const out = [];
    for (const [empresa, { hoja, rows, h }] of ultimas) {
      for (const r of rows.slice(h + 1)) {
        const nombre = String(r[0] || '').trim(), ced = String(r[1] || '').replace(/\D/g, '');
        if (!nombre || /^TOTAL/i.test(nombre) || !ced) { if (/^TOTAL/i.test(nombre)) break; continue; }
        out.push({ nombre: nombre.toUpperCase(), cedula: ced, empresa, cargo: String(r[2] || cargos.get(ced) || '').trim(), salario: Math.round(num(r[3])), riesgo: riesgos.get(ced) || 1, aux: num(r[4]) > 0, hoja });
      }
    }
    return out;
  }
  $('#emp-imp-file').addEventListener('change', async () => {
    const f = $('#emp-imp-file').files[0];
    importados = []; $('#emp-imp-go').disabled = true; mostrarError('#emp-imp-err', ''); $('#emp-imp-res').innerHTML = '';
    if (!f) return;
    if (!window.XLSX) return mostrarError('#emp-imp-err', 'No cargó el lector de Excel. Recarga la página.');
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      importados = leerExcelNomina(wb);
      if (!importados.length) return mostrarError('#emp-imp-err', 'No encontré hojas de quincena con NOMBRE, IDENTIFICACIÓN y SALARIO MENSUAL.');
      const existentes = new Set(R.datos.empleados.map((e) => e.cedula));
      $('#emp-imp-res').innerHTML = `<p style="margin:8px 0">Encontré <b>${importados.length}</b> empleados (${[...new Set(importados.map((x) => `${x.empresa}: hoja “${x.hoja}”`))].map(esc).join(' · ')}). ${importados.filter((x) => existentes.has(x.cedula)).length} ya existen y se actualizan.</p>
        <div class="rh-tabla-wrap" style="max-height:300px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Empleado</th><th>Empresa</th><th>Cargo</th><th class="n">Salario</th><th class="n">Riesgo</th></tr></thead><tbody>${importados.map((x) => `<tr><td>${esc(x.nombre)}<br><span class="sub">C.C. ${esc(x.cedula)}${existentes.has(x.cedula) ? ' · ya existe' : ''}</span></td><td>${esc(x.empresa)}</td><td>${esc(x.cargo || '—')}</td><td class="n">${fmt(x.salario)}</td><td class="n">${x.riesgo}</td></tr>`).join('')}</tbody></table></div>`;
      $('#emp-imp-go').disabled = false;
    } catch (e) { mostrarError('#emp-imp-err', 'No pude leer ese Excel.'); }
  });
  $('#emp-imp-go').addEventListener('click', async () => {
    if (!importados.length) return;
    const b = $('#emp-imp-go'); b.disabled = true; b.textContent = 'Importando…';
    try {
      let nuevos = 0, act = 0;
      await mutar((d) => {
        nuevos = 0; act = 0;
        for (const x of importados) {
          const { hoja, ...dat } = x;
          const e = d.empleados.find((y) => y.cedula === x.cedula);
          if (e) {
            for (const k of ['salario', 'cargo', 'riesgo', 'empresa']) if (dat[k] && String(e[k] ?? '') !== String(dat[k])) { anotar(d, { tipo: 'empleado', accion: 'importar', empId: e.id, campo: CAMPOS_EMP[k], antes: k === 'salario' ? fmt(e[k]) : e[k], despues: k === 'salario' ? fmt(dat[k]) : dat[k], nota: `Excel, hoja ${hoja}` }); e[k] = dat[k]; }
            act++;
          } else {
            const n = { id: nuevoId(), ...dat, creado: new Date().toISOString() };
            d.empleados.push(n); nuevos++;
            anotar(d, { tipo: 'empleado', accion: 'importar', empId: n.id, nombre: n.nombre, nota: `Excel, hoja ${hoja}` });
          }
        }
      });
      $('#dlg-emp-import').close(); toast(`Listo: ${nuevos} empleados nuevos, ${act} actualizados.`); render();
    } catch (e) { mostrarError('#emp-imp-err', msgGitHub(e)); }
    b.disabled = false; b.textContent = 'Importar';
  });

  // ---------- Excel ----------
  // filaIni (0-indexada) + formulas(filaExcel1indexada) → {columna: "A1*B1…"} deja celdas con fórmula de Excel,
  // no solo el número, para que se pueda revisar de dónde sale cada total (clic en la celda).
  function libro(hojas, nombre) {
    if (!window.XLSX) { toast('No cargó el generador de Excel. Recarga la página.'); return; }
    const wb = XLSX.utils.book_new();
    for (const { titulo, filas, anchos, pesos, filaIni, formulas } of hojas) {
      const ws = XLSX.utils.aoa_to_sheet(filas);
      ws['!cols'] = (anchos || []).map((w) => ({ wch: w }));
      const rango = XLSX.utils.decode_range(ws['!ref'] || 'A1');
      for (let r = 0; r <= rango.e.r; r++) for (const c of pesos || []) { const x = ws[XLSX.utils.encode_cell({ r, c })]; if (x && typeof x.v === 'number') x.z = '"$"#,##0'; }
      if (formulas) for (let r = (filaIni || 0) + 1; r <= rango.e.r + 1; r++) {
        for (const [col, f] of Object.entries(formulas(r) || {})) { const addr = col + r; if (ws[addr]) ws[addr].f = String(f).replace(/^=/, ''); }
      }
      XLSX.utils.book_append_sheet(wb, ws, titulo.slice(0, 31));
    }
    XLSX.writeFile(wb, nombre);
  }
  function excelEmpleados() {
    const filas = [['Nombre', 'Cédula', 'Empresa', 'Cargo', 'Tipo de contrato', 'Salario', 'Auxilio transporte', 'Riesgo ARL', 'Ingreso', 'EPS', 'Pensión', 'Centro de costo', 'Estado', 'Retiro', 'Motivo retiro']];
    filas[0].push('Fin del contrato', 'ARL', 'Caja', 'Cesantías', 'Teléfono', 'Dirección');
    for (const e of R.datos.empleados.filter(deEmpresa)) filas.push([e.nombre, e.cedula, e.empresa || EMPRESA_DEF, e.cargo || '', e.contrato || '', Number(e.salario) || 0, e.aux !== false ? 'Sí' : 'No', e.riesgo || 1, e.ingreso || '', e.eps || '', e.afp || '', e.cc || '', activo(e) ? 'Activo' : 'Retirado', e.retiro || '', e.motivoRetiro || '', e.contratoFin || '', e.arl || '', e.ccf || '', e.cesantias || '', e.telefono || '', e.direccion || '']);
    libro([{ titulo: 'Empleados', filas, anchos: [32, 14, 22, 22, 18, 14, 10, 8, 12, 16, 16, 16, 10, 12, 24, 12, 14, 14, 14, 14, 26], pesos: [5] }], `Empleados${sufijoEmp() || ' ODESA'} ${hoy()}.xlsx`);
  }
  // Columnas de la nómina: las que siempre van (identidad y los grandes totales) y las que solo se
  // muestran si alguien de la hoja las usó (licencias, horas extra, recargos, préstamos…). Así, cuando
  // no hubo novedades, el Excel que se envía a los jefes queda corto y fácil de revisar.
  function colsNomina(e, f, c) {
    const n = (k) => Number(f[k]) || 0;
    return [
      ['Nombre', e.nombre, 30, 0, true, 'nombre'], ['Cédula', e.cedula, 13, 0, true, 'cedula'], ['Cargo', e.cargo || '', 18, 0, true, 'cargo'], ['Salario mensual', Number(e.salario) || 0, 14, 1, true, 'salMes'],
      ['Días quincena', n('dias'), 9, 0, true, 'dias'], ['Días trabajados', c.diasTrab, 9, 0, true, 'diasTrab'],
      ['Incapacidad', n('inc'), 9, 0, false, 'inc'], ['Vacaciones', n('vac'), 9, 0, false, 'vac'], ['Lic. remunerada', n('lr'), 9, 0, false, 'lr'], ['Lic. no remunerada', n('lnr'), 9, 0, false, 'lnr'], ['Suspensión', n('sus'), 9, 0, false, 'sus'],
      ['HE diurnas (h)', n('hed'), 9, 0, false, 'hed'], ['HE nocturnas (h)', n('hen'), 9, 0, false, 'hen'], ['Recargo nocturno (h)', n('rn'), 9, 0, false, 'rn'], ['Recargo dom/fest (h)', n('rdf'), 9, 0, false, 'rdf'], ['HE dom diurnas (h)', n('hedf'), 9, 0, false, 'hedf'], ['HE dom nocturnas (h)', n('henf'), 9, 0, false, 'henf'],
      ['Salario quincena', c.salario, 14, 1, true, 'salQ'], ['Vac/Lic/Incap', c.vac + c.lr + c.inc, 14, 1, false, 'vli'], ['Horas extra', c.he, 14, 1, false, 'he'], ['Aux. transporte', c.aux, 14, 1, true, 'aux'], ['Otros pagos (no constitutivos)', c.otros, 14, 1, false, 'otros'],
      ['Total devengado', c.devengado, 14, 1, true, 'deveng'], ['Salud 4%', c.salud, 14, 1, true, 'salud'], ['Pensión 4%', c.pension, 14, 1, true, 'pension'], ['Fondo solidaridad', c.fsp, 14, 1, false, 'fsp'],
      ['Préstamos', c.prestamos, 14, 1, false, 'prestamos'], ['Otras deducciones', c.otrasDed, 14, 1, false, 'otrasDed'], ['Total deducciones', c.deducciones, 14, 1, true, 'deducc'], ['Neto a pagar', c.neto, 14, 1, true, 'neto'],
      ['Nota', f.nota || '', 30, 0, true, 'nota'],
    ];
  }
  function excelNomina() {
    const emps = empleadosDe(R.mes, R.q).filter(deEmpresa);
    const hojas = [...new Set(emps.map((e) => e.empresa || EMPRESA_DEF))].map((emp) => {
      const es = emps.filter((x) => (x.empresa || EMPRESA_DEF) === emp);
      if (!es.length) return { titulo: emp, filas: [[]], anchos: [], pesos: [] };
      const datos = es.map((e) => { const f = filaDe(e, R.mes, R.q), c = calcular(e, f); return { e, f, c, cols: colsNomina(e, f, c) }; });
      // Se queda la columna si siempre va, o si alguien de esta hoja tiene un valor distinto de cero/vacío
      const usa = (i) => datos.some((x) => { const v = x.cols[i][1]; return typeof v === 'number' ? v !== 0 : !!v; });
      const idx = datos[0].cols.map((c, i) => i).filter((i) => datos[0].cols[i][4] || usa(i));
      const cab = idx.map((i) => datos[0].cols[i][0]);
      const anchos = idx.map((i) => datos[0].cols[i][2]);
      const pesos = idx.map((i, j) => (datos[0].cols[i][3] ? j : -1)).filter((j) => j >= 0);
      const filas = [[`NÓMINA ${nombreQ(R.mes, R.q).toUpperCase()}`], [`Empresa: ${emp}`], [], cab];
      for (const x of datos) filas.push(idx.map((i) => x.cols[i][1]));
      // Columna (letra) de cada campo si quedó visible en esta hoja; si no, no entra en la fórmula (vale 0 para todos)
      const keys = idx.map((i) => datos[0].cols[i][5]);
      const col = (k) => { const j = keys.indexOf(k); return j < 0 ? null : XLSX.utils.encode_col(j); };
      const C = Object.fromEntries(['dias', 'inc', 'vac', 'lr', 'lnr', 'sus', 'diasTrab', 'salMes', 'salQ', 'vli', 'he', 'aux', 'otros', 'deveng', 'salud', 'pension', 'fsp', 'prestamos', 'otrasDed', 'deducc', 'neto'].map((k) => [k, col(k)]));
      const suma = (cols, r) => cols.filter(Boolean).map((c) => c + r).join('+') || '0';
      // Solo fórmulas donde no hay riesgo de desviarse de lo que calcula la app: días trabajados, salario de la
      // quincena, y los tres totales como suma de lo que ya está a la izquierda (para que el jefe pueda revisar).
      const formulas = (r) => {
        const out = {};
        if (C.diasTrab && C.dias) out[C.diasTrab] = `=MAX(0,${C.dias}${r}${['inc', 'vac', 'lr', 'lnr', 'sus'].map((k) => (C[k] ? `-${C[k]}${r}` : '')).join('')})`;
        if (C.salQ && C.salMes && C.diasTrab) out[C.salQ] = `=ROUND(${C.salMes}${r}/30*${C.diasTrab}${r},0)`;
        if (C.deveng) out[C.deveng] = `=${suma([C.salQ, C.vli, C.he, C.aux, C.otros], r)}`;
        if (C.deducc) out[C.deducc] = `=${suma([C.salud, C.pension, C.fsp, C.prestamos, C.otrasDed], r)}`;
        if (C.neto && C.deveng && C.deducc) out[C.neto] = `=${C.deveng}${r}-${C.deducc}${r}`;
        return out;
      };
      return { titulo: `${R.q === 1 ? '1-15' : '16-30'} ${emp}`, filas, anchos, pesos, filaIni: 4, formulas };
    });
    libro(hojas, `Nómina ${R.mes} quincena ${R.q}${sufijoEmp()}.xlsx`);
  }
  function excelNovedades() {
    const mes = R.mesPla;
    const cab = ['Empresa', 'Nombre', 'Cédula', 'Cargo', 'Salario', 'Días Q1', 'Días Q2', 'Incapacidad (días)', 'Vacaciones (días)', 'Lic. remunerada (días)', 'Lic. no remunerada (días)', 'Suspensión (días)',
      'HE diurnas (h)', 'HE diurnas ($)', 'HE nocturnas (h)', 'HE nocturnas ($)', 'Recargo nocturno (h)', 'Recargo nocturno ($)', 'Recargo dom/fest (h)', 'Recargo dom/fest ($)', 'HE dom diurnas (h)', 'HE dom diurnas ($)', 'HE dom nocturnas (h)', 'HE dom nocturnas ($)', 'Valor horas extra y recargos',
      'Otros pagos', 'Préstamos', 'Otras deducciones', 'Ingreso', 'Retiro', 'Motivo retiro', 'Notas', 'Modificaciones registradas'];
    const filas = [[`REPORTE DE NOVEDADES · ${nombreMes(mes).toUpperCase()}`], [], cab];
    const vistos = new Map();
    for (const q of [1, 2]) for (const e of empleadosDe(mes, q).filter(deEmpresa)) { const k = e.cedula || e.id; if (!vistos.has(k)) vistos.set(k, { e, f: [null, null] }); vistos.get(k).f[q - 1] = filaDe(e, mes, q); }
    const cambiosMes = R.datos.cambios.filter((c) => String(c.periodo || '').startsWith(mes));
    for (const { e, f } of [...vistos.values()].sort((a, b) => String(a.e.empresa).localeCompare(String(b.e.empresa)) || String(a.e.nombre).localeCompare(String(b.e.nombre)))) {
      const s = (k) => (Number((f[0] || {})[k]) || 0) + (Number((f[1] || {})[k]) || 0);
      const c0 = f[0] ? calcular(e, f[0]) : null, c1 = f[1] ? calcular(e, f[1]) : null;
      const valorHE = (k) => (c0 ? c0.heTipos[k] : 0) + (c1 ? c1.heTipos[k] : 0);
      const totalHE = (c0 ? c0.he : 0) + (c1 ? c1.he : 0);
      const mods = cambiosMes.filter((c) => c.empId === e.id).map((c) => `${quien(c.por)}: ${NOMBRE_CAMPO[c.campo] || c.campo} ${c.antes || 0}→${c.despues || 0}`).join('; ');
      filas.push([e.empresa || EMPRESA_DEF, e.nombre, e.cedula, e.cargo || '', Number(e.salario) || 0, f[0] ? Number(f[0].dias) || 0 : 0, f[1] ? Number(f[1].dias) || 0 : 0, s('inc'), s('vac'), s('lr'), s('lnr'), s('sus'),
        s('hed'), valorHE('hed'), s('hen'), valorHE('hen'), s('rn'), valorHE('rn'), s('rdf'), valorHE('rdf'), s('hedf'), valorHE('hedf'), s('henf'), valorHE('henf'), totalHE,
        s('otros'), s('prestamos'), s('otrasDed'),
        e.ingreso && e.ingreso.slice(0, 7) === mes ? e.ingreso : '', e.retiro && e.retiro.slice(0, 7) === mes ? e.retiro : '', e.retiro && e.retiro.slice(0, 7) === mes ? e.motivoRetiro || '' : '', [f[0] && f[0].nota, f[1] && f[1].nota].filter(Boolean).join(' / '), mods]);
    }
    libro([{ titulo: 'Novedades', filas, anchos: [20, 30, 13, 18, 13, ...Array(7).fill(9), ...Array(6).fill([9, 13]).flat(), 16, 14, 14, 14, 12, 12, 20, 30, 60], pesos: [4, 13, 15, 17, 19, 21, 23, 24, 25, 26, 27] }], `Novedades nómina ${mes}${sufijoEmp()}.xlsx`);
  }
  // Informe de novedades para imprimir: solo quien tuvo algo que contar ese mes (no toda la nómina), en frases simples
  function novedadesTxt(e, f0, f1, mes) {
    const s = (k) => (Number((f0 || {})[k]) || 0) + (Number((f1 || {})[k]) || 0);
    const d = (n) => `${n} ${n === 1 ? 'día' : 'días'}`;
    const c0 = f0 ? calcular(e, f0) : null, c1 = f1 ? calcular(e, f1) : null;
    const valorHE = (k) => (c0 ? c0.heTipos[k] : 0) + (c1 ? c1.heTipos[k] : 0);
    const P = R.datos.param, hora = (Number(e.salario) || 0) / (P.horasMes || 210);
    const valorHoras = (tipo, horas) => Math.round(hora * (Number(horas) || 0) * (['rn', 'rdf'].includes(tipo) ? P.rec[tipo] / 100 : 1 + P.rec[tipo] / 100));
    const partes = [];
    if (s('inc')) partes.push(`Incapacidad: ${d(s('inc'))}`);
    if (s('vac')) partes.push(`Vacaciones: ${d(s('vac'))}`);
    if (s('lr')) partes.push(`Licencia remunerada: ${d(s('lr'))}`);
    if (s('lnr')) partes.push(`Licencia no remunerada: ${d(s('lnr'))}`);
    if (s('sus')) partes.push(`Suspensión: ${d(s('sus'))}`);
    // Horas extra y recargos: si se registraron con día y horario, se listan uno por uno (lo pidió Karen para el informe impreso)
    const det = [...((f0 || {}).horasDet || []), ...((f1 || {}).horasDet || [])].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
    const conDetalle = new Set(det.map((x) => x.tipo));
    for (const x of det) partes.push(`${HE_NOMBRE[x.tipo] || x.tipo}: ${fmtDate(x.fecha)}, de ${x.desde} a ${x.hasta} (${x.horas} h) · ${fmt(valorHoras(x.tipo, x.horas))}`);
    for (const [k, nom] of Object.entries(HE_NOMBRE)) if (s(k) && !conDetalle.has(k)) partes.push(`${nom}: ${s(k)} h · ${fmt(valorHE(k))}`);
    // Bonificaciones/auxilios no constitutivos: si tienen obra y/o días (p. ej. transporte a una obra), se listan uno por uno
    const otrosDet = [...((f0 || {}).otrosDet || []), ...((f1 || {}).otrosDet || [])];
    if (otrosDet.length) {
      for (const x of otrosDet) {
        const obra = x.cc && A.compras ? A.compras.ccTexto(x.cc) : '';
        const diasTxt = Array.isArray(x.dias) ? (x.dias.length ? diasTexto(x.dias, mes) : '') : (x.dias ? `${x.dias} ${x.dias === 1 ? 'día' : 'días'}` : '');
        partes.push(`${x.concepto || 'Bonificación o auxilio no constitutivo de salario'}${obra ? ` · obra ${obra}` : ''}${diasTxt ? ` · ${diasTxt}` : ''}: ${fmt(x.valor)}`);
      }
      const sinDet = s('otros') - otrosDet.reduce((t, x) => t + (Number(x.valor) || 0), 0);
      if (sinDet) partes.push(`Bonificación o auxilio no constitutivo de salario: ${fmt(sinDet)}`);
    } else if (s('otros')) partes.push(`Bonificación o auxilio no constitutivo de salario: ${fmt(s('otros'))}`);
    if (s('prestamos')) partes.push(`Préstamos: ${fmt(s('prestamos'))}`);
    if (s('otrasDed')) partes.push(`Otras deducciones: ${fmt(s('otrasDed'))}`);
    return partes;
  }
  function imprimirNovedades() {
    const mes = R.mesPla;
    const vistos = new Map();
    for (const q of [1, 2]) for (const e of empleadosDe(mes, q).filter(deEmpresa)) { const k = e.cedula || e.id; if (!vistos.has(k)) vistos.set(k, { e, f: [null, null] }); vistos.get(k).f[q - 1] = filaDe(e, mes, q); }
    const filas = [...vistos.values()].map(({ e, f }) => ({
      e, partes: novedadesTxt(e, f[0], f[1], mes),
      ing: e.ingreso && e.ingreso.slice(0, 7) === mes ? e.ingreso : '', ret: e.retiro && e.retiro.slice(0, 7) === mes ? e.retiro : '',
    })).filter((x) => x.partes.length || x.ing || x.ret)
      .sort((a, b) => String(a.e.empresa).localeCompare(String(b.e.empresa)) || String(a.e.nombre).localeCompare(String(b.e.nombre)));
    if (!filas.length) { toast(`No hay novedades registradas en ${nombreMes(mes).toLowerCase()}.`); return; }
    const empresas = [...new Set(filas.map((x) => x.e.empresa || EMPRESA_DEF))];
    const cuerpo = empresas.map((emp) => {
      const fs = filas.filter((x) => (x.e.empresa || EMPRESA_DEF) === emp);
      return `<h2>${esc(emp)}</h2><table><thead><tr><th>Empleado</th><th>Novedades</th></tr></thead><tbody>${fs.map((x) => {
        const lineas = [x.ing && 'Ingreso el ' + fmtDate(x.ing), x.ret && 'Retiro el ' + fmtDate(x.ret), ...x.partes].filter(Boolean);
        return `<tr><td><b>${esc(x.e.nombre)}</b><br><span class="sub">C.C. ${esc(x.e.cedula || '—')}${x.e.cargo ? ' · ' + esc(x.e.cargo) : ''}</span></td><td>${lineas.map(esc).join('<br>')}</td></tr>`;
      }).join('')}</tbody></table>`;
    }).join('');
    window.InformePDF.abrir({ titulo: 'Informe de novedades', subtitulo: [R.empresa || EMPRESA_DEF, nombreMes(mes)], cuerpo, archivo: `Novedades ${nombreMes(mes)}` });
  }
  function excelPlanilla() {
    const mes = R.mesPla, P = R.datos.param, filas = planillaMes(mes).filter((x) => deEmpresa(x.e));
    const empresas = [...new Set(filas.map((x) => x.e.empresa || EMPRESA_DEF))];
    const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
    const out = [[`PLANILLA CONSOLIDADA DE SEGURIDAD SOCIAL · ${nombreMes(mes).toUpperCase()} (BORRADOR)`], [],
      ['RESUMEN', ...empresas, 'TOTAL'],
      ...[['Pensión', 'pension'], ['Salud', 'salud'], ['ARL', 'arl'], ['Caja de compensación', 'ccf'], ['SENA', 'sena'], ['ICBF', 'icbf'], ['TOTAL A PAGAR PLANILLA', 'total'], ['(-) Descontado a empleados', 'descontado'], ['COSTO NETO EMPRESA', 'empresa']]
        .map(([l, k]) => [l, ...empresas.map((emp) => sum(filas.filter((x) => (x.e.empresa || EMPRESA_DEF) === emp), k)), sum(filas, k)]),
      [], ['No.', 'EMPRESA', 'NOMBRE', 'IDENTIFICACIÓN', 'CARGO', 'CLASE RIESGO ARL', 'TARIFA ARL %', 'SALARIO MENSUAL', 'DÍAS Q1', 'DÍAS Q2', 'DÍAS COTIZADOS', 'IBC Q1', 'IBC Q2', 'IBC MES', 'PENSIÓN 16%', 'SALUD', 'ARL', 'CCF 4%', 'SENA', 'ICBF', 'TOTAL APORTES', 'DESCONTADO AL EMPLEADO', 'APORTE EMPRESA', 'ING', 'RET', 'IGE (días)', 'VAC (días)', 'LR (días)', 'SLN (días)']];
    let i = 0;
    for (const emp of empresas) for (const x of filas.filter((y) => (y.e.empresa || EMPRESA_DEF) === emp).sort((a, b) => String(a.e.nombre).localeCompare(String(b.e.nombre)))) {
      out.push([++i, emp, x.e.nombre, x.e.cedula, x.e.cargo || '', x.e.riesgo || 1, P.arl[x.e.riesgo || 1], Number(x.e.salario) || 0, x.diasQ1, x.diasQ2, x.dias, x.ibcQ1, x.ibcQ2, x.ibc, x.pension, x.salud, x.arl, x.ccf, x.sena, x.icbf, x.total, x.descontado, x.empresa, x.ing ? 'X' : '', x.ret ? 'X' : '', x.inc || '', x.vac || '', x.lr || '', (x.lnr + x.sus) || '']);
    }
    out.push([], ['Notas: borrador calculado por la app. IBC = salario de los días + vacaciones, licencias, incapacidades y horas extra (sin auxilio de transporte ni pagos no constitutivos). Aportes redondeados a la centena. Exonerado de salud empleador, SENA e ICBF (art. 114-1 E.T.) para salarios menores a 10 SMMLV.']);
    libro([{ titulo: `Planilla ${mes}`, filas: out, anchos: [6, 22, 30, 14, 18, 8, 8, 14, 7, 7, 8, 13, 13, 13, 13, 12, 12, 12, 10, 10, 14, 14, 14, 5, 5, 8, 8, 8, 8], pesos: [1, 2, 3, 4, 7, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22] }], `Borrador planilla ${mes}${sufijoEmp()}.xlsx`);
  }

  // ---------- planilla de Aportes en Línea (PILA) ----------
  // Nombres oficiales de las listas de la plantilla de Aportes en Línea
  const LISTAS = {
    afp: ['COLFONDOS', 'COLPENSIONES', 'PORVENIR', 'PROTECCION', 'SKANDIA', 'SKANDIA ALTERNATIVO', 'CAXDAC', 'FONPRECON', 'PENSIONES DE ANTIOQUIA', 'COLPENSIONES PISO DE PROTECCIÓN'],
    eps: ['A.I.C.', 'ALIANSALUD EPS (ANTES COLMEDICA)', 'ANAS WAYUU', 'ASMET SALUD EPS SAS', 'CAJACOPI ATLANTICO', 'CAPITAL SALUD', 'CAPRESOCA', 'COMFACHOCÓ', 'COMFAMILIAR HUILA', 'COMFAORIENTE', 'COMFASUCRE', 'COMFENALCO VALLE', 'COMPENSAR', 'CONVIDA', 'COOSALUD EPS', 'COOSALUD MOVILIDAD', 'CRUZ BLANCA', 'DUSAKAWI', 'EMPRESAS PUBLICAS DE MEDELLIN DEPARTAMENTO MEDICO', 'EMSSANAR', 'EPS ECOOPSOS S.A.S', 'EPS SURA (ANTES SUSALUD)', 'FAMISANAR', 'FONDO DE FERROCARRILES NACIONALES DE COLOMBIA', 'MALLAMAS', 'MUTUAL SER', 'NUEVA E.P.S.', 'NUEVA EPS MOVILIDAD', 'PIJAOSALUD', 'S.O.S. SERVICIO OCCIDENTAL DE SALUD S.A.', 'SALUD BOLIVAR', 'SALUD MIA EPS', 'SALUD TOTAL', 'SALUDCOOP', 'SANITAS', 'SAVIA SALUD'],
    ccf: ['CAJACOPI ATLANTICO', 'COMBARRANQUILLA', 'COMFAMILIAR ATLANTICO', 'CAFABA', 'CAFAM', 'CAFAMAZ', 'CAFASUR', 'CAJAMAG', 'CAJASAI', 'CAJASAN', 'COFREM', 'COLSUBSIDIO', 'COMCAJA', 'COMFABOY', 'COMFACA', 'COMFACASANARE', 'COMFACAUCA', 'COMFACESAR', 'COMFACHOCÓ', 'COMFACOR', 'COMFACUNDI', 'COMFAMA', 'COMFAMILIAR CARTAGENA', 'COMFAMILIAR GUAJIRA', 'COMFAMILIAR HUILA', 'COMFAMILIAR NARIÑO', 'COMFAMILIAR PUTUMAYO', 'COMFAMILIAR RISARALDA', 'COMFANDI', 'COMFANORTE', 'COMFAORIENTE', 'COMFASUCRE', 'COMFATOLIMA', 'COMFENALCO ANTIOQUIA', 'COMFENALCO CARTAGENA', 'COMFENALCO QUINDIO', 'COMFENALCO SANTANDER', 'COMFENALCO TOLIMA', 'COMFENALCO VALLE', 'COMFIAR', 'COMPENSAR', 'CONFAMILIARES'],
    arl: ['COLMENA', 'ARL SURA', 'POSITIVA COMPAÑIA DE SEGUROS', 'SEGUROS BOLIVAR', 'LA EQUIDAD SEGUROS', 'LIBERTY', 'ALFA', 'COLPATRIA ARP', 'COLSANITAS ARL', 'MAPFRE COLOMBIA VIDA SEGUROS S.A.', 'SEGUROS DE VIDA AURORA', 'FONDO DE RIESGOS LABORALES'],
  };
  for (const [k, l] of Object.entries(LISTAS)) { const dl = $('#pila-' + k); if (dl) dl.innerHTML = l.map((x) => `<option value="${esc(x)}"></option>`).join(''); }
  const sinTilde = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  // Lleva un nombre de administradora al nombre exacto de la lista (ej. "EPS MUTUAL SER" → "MUTUAL SER")
  function oficial(tipo, nombre) {
    const n = sinTilde(nombre); if (!n) return '';
    const l = LISTAS[tipo] || [];
    const igual = l.find((x) => sinTilde(x) === n) || l.find((x) => sinTilde(x) === n.replace(/^(EPS|ARL|AFP|CCF)\s+/, ''));
    if (igual) return igual;
    const parecido = l.filter((x) => sinTilde(x).includes(n) || n.includes(sinTilde(x)));
    return parecido.length === 1 ? parecido[0] : String(nombre).toUpperCase().trim();
  }
  const enLista = (tipo, nombre) => (LISTAS[tipo] || []).includes(nombre);
  const PARTICULAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'SAN', 'SANTA', 'VAN', 'VON', 'Y']);
  // Mayúsculas sin tildes pero conservando la Ñ (para nombres y apellidos)
  const mayus = (s) => String(s || '').toUpperCase().replace(/Ñ/g, '\u0001').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\u0001/g, 'Ñ').replace(/\s+/g, ' ').trim();
  function tokens(s) {
    const t = mayus(s).split(' ').filter(Boolean), out = [];
    for (let i = 0; i < t.length; i++) { let w = t[i]; while (PARTICULAS.has(w.split(' ').pop()) && i + 1 < t.length) w += ' ' + t[++i]; out.push(w); }
    return out;
  }
  // Planilla de Aportes: "APELLIDO1 APELLIDO2 NOMBRE1 NOMBRE2"
  function partirApellidosPrimero(s) {
    const t = tokens(s);
    if (t.length <= 2) return { ap1: t[0] || '', ap2: '', n1: t[1] || '', n2: '' };
    return { ap1: t[0], ap2: t[1], n1: t[2], n2: t.slice(3).join(' ') };
  }
  // Nombre en la app: "NOMBRE1 NOMBRE2 APELLIDO1 APELLIDO2"
  function partesDe(e) {
    if (e.ap1 || e.n1) return { ap1: mayus(e.ap1), ap2: mayus(e.ap2), n1: mayus(e.n1), n2: mayus(e.n2) };
    const t = tokens(e.nombre);
    if (t.length >= 4) return { n1: t[0], n2: t.slice(1, -2).join(' '), ap1: t[t.length - 2], ap2: t[t.length - 1] };
    if (t.length === 3) return { n1: t[0], n2: '', ap1: t[1], ap2: t[2] };
    return { n1: t[0] || '', n2: '', ap1: t[1] || '', ap2: '' };
  }
  const EMPRESA_NIT = { '900409543': EMPRESA_DEF, '901724020': 'OBS' };
  const riesgoDeTarifa = (t) => { const v = Number(t) * (Number(t) < 1 ? 100 : 1); let mejor = 1, dif = 99; for (const [k, x] of Object.entries(R.datos.param.arl)) { if (Math.abs(x - v) < dif) { dif = Math.abs(x - v); mejor = Number(k); } } return mejor; };
  const pad2 = (n) => String(n).padStart(2, '0');
  const diasMes = (mes) => { const [y, m] = mes.split('-').map(Number); return new Date(y, m, 0).getDate(); };

  // Lee la planilla pagada que se descarga de Aportes en Línea (resumen con un renglón por cotizante)
  function leerPlanillaAportes(wb) {
    const codigos = new Map();
    for (const n of wb.SheetNames) for (const r of XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })) {
      const c = r.filter((x) => String(x).trim() !== '');
      if (c.length >= 3 && typeof c[0] === 'string' && /^[A-Z0-9-]{4,8}$/.test(String(c[1]).trim()) && /^\d{8,10}$/.test(String(c[2]).trim())) codigos.set(String(c[1]).trim(), c[0].trim());
    }
    const hoja = wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })).find((rows) => rows.some((r) => r.some((x) => String(x).trim() === 'Nombre') && r.some((x) => String(x).trim() === 'ing')));
    if (!hoja) return null;
    let nit = '', periodo = '', sucursal = '';
    const iCab = hoja.findIndex((r) => r.some((x) => String(x).trim() === 'Nombre') && r.some((x) => String(x).trim() === 'ing'));
    hoja.forEach((r, i) => {
      for (const [j, x] of r.entries()) {
        const s = String(x).trim();
        if (!nit && /^NIT\s*\d+/.test(s)) nit = s.replace(/\D/g, '');
        if (!periodo && /^\d{4}-\d{2}$/.test(s) && i < iCab) periodo = s;
        if (s === 'Sucursal Principal' && hoja[i + 1]) sucursal = String(hoja[i + 1][j] || '').trim();
      }
    });
    const cab = hoja[iCab].map((x) => String(x).trim());
    const col = (t, desde) => cab.findIndex((x, j) => j >= (desde || 0) && x.toLowerCase() === t.toLowerCase());
    const cId = col('Identificación'), cNom = col('Nombre'), cIng = col('ing'), cRet = col('ret');
    const cods = []; cab.forEach((x, j) => { if (x === 'Codigo') cods.push(j); });
    const cDias = col('Días'), cIbc = col('IBC'), cTarifa = col('Tarifa');
    const empresa = EMPRESA_NIT[nit] || '';
    const out = []; let centro = '', ciudad = '', depto = '';
    for (const r of hoja.slice(iCab + 1)) {
      const t = String(r[1] || '').trim();
      let m;
      if ((m = /^Centro de Trabajo:\s*(.+?)\s*\(/i.exec(t))) { centro = m[1]; continue; }
      if ((m = /^Ciudad:\s*(.+?)\s+Depto:\s*(.+?)\s*\(/i.exec(t))) { ciudad = m[1]; depto = m[2]; continue; }
      if (!/^\d+$/.test(t)) continue;
      const tipoId = /^[A-Z]{2}$/.test(String(r[cId]).trim()) ? String(r[cId]).trim() : 'CC';
      const ced = String(tipoId === String(r[cId]).trim() ? r[cId + 1] : r[cId]).replace(/\D/g, '');
      if (!ced) continue;
      const nom = (k) => (cods[k] >= 0 ? String(r[cods[k]] || '').trim() : '');
      const dias = Number(r[cDias]) || 0, ibc = Number(r[cIbc]) || 0;
      out.push({ tipoId, cedula: ced, completo: String(r[cNom]).trim(), ...partirApellidosPrimero(r[cNom]), ing: /x/i.test(r[cIng]), ret: /x/i.test(r[cRet]), dias, ibc,
        afpCod: nom(0), epsCod: nom(1), ccfCod: nom(2), arlCod: nom(3),
        afp: oficial('afp', codigos.get(nom(0))), eps: oficial('eps', codigos.get(nom(1))), ccf: oficial('ccf', codigos.get(nom(2))), arl: oficial('arl', codigos.get(nom(3))),
        riesgo: riesgoDeTarifa(r[cTarifa]), centro, ciudad, depto });
    }
    return { nit, empresa, periodo, sucursal, filas: out };
  }

  // Lee un libro de vacaciones en Excel: secciones "VACACIONES <empresa>" con una tabla NOMBRES/FECHA DE
  // INGRESO/FECHA FINAL/DIAS TRABAJADOS/DIAS DE VACACIONES/DIAS TOMADOS DE VACACIONES/DIAS PENDIENTES debajo.
  // No tiene cédula: los empleados se buscan por nombre. Solo se usa el nombre, el ingreso y los días tomados
  // (lo demás se recalcula solo); la fecha final de la tabla queda como el "corte" desde donde se cuenta
  // automático lo que se registre de ahí en adelante en "Registrar novedad".
  function leerLibroVacaciones(wb) {
    const fechaExcel = (s) => {
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(String(s).trim()); if (!m) return '';
      const yy = m[3].length === 2 ? '20' + m[3] : m[3];
      return `${yy}-${pad2(Number(m[1]))}-${pad2(Number(m[2]))}`;
    };
    const out = []; let corte = '';
    for (const n of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
      let cols = null;
      for (const r of rows) {
        const c = r.map((x) => String(x).trim());
        // Encabezado NOMBRES/FECHA DE INGRESO/…: lo guarda y sigue (puede repetirse en cada sección, o no)
        if (norm(c[0]) === 'NOMBRES' && c.some((x) => /DIAS DE VACACIONES/i.test(x))) { cols = c.map(norm); continue; }
        if (!cols) continue; // todavía no encontramos ningún encabezado
        // Fila vacía o título de sección ("VACACIONES ODESA", "VACACIONES AQUATICO"): se ignora, sigue con las mismas columnas
        if (!c[0] || /^VACACIONES/i.test(c[0])) continue;
        const iIng = cols.findIndex((x) => x.startsWith('FECHA DE INGRESO')), iFin = cols.findIndex((x) => x.startsWith('FECHA FINAL')), iTom = cols.findIndex((x) => x.includes('TOMADOS'));
        const ingreso = fechaExcel(c[iIng]), fin = fechaExcel(c[iFin]);
        if (fin && fin > corte) corte = fin;
        out.push({ nombre: c[0], ingreso, tomados: num(c[iTom]) });
      }
    }
    return { filas: out, corte };
  }
  function pintarImpVac(p) {
    if (!p || !p.filas.length) return mostrarError('#rhi-err', 'No encontré la tabla (columnas NOMBRES, DIAS DE VACACIONES, DIAS TOMADOS DE VACACIONES…).');
    const activos = R.datos.empleados.filter(activo);
    for (const x of p.filas) {
      const n1 = norm(x.nombre);
      x.e = activos.find((e) => norm(e.nombre) === n1) || activos.find((e) => norm(e.nombre).includes(n1) || n1.includes(norm(e.nombre)));
    }
    impDatos = p;
    const sinMatch = p.filas.filter((x) => !x.e);
    $('#rhi-res').innerHTML = `<p style="margin:8px 0">Corte del libro: <b>${esc(fmtDate(p.corte))}</b> · ${p.filas.length} empleados del Excel, <b>${p.filas.filter((x) => x.e).length}</b> encontrados en la app.</p>
      ${sinMatch.length ? `<p class="rep-note" style="margin:0 0 8px">No encontré en la app (revisa el nombre o si está activo): ${sinMatch.map((x) => esc(x.nombre)).join(', ')}.</p>` : ''}
      <div class="rh-tabla-wrap" style="max-height:320px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Del Excel</th><th>Empleado en la app</th><th class="n">Días ya tomados</th></tr></thead><tbody>
      ${p.filas.map((x) => `<tr><td>${esc(x.nombre)}</td><td>${x.e ? esc(x.e.nombre) : '<span class="sub">No encontrado</span>'}</td><td class="n">${x.tomados}</td></tr>`).join('')}
      </tbody></table></div>`;
    $('#rhi-go').disabled = !p.filas.some((x) => x.e);
  }
  async function aplicarVacaciones(p) {
    let n = 0;
    await mutar((d) => {
      n = 0;
      d.param.vacCorte = p.corte || d.param.vacCorte || '';
      for (const x of p.filas) {
        if (!x.e) continue;
        const e = d.empleados.find((y) => y.id === x.e.id); if (!e) continue;
        if (Number(e.vacIni || 0) !== x.tomados) anotar(d, { tipo: 'empleado', accion: 'importar', empId: e.id, campo: 'Días de vacaciones tomados (saldo inicial)', antes: e.vacIni || 0, despues: x.tomados, nota: 'Libro de vacaciones' });
        e.vacIni = x.tomados;
        e.vacCorte = p.corte || e.vacCorte || '';
        n++;
      }
      anotar(d, { tipo: 'vacaciones', texto: `Libro de vacaciones importado: ${n} empleados, corte ${d.param.vacCorte}` });
    });
    toast(`Listo: ${n} empleados con su saldo de vacaciones al día.`);
  }

  // Lee las hojas de quincena del Excel de nómina ("1-15 OCTUBRE 2026", "16-30 OCTUBRE OBS"…)
  const MESES_N = { ENERO: 1, FEBRERO: 2, MARZO: 3, ABRIL: 4, MAYO: 5, JUNIO: 6, JULIO: 7, AGOSTO: 8, SEPTIEMBRE: 9, SETIEMBRE: 9, OCTUBRE: 10, NOVIEMBRE: 11, DICIEMBRE: 12 };
  function leerQuincenas(wb) {
    const out = [];
    for (const n of wb.SheetNames) {
      const m = /^(1-15|16-30)\s+([A-ZÁÉÍÓÚ]+)/i.exec(sinTilde(n)); if (!m || !MESES_N[m[2]]) continue;
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
      const h = rows.findIndex((r) => norm(r[0]) === 'NOMBRE' && norm(r[1]).startsWith('IDENTIFICACION')); if (h < 0) continue;
      const anio = (/(\d{4})/.exec(n) || /(\d{4})/.exec(rows.slice(0, h).flat().join(' ')) || [0, hoy().slice(0, 4)])[1];
      const cab = rows[h].map(norm), c = (re) => cab.findIndex((x) => re.test(x));
      const cDias = c(/^DIAS TRABAJADOS/), cOtros = c(/^OTROS PAGOS/), cHed = c(/^H\.?E\.? DIURNAS \(HORAS\)/), cPrest = c(/PRESTAMOS/);
      const q = m[1] === '1-15' ? 1 : 2, mes = `${anio}-${pad2(MESES_N[m[2]])}`, empresa = /OBS/i.test(n) ? 'OBS' : EMPRESA_DEF;
      for (const r of rows.slice(h + 1)) {
        const nombre = String(r[0] || '').trim(); if (/^TOTAL/i.test(nombre)) break;
        const ced = String(r[1] || '').replace(/\D/g, ''); if (!nombre || !ced) continue;
        out.push({ hoja: n, mes, q, empresa, nombre, cedula: ced, dias: num(r[cDias]), otros: cOtros >= 0 ? Math.round(num(r[cOtros])) : 0, hed: cHed >= 0 ? num(r[cHed]) : 0, prestamos: cPrest >= 0 ? Math.round(num(r[cPrest])) : 0 });
      }
    }
    return out;
  }
  // Fechas de ingreso / retiro que se deducen de los días de cada quincena
  function proponerFechas(filasMes, mes) {
    const porCed = new Map();
    for (const f of filasMes) { const x = porCed.get(f.cedula) || { cedula: f.cedula, nombre: f.nombre, q: {} }; x.q[f.q] = f.dias; porCed.set(f.cedula, x); }
    const res = [];
    for (const x of porCed.values()) {
      const e = R.datos.empleados.find((y) => y.cedula === x.cedula);
      const d1 = x.q[1], d2 = x.q[2];
      let tipo = '', fecha = '', alerta = '';
      if (d1 !== undefined && d2 === undefined && d1 < 15) { tipo = 'retiro'; fecha = `${mes}-${pad2(d1)}`; }
      else if (d1 === undefined && d2 !== undefined && d2 < 15) { tipo = 'ingreso'; fecha = `${mes}-${pad2(31 - d2)}`; }
      else if (d1 !== undefined && d2 !== undefined) {
        if (d1 < 15 && d2 >= 15) { tipo = 'ingreso'; fecha = `${mes}-${pad2(16 - d1)}`; }
        else if (d1 >= 15 && d2 < 15) { tipo = 'retiro'; fecha = `${mes}-${pad2(15 + d2)}`; }
        else if (d1 < 15 && d2 < 15) alerta = `Le faltan días en las dos quincenas (${d1} y ${d2}) y no se sabe la novedad: márcala en la nómina (licencia, incapacidad, suspensión…).`;
      }
      if (tipo && e && e[tipo] && e[tipo].slice(0, 7) === mes) fecha = e[tipo];
      if (tipo === 'ingreso' && e && e.ingreso && e.ingreso.slice(0, 7) < mes) { alerta = `Tiene menos días pero ingresó antes (${fmtDate(e.ingreso)}): revisa la novedad.`; tipo = ''; }
      if (tipo || alerta) res.push({ ...x, e, tipo, fecha, alerta });
    }
    return res;
  }

  let impModo = '', impDatos = null;
  function abrirImportacion(modo) {
    impModo = modo; impDatos = null;
    $('#rhi-titulo').textContent = modo === 'pila' ? 'Importar planilla de Aportes en Línea' : modo === 'vac' ? 'Importar libro de vacaciones' : 'Importar quincenas desde el Excel de nómina';
    $('#rhi-intro').innerHTML = modo === 'pila'
      ? 'Elige el Excel de una planilla ya pagada que descargas de Aportes en Línea. Se toman de ahí, para cada trabajador, los apellidos y nombres, la EPS, el fondo de pensiones, la caja, la ARL con su riesgo y el centro de trabajo. Los que no estén en la app y sigan activos se agregan.'
      : modo === 'vac'
      ? 'Elige tu libro de vacaciones en Excel (columnas NOMBRES, FECHA DE INGRESO, FECHA FINAL, DIAS TOMADOS DE VACACIONES…). Se toma, para cada empleado que encuentre por el nombre, los días ya tomados como saldo inicial; de ahí en adelante se suman solos los que registres con "Registrar novedad", así el libro queda siempre al día.'
      : 'Elige tu Excel de nómina (hojas "1-15 OCTUBRE 2026", "16-30 OCTUBRE OBS"…). Se pasan a la app los días, horas extra diurnas, otros pagos y préstamos de cada quincena del mes que escojas, y se registran los ingresos y retiros.';
    $('#rhi-file').value = ''; $('#rhi-file').hidden = false; $('#rhi-file').closest('.field').hidden = false;
    $('#rhi-res').innerHTML = ''; mostrarError('#rhi-err', ''); $('#rhi-go').disabled = true; $('#rhi-go').hidden = false; $('#rhi-go').textContent = 'Importar';
    $('#dlg-rh-imp').showModal();
  }
  $('#rhi-file').addEventListener('change', async () => {
    const f = $('#rhi-file').files[0];
    impDatos = null; $('#rhi-go').disabled = true; mostrarError('#rhi-err', ''); $('#rhi-res').innerHTML = '';
    if (!f) return;
    if (!window.XLSX) return mostrarError('#rhi-err', 'No cargó el lector de Excel. Recarga la página.');
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      if (impModo === 'pila') pintarImpPila(leerPlanillaAportes(wb));
      else if (impModo === 'vac') pintarImpVac(leerLibroVacaciones(wb));
      else { impDatos = { filas: leerQuincenas(wb) }; pintarImpQ(); }
    } catch (err) { mostrarError('#rhi-err', 'No pude leer ese Excel.'); }
  });
  function pintarImpPila(p) {
    if (!p || !p.filas.length) return mostrarError('#rhi-err', 'No encontré la liquidación detallada (columnas Identificación, Nombre, ing, ret…). Descarga la planilla en Excel desde Aportes en Línea.');
    if (!p.empresa) return mostrarError('#rhi-err', `La planilla es del NIT ${p.nit || '—'}, que no corresponde a ODESA CARIBE ni a OBS.`);
    const existentes = new Map(R.datos.empleados.map((e) => [e.cedula, e]));
    for (const x of p.filas) x.accion = existentes.has(x.cedula) ? 'actualizar' : x.ing && x.ret ? 'omitir' : 'nuevo';
    impDatos = p;
    const avisos = p.filas.filter((x) => [['afp', x.afp], ['eps', x.eps], ['ccf', x.ccf], ['arl', x.arl]].some(([t, v]) => v && !enLista(t, v)));
    $('#rhi-res').innerHTML = `<p style="margin:8px 0"><b>${esc(p.empresa)}</b> · período ${esc(p.periodo)} · ${p.filas.length} cotizantes: <b>${p.filas.filter((x) => x.accion === 'actualizar').length}</b> se actualizan, <b>${p.filas.filter((x) => x.accion === 'nuevo').length}</b> se agregan y ${p.filas.filter((x) => x.accion === 'omitir').length} se omiten (entraron y salieron ese mes).</p>
      ${avisos.length ? `<p class="rep-note" style="margin:0 0 8px">Revisa: ${avisos.map((x) => esc(x.completo)).join(', ')} tienen una administradora que no encontré con el mismo nombre en la lista de Aportes.</p>` : ''}
      <div class="rh-tabla-wrap" style="max-height:320px;overflow:auto"><table class="rh-tabla"><thead><tr><th>Trabajador</th><th>EPS</th><th>Pensión</th><th>Caja</th><th>ARL</th><th></th></tr></thead><tbody>
      ${p.filas.map((x) => `<tr><td>${esc(x.completo)}<br><span class="sub">${esc(x.tipoId)} ${esc(x.cedula)} · ${esc(x.centro)}</span></td><td>${esc(x.eps)}</td><td>${esc(x.afp)}</td><td>${esc(x.ccf)}</td><td>${esc(x.arl)} · ${['', 'I', 'II', 'III', 'IV', 'V'][x.riesgo]}</td><td>${x.accion === 'nuevo' ? '<span class="chip sg-va">Nuevo</span>' : x.accion === 'omitir' ? '<span class="chip ok">Se omite</span>' : '<span class="chip sg-ok">Actualiza</span>'}</td></tr>`).join('')}
      </tbody></table></div>`;
    $('#rhi-go').disabled = false;
  }
  function pintarImpQ() {
    const filas = impDatos.filas;
    if (!filas.length) return mostrarError('#rhi-err', 'No encontré hojas de quincena con NOMBRE, IDENTIFICACIÓN y DÍAS TRABAJADOS.');
    const meses = [...new Set(filas.map((f) => f.mes))].sort();
    impDatos.mes = impDatos.mes && meses.includes(impDatos.mes) ? impDatos.mes : meses[meses.length - 1];
    const mes = impDatos.mes, delMes = filas.filter((f) => f.mes === mes);
    const ced = new Set(R.datos.empleados.map((e) => e.cedula));
    const faltan = [...new Map(delMes.filter((f) => !ced.has(f.cedula)).map((f) => [f.cedula, f])).values()];
    impDatos.fechas = proponerFechas(delMes, mes);
    const cerradas = [1, 2].filter((q) => (R.datos.periodos[claveQ(mes, q)] || {}).estado === 'cerrado');
    $('#rhi-res').innerHTML = `
      <div class="field" style="margin-top:10px"><label for="rhi-mes">Mes a importar</label><select id="rhi-mes">${meses.map((m) => `<option value="${m}"${m === mes ? ' selected' : ''}>${esc(nombreMes(m))}</option>`).join('')}</select></div>
      <p style="margin:8px 0">${[1, 2].map((q) => `${q === 1 ? '1 al 15' : '16 al 30'}: <b>${delMes.filter((f) => f.q === q).length}</b> renglones`).join(' · ')}. Se reemplazan los días, horas extra diurnas, otros pagos y préstamos de esas quincenas en la app.</p>
      ${cerradas.length ? `<p class="err">La quincena ${cerradas.map((q) => (q === 1 ? '1 al 15' : '16 al 30')).join(' y ')} ya está cerrada y no se toca.</p>` : ''}
      ${faltan.length ? `<p class="rep-note" style="margin:0 0 8px">No están en la app (agrégalos o importa primero la planilla de Aportes): ${faltan.map((f) => `${esc(f.nombre)} (${esc(f.cedula)})`).join(', ')}.</p>` : ''}
      ${impDatos.fechas.length ? `<h3 class="rh-empresa" style="margin-top:6px">Ingresos y retiros del mes</h3><p class="rep-note" style="margin:0 0 6px">Los saqué de los días de cada quincena. Corrige la fecha si no es exacta (la planilla usa estas fechas).</p>
        <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th></th><th>Trabajador</th><th>Días Q1 / Q2</th><th>Novedad</th><th>Fecha</th></tr></thead><tbody>
        ${impDatos.fechas.map((x, i) => `<tr><td>${x.tipo && x.e ? `<input type="checkbox" data-rhi-ok="${i}" checked>` : ''}</td><td>${esc(x.nombre)}${x.e ? '' : '<br><span class="sub">No está en la app</span>'}</td><td>${x.q[1] ?? '—'} / ${x.q[2] ?? '—'}</td><td>${x.tipo === 'ingreso' ? 'Ingreso (ING)' : x.tipo === 'retiro' ? 'Retiro (RET)' : '—'}${x.alerta ? `<br><span class="sub" style="color:var(--warn)">${esc(x.alerta)}</span>` : ''}</td><td>${x.tipo ? `<input type="date" data-rhi-fecha="${i}" value="${esc(x.fecha)}">` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : ''}`;
    $('#rhi-go').disabled = !delMes.some((f) => ced.has(f.cedula));
  }
  $('#rhi-res').addEventListener('change', (ev) => { if (ev.target.id === 'rhi-mes') { impDatos.mes = ev.target.value; pintarImpQ(); } });
  $('#rhi-go').addEventListener('click', async () => {
    if (!impDatos) return;
    const b = $('#rhi-go'); b.disabled = true; b.textContent = 'Importando…';
    try {
      if (impModo === 'pila') await aplicarPila(impDatos); else if (impModo === 'vac') await aplicarVacaciones(impDatos); else await aplicarQuincenas(impDatos);
      $('#dlg-rh-imp').close(); render();
    } catch (err) { mostrarError('#rhi-err', err && err.message && !err.status ? err.message : msgGitHub(err)); }
    b.disabled = false; b.textContent = 'Importar';
  });
  async function aplicarPila(p) {
    const P = R.datos.param;
    let nuevos = 0, act = 0;
    await mutar((d) => {
      nuevos = 0; act = 0;
      const cuenta = (k) => { const m = new Map(); for (const x of p.filas) if (x[k]) m.set(x[k], (m.get(x[k]) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''; };
      d.param.pila = { ...(d.param.pila || {}), [p.empresa]: { nit: p.nit, sucursal: p.sucursal || 'UNICA', arl: cuenta('arl'), ccf: cuenta('ccf'), desde: p.periodo, en: new Date().toISOString() } };
      for (const x of p.filas) {
        if (x.accion === 'omitir') continue;
        const datos = { tipoId: x.tipoId, ap1: x.ap1, ap2: x.ap2, n1: x.n1, n2: x.n2, nombre: [x.n1, x.n2, x.ap1, x.ap2].filter(Boolean).join(' '), eps: x.eps, afp: x.afp, ccf: x.ccf, arl: x.arl, epsCod: x.epsCod, afpCod: x.afpCod, ccfCod: x.ccfCod, arlCod: x.arlCod, riesgo: x.riesgo, ciudad: x.ciudad, depto: x.depto, centro: x.centro };
        let e = d.empleados.find((y) => y.cedula === x.cedula);
        const ingreso = x.ing && !x.ret && p.periodo ? `${p.periodo}-${pad2(Math.max(1, Math.min(diasMes(p.periodo), 31 - x.dias)))}` : '';
        if (!e) {
          const sal = x.dias ? Math.round(x.ibc * 30 / x.dias) : P.smmlv;
          e = { id: nuevoId(), cedula: x.cedula, empresa: p.empresa, cargo: '', salario: sal, aux: sal <= 2 * P.smmlv, ingreso, ...datos, creado: new Date().toISOString() };
          d.empleados.push(e); nuevos++;
          anotar(d, { tipo: 'empleado', accion: 'importar', empId: e.id, nombre: e.nombre, nota: `Planilla de Aportes ${p.periodo}` });
          continue;
        }
        if (ingreso && !e.ingreso) datos.ingreso = ingreso;
        for (const [k, v] of Object.entries(datos)) {
          if (v === '' || v === undefined || String(e[k] ?? '') === String(v)) continue;
          if (CAMPOS_EMP[k]) anotar(d, { tipo: 'empleado', accion: 'importar', empId: e.id, campo: CAMPOS_EMP[k], antes: e[k] ?? '', despues: v, nota: `Planilla de Aportes ${p.periodo}` });
          e[k] = v;
        }
        act++;
      }
      anotar(d, { tipo: 'pila', texto: `${p.empresa}, ${p.periodo}: ${act} actualizados, ${nuevos} nuevos` });
    });
    toast(`Listo: ${act} empleados actualizados y ${nuevos} agregados con sus afiliaciones.`);
  }
  async function aplicarQuincenas(imp) {
    const mes = imp.mes, delMes = imp.filas.filter((f) => f.mes === mes);
    const fechas = (imp.fechas || []).map((x, i) => {
      const ok = document.querySelector(`[data-rhi-ok="${i}"]`), f = document.querySelector(`[data-rhi-fecha="${i}"]`);
      return ok && ok.checked && f && f.value && x.e ? { empId: x.e.id, tipo: x.tipo, fecha: f.value } : null;
    }).filter(Boolean);
    const avisos = [];
    await mutar((d) => {
      avisos.length = 0;
      for (const f of fechas) {
        const e = d.empleados.find((y) => y.id === f.empId); if (!e || e[f.tipo] === f.fecha) continue;
        anotar(d, { tipo: 'empleado', accion: 'importar', empId: e.id, campo: CAMPOS_EMP[f.tipo], antes: e[f.tipo] || '', despues: f.fecha, nota: 'Excel de nómina' });
        e[f.tipo] = f.fecha;
        if (f.tipo === 'retiro' && !e.motivoRetiro) e.motivoRetiro = 'Retiro';
      }
      for (const q of [1, 2]) {
        const clave = claveQ(mes, q), filas = delMes.filter((f) => f.q === q); if (!filas.length) continue;
        const p = d.periodos[clave] = d.periodos[clave] || { estado: 'borrador', filas: {} };
        if (p.estado === 'cerrado') { avisos.push(`La quincena ${q === 1 ? '1 al 15' : '16 al 30'} está cerrada: no se cambió.`); continue; }
        p.filas = p.filas || {};
        let n = 0;
        for (const f of filas) {
          const e = d.empleados.find((y) => y.cedula === f.cedula); if (!e) continue;
          const base = diasBase(e, mes, q);
          if (base === 0) { avisos.push(`${e.nombre}: el Excel trae ${f.dias} días en la quincena ${q === 1 ? '1-15' : '16-30'}, pero por sus fechas de ingreso/retiro no le corresponden días. No se tomó.`); continue; }
          const dias = Math.min(f.dias, base);
          if (dias < f.dias) avisos.push(`${e.nombre}: el Excel trae ${f.dias} días en la quincena ${q === 1 ? '1-15' : '16-30'}; por su fecha de ${e.retiro && e.retiro.slice(0, 7) === mes ? 'retiro' : 'ingreso'} se tomaron ${dias}.`);
          p.filas[e.id] = { ...(p.filas[e.id] || {}), dias, otros: f.otros || 0, hed: f.hed || 0, prestamos: f.prestamos || 0, nota: (p.filas[e.id] || {}).nota || 'Importado del Excel de nómina' };
          n++;
        }
        anotar(d, { tipo: 'periodo', periodo: clave, accion: 'importar', nota: `${n} empleados` });
      }
    });
    R.mes = mes; R.mesPla = mes;
    toast(`Listo: ${nombreMes(mes)} quedó en la app.${avisos.length ? ' Revisa los avisos.' : ''}`);
    if (avisos.length) setTimeout(() => mostrarInfo('Avisos de la importación', avisos), 300);
  }
  function mostrarInfo(titulo, lineas) {
    impModo = 'info'; impDatos = null;
    $('#rhi-titulo').textContent = titulo; $('#rhi-intro').textContent = '';
    $('#rhi-file').closest('.field').hidden = true; $('#rhi-go').hidden = true; mostrarError('#rhi-err', '');
    $('#rhi-res').innerHTML = `<ul class="rh-log">${lineas.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    $('#dlg-rh-imp').showModal();
  }

  // Aportes en Línea revisa la "firma" de su plantilla: por eso no se reescribe el Excel, sino que se abre el
  // archivo original (es un .zip) y solo se cambian las celdas de la hoja Liquidaciones y las cadenas de texto.
  // Todo lo demás (propiedades, datos internos, estilos, validaciones, hojas ocultas) queda idéntico.
  const URL_JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
  let cargaZip = null;
  function cargarJSZip() {
    if (window.JSZip) return Promise.resolve();
    if (!cargaZip) cargaZip = new Promise((ok, mal) => { const s = document.createElement('script'); s.src = URL_JSZIP; s.onload = () => ok(); s.onerror = () => { cargaZip = null; mal(new Error('No cargó el lector de la plantilla. Revisa el internet y vuelve a intentar.')); }; document.head.appendChild(s); });
    return cargaZip;
  }
  const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const xmlDes = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const colNum = (l) => [...l].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  // Nombres de las entradas del zip que la plantilla original guarda SIN comprimir (p.ej. el logo): hay que
  // mantenerlas así, porque generar el zip con compresión global las recomprimiría y cambiaría su "firma".
  function nombresSinComprimir(buf) {
    const b = new Uint8Array(buf), n = b.length, dv = new DataView(buf);
    let fin = -1;
    for (let i = n - 22; i >= 0; i--) { if (b[i] === 0x50 && b[i + 1] === 0x4B && b[i + 2] === 0x05 && b[i + 3] === 0x06) { fin = i; break; } }
    if (fin < 0) return new Set();
    let i = dv.getUint32(fin + 16, true);
    const out = new Set();
    while (i < n - 4 && dv.getUint32(i, true) === 0x02014b50) {
      const metodo = dv.getUint16(i + 10, true), nameLen = dv.getUint16(i + 28, true), extraLen = dv.getUint16(i + 30, true), commentLen = dv.getUint16(i + 32, true);
      const nombre = new TextDecoder('utf-8').decode(b.slice(i + 46, i + 46 + nameLen));
      if (metodo === 0) out.add(nombre);
      i += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }
  async function llenarPlantilla(buf, cabecera, renglones) {
    const sinComprimir = nombresSinComprimir(buf);
    const zip = await JSZip.loadAsync(buf.slice(0));
    const RUTA_SS = 'xl/sharedStrings.xml';
    // La hoja "Liquidaciones" según workbook.xml y sus relaciones
    const wbx = await zip.file('xl/workbook.xml').async('string');
    const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const rid = (/<sheet [^>]*name="Liquidaciones"[^>]*r:id="([^"]+)"/.exec(wbx) || [])[1];
    const destino = (new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels) || new RegExp(`<Relationship [^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels) || [])[1];
    const RUTA_HOJA = 'xl/' + String(destino || 'worksheets/sheet2.xml').replace(/^\/?xl\//, '');
    let ss = await zip.file(RUTA_SS).async('string');
    let hoja = await zip.file(RUTA_HOJA).async('string');
    // Cadenas existentes
    const textos = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlDes([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')));
    const indice = new Map(); textos.forEach((t, i) => { if (!indice.has(t)) indice.set(t, i); });
    const nuevas = []; let usos = 0;
    const idx = (t) => { usos++; if (indice.has(t)) return indice.get(t); const i = textos.length + nuevas.length; nuevas.push(t); indice.set(t, i); return i; };
    // Estilo (y el orden completo de las 98 columnas) tomado del renglón 20 de la plantilla: la fila 19 es un
    // empleado de ejemplo y le faltan celdas en las columnas que ese empleado tenía vacías, así que no sirve
    // como referencia completa. Las filas 20 en adelante sí traen las 98 columnas, todas con su estilo real.
    const r20 = (/<row r="20"[\s\S]*?<\/row>/.exec(hoja) || [''])[0];
    const estilo = {}; const columnas = [];
    for (const m of r20.matchAll(/<c r="([A-Z]+)20" s="(\d+)"/g)) { estilo[m[1]] = m[2]; columnas.push(m[1]); }
    columnas.sort((a, b) => colNum(a) - colNum(b));
    const celda = (ref, col, v) => {
      const s = estilo[col] || (typeof v === 'number' ? '7' : '16');
      if (v === '' || v === null || v === undefined) return `<c r="${ref}" s="${s}"/>`;
      if (typeof v === 'number') return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${s}" t="s"><v>${idx(String(v))}</v></c>`;
    };
    // Fila 10: datos de la liquidación
    hoja = hoja.replace(/<row r="10"[\s\S]*?<\/row>/, (fila) => {
      for (const [col, v] of Object.entries(cabecera)) {
        const ref = `${col}10`, re = new RegExp(`<c r="${ref}"( s="(\\d+)")?[^>]*?(\\/>|>[\\s\\S]*?<\\/c>)`);
        const m = re.exec(fila), s = m && m[2] ? m[2] : '16';
        const nueva = `<c r="${ref}" s="${s}" t="s"><v>${idx(String(v))}</v></c>`;
        if (m) fila = fila.replace(re, nueva);
        else {
          // insertar en orden de columna
          const celdas = [...fila.matchAll(/<c r="([A-Z]+)10"/g)];
          const sig = celdas.find((c) => colNum(c[1]) > colNum(col));
          fila = sig ? fila.replace(`<c r="${sig[1]}10"`, `${nueva}<c r="${sig[1]}10"`) : fila.replace('</row>', `${nueva}</row>`);
        }
      }
      return fila;
    });
    // Renglones de cotizantes desde la fila 19 (reemplaza los de ejemplo de la plantilla). Siempre con las 98
    // columnas (A a CT), aunque un renglón no traiga valor para alguna: así la fila queda con la misma forma
    // que espera Aportes en Línea, en vez de saltarse columnas que ese cotizante no necesitaba.
    const filasXml = renglones.map((v, i) => {
      const f = 19 + i;
      return `<row r="${f}" spans="1:98" x14ac:dyDescent="0.25">${columnas.map((c) => celda(`${c}${f}`, c, v[c])).join('')}</row>`;
    }).join('');
    const ini = hoja.indexOf('<row r="19"'), fin = hoja.indexOf('</sheetData>');
    if (ini < 0 || fin < 0) throw new Error('La plantilla de Aportes no tiene el formato esperado.');
    hoja = hoja.slice(0, ini) + filasXml + hoja.slice(fin);
    hoja = hoja.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:CT${Math.max(38, 18 + renglones.length)}"/>`);
    // Cadenas nuevas al final de sharedStrings
    if (nuevas.length) {
      ss = ss.replace('</sst>', nuevas.map((t) => `<si><t xml:space="preserve">${xmlEsc(t)}</t></si>`).join('') + '</sst>');
      ss = ss.replace(/uniqueCount="\d+"/, `uniqueCount="${textos.length + nuevas.length}"`).replace(/ count="(\d+)"/, (m, n) => ` count="${Number(n) + usos}"`);
    }
    zip.file(RUTA_SS, ss, { createFolders: false });
    zip.file(RUTA_HOJA, hoja, { createFolders: false });
    // generateAsync comprime todo con DEFLATE por defecto; las entradas que la plantilla trae sin comprimir
    // (el logo) hay que volver a ponerlas explícitamente, o quedarían comprimidas y cambiaría la "firma"
    // del archivo que Aportes en Línea compara contra su plantilla oficial.
    for (const nombre of sinComprimir) {
      const crudo = await zip.file(nombre).async('uint8array');
      zip.file(nombre, crudo, { createFolders: false, compression: 'STORE' });
    }
    // JSZip no debe agregar entradas de carpeta que la plantilla original no tiene
    for (const n of Object.keys(zip.files)) if (zip.files[n].dir) zip.remove(n);
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // Archivo para subir a Aportes en Línea: la plantilla oficial (hoja "Liquidaciones") llena, un archivo por empresa
  let plantillaBuf = null;
  const NOMBRE_PLANTILLA = 'PlantillaXLSX_Excel_2007.xlsx';
  // Prepara el archivo de Aportes: revisa a cada cotizante (semáforo) y luego descarga
  let aportesListo = null; // { blobArgs, resumen }
  async function archivoAportes() {
    if (!window.XLSX) return toast('No cargó el generador de Excel. Recarga la página.');
    const mes = R.mesPla, P = R.datos.param;
    const filas = planillaMes(mes).filter((x) => deEmpresa(x.e));
    if (!filas.length) return toast('No hay cotizantes en ese mes.');
    const empresas = [...new Set(filas.map((x) => x.e.empresa || EMPRESA_DEF))];
    if (empresas.length > 1) {
      // Aportes en Línea solo acepta el nombre original de la plantilla: una empresa a la vez
      aportesListo = null;
      $('#rev-titulo').textContent = '¿De cuál empresa?';
      $('#rev-res').innerHTML = `${guia(`Aportes en Línea recibe un archivo por empresa, siempre con el mismo nombre (<b>${NOMBRE_PLANTILLA}</b>). Escoge la empresa, súbelo y luego haz el de la otra.`)}
        <div class="rh-elegir">${empresas.map((x) => `<button class="btn primary" type="button" data-rev-emp="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
      $('#rev-go').hidden = true; $('#dlg-rev').showModal(); return;
    }
    try { if (!plantillaBuf) { const r = await fetch('plantilla-aportes.xlsx?v=30'); if (!r.ok) throw new Error(); plantillaBuf = await r.arrayBuffer(); } }
    catch (err) { return toast('No pude cargar la plantilla de Aportes en Línea. Revisa el internet.'); }
    const [y, m] = mes.split('-').map(Number), mesSalud = `${m === 12 ? y + 1 : y}-${pad2(m === 12 ? 1 : m + 1)}`;
    const emp = empresas[0], generales = [];
    const rev = new Map(); // empId -> { e, rojo: [], amarillo: [] }
    const marca = (e, nivel, texto, ir) => { const r = rev.get(e.id) || { e, rojo: [], amarillo: [] }; r[nivel].push({ texto, ir }); rev.set(e.id, r); };
    const cfg = (P.pila || {})[emp] || {};
    const fs = filas.filter((x) => (x.e.empresa || EMPRESA_DEF) === emp).sort((a, b) => partesDe(a.e).ap1.localeCompare(partesDe(b.e).ap1));
    const arlEmp = cfg.arl || fs.map((x) => x.e.arl).find(Boolean) || '';
    const cabecera = { A: mes, C: mesSalud, D: 'E - Planilla Empleados Empresas', H: cfg.sucursal || 'UNICA', I: 'EMPLEADOR', K: oficial('arl', arlEmp) || 'NINGUNA' };
    if (!cfg.arl) generales.push('No se ha importado una planilla de Aportes de esta empresa: revisa en el archivo la sucursal y la ARL (fila 10).');
    const abiertas = [1, 2].filter((q) => (R.datos.periodos[claveQ(mes, q)] || {}).estado !== 'cerrado');
    if (abiertas.length) generales.push(`${abiertas.length === 2 ? 'Las dos quincenas siguen abiertas' : `La quincena del ${nombreQ(mes, abiertas[0])} sigue abierta`}: si alguien cambia algo después, el archivo ya no coincidiría.`);
    const mesIni = `${mes}-01`, mesFin = `${mes}-${pad2(diasMes(mes))}`;
    const renglones = [];
    fs.forEach((x, i) => {
      const e = x.e, n = partesDe(e), sal = Number(e.salario) || 0, r = e.riesgo || 1;
      const exon = P.exonerado && sal < 10 * P.smmlv;
      const fsp = sal >= 4 * P.smmlv ? arriba100(x.ibc * 0.01) : 0;
      const afp = oficial('afp', e.afp), eps = oficial('eps', e.eps), ccf = oficial('ccf', e.ccf || cfg.ccf), arl = oficial('arl', e.arl || arlEmp);
      const falta = [!n.ap1 && 'primer apellido', !n.n1 && 'primer nombre', !enLista('afp', afp) && 'fondo de pensiones', !enLista('eps', eps) && 'EPS', !enLista('ccf', ccf) && 'caja de compensación', !enLista('arl', arl) && 'ARL'].filter(Boolean);
      if (falta.length) marca(e, 'rojo', `Falta o no coincide con la lista de Aportes: ${falta.join(', ')}.`, `emp:${e.id}`);
      // Fechas de novedades: se recortan al mes; si hay varios períodos del mismo tipo se toma del primero al último día
      const rango = (lista, nombre) => {
        const sin = (lista || []).find((r) => r.sin);
        if (sin) marca(e, 'rojo', `Faltan las fechas de ${nombre}.`, `q:${mes}:${sin.q}`);
        const rs = (lista || []).filter((r) => r.ini && r.fin).map((r) => ({ ini: r.ini < mesIni ? mesIni : r.ini, fin: r.fin > mesFin ? mesFin : r.fin, clase: r.clase || '' })).filter((r) => r.fin >= r.ini).sort((a, b) => a.ini.localeCompare(b.ini));
        if (!rs.length) return null;
        const out = { ini: rs[0].ini, fin: rs.reduce((mx, r) => (r.fin > mx ? r.fin : mx), rs[0].fin), clase: rs[0].clase };
        if (rs.some((r, j) => j && r.ini > Docs().sumarDias(rs[j - 1].fin, 1))) marca(e, 'amarillo', `Tiene dos períodos de ${nombre} separados en el mes. Aportes pide un renglón por período; el archivo lleva del ${fmtDate(out.ini)} al ${fmtDate(out.fin)}.`);
        out.dias = diasRango(out.ini, out.fin);
        return out;
      };
      const susp = (R.datos.suspensiones || []).filter((s) => s.empId === e.id && s.inicio <= mesFin && s.fin >= mesIni).map((s) => ({ ini: s.inicio, fin: s.fin }));
      if (x.sus && !susp.length) marca(e, 'rojo', 'Tiene días de suspensión sin memorando ni fechas.', `q:${mes}:${x.susQ || 1}`);
      const sln = (x.lnr || x.sus) ? rango([...susp, ...(x.fechas.lnr || [])], 'licencia no remunerada') : null;
      const inc = x.inc ? rango(x.fechas.inc, 'incapacidad') : null;
      const vac = x.vac ? rango(x.fechas.vac, 'vacaciones') : null;
      const lic = x.lr ? rango(x.fechas.lr, 'licencia remunerada') : null;
      const ige = inc && inc.clase !== 'irl' ? inc : null, irl = inc && inc.clase === 'irl' ? inc : null;
      const lma = lic && lic.clase === 'lma' ? lic : null, lr = lic && lic.clase !== 'lma' ? lic : null;
      const vlr = vac || lr; // la planilla tiene una sola casilla para vacaciones o licencia remunerada
      if (vac && lr) marca(e, 'amarillo', 'Tiene vacaciones y licencia remunerada en el mismo mes; Aportes pide un renglón aparte para la licencia (el archivo solo lleva las vacaciones).');
      renglones.push({
        A: i + 1, B: e.tipoId || 'CC', C: String(e.cedula), D: n.ap1, E: n.ap2, F: n.n1, G: n.n2, H: sinTilde(e.depto || 'ATLANTICO').replace(/ /g, '_'), I: sinTilde(e.ciudad || 'BARRANQUILLA'),
        // Horas laboradas: obligatorias para Aportes (8 horas por día cotizado)
        J: '1. DEPENDIENTE', K: 'NINGUNO', L: x.dias * 8, M: 'NO', N: 'NO',
        P: x.ing ? 'Todos los sistemas (ARL, AFP, CCF, EPS)' : 'NO', Q: x.ing || '', R: x.ret ? 'Todos los sistemas (ARL, AFP, CCF, EPS)' : 'NO', S: x.ret || '',
        T: 'NO', U: 'NO', V: 'NO', W: 'NO', X: 'NO', Z: 'NO',
        AA: x.lnr + x.sus ? 'LICENCIA NO REMUNERADA' : 'NO', AB: sln ? sln.ini : '', AC: sln ? sln.fin : '',
        AD: x.inc && !irl ? 'INCAPACIDAD GENERAL' : 'NO', AE: ige ? ige.ini : '', AF: ige ? ige.fin : '',
        AG: lma ? 'LICENCIA DE MATERNIDAD (LMA)' : 'NO', AH: lma ? lma.ini : '', AI: lma ? lma.fin : '',
        AJ: vac ? 'VACACIONES' : lr ? 'LICENCIA REMUNERADA' : x.vac ? 'VACACIONES' : x.lr && !lma ? 'LICENCIA REMUNERADA' : 'NO', AK: vlr ? vlr.ini : '', AL: vlr ? vlr.fin : '',
        AM: 'NO', AN: 'NO', AQ: irl ? irl.dias : '', AR: irl ? irl.ini : '', AS: irl ? irl.fin : '', AT: 'NO',
        AU: sal, AV: 'NO', AW: 'NO',
        AX: afp || 'NINGUNA', AY: x.dias, AZ: x.ibc, BA: P.pension / 100, BB: x.pension, BC: 'Sin Riesgo', BF: fsp || '', BI: x.pension + fsp, BJ: 'NINGUNA',
        BK: eps || 'NINGUNA', BL: x.dias, BM: x.ibc, BN: (exon ? P.saludEmp : P.saludEmp + P.saludEmpresa) / 100, BO: x.salud, BP: 0, BU: 'NINGUNA',
        BV: arl || 'NINGUNA', BW: x.dias, BX: x.ibc, BY: (P.arl[r] || 0) / 100, BZ: String(r), CA: e.centro || '', CC: x.arl,
        CD: x.dias, CE: ccf || 'NINGUNA', CF: x.ibc, CG: P.ccf / 100, CH: x.ccf,
        CI: exon ? 0 : x.ibc, CJ: exon ? 0 : P.sena / 100, CK: x.sena, CL: exon ? 0 : P.icbf / 100, CM: x.icbf, CN: 0, CO: 0, CP: 0, CQ: 0, CR: exon ? 'SI' : 'NO', CS: 'CC',
      });
    });
    // Semáforo
    const lista = [...rev.values()];
    const rojos = lista.filter((r) => r.rojo.length), amarillos = lista.filter((r) => !r.rojo.length && r.amarillo.length);
    const verdes = fs.filter((x) => !rev.has(x.e.id));
    const total = fs.reduce((s, x) => s + x.total, 0);
    aportesListo = { cabecera, renglones, emp, total };
    const item = (r, nivel) => `<li class="${nivel}"><span class="rh-luz" aria-hidden="true"></span><div><b>${esc(r.e.nombre)}</b>${[...r.rojo, ...r.amarillo].map((a) => `<span>${esc(a.texto)}${a.ir ? ` <button class="rh-link" type="button" data-rev-ir="${esc(a.ir)}">Corregir</button>` : ''}</span>`).join('')}</div></li>`;
    $('#rev-titulo').textContent = 'Revisión antes de descargar';
    $('#rev-res').innerHTML = `
      <p style="margin:0 0 10px">Planilla de <b>${esc(nombreMes(mes).toLowerCase())}</b> · ${esc(emp)} · ${fs.length} cotizantes · total <b>${fmt(total)}</b></p>
      <div class="rh-semaforo">
        <span class="verde"><span class="rh-luz"></span>${verdes.length} ${verdes.length === 1 ? 'completo' : 'completos'}</span>
        <span class="amarillo"><span class="rh-luz"></span>${amarillos.length} por revisar</span>
        <span class="rojo"><span class="rh-luz"></span>${rojos.length} con datos faltantes</span>
      </div>
      ${generales.length ? `<ul class="rh-rev">${generales.map((g) => `<li class="amarillo"><span class="rh-luz" aria-hidden="true"></span><div><span>${esc(g)}</span></div></li>`).join('')}</ul>` : ''}
      ${rojos.length || amarillos.length ? `<ul class="rh-rev">${rojos.map((r) => item(r, 'rojo')).join('')}${amarillos.map((r) => item(r, 'amarillo')).join('')}</ul>` : '<p class="rh-guia">Todo está completo. Puedes descargar el archivo.</p>'}
      ${verdes.length ? `<details class="rh-verdes"><summary>${verdes.length === 1 ? 'Ver el que está completo' : `Ver los ${verdes.length} completos`}</summary><p>${verdes.map((x) => esc(x.e.nombre)).join(' · ')}</p></details>` : ''}
      <h4 style="margin:14px 0 4px">Después de descargar</h4>
      <ol class="rh-despues"><li>Entra a Aportes en Línea → <b>Liquidaciones</b> → <b>Transmisión de Planilla Integrada Excel</b>.</li><li>Sube <b>${NOMBRE_PLANTILLA}</b> sin cambiarle el nombre (si quedó con "(1)", bórraselo).</li><li>Compara el total que muestra Aportes con el de la app: <b>${fmt(total)}</b>.</li></ol>`;
    $('#rev-go').hidden = false;
    $('#rev-go').textContent = rojos.length ? 'Descargar de todas formas' : 'Descargar archivo';
    $('#rev-go').classList.toggle('primary', !rojos.length);
    $('#dlg-rev').showModal();
  }
  $('#rev-go').addEventListener('click', async () => {
    const x = aportesListo; if (!x) return;
    const b = $('#rev-go'); b.disabled = true;
    try {
      await cargarJSZip();
      const blob = await llenarPlantilla(plantillaBuf, x.cabecera, x.renglones);
      // Aportes en Línea exige el mismo nombre de la plantilla original
      bajar(blob, NOMBRE_PLANTILLA);
      $('#dlg-rev').close();
      toast(`Se descargó ${NOMBRE_PLANTILLA} de ${x.emp.replace(/\.$/, '')}.`);
    } catch (err) { toast('No se pudo generar el archivo: ' + (err.message || err)); }
    b.disabled = false;
  });
  $('#dlg-rev').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-rev-ir], [data-rev-emp]'); if (!t) return;
    if ('revEmp' in t.dataset) { R.empresa = t.dataset.revEmp; $('#dlg-rev').close(); render(); archivoAportes(); return; }
    const [que, a, b] = t.dataset.revIr.split(':');
    $('#dlg-rev').close();
    if (que === 'emp') abrirEmpleado(a);
    else if (que === 'q') { R.tab = 'nom'; R.mes = a; R.q = Number(b) || 1; render(); }
  });

  // ---------- eventos ----------
  $('#view-rrhh').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-rh-tab], [data-rh], [data-rh-ver], [data-rh-q], [data-rh-empresa], [data-rh-docs], [data-rh-retiro], [data-rh-noprorroga], [data-rh-continua], [data-doc-bajar], [data-rh-fechas], [data-rh-ir], [data-rh-ayuda], [data-rh-pend], [data-rh-emp], [data-rh-noveddet], [data-rh-asis], [data-rh-liqtipo]');
    if (!t) return;
    if (t.dataset.rhNoveddet) { abrirNovedadDet(t.dataset.rhNoveddet); return; }
    if (t.dataset.rhAsis) {
      if (t.dataset.rhAsis === 'mes-ant') { const m = mesAnterior(R.asisDesde ? R.asisDesde.slice(0, 7) : mesActual()); R.asisDesde = m + '-01'; R.asisHasta = finMesISO(m); }
      else { R.asisDesde = mesActual() + '-01'; R.asisHasta = finMesISO(mesActual()); }
      render(); return;
    }
    if (t.dataset.rhAyuda) { ev.stopPropagation(); const [tit, txt, ej] = AYUDA[t.dataset.rhAyuda]; mostrarInfo(tit, [txt, ej].filter(Boolean)); return; }
    if (t.dataset.rhPend) { completarPendiente(); return; }
    if (t.dataset.rhIr) {
      const [a, b] = t.dataset.rhIr.split(':');
      if (a === 'emp') { R.tab = 'emp'; R.ver = b || 'activos'; render(); }
      else if (a === 'nom') { const h = quincenaHoy(); R.tab = 'nom'; R.mes = h.mes; R.q = h.q; render(); }
      else if (a === 'pla') { R.tab = 'pla'; R.mesPla = mesAnterior(mesActual()); render(); if (b === 'archivo') archivoAportes(); }
      else if (a === 'novedad') abrirAsistente();
      else if (a === 'desprendibles') descargarDesprendibles();
      else if (a === 'novedadesPDF') imprimirNovedades();
      else if (a === 'nuevo') abrirEmpleado(null);
      else { R.tab = a; render(); }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (t.dataset.rhFechas) { const [id, k] = t.dataset.rhFechas.split('|'); abrirFechas(id, k, claveQ(R.mes, R.q)); return; }
    if (t.dataset.rhTab) { R.tab = t.dataset.rhTab; render(); return; }
    if ('rhEmpresa' in t.dataset) { R.empresa = t.dataset.rhEmpresa; render(); return; }
    if (t.dataset.rhDocs) { abrirDocs(t.dataset.rhDocs); return; }
    if (t.dataset.rhRetiro) { abrirRetiro(t.dataset.rhRetiro); return; }
    if (t.dataset.docBajar) { bajarDoc(t.dataset.docBajar); return; }
    if (t.dataset.rhNoprorroga) {
      if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = '¿Generar la carta de no prórroga? Toca de nuevo'; return; }
      t.disabled = true; notificarNoProrroga(t.dataset.rhNoprorroga); return;
    }
    if (t.dataset.rhContinua) {
      if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = '¿Prorrogar el contrato? Toca de nuevo'; return; }
      t.disabled = true; continuaContrato(t.dataset.rhContinua); return;
    }
    if (t.dataset.rhVer) { R.ver = t.dataset.rhVer; render(); return; }
    if (t.dataset.rhLiqtipo) { R.liqTipo = t.dataset.rhLiqtipo; R.liqPeriodo = ''; render(); return; }
    if (t.dataset.rhQ) { R.q = Number(t.dataset.rhQ); render(); return; }
    if (t.dataset.rhEmp) { abrirEmpleado(t.dataset.rhEmp); return; }
    const a = t.dataset.rh;
    if (a === 'nuevo') abrirEmpleado(null);
    else if (a === 'importar') { $('#emp-imp-file').value = ''; $('#emp-imp-res').innerHTML = ''; mostrarError('#emp-imp-err', ''); $('#emp-imp-go').disabled = true; $('#dlg-emp-import').showModal(); }
    else if (a === 'xls-emp') excelEmpleados();
    else if (a === 'xls-nom') excelNomina();
    else if (a === 'xls-nov') excelNovedades();
    else if (a === 'xls-pla') excelPlanilla();
    else if (a === 'xls-vac') excelVacaciones();
    else if (a === 'xls-liq') excelLiquidaciones();
    else if (a === 'vacpdf') listadoVacacionesPDF();
    else if (a === 'imp-pila') abrirImportacion('pila');
    else if (a === 'imp-q') abrirImportacion('quincenas');
    else if (a === 'imp-vac') abrirImportacion('vac');
    else if (a === 'aportes') archivoAportes();
    else if (a === 'cert') abrirCertificados();
    else if (a === 'pagarnomina') abrirPagoNomina();
    else if (a === 'cerrar' || a === 'reabrir') {
      if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = a === 'cerrar' ? '¿Cerrar? Ya no se podrá modificar. Toca de nuevo' : '¿Reabrir? Toca de nuevo'; return; }
      cerrarQuincena(a === 'cerrar');
    }
  });
  $('#view-rrhh').addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 'rh-mes') { R.mes = t.value || mesActual(); render(); return; }
    if (t.id === 'rh-mespla') { R.mesPla = t.value || mesActual(); render(); return; }
    if (t.id === 'rh-liqperiodo') { R.liqPeriodo = t.value; render(); return; }
    if (t.id === 'asisf-desde') { if (t.value) R.asisDesde = t.value; render(); return; }
    if (t.id === 'asisf-hasta') { if (t.value) R.asisHasta = t.value; render(); return; }
    if (t.dataset.rhIn) guardarCampo(t.dataset.rhE, t.dataset.rhIn, t.value, t);
  });
  $('#view-rrhh').addEventListener('input', (ev) => {
    if (ev.target.id === 'asisf-buscar') { R.asisQ = ev.target.value; render(); }
  });

  window.RRHH = { abrir };
})();
