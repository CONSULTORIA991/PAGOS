// Informe de ventas de Odesa Bienes y Servicios: cruza los dos reportes que exporta World Office
// ("Ventas Por Documento" y "Ventas por Cliente Agrupado Por Producto") para un mismo período, y arma
// un informe didáctico (totales, ventas por mes, clientes que más compran, productos más vendidos)
// que queda guardado para que cualquiera con acceso lo revise cuando quiera, sin tener que subir nada de nuevo.
(() => {
  const A = window.ODESA;
  if (!A) return;
  const { $, esc, fmt, fmtDate, dtFmt, nuevoId } = A;
  const R = 'datos/obs-ventas.enc';
  const V = { datos: null, leido: 0, periodo: '', qCli: '', qProd: '', prodTab: 'cant', clienteSel: '', mesSel: '' };
  const pad2 = (n) => String(n).padStart(2, '0');
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const nf = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('es-CO');
  const numDe = (txt) => Number(String(txt == null ? '' : txt).replace(/,/g, '')) || 0;
  // El número de documento sale con espacios distintos en los dos reportes ("FV AQ908" vs "FV AQ 908"):
  // se normaliza quitando espacios para poder cruzar una factura con sus productos.
  const normDoc = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();
  const PALETA = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#898781'];
  const ICONOS = {
    venta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M12 20V4M20 20v-6"/></svg>',
    cliente: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>',
    producto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7l9-4 9 4-9 4-9-4Z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/></svg>',
    ticket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3Z"/><path d="M8 8h8M8 12h8"/></svg>',
  };
  let chartMeses = null, chartClientes = null, chartProductos = null, chartFacturas = null;

  async function leer(forzar) {
    if (V.datos && !forzar && Date.now() - V.leido < 10 * 60e3) return;
    const f = await GH.leer(R);
    V.datos = f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : { periodos: [] };
    V.leido = Date.now();
  }
  async function mutar(fn) {
    for (let i = 0; i < 4; i++) {
      const f = await GH.leer(R);
      const d = f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : { periodos: [] };
      if (fn(d) === false) return false;
      try { await GH.escribir(R, await Cripto.cifrarJSON(A.maestra, d), f ? f.sha : null); V.datos = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }

  function fechaDMYaISO(d, m, y) { return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  function fechaISO(txt) {
    const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(txt || ''));
    return m ? fechaDMYaISO(m[1], m[2], m[3]) : '';
  }
  // El título de cada reporte trae "... entre D/M/Y Y D/M/Y" (o "y" en minúscula en el segundo archivo).
  function rangoDeTitulo(txt) {
    const m = /entre\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+[yY]\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(String(txt || ''));
    return m ? { desde: fechaISO(m[1]), hasta: fechaISO(m[2]) } : null;
  }

  // "Ventas Por Documento": una fila por factura. Encabezados: CC/Nit, Cliente, Fecha, Documento,
  // Venta Bruta, Descuento, Venta Neta, Otros Imp, IVA, Valor Total.
  function parseDocumentos(rows) {
    let filaEnc = -1, rango = null;
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      const r = rangoDeTitulo((rows[i] || []).join(' '));
      if (r) rango = r;
      const r0 = rows[i] || [];
      if (String(r0[0] || '').trim() === 'CC/Nit' && /Venta Neta/i.test(String(r0[6] || ''))) { filaEnc = i; break; }
    }
    if (filaEnc < 0) throw new Error('No reconozco este archivo como "Ventas Por Documento". Revisa que sea el reporte de World Office.');
    const docs = [];
    let totalNeta = 0, totalBruta = 0, totalIva = 0, notasCredito = 0, totalNC = 0;
    const porMes = new Map();
    for (let i = filaEnc + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const doc = String(r[3] || '').trim();
      if (!doc || /^TOTAL/i.test(String(r[0] || ''))) continue;
      const fechaTxt = r[2], bruta = numDe(r[4]), descuento = numDe(r[5]), neta = numDe(r[6]), iva = numDe(r[8]), total = numDe(r[9]);
      const fecha = fechaISO(fechaTxt);
      const esNC = /^NC/i.test(doc);
      if (esNC) { notasCredito++; totalNC += neta; }
      totalNeta += neta; totalBruta += bruta; totalIva += iva;
      docs.push({ nit: String(r[0] || ''), cliente: String(r[1] || '').trim(), fecha, doc, bruta, descuento, neta, iva, total });
      if (fecha) {
        const key = fecha.slice(0, 7);
        const mnum = Number(fecha.slice(5, 7));
        const mes = porMes.get(key) || { mes: MESES[mnum - 1] || key, anio: Number(fecha.slice(0, 4)), neta: 0, bruta: 0, iva: 0, docs: 0 };
        mes.neta += neta; mes.bruta += bruta; mes.iva += iva; mes.docs++;
        porMes.set(key, mes);
      }
    }
    if (!docs.length) throw new Error('No encontré facturas en el archivo.');
    const porCliente = new Map();
    for (const d of docs) {
      const c = porCliente.get(d.cliente) || { nombre: d.cliente, nit: d.nit, neta: 0, docs: 0 };
      c.neta += d.neta; c.docs++;
      porCliente.set(d.cliente, c);
    }
    const clientes = [...porCliente.values()].sort((a, b) => b.neta - a.neta);
    const meses = [...porMes.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, v]) => v);
    return {
      rango,
      totales: { totalNeta, totalBruta, totalIva, totalDocs: docs.length, notasCredito, totalNC, totalClientes: clientes.length },
      meses, clientes, docs,
    };
  }

  // "Ventas por Cliente Agrupado Por Producto": agrupado por cliente y luego por producto, con subtotales
  // ("Total <producto>", "Total <cliente>") y celdas en blanco que heredan la etiqueta de la fila anterior
  // (así exporta World Office el árbol). Encabezados: Nombres, Productos, Fecha, Documento, Cantidad,
  // Total Ingresos, Precio Promedio.
  function parseProductos(rows) {
    let filaEnc = -1, rango = null;
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      const r = rangoDeTitulo((rows[i] || []).join(' '));
      if (r) rango = r;
      const r0 = rows[i] || [];
      if (String(r0[0] || '').trim() === 'Nombres' && /Cantidad/i.test(String(r0[4] || '')) && /Precio Promedio/i.test(String(r0[6] || ''))) { filaEnc = i; break; }
    }
    if (filaEnc < 0) throw new Error('No reconozco este archivo como "Ventas por Cliente Agrupado Por Producto". Revisa que sea el reporte de World Office.');
    const porProducto = new Map();
    let productoActual = '', clienteActual = '';
    let totalUnidades = 0;
    const detalle = [];
    for (let i = filaEnc + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const cliente = String(r[0] || '').trim();
      const producto = String(r[1] || '').trim();
      const fecha = r[2], doc = r[3];
      if (cliente) clienteActual = cliente;
      if (/^Total/i.test(producto)) continue; // subtotal de producto o de cliente, no es un renglón real
      if (producto) productoActual = producto;
      if (!fecha || !doc) continue; // fila sin factura real (puede pasar en subtotales sin etiqueta)
      const cantidad = numDe(r[4]), ingresos = numDe(r[5]);
      const p = porProducto.get(productoActual) || { producto: productoActual, cantidad: 0, ingresos: 0 };
      p.cantidad += cantidad; p.ingresos += ingresos;
      totalUnidades += cantidad;
      porProducto.set(productoActual, p);
      detalle.push({ cliente: clienteActual, producto: productoActual, fecha: fechaISO(fecha), doc: String(doc).trim(), cantidad, ingresos });
    }
    if (!porProducto.size) throw new Error('No encontré productos en el archivo.');
    const productos = [...porProducto.values()];
    return { rango, totalUnidades, totalProductos: productos.length, productos, detalle };
  }

  function leerHoja(file) {
    return file.arrayBuffer().then((buf) => {
      const wb = XLSX.read(buf, { type: 'array', raw: false });
      return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
    });
  }

  function abrirSubir() {
    let docs = null, prods = null;
    OBSForm.abrir('Subir informe de ventas', `
      <div class="field full"><label for="ov-file-doc">Ventas Por Documento (Excel de World Office)</label><input type="file" id="ov-file-doc" accept=".xls,.xlsx"></div>
      <div class="field full"><label for="ov-file-prod">Ventas por Cliente Agrupado Por Producto (Excel de World Office)</label><input type="file" id="ov-file-prod" accept=".xls,.xlsx"></div>
      <div class="full" id="ov-res"></div>`,
    async () => {
      if (!docs || !prods) throw new Error('Sube los dos archivos: Ventas Por Documento y Ventas por Cliente Agrupado Por Producto.');
      const rango = docs.rango || prods.rango;
      if (!rango) throw new Error('No pude leer el período de los archivos.');
      const productosPorCantidad = prods.productos.slice().sort((a, b) => b.cantidad - a.cantidad);
      const productosPorIngresos = prods.productos.slice().sort((a, b) => b.ingresos - a.ingresos);
      const periodo = {
        id: nuevoId(), desde: rango.desde, hasta: rango.hasta,
        subido: new Date().toISOString(), por: A.uid,
        archivoDocumentos: docs.archivoNombre, archivoProductos: prods.archivoNombre,
        totales: { ...docs.totales, totalProductos: prods.totalProductos },
        meses: docs.meses, clientes: docs.clientes, facturas: docs.docs,
        productosPorCantidad, productosPorIngresos, lineasProductos: prods.detalle,
      };
      await mutar((d) => {
        d.periodos = (d.periodos || []).filter((p) => !(p.desde === periodo.desde && p.hasta === periodo.hasta));
        d.periodos.push(periodo);
      });
      V.periodo = periodo.desde + '_' + periodo.hasta;
    }, 'Guardar informe', () => render());
    $('#obs-go').disabled = true;
    async function actualizar() {
      const res = $('#ov-res'); $('#obs-go').disabled = true;
      if (!docs || !prods) { res.innerHTML = '<p class="proy-nota">Sube los dos archivos para ver el resumen.</p>'; return; }
      if (docs.rango && prods.rango && (docs.rango.desde !== prods.rango.desde || docs.rango.hasta !== prods.rango.hasta)) {
        res.innerHTML = '<p class="rh-asis-falta">Los dos archivos no son del mismo período. Revisa que los hayas exportado con el mismo rango de fechas.</p>';
        return;
      }
      const rango = docs.rango || prods.rango;
      const yaExiste = (V.datos.periodos || []).some((p) => rango && p.desde === rango.desde && p.hasta === rango.hasta);
      res.innerHTML = `<p class="proy-nota">Del <b>${esc(fmtDate(rango.desde) || rango.desde)}</b> al <b>${esc(fmtDate(rango.hasta) || rango.hasta)}</b> · ${docs.totales.totalDocs} facturas · ${docs.totales.totalClientes} clientes · ${prods.totalProductos} productos distintos · venta neta ${esc(fmt(docs.totales.totalNeta))}.${yaExiste ? ' <b>Ya había un informe con este período; se reemplaza.</b>' : ''}</p>`;
      $('#obs-go').disabled = false;
    }
    $('#ov-file-doc').addEventListener('change', async (ev) => {
      const file = ev.target.files[0]; docs = null;
      if (!file) return actualizar();
      if (!window.XLSX) { $('#ov-res').innerHTML = '<p class="rh-asis-falta">No se pudo cargar el lector de Excel. Recarga la página.</p>'; return; }
      try { const rows = await leerHoja(file); docs = parseDocumentos(rows); docs.archivoNombre = file.name; }
      catch (e) { $('#ov-res').innerHTML = `<p class="rh-asis-falta">${esc(e.message || 'No se pudo leer el archivo.')}</p>`; return; }
      actualizar();
    });
    $('#ov-file-prod').addEventListener('change', async (ev) => {
      const file = ev.target.files[0]; prods = null;
      if (!file) return actualizar();
      if (!window.XLSX) { $('#ov-res').innerHTML = '<p class="rh-asis-falta">No se pudo cargar el lector de Excel. Recarga la página.</p>'; return; }
      try { const rows = await leerHoja(file); prods = parseProductos(rows); prods.archivoNombre = file.name; }
      catch (e) { $('#ov-res').innerHTML = `<p class="rh-asis-falta">${esc(e.message || 'No se pudo leer el archivo.')}</p>`; return; }
      actualizar();
    });
    actualizar();
  }

  function fmtShort(v) {
    const abs = Math.abs(v);
    if (abs >= 1e9) return '$' + nf(Math.round(v / 1e7) / 100) + 'B';
    if (abs >= 1e6) return '$' + nf(Math.round(v / 1e5) / 10) + 'M';
    if (abs >= 1e3) return '$' + nf(Math.round(v / 1e3)) + 'K';
    return esc(fmt(v));
  }

  function filaClienteTabla(c, totalNeta) {
    const pct = totalNeta > 0 ? Math.round((c.neta / totalNeta) * 100) : 0;
    return `<tr class="vt-row-click" data-obsventas-cliente="${esc(c.nombre)}" title="Ver facturas de ${esc(c.nombre)}">
      <td>${esc(c.nombre)}</td>
      <td style="text-align:right">${esc(fmtShort(c.neta))}</td>
      <td style="text-align:right">${c.docs}</td>
      <td style="text-align:right">${pct}%</td>
    </tr>`;
  }

  function render() {
    const d = V.datos || { periodos: [] };
    const periodos = (d.periodos || []).slice().sort((a, b) => b.desde.localeCompare(a.desde));
    const cuerpo = $('#obsventas-cuerpo');
    if (!periodos.length) {
      cuerpo.innerHTML = `<div class="empty"><h3>Aún no hay informe de ventas</h3><p>${A.isAdmin ? 'Sube los dos reportes de World Office: Ventas Por Documento y Ventas por Cliente Agrupado Por Producto, del mismo período.' : 'La administradora debe subir el informe de ventas.'}</p>${A.isAdmin ? '<button class="btn primary" type="button" data-obsventas="subir">Subir informe de ventas</button>' : ''}</div>`;
      return;
    }
    const key = (p) => p.desde + '_' + p.hasta;
    if (!V.periodo || !periodos.some((p) => key(p) === V.periodo)) V.periodo = key(periodos[0]);
    const p = periodos.find((x) => key(x) === V.periodo) || periodos[0];
    const t = p.totales;
    const ticket = t.totalDocs ? t.totalNeta / t.totalDocs : 0;

    const mesesOrd = p.meses.slice().sort((a, b) => b.neta - a.neta);
    const top2meses = mesesOrd.slice(0, 2).map((m) => m.mes).join(' y ');
    const mesesCron = p.meses.slice().sort((a, b) => a.anio - b.anio || MESES.indexOf(a.mes) - MESES.indexOf(b.mes));

    const qCli = V.qCli.trim().toLowerCase();
    const clientes = p.clientes.filter((c) => !qCli || c.nombre.toLowerCase().includes(qCli));
    const topClientes = clientes.slice(0, 15);
    const totalNetaClientes = clientes.reduce((s, c) => s + c.neta, 0);
    const filasClientes = topClientes.map((c) => filaClienteTabla(c, totalNetaClientes)).join('');

    const facturas = (p.facturas || []).filter((f) => f.cliente === V.clienteSel);
    const facturasOrdenadas = facturas.slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
    const detalleCliente = !V.clienteSel ? '' : (() => {
      const cerrar = `<button class="btn" type="button" data-obsventas="cerrar-detalle" style="margin-left:10px">Cerrar</button>`;
      if (!facturas.length) {
        return `<details class="rh-acc" open>
          <summary><b>Facturado a ${esc(V.clienteSel)}</b>${cerrar}</summary>
          <p class="proy-nota">Este período se subió antes de tener el detalle por factura. Vuelve a subir los dos archivos de este período para ver aquí el detalle de ${esc(V.clienteSel)}.</p>
        </details>`;
      }
      const lineasCliente = (p.lineasProductos || []).filter((l) => l.cliente === V.clienteSel);
      const itemsPorDoc = new Map();
      for (const l of lineasCliente) {
        const key = normDoc(l.doc);
        const arr = itemsPorDoc.get(key) || [];
        arr.push(l);
        itemsPorDoc.set(key, arr);
      }
      const hayDetalleProductos = itemsPorDoc.size > 0;
      const filas = facturasOrdenadas.map((f) => {
        const items = (itemsPorDoc.get(normDoc(f.doc)) || []).slice().sort((a, b) => b.ingresos - a.ingresos);
        const resumenProd = items.length
          ? items.map((it) => `${esc(it.producto)} (${nf(it.cantidad)})`).join(', ')
          : (hayDetalleProductos ? '<span class="proy-nota">—</span>' : '<span class="proy-nota">Vuelve a subir el archivo de productos para verlos aquí</span>');
        return `<tr><td>${esc(fmtDate(f.fecha) || f.fecha)}</td><td>${esc(f.doc)}</td><td style="text-align:right">${esc(fmt(f.neta))}</td><td style="text-align:right">${esc(fmt(f.total))}</td><td style="white-space:normal;min-width:260px">${resumenProd}</td></tr>`;
      }).join('');
      const sumaNeta = facturas.reduce((s, f) => s + f.neta, 0);
      const sumaTotal = facturas.reduce((s, f) => s + f.total, 0);
      return `<details class="rh-acc" open>
        <summary><b>Facturado a ${esc(V.clienteSel)}</b> · ${facturas.length} factura(s)${cerrar}</summary>
        <p class="proy-nota">Venta por día: cada punto es una factura, para ver el valor exacto pasa el mouse encima.</p>
        <div class="vt-chart-wrap" style="height:240px"><canvas id="vt-chart-facturas-cliente"></canvas></div>
        <p class="proy-nota" style="margin-top:14px">Detalle de cada factura, con los productos que se facturaron en ella (cantidad entre paréntesis).</p>
        <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Fecha</th><th>Documento</th><th style="text-align:right">Venta neta</th><th style="text-align:right">Valor total</th><th>Productos facturados</th></tr></thead>
        <tbody>${filas}</tbody>
        <tfoot><tr><td colspan="2"><b>Total</b></td><td style="text-align:right"><b>${esc(fmt(sumaNeta))}</b></td><td style="text-align:right"><b>${esc(fmt(sumaTotal))}</b></td><td></td></tr></tfoot></table></div>
      </details>`;
    })();

    // Detalle de un mes: qué se facturó y a quién (todas las facturas de ese mes, agrupadas por cliente).
    const mesClave = (m) => `${m.anio}-${pad2(MESES.indexOf(m.mes) + 1)}`;
    if (V.mesSel && !mesesCron.some((m) => mesClave(m) === V.mesSel)) V.mesSel = '';
    const facturasMes = (p.facturas || []).filter((f) => (f.fecha || '').slice(0, 7) === V.mesSel)
      .slice().sort((a, b) => String(a.cliente).localeCompare(String(b.cliente)) || (a.fecha || '').localeCompare(b.fecha || ''));
    const mesSelTxt = (() => { const m = mesesCron.find((x) => mesClave(x) === V.mesSel); return m ? `${m.mes} ${m.anio}` : ''; })();
    const detalleMes = !V.mesSel ? '' : (() => {
      const cerrar = `<button class="btn" type="button" data-obsventas="cerrar-mes" style="margin-left:10px">Cerrar</button>`;
      if (!facturasMes.length) {
        return `<details class="rh-acc" open>
          <summary><b>Facturado en ${esc(mesSelTxt)}</b>${cerrar}</summary>
          <p class="proy-nota">Este período se subió antes de tener el detalle por factura. Vuelve a subir los dos archivos de este período para ver aquí el detalle del mes.</p>
        </details>`;
      }
      const filas = facturasMes.map((f) => `<tr><td>${esc(f.cliente)}</td><td>${esc(fmtDate(f.fecha) || f.fecha)}</td><td>${esc(f.doc)}</td><td style="text-align:right">${esc(fmt(f.neta))}</td><td style="text-align:right">${esc(fmt(f.total))}</td></tr>`).join('');
      const sumaNeta = facturasMes.reduce((s, f) => s + f.neta, 0), sumaTotal = facturasMes.reduce((s, f) => s + f.total, 0);
      const clientesMes = new Set(facturasMes.map((f) => f.cliente)).size;
      return `<details class="rh-acc" open>
        <summary><b>Facturado en ${esc(mesSelTxt)}</b> · ${facturasMes.length} factura(s) a ${clientesMes} cliente(s)${cerrar}</summary>
        <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Cliente</th><th>Fecha</th><th>Documento</th><th style="text-align:right">Venta neta</th><th style="text-align:right">Valor total</th></tr></thead>
        <tbody>${filas}</tbody>
        <tfoot><tr><td colspan="3"><b>Total</b></td><td style="text-align:right"><b>${esc(fmt(sumaNeta))}</b></td><td style="text-align:right"><b>${esc(fmt(sumaTotal))}</b></td></tr></tfoot></table></div>
      </details>`;
    })();

    const qProd = V.qProd.trim().toLowerCase();
    const prodActivos = (V.prodTab === 'ing' ? p.productosPorIngresos : p.productosPorCantidad)
      .filter((x) => !qProd || x.producto.toLowerCase().includes(qProd)).slice(0, 15);

    const topProd = p.productosPorCantidad[0], topCli = p.clientes[0];
    const resumen = `En este período se vendió <b>${esc(fmt(t.totalNeta))}</b> en ${t.totalDocs} facturas a ${t.totalClientes} clientes. `
      + `<b>${esc(mesesOrd[0].mes)}</b> fue el mes de mayor venta (${esc(fmt(mesesOrd[0].neta))}). `
      + (topProd ? `<b>${esc(topProd.producto)}</b> fue el producto más vendido en unidades (${nf(topProd.cantidad)}), ` : '')
      + (topCli ? `y <b>${esc(topCli.nombre)}</b> el cliente que más compró (${esc(fmt(topCli.neta))}).` : '');

    cuerpo.innerHTML = `
      <div class="rh-barra">
        ${periodos.length > 1 ? `<div class="field"><label for="ov-periodo">Período</label><select id="ov-periodo">${periodos.map((x) => `<option value="${esc(key(x))}"${key(x) === V.periodo ? ' selected' : ''}>${esc(fmtDate(x.desde) || x.desde)} – ${esc(fmtDate(x.hasta) || x.hasta)}</option>`).join('')}</select></div>` : ''}
        ${A.isAdmin ? '<button class="btn" type="button" data-obsventas="subir">Subir nuevo informe</button>' : ''}
      </div>
      <p class="proy-nota">${resumen}</p>

      <div class="vt-kpis-grandes">
        <div class="vt-kpi-card"><span class="vt-kpi-icon">${ICONOS.venta}</span><span class="vt-kpi-card-lbl">Venta neta del período</span><span class="vt-kpi-card-val">${esc(fmt(t.totalNeta))}</span><span class="vt-kpi-card-sub">${t.totalDocs} facturas · ${t.totalClientes} clientes</span></div>
        <div class="vt-kpi-card"><span class="vt-kpi-icon">${ICONOS.cliente}</span><span class="vt-kpi-card-lbl">Cliente que más compró</span><span class="vt-kpi-card-val">${esc(topCli ? topCli.nombre : '—')}</span><span class="vt-kpi-card-sub">${topCli ? esc(fmt(topCli.neta)) + ' en ' + topCli.docs + ' factura(s)' : ''}</span></div>
        <div class="vt-kpi-card"><span class="vt-kpi-icon">${ICONOS.producto}</span><span class="vt-kpi-card-lbl">Producto más vendido</span><span class="vt-kpi-card-val">${esc(topProd ? topProd.producto : '—')}</span><span class="vt-kpi-card-sub">${topProd ? nf(topProd.cantidad) + ' unidades' : ''}</span></div>
        <div class="vt-kpi-card"><span class="vt-kpi-icon">${ICONOS.ticket}</span><span class="vt-kpi-card-lbl">Ticket promedio</span><span class="vt-kpi-card-val">${esc(fmt(ticket))}</span><span class="vt-kpi-card-sub">Venta neta ÷ facturas</span></div>
      </div>

      <div class="vt-dash-row">
        <div class="vt-panel">
          <p class="vt-panel-titulo">Venta por mes</p>
          <div class="vt-chart-wrap"><canvas id="vt-chart-meses"></canvas></div>
          <p class="proy-nota" style="margin-top:10px">${esc(top2meses)} concentran los picos de venta del período.</p>
          <div class="field" style="margin-top:10px"><label for="ov-mes">Ver qué se facturó y a quién en…</label><select id="ov-mes"><option value="">Escoge un mes</option>${mesesCron.map((m) => `<option value="${esc(mesClave(m))}"${mesClave(m) === V.mesSel ? ' selected' : ''}>${esc(m.mes)} ${m.anio}</option>`).join('')}</select></div>
        </div>
        <div class="vt-panel">
          <p class="vt-panel-titulo">Clientes más representativos</p>
          <div class="vt-chart-wrap"><canvas id="vt-chart-clientes"></canvas></div>
          <div id="vt-leyenda-clientes" class="vt-legend"></div>
        </div>
      </div>

      <details class="rh-acc" open>
        <summary><b>Clientes que más compran</b> · top 15 por venta neta</summary>
        <div class="field"><label for="ov-buscar-cli">Buscar cliente</label><input id="ov-buscar-cli" value="${esc(V.qCli)}" placeholder="Nombre del cliente" autocomplete="off"></div>
        <p class="proy-nota">Haz clic en un cliente para ver el detalle de lo que se le facturó.</p>
        <div class="rh-tabla-wrap"><table class="rh-tabla vt-tabla-click">
          <thead><tr><th>Cliente</th><th style="text-align:right">Venta neta</th><th style="text-align:right">Facturas</th><th style="text-align:right">% del total</th></tr></thead>
          <tbody>${filasClientes || '<tr><td colspan="4"><p class="proy-nota">No hay clientes con esa búsqueda.</p></td></tr>'}</tbody>
        </table></div>
      </details>

      ${detalleCliente}

      ${detalleMes}

      <details class="rh-acc" open>
        <summary><b>Productos más vendidos</b></summary>
        <div class="field"><label for="ov-buscar-prod">Buscar producto</label><input id="ov-buscar-prod" value="${esc(V.qProd)}" placeholder="Nombre o código del producto" autocomplete="off"></div>
        <p class="proy-nota">Por unidades y por ingresos no siempre coinciden: un equipo grande puede valer más que cientos de bolsas de un insumo.</p>
        <div class="vt-tabs">
          <button type="button" class="vt-tab${V.prodTab === 'cant' ? ' active' : ''}" data-obsventas-prodtab="cant">Por unidades</button>
          <button type="button" class="vt-tab${V.prodTab === 'ing' ? ' active' : ''}" data-obsventas-prodtab="ing">Por ingresos</button>
        </div>
        <div class="vt-chart-wrap" style="height:320px"><canvas id="vt-chart-productos"></canvas></div>
        ${prodActivos.length ? '' : '<p class="proy-nota">No hay productos con esa búsqueda.</p>'}
      </details>

      <details class="rh-acc">
        <summary>Notas sobre este informe</summary>
        <p class="proy-nota" style="margin-top:8px">Venta neta = venta bruta menos descuentos. Incluye ${t.notasCredito} nota(s) crédito (devoluciones), que restan de la venta neta total. El ranking de productos agrupa por nombre, sumando todas las facturas del período, para todos los clientes.</p>
        <p class="proy-nota">Fuente: reportes de World Office "Ventas Por Documento" (${esc(p.archivoDocumentos || '')}) y "Ventas por Cliente Agrupado Por Producto" (${esc(p.archivoProductos || '')}), subidos el ${esc(dtFmt.format(new Date(p.subido)))}. Es una foto fija del período; para actualizarla hay que volver a subir los dos archivos.</p>
      </details>`;

    dibujarGraficas(mesesCron, p.clientes, prodActivos, V.prodTab, V.clienteSel ? facturasOrdenadas : null);
  }

  function dibujarGraficas(mesesCron, clientesTodos, prodActivos, prodTab, facturasCliente) {
    if (chartMeses) { chartMeses.destroy(); chartMeses = null; }
    if (chartClientes) { chartClientes.destroy(); chartClientes = null; }
    if (chartProductos) { chartProductos.destroy(); chartProductos = null; }
    if (chartFacturas) { chartFacturas.destroy(); chartFacturas = null; }
    if (!window.Chart) return;
    const cs = getComputedStyle(document.documentElement);
    const colAccent = (cs.getPropertyValue('--accent') || '#002796').trim();
    const colMuted = (cs.getPropertyValue('--muted') || '#56607a').trim();
    const colLine = (cs.getPropertyValue('--line') || '#d6dcea').trim();

    const canvasMeses = $('#vt-chart-meses');
    if (canvasMeses) {
      chartMeses = new Chart(canvasMeses, {
        type: 'bar',
        data: { labels: mesesCron.map((m) => m.mes), datasets: [{ data: mesesCron.map((m) => m.neta), backgroundColor: colAccent, borderRadius: 4, maxBarThickness: 28 }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => fmt(ctx.parsed.y) } } },
          scales: {
            y: { ticks: { color: colMuted, callback: (v) => fmtShort(v) }, grid: { color: colLine } },
            x: { ticks: { color: colMuted }, grid: { display: false } },
          },
        },
      });
    }

    const canvasClientes = $('#vt-chart-clientes');
    const leyenda = $('#vt-leyenda-clientes');
    if (canvasClientes) {
      const top5 = clientesTodos.slice(0, 5);
      const restoNeta = clientesTodos.slice(5).reduce((s, c) => s + c.neta, 0);
      const labels = top5.map((c) => c.nombre).concat(restoNeta > 0 ? ['Otros clientes'] : []);
      const datos = top5.map((c) => c.neta).concat(restoNeta > 0 ? [restoNeta] : []);
      const colores = PALETA.slice(0, labels.length);
      chartClientes = new Chart(canvasClientes, {
        type: 'doughnut',
        data: { labels, datasets: [{ data: datos, backgroundColor: colores, borderColor: colLine, borderWidth: 2 }] },
        options: {
          responsive: true, maintainAspectRatio: false, cutout: '60%',
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${fmt(ctx.parsed)}` } } },
        },
      });
      if (leyenda) {
        const total = datos.reduce((s, v) => s + v, 0) || 1;
        leyenda.innerHTML = labels.map((l, i) => `<span><span class="vt-legend-dot" style="background:${colores[i]}"></span>${esc(l)} · ${Math.round(datos[i] / total * 100)}%</span>`).join('');
      }
    }

    const canvasProd = $('#vt-chart-productos');
    if (canvasProd && prodActivos && prodActivos.length) {
      const porIng = prodTab === 'ing';
      chartProductos = new Chart(canvasProd, {
        type: 'bar',
        data: {
          labels: prodActivos.map((x) => x.producto),
          datasets: [{ data: prodActivos.map((x) => (porIng ? x.ingresos : x.cantidad)), backgroundColor: porIng ? colAccent : '#1baf7a', borderRadius: 4 }],
        },
        options: {
          indexAxis: 'y',
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => (porIng ? fmt(ctx.parsed.x) : nf(ctx.parsed.x) + ' unidades') } } },
          scales: {
            x: { ticks: { color: colMuted, callback: (v) => (porIng ? fmtShort(v) : nf(v)) }, grid: { color: colLine } },
            y: { ticks: { color: colMuted }, grid: { display: false } },
          },
        },
      });
    }

    const canvasFacturas = $('#vt-chart-facturas-cliente');
    if (canvasFacturas && facturasCliente && facturasCliente.length) {
      chartFacturas = new Chart(canvasFacturas, {
        type: 'line',
        data: {
          labels: facturasCliente.map((f) => `${fmtDate(f.fecha) || f.fecha} · ${f.doc}`),
          datasets: [{ data: facturasCliente.map((f) => f.neta), borderColor: colAccent, backgroundColor: colAccent + '22', fill: true, tension: 0.25, pointRadius: 4, pointBackgroundColor: colAccent }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => fmt(ctx.parsed.y) } } },
          scales: {
            y: { ticks: { color: colMuted, callback: (v) => fmtShort(v) }, grid: { color: colLine } },
            x: { ticks: { color: colMuted, maxRotation: 45, autoSkip: true, maxTicksLimit: 10 }, grid: { display: false } },
          },
        },
      });
    }
  }

  async function abrir() {
    $('#obsventas-cuerpo').innerHTML = '<div class="empty"><h3>Cargando…</h3></div>';
    try { await leer(); render(); }
    catch (e) { $('#obsventas-cuerpo').innerHTML = `<div class="empty"><h3>No se pudo cargar</h3><p>${esc(A.msgGitHub ? A.msgGitHub(e) : e.message)}</p></div>`; }
  }

  document.addEventListener('click', (ev) => {
    if (!$('#view-obsventas') || $('#view-obsventas').hidden) return;
    if (ev.target.closest('[data-obsventas="subir"]')) abrirSubir();
    if (ev.target.closest('[data-obsventas="cerrar-detalle"]')) { V.clienteSel = ''; render(); }
    if (ev.target.closest('[data-obsventas="cerrar-mes"]')) { V.mesSel = ''; render(); }
    const fila = ev.target.closest('[data-obsventas-cliente]');
    if (fila) { V.clienteSel = V.clienteSel === fila.dataset.obsventasCliente ? '' : fila.dataset.obsventasCliente; render(); }
    const tab = ev.target.closest('[data-obsventas-prodtab]');
    if (tab) { V.prodTab = tab.dataset.obsventasProdtab; render(); }
  });
  document.addEventListener('change', (ev) => {
    if (!$('#view-obsventas') || $('#view-obsventas').hidden) return;
    if (ev.target.id === 'ov-periodo') { V.periodo = ev.target.value; V.clienteSel = ''; V.mesSel = ''; render(); }
    if (ev.target.id === 'ov-mes') { V.mesSel = ev.target.value; render(); }
  });
  document.addEventListener('input', (ev) => {
    if (!$('#view-obsventas') || $('#view-obsventas').hidden) return;
    const id = ev.target.id;
    if (id !== 'ov-buscar-cli' && id !== 'ov-buscar-prod') return;
    const pos = ev.target.selectionStart;
    if (id === 'ov-buscar-cli') V.qCli = ev.target.value;
    if (id === 'ov-buscar-prod') V.qProd = ev.target.value;
    render();
    // render() reconstruye todo el panel (innerHTML), lo que recrea el input de búsqueda
    // y le quita el foco; se restaura aquí para poder seguir escribiendo sin volver a hacer clic.
    const el = $('#' + id);
    if (el) { el.focus(); el.setSelectionRange(pos, pos); }
  });

  window.OBSVENTAS = { abrir };
})();
