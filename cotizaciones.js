// Cotizaciones: las arma el almacenista (o cualquier usuario con acceso), una puerta por empresa.
// Nunca se mezclan: Odesa Caribe y Odesa Bienes y Servicios (Aquatico) tienen cada una su propio
// archivo (datos/cotizaciones-caribe.enc / datos/cotizaciones-obs.enc), su propio membrete, su propia
// numeración (OCC-/AQC- + fecha y hora) y su propia firma. El PDF se genera igual que las cuentas de
// cobro (jsPDF) y se guarda cifrado dentro del repositorio, para que cualquier usuario con acceso a
// Cuadra lo pueda ver — no queda solo en un Excel local. Cada cotización guarda quién la creó o la
// modificó y cuándo (historial), visible en el detalle.
'use strict';
(() => {
  const A = window.ODESA;
  if (!A) return;
  const { $, esc, fmt, fmtDate, toast, msgGitHub, nuevoId, personName, parseMonto, todayISO } = A;
  const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';

  const EMP = {
    caribe: {
      marca: 'Odesa Caribe', prefijo: 'OCC', logo: 'logo-odesa-cot.png',
      nombre: 'ODESA CARIBE S.A.S.', nit: 'NIT: 900.409.543-1', color: [0, 39, 150],
      direccion: 'Calle 93 No .49C - 274 - Local 2', telefono: '3142021389',
      correo: 'barranquilla@aquatico.com.co', web: 'Odesa.com.co', ig: '@odesa_colombia',
    },
    obs: {
      marca: 'Odesa Bienes y Servicios (Aquatico)', prefijo: 'AQC', logo: 'logo-aquatico.png',
      nombre: 'ODESA BIENES Y SERVICIOS S.A.S.', nit: 'NIT: 901.724.020-3', color: [14, 143, 143],
      direccion: 'Calle 93 No .49C - 274 - Local 2', telefono: '3142021389',
      correo: 'barranquilla@aquatico.com.co', web: 'Odesa.com.co', ig: '@odesa_colombia',
    },
  };
  const FIRMA_TEC = { nombre: 'DORIAN FLOREZ', cargo: 'Gerente Técnico', imagen: 'firma-gerente-tecnico.png' };

  const F = { emp: 'caribe', d: null, leido: 0, vista: 'lista', q: '', verEstado: '', edit: null, cargando: false };
  const base = () => ({ v: 1, items: [] });
  const rutaDe = (emp) => `datos/cotizaciones-${emp}.enc`;
  const empActual = () => { try { return localStorage.getItem('pagos.empresa') === 'obs' ? 'obs' : 'caribe'; } catch (e) { return 'caribe'; } };

  async function leer(emp, forzar) {
    if (F.d && F.emp === emp && !forzar && Date.now() - F.leido < 60e3) return;
    const f = await GH.leer(rutaDe(emp));
    F.d = Object.assign(base(), f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : {});
    F.leido = Date.now();
  }
  async function mutar(emp, fn) {
    for (let i = 0; i < 4; i++) {
      const f = await GH.leer(rutaDe(emp));
      const d = Object.assign(base(), f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : {});
      if (fn(d) === false) return false;
      try { await GH.escribir(rutaDe(emp), await Cripto.cifrarJSON(A.maestra, d), f ? f.sha : null); F.d = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }

  const two = (n) => String(n).padStart(2, '0');
  function numeroNuevo(prefijo) {
    const d = new Date();
    return `${prefijo}-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}${two(d.getHours())}${two(d.getMinutes())}`;
  }
  const masDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const iniciales = (nombre) => String(nombre || '').trim().split(/\s+/).map((p) => p[0]).join('').toUpperCase().slice(0, 3) || '—';
  const diasEntre = (iso) => Math.floor((Date.now() - new Date(iso + 'T12:00:00').getTime()) / 86400000);

  // ---------- seguimiento: en qué va la cotización frente al cliente ----------
  const ESTADOS = {
    borrador: { label: 'Borrador (sin enviar)', chip: 'ok' },
    enviada: { label: 'Enviada, esperando respuesta', chip: 'sg-va' },
    aceptada: { label: 'Aceptada por el cliente', chip: 'sg-ok' },
    rechazada: { label: 'Rechazada / no siguió', chip: 'sg-mal' },
  };
  function estadoChip(it) {
    let k = it.estado || 'borrador';
    let txt = ESTADOS[k].label;
    if (k === 'enviada' && it.fechaEnvio) {
      const d = diasEntre(it.fechaEnvio);
      txt = `Enviada hace ${d} ${d === 1 ? 'día' : 'días'}, sin respuesta`;
      if (it.validaHasta && todayISO() > it.validaHasta) { k = 'vencida'; txt = `Vencida sin respuesta (${d} días)`; }
    }
    const clase = k === 'vencida' ? 'sg-no' : ESTADOS[k].chip;
    return `<span class="chip ${clase}">${esc(txt)}</span>`;
  }

  function totales(it) {
    let subtotal = 0, ivaTotal = 0;
    for (const r of it.items || []) {
      const t = (Number(r.cantidad) || 0) * (Number(r.valorUnitario) || 0);
      subtotal += t;
      ivaTotal += t * (Number(r.ivaPct) || 0) / 100;
    }
    const descPct = Number(it.descuentoPct) || 0;
    const descuento = subtotal * descPct / 100;
    const neto = subtotal - descuento;
    const iva = ivaTotal * (1 - descPct / 100);
    const total = neto + iva;
    return { subtotal, descuento, neto, iva, total };
  }

  async function abrir() {
    if (F.cargando) return;
    F.cargando = true;
    F.emp = empActual();
    F.vista = 'lista'; F.q = '';
    $('#cotiz-titulo').textContent = 'Cotizaciones · ' + EMP[F.emp].marca;
    $('#cotiz-cuerpo').innerHTML = '<div class="empty"><h3>Cargando…</h3></div>';
    try { await leer(F.emp); render(); }
    catch (e) { $('#cotiz-cuerpo').innerHTML = `<div class="empty"><h3>No se pudo cargar</h3><p>${esc(msgGitHub(e))}</p></div>`; }
    F.cargando = false;
  }

  function render() {
    if (F.vista === 'lista') return renderLista();
    if (F.vista === 'form') return renderForm();
  }

  function renderLista() {
    const emp = EMP[F.emp];
    const q = F.q.trim().toLowerCase();
    const items = (F.d.items || [])
      .filter((it) => !q || `${it.numero} ${(it.cliente || {}).nombre || ''}`.toLowerCase().includes(q))
      .filter((it) => !F.verEstado || (it.estado || 'borrador') === F.verEstado)
      .sort((a, b) => String(b.numero).localeCompare(String(a.numero)));
    const opcEstado = (v, t) => `<option value="${v}" ${F.verEstado === v ? 'selected' : ''}>${t}</option>`;
    $('#cotiz-cuerpo').innerHTML = `
      <div class="toolbar">
        <input id="cz-buscar" placeholder="Buscar por cliente o N.º…" value="${esc(F.q)}">
        <select id="cz-filtro-estado">
          ${opcEstado('', 'Todos los estados')}${opcEstado('borrador', 'Borrador')}${opcEstado('enviada', 'Enviadas, sin respuesta')}${opcEstado('aceptada', 'Aceptadas')}${opcEstado('rechazada', 'Rechazadas')}
        </select>
        <button class="btn primary" type="button" id="cz-nueva">+ Nueva cotización</button>
      </div>
      ${items.length ? `<div class="preview"><table><thead><tr><th>N.º</th><th>Fecha solicitud</th><th>Cliente</th><th style="text-align:right">Total</th><th>Seguimiento</th><th>Elaboró</th><th></th></tr></thead><tbody>
        ${items.map((it) => `<tr>
          <td>${esc(it.numero)}</td><td>${it.fechaSolicitud ? fmtDate(it.fechaSolicitud) : '<span class="chip sg-mal">Sin fecha</span>'}</td><td>${esc((it.cliente || {}).nombre || '')}</td>
          <td style="text-align:right">${fmt(totales(it).total)}</td><td>${estadoChip(it)}</td><td>${esc(it.elaboroPor || '')}</td>
          <td><button class="btn sm" type="button" data-ver="${it.id}">Abrir</button></td>
        </tr>`).join('')}
      </tbody></table></div>` : '<div class="empty"><h3>Todavía no hay cotizaciones de ' + esc(emp.marca) + '.</h3></div>'}`;
    $('#cz-buscar').addEventListener('input', (ev) => { F.q = ev.target.value; renderLista(); });
    $('#cz-filtro-estado').addEventListener('change', (ev) => { F.verEstado = ev.target.value; renderLista(); });
    $('#cz-nueva').addEventListener('click', () => abrirForm(null));
    $('#cotiz-cuerpo').querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', () => abrirForm(F.d.items.find((x) => x.id === b.dataset.ver))));
  }

  function nuevoItemVacio() { return { id: nuevoId(), descripcion: '', und: 'UND', cantidad: 1, valorUnitario: 0, ivaPct: 19 }; }
  function abrirForm(it) {
    const fresh = !it;
    F.vista = 'form';
    F.edit = it ? JSON.parse(JSON.stringify(it)) : {
      id: nuevoId(), numero: numeroNuevo(EMP[F.emp].prefijo), fecha: todayISO(), validaHasta: masDias(todayISO(), 15),
      fechaSolicitud: todayISO(), estado: 'borrador', fechaEnvio: '', fechaAceptacion: '', fechaRechazo: '',
      ref: '', cliente: { nombre: '', identificacion: '', direccion: '', ciudad: '', telefono: '', correo: '' },
      items: [nuevoItemVacio()], descuentoPct: 0,
      observaciones: '', condiciones: 'Forma de pago: De contado / Anticipo 100%.',
      datosPago: 'Cuenta de ahorros Bancolombia: 55400007733',
      elaboroPor: iniciales((A.conf.usuarios[A.uid] || {}).nombre),
      creado: new Date().toISOString(), creadoPor: A.uid, historial: [],
    };
    if (fresh) F.edit.historial = [{ por: A.uid, en: F.edit.creado, accion: 'Creada' }];
    renderForm();
  }

  function renderForm() {
    const x = F.edit, emp = EMP[F.emp], t = totales(x);
    const c = x.cliente || {};
    $('#cotiz-cuerpo').innerHTML = `
      <div class="toolbar"><button class="btn" type="button" id="cz-volver">← Volver al listado</button>
        <span class="num-grande">${esc(x.numero)}</span>
        ${x.pdf ? `<button class="btn" type="button" id="cz-ver-pdf">Ver PDF guardado</button>` : ''}
      </div>
      <div class="grid">
        <div class="field"><label>N.º cotización</label><input id="cz-numero" value="${esc(x.numero)}"></div>
        <div class="field"><label>Fecha</label><input id="cz-fecha" type="date" value="${esc(x.fecha)}"></div>
        <div class="field"><label>Válido hasta</label><input id="cz-valida" type="date" value="${esc(x.validaHasta)}"></div>
        <div class="field"><label>Elaboró por (iniciales)</label><input id="cz-elaboro" value="${esc(x.elaboroPor)}"></div>
        <div class="field full"><label>Referencia interna (no se imprime)</label><input id="cz-ref" value="${esc(x.ref || '')}"></div>
      </div>
      <h3>Seguimiento</h3>
      <div class="grid">
        <div class="field"><label>Fecha de solicitud *</label><input id="cz-fsolicitud" type="date" value="${esc(x.fechaSolicitud || '')}" required></div>
        <div class="field"><label>Estado actual</label><select id="cz-estado">
          ${Object.entries(ESTADOS).map(([k, v]) => `<option value="${k}" ${(x.estado || 'borrador') === k ? 'selected' : ''}>${v.label}</option>`).join('')}
        </select></div>
        <div class="field"><label>Fecha de envío al cliente</label><input id="cz-fenvio" type="date" value="${esc(x.fechaEnvio || '')}"></div>
        <div class="field"><label>Fecha de aceptación</label><input id="cz-faceptacion" type="date" value="${esc(x.fechaAceptacion || '')}"></div>
        <div class="field"><label>Fecha de rechazo</label><input id="cz-frechazo" type="date" value="${esc(x.fechaRechazo || '')}"></div>
      </div>
      <h3>Datos del cliente</h3>
      <div class="grid">
        <div class="field"><label>Cliente</label><input id="cz-cli-nombre" value="${esc(c.nombre)}"></div>
        <div class="field"><label>NIT / C.C.</label><input id="cz-cli-id" value="${esc(c.identificacion)}"></div>
        <div class="field"><label>Dirección</label><input id="cz-cli-dir" value="${esc(c.direccion)}"></div>
        <div class="field"><label>Ciudad</label><input id="cz-cli-ciudad" value="${esc(c.ciudad)}"></div>
        <div class="field"><label>Teléfono</label><input id="cz-cli-tel" value="${esc(c.telefono)}"></div>
        <div class="field"><label>Correo</label><input id="cz-cli-correo" value="${esc(c.correo)}"></div>
      </div>
      <h3>Detalle de la cotización</h3>
      <div class="preview"><table><thead><tr><th style="width:38%">Descripción</th><th>Und</th><th>Cant.</th><th>Vr. unitario (sin IVA)</th><th>IVA %</th><th style="text-align:right">Total sin IVA</th><th></th></tr></thead>
      <tbody id="cz-items">
        ${x.items.map((r, i) => `<tr data-fila="${r.id}">
          <td><textarea class="cz-desc" rows="2">${esc(r.descripcion)}</textarea></td>
          <td><input class="cz-und" value="${esc(r.und)}"></td>
          <td><input class="cz-cant" type="number" min="0" step="1" value="${r.cantidad}"></td>
          <td><input class="cz-valor" type="text" value="${new Intl.NumberFormat('es-CO').format(r.valorUnitario)}"></td>
          <td><select class="cz-iva"><option value="0" ${r.ivaPct == 0 ? 'selected' : ''}>0%</option><option value="5" ${r.ivaPct == 5 ? 'selected' : ''}>5%</option><option value="19" ${r.ivaPct == 19 ? 'selected' : ''}>19%</option></select></td>
          <td style="text-align:right" class="cz-totfila">${fmt((Number(r.cantidad) || 0) * (Number(r.valorUnitario) || 0))}</td>
          <td><button class="btn sm danger" type="button" data-quitar-fila="${r.id}" ${x.items.length < 2 ? 'disabled' : ''}>✕</button></td>
        </tr>`).join('')}
      </tbody></table></div>
      <button class="btn sm" type="button" id="cz-agregar-fila">+ Agregar ítem</button>
      ${F.emp === 'obs' && window.OBSPRECIOS ? ' <button class="btn sm" type="button" id="cz-traer-inv">Traer del inventario</button>' : ''}
      <div class="grid">
        <div class="field"><label>Descuento (%)</label><input id="cz-desc-pct" type="number" min="0" max="100" step="0.1" value="${x.descuentoPct}"></div>
      </div>
      <div class="preview" style="max-width:380px;margin-left:auto">
        <table><tbody>
          <tr><td>Valor bruto</td><td style="text-align:right" id="cz-tot-bruto">${fmt(t.subtotal)}</td></tr>
          <tr><td>Descuento</td><td style="text-align:right" id="cz-tot-desc">${fmt(t.descuento)}</td></tr>
          <tr><td>IVA</td><td style="text-align:right" id="cz-tot-iva">${fmt(t.iva)}</td></tr>
          <tr><td><b>Total</b></td><td style="text-align:right"><b id="cz-tot-total">${fmt(t.total)}</b></td></tr>
        </tbody></table>
      </div>
      <div class="grid">
        <div class="field full"><label>Observaciones</label><textarea id="cz-obs" rows="2">${esc(x.observaciones || '')}</textarea></div>
        <div class="field full"><label>Condiciones comerciales / forma de pago</label><textarea id="cz-cond" rows="2">${esc(x.condiciones || '')}</textarea></div>
        <div class="field full"><label>Datos de pago</label><input id="cz-datospago" value="${esc(x.datosPago || '')}"></div>
      </div>
      <div class="form-actions">
        <button class="btn primary" type="button" id="cz-guardar">Guardar</button>
        <button class="btn" type="button" id="cz-pdf">Guardar y generar PDF</button>
        ${!F.d.items.some((y) => y.id === x.id) ? '' : '<button class="btn danger" type="button" id="cz-borrar">Eliminar</button>'}
      </div>
      ${x.historial && x.historial.length ? `<details><summary>Historial (${x.historial.length})</summary><ul class="hist">
        ${x.historial.slice().reverse().map((h) => `<li>${esc(h.accion)} — ${personName(h.por)} · ${new Date(h.en).toLocaleString('es-CO')}</li>`).join('')}
      </ul></details>` : ''}`;

    $('#cz-volver').addEventListener('click', () => { F.vista = 'lista'; render(); });
    if (x.pdf) $('#cz-ver-pdf').addEventListener('click', () => verPDF(x.pdf.ruta));
    $('#cz-agregar-fila').addEventListener('click', () => { leerFilasAlModelo(); x.items.push(nuevoItemVacio()); renderForm(); });
    const btnInv = $('#cz-traer-inv'); if (btnInv) btnInv.addEventListener('click', abrirTraerInventario);
    $('#cotiz-cuerpo').querySelectorAll('[data-quitar-fila]').forEach((b) => b.addEventListener('click', () => {
      leerFilasAlModelo(); x.items = x.items.filter((r) => r.id !== b.dataset.quitarFila); renderForm();
    }));
    $('#cotiz-cuerpo').querySelectorAll('.cz-cant, .cz-valor, .cz-iva').forEach((el) => el.addEventListener('input', recalcular));
    $('#cz-desc-pct').addEventListener('input', recalcular);
    $('#cz-estado').addEventListener('change', (ev) => {
      const campo = { enviada: '#cz-fenvio', aceptada: '#cz-faceptacion', rechazada: '#cz-frechazo' }[ev.target.value];
      if (campo && !$(campo).value) $(campo).value = todayISO();
    });
    $('#cz-guardar').addEventListener('click', () => guardar(false));
    $('#cz-pdf').addEventListener('click', () => guardar(true));
    const bb = $('#cz-borrar'); if (bb) bb.addEventListener('click', borrar);
  }

  // Trae un producto de la lista de precios de OBS (código, descripción, existencias, precio de venta)
  // y lo agrega como ítem nuevo; el valor queda editable como cualquier otro, por si lo quiere modificar.
  let inventarioCache = null;
  async function abrirTraerInventario() {
    const dlg = $('#dlg-cz-prod');
    $('#czp-buscar').value = '';
    $('#czp-lista').innerHTML = '<tr><td colspan="5">Cargando…</td></tr>';
    dlg.showModal();
    try { inventarioCache = await window.OBSPRECIOS.listar(); renderListaInv(''); }
    catch (e) { $('#czp-lista').innerHTML = `<tr><td colspan="5">${esc(msgGitHub(e))}</td></tr>`; }
  }
  function renderListaInv(q) {
    const texto = q.trim().toLowerCase();
    const items = (inventarioCache || []).filter((it) => !texto || (it.codigo + ' ' + it.desc).toLowerCase().includes(texto)).slice(0, 200);
    $('#czp-lista').innerHTML = items.length
      ? items.map((it, i) => `<tr><td>${esc(it.codigo)}</td><td>${esc(it.desc)}</td><td class="n">${it.existencias.toLocaleString('es-CO')}</td><td class="n">${fmt(it.precio)}</td><td><button class="btn sm" type="button" data-czp-elegir="${i}">Traer</button></td></tr>`).join('')
      : '<tr><td colspan="5">Sin resultados.</td></tr>';
    $('#czp-lista').querySelectorAll('[data-czp-elegir]').forEach((b) => b.addEventListener('click', () => {
      const it = items[Number(b.dataset.czpElegir)];
      if (!it) return;
      leerFilasAlModelo();
      F.edit.items.push({ id: nuevoId(), descripcion: `${it.codigo ? it.codigo + ' - ' : ''}${it.desc}`, und: 'UND', cantidad: 1, valorUnitario: it.precio, ivaPct: 19 });
      $('#dlg-cz-prod').close();
      renderForm();
    }));
  }
  $('#czp-buscar').addEventListener('input', (ev) => renderListaInv(ev.target.value));

  function leerFilasAlModelo() {
    const x = F.edit;
    $('#cotiz-cuerpo').querySelectorAll('#cz-items tr[data-fila]').forEach((tr) => {
      const r = x.items.find((y) => y.id === tr.dataset.fila);
      if (!r) return;
      r.descripcion = tr.querySelector('.cz-desc').value;
      r.und = tr.querySelector('.cz-und').value;
      r.cantidad = Number(tr.querySelector('.cz-cant').value) || 0;
      r.valorUnitario = parseMonto(tr.querySelector('.cz-valor').value);
      r.ivaPct = Number(tr.querySelector('.cz-iva').value) || 0;
    });
    x.descuentoPct = Number($('#cz-desc-pct').value) || 0;
  }
  function recalcular() {
    leerFilasAlModelo();
    const x = F.edit, t = totales(x);
    $('#cotiz-cuerpo').querySelectorAll('#cz-items tr[data-fila]').forEach((tr) => {
      const r = x.items.find((y) => y.id === tr.dataset.fila);
      tr.querySelector('.cz-totfila').textContent = fmt((Number(r.cantidad) || 0) * (Number(r.valorUnitario) || 0));
    });
    $('#cz-tot-bruto').textContent = fmt(t.subtotal);
    $('#cz-tot-desc').textContent = fmt(t.descuento);
    $('#cz-tot-iva').textContent = fmt(t.iva);
    $('#cz-tot-total').textContent = fmt(t.total);
  }

  function leerFormAlModelo() {
    leerFilasAlModelo();
    const x = F.edit;
    x.numero = $('#cz-numero').value.trim();
    x.fecha = $('#cz-fecha').value;
    x.validaHasta = $('#cz-valida').value;
    x.elaboroPor = $('#cz-elaboro').value.trim();
    x.ref = $('#cz-ref').value.trim();
    x.fechaSolicitud = $('#cz-fsolicitud').value;
    x.estado = $('#cz-estado').value;
    x.fechaEnvio = $('#cz-fenvio').value;
    x.fechaAceptacion = $('#cz-faceptacion').value;
    x.fechaRechazo = $('#cz-frechazo').value;
    x.cliente = {
      nombre: $('#cz-cli-nombre').value.trim(), identificacion: $('#cz-cli-id').value.trim(),
      direccion: $('#cz-cli-dir').value.trim(), ciudad: $('#cz-cli-ciudad').value.trim(),
      telefono: $('#cz-cli-tel').value.trim(), correo: $('#cz-cli-correo').value.trim(),
    };
    x.observaciones = $('#cz-obs').value.trim();
    x.condiciones = $('#cz-cond').value.trim();
    x.datosPago = $('#cz-datospago').value.trim();
  }

  async function guardar(conPdf) {
    const estadoAntes = F.edit.estado;
    leerFormAlModelo();
    const x = F.edit;
    if (!x.cliente.nombre) { toast('Falta el nombre del cliente.'); return; }
    if (!x.fechaSolicitud) { toast('Falta la fecha de solicitud: es obligatoria.'); return; }
    const esNueva = !F.d.items.some((y) => y.id === x.id);
    const ahora = new Date().toISOString();
    const notas = [esNueva ? 'Creada' : 'Editada'];
    if (!esNueva && estadoAntes !== x.estado) notas.push(`Pasó a "${ESTADOS[x.estado].label}"`);
    x.historial = (x.historial || []).concat(notas.map((accion) => ({ por: A.uid, en: ahora, accion }))).slice(-40);
    x.editado = { por: A.uid, en: ahora };
    try {
      if (conPdf) { const adj = await generarYSubirPDF(x); x.pdf = adj; }
      await mutar(F.emp, (d) => {
        const i = d.items.findIndex((y) => y.id === x.id);
        if (i === -1) d.items.push(x); else d.items[i] = x;
      });
      toast(conPdf ? 'Cotización guardada y PDF generado.' : 'Cotización guardada.');
      F.vista = 'lista'; render();
    } catch (e) { toast(msgGitHub(e)); }
  }

  async function borrar() {
    const x = F.edit;
    if (!confirm(`¿Eliminar la cotización ${x.numero}?`)) return;
    try {
      await mutar(F.emp, (d) => { d.items = d.items.filter((y) => y.id !== x.id); });
      toast('Cotización eliminada.');
      F.vista = 'lista'; render();
    } catch (e) { toast(msgGitHub(e)); }
  }

  // ---------- PDF ----------
  function cargarScript(src) {
    return new Promise((ok, mal) => {
      if (document.querySelector(`script[src="${src}"]`) && window.jspdf) return ok();
      const s = document.createElement('script'); s.src = src; s.onload = () => ok(); s.onerror = () => mal(new Error('jsPDF')); document.head.appendChild(s);
    });
  }
  function cargarImagen(src) {
    return new Promise((ok, mal) => { const img = new Image(); img.onload = () => ok(img); img.onerror = mal; img.src = new URL(src, location.href).href; });
  }
  async function generarPDFBlob(x) {
    await cargarScript(JSPDF);
    const { jsPDF } = window.jspdf;
    const emp = EMP[F.emp], t = totales(x);
    const doc = new jsPDF({ unit: 'mm', format: 'letter' });
    const W = 215.9, izq = 14, der = W - 14, ancho = der - izq;
    let y = 16;
    const [r, g, b] = emp.color;
    try { const img = await cargarImagen(emp.logo); const ph = 16, pw = ph * img.width / img.height; doc.addImage(img, izq, y - 2, pw, ph); } catch (e) {}
    doc.setTextColor(r, g, b); doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
    doc.text('COTIZACIÓN', der, y + 2, { align: 'right' });
    doc.setFontSize(11); doc.text(emp.nombre, der, y + 8, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(emp.nit, der, y + 13, { align: 'right' });
    doc.setTextColor(0);
    y += 22; doc.setDrawColor(r, g, b); doc.setLineWidth(0.6); doc.line(izq, y, der, y); y += 6;

    doc.setFontSize(8.5);
    const colIzq = izq, colDer = izq + ancho / 2 + 4;
    const campo = (cx, cy, label, valor) => { doc.setFont('helvetica', 'bold'); doc.text(label, cx, cy); doc.setFont('helvetica', 'normal'); doc.text(String(valor || '-'), cx + 32, cy); };
    let yi = y;
    campo(colIzq, yi, 'Dirección:', emp.direccion); yi += 5;
    campo(colIzq, yi, 'Teléfono:', emp.telefono); yi += 5;
    campo(colIzq, yi, 'Correo:', emp.correo); yi += 5;
    campo(colIzq, yi, 'Sitio web:', emp.web);
    let yd = y;
    campo(colDer, yd, 'N.º cotiz.:', x.numero); yd += 5;
    campo(colDer, yd, 'Fecha:', new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(x.fecha + 'T12:00:00'))); yd += 5;
    campo(colDer, yd, 'Válido hasta:', new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(x.validaHasta + 'T12:00:00'))); yd += 5;
    campo(colDer, yd, 'Elaboró:', x.elaboroPor);
    y = Math.max(yi, yd) + 8;

    doc.setFillColor(240, 243, 250); doc.rect(izq, y - 4.5, ancho, 6, 'F');
    doc.setFont('helvetica', 'bold'); doc.text('DATOS DEL CLIENTE', izq + 2, y); y += 6;
    const c = x.cliente || {};
    // El nombre puede ser largo (razón social): en su propia línea y con ajuste de texto, para que no se monte con el NIT.
    doc.setFont('helvetica', 'bold'); doc.text('Cliente:', colIzq, y); doc.setFont('helvetica', 'normal');
    const nombreLineas = doc.splitTextToSize(c.nombre || '-', ancho - 18);
    doc.text(nombreLineas, colIzq + 18, y); y += nombreLineas.length * 4.2 + 1;
    campo(colIzq, y, 'NIT / C.C.:', c.identificacion); campo(colDer, y, 'Ciudad:', c.ciudad); y += 5;
    campo(colIzq, y, 'Dirección:', c.direccion); campo(colDer, y, 'Teléfono:', c.telefono); y += 5;
    campo(colIzq, y, 'Correo:', c.correo); y += 8;

    doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    const intro = doc.splitTextToSize('Cordial saludo. Por medio de la presente, y de acuerdo con su solicitud, atentamente enviamos cotización para los siguientes productos y servicios:', ancho);
    doc.text(intro, izq, y); y += intro.length * 4.2 + 4;

    const colW = [78, 16, 14, 26, 14, 26];
    const colX = [izq]; for (const w of colW) colX.push(colX[colX.length - 1] + w);
    function encabezadoTabla() {
      doc.setFillColor(r, g, b); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
      doc.rect(izq, y, ancho, 6, 'F');
      const heads = ['Descripción', 'Und', 'Cant.', 'Vr. unitario', 'IVA', 'Total sin IVA'];
      heads.forEach((h, i) => doc.text(h, colX[i] + 1.5, y + 4));
      doc.setTextColor(0); y += 6;
    }
    encabezadoTabla();
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    for (const it of x.items) {
      const desc = doc.splitTextToSize(it.descripcion || '', colW[0] - 3);
      const h = Math.max(6, desc.length * 3.6 + 2);
      if (y + h > 255) { doc.addPage(); y = 16; encabezadoTabla(); }
      doc.setDrawColor(225); doc.rect(izq, y, ancho, h);
      doc.text(desc, colX[0] + 1.5, y + 4);
      doc.text(String(it.und || ''), colX[1] + 1.5, y + 4);
      doc.text(String(it.cantidad), colX[2] + 1.5, y + 4);
      doc.text(fmt(it.valorUnitario), colX[3] + colW[3] - 1.5, y + 4, { align: 'right' });
      doc.text((it.ivaPct || 0) + '%', colX[4] + colW[4] / 2, y + 4, { align: 'center' });
      doc.text(fmt((Number(it.cantidad) || 0) * (Number(it.valorUnitario) || 0)), colX[5] + colW[5] - 1.5, y + 4, { align: 'right' });
      y += h;
    }
    y += 6;
    const filaTot = (label, valor, negrita) => {
      doc.setFont('helvetica', negrita ? 'bold' : 'normal');
      doc.text(label, der - 70, y); doc.text(valor, der, y, { align: 'right' }); y += 5.5;
    };
    filaTot('Valor bruto', fmt(t.subtotal));
    if (t.descuento) filaTot(`Descuento (${x.descuentoPct}%)`, '- ' + fmt(t.descuento));
    filaTot('IVA', fmt(t.iva));
    y += 1.5;
    doc.setDrawColor(0); doc.line(der - 70, y - 4, der, y - 4);
    filaTot('TOTAL GENERAL', fmt(t.total), true);
    y += 4;

    if (x.observaciones) { if (y > 240) { doc.addPage(); y = 16; } doc.setFont('helvetica', 'bold'); doc.text('OBSERVACIONES', izq, y); y += 4.5; doc.setFont('helvetica', 'normal'); const l = doc.splitTextToSize(x.observaciones, ancho); doc.text(l, izq, y); y += l.length * 4.2 + 4; }
    if (x.condiciones) { if (y > 240) { doc.addPage(); y = 16; } doc.setFont('helvetica', 'bold'); doc.text('CONDICIONES COMERCIALES', izq, y); y += 4.5; doc.setFont('helvetica', 'normal'); const l = doc.splitTextToSize(x.condiciones, ancho); doc.text(l, izq, y); y += l.length * 4.2 + 4; }
    if (x.datosPago) { doc.setFont('helvetica', 'bold'); doc.text('DATOS DE PAGO', izq, y); doc.setFont('helvetica', 'normal'); doc.text(' ' + x.datosPago, izq + 36, y); y += 10; }

    if (y > 240) { doc.addPage(); y = 20; }
    y = Math.max(y, 245);
    try { const img = await cargarImagen(FIRMA_TEC.imagen); doc.addImage(img, der - 60, y - 14, 40, 14); } catch (e) {}
    doc.line(izq, y, izq + 60, y); doc.line(der - 60, y, der, y); y += 5;
    doc.setFont('helvetica', 'bold'); doc.text(x.elaboroPor || '', izq, y); doc.text(FIRMA_TEC.nombre, der - 60, y); y += 4.5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text('Asesor comercial', izq, y); doc.text(FIRMA_TEC.cargo, der - 60, y);

    return doc.output('blob');
  }
  async function generarYSubirPDF(x) {
    const blob = await generarPDFBlob(x);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const ruta = `datos/cotizaciones-pdf/${F.emp}/${x.numero}.pdf.enc`;
    await GH.escribir(ruta, await Cripto.cifrar(A.maestra, bytes), null);
    return { ruta, en: new Date().toISOString() };
  }
  async function verPDF(ruta) {
    try {
      const f = await GH.leer(ruta);
      if (!f) { toast('No encontré ese PDF.'); return; }
      const bytes = await Cripto.descifrar(A.maestra, f.bytes);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      window.open(URL.createObjectURL(blob), '_blank');
    } catch (e) { toast(msgGitHub(e)); }
  }

  window.COTIZ = { abrir };
})();
