// Lista de precios de Odesa Bienes y Servicios: para consultar rápido el precio de venta y la existencia
// de un producto (código, descripción, existencias, precio de venta), subida desde un Excel.
// Cualquier usuario puede buscar; solo el administrador sube/reemplaza la lista.
(() => {
  const A = window.ODESA;
  if (!A) return;
  const { $, esc, fmt, dtFmt, personName } = A;
  const R = 'datos/obs-precios.enc';
  const V = { datos: null, leido: 0, q: '' };

  async function leer(forzar) {
    if (V.datos && !forzar && Date.now() - V.leido < 10 * 60e3) return;
    const f = await GH.leer(R);
    V.datos = f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : { items: [], historial: [] };
    V.leido = Date.now();
  }
  async function mutar(fn) {
    for (let i = 0; i < 4; i++) {
      const f = await GH.leer(R);
      const d = f ? await Cripto.descifrarJSON(A.maestra, f.bytes) : { items: [], historial: [] };
      if (fn(d) === false) return false;
      try { await GH.escribir(R, await Cripto.cifrarJSON(A.maestra, d), f ? f.sha : null); V.datos = d; return true; }
      catch (e) { if (i === 3 || !e.conflicto) throw e; await new Promise((ok) => setTimeout(ok, 700)); }
    }
  }

  const normH = (s) => String(s || '').trim().toLowerCase();

  // Los valores llegan formateados por Excel ("$ 30,000", "2.00", "1.234,56"): quita símbolos y
  // detecta si la coma o el punto es el separador decimal según cuál aparezca de último.
  function numLimpio(s) {
    let t = String(s ?? '').trim();
    if (!t) return 0;
    t = t.replace(/[^\d.,-]/g, '');
    if (!t) return 0;
    const lastComma = t.lastIndexOf(','), lastDot = t.lastIndexOf('.');
    if (lastComma > -1 && lastDot > -1) {
      t = lastComma > lastDot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    } else if (lastComma > -1) {
      const dec = t.length - lastComma - 1;
      t = dec === 3 ? t.replace(/,/g, '') : t.replace(',', '.');
    }
    return Number(t) || 0;
  }

  // El Excel trae columnas sueltas de ayuda interna; se ubican por nombre de encabezado, no por posición fija.
  function parseListaPrecios(rows) {
    let headerIdx = -1;
    for (let i = 0; i < Math.min(rows.length, 5); i++) {
      if ((rows[i] || []).some((c) => normH(c).includes('precio'))) { headerIdx = i; break; }
    }
    if (headerIdx < 0) throw new Error('No encontré la fila de encabezados (con una columna "Precio"). ¿Es el listado de precios correcto?');
    const headers = (rows[headerIdx] || []).map(normH);
    const idx = (...claves) => headers.findIndex((h) => claves.some((k) => h.includes(k)));
    const iCod = idx('codigo', 'código'), iDesc = idx('descrip'), iExist = idx('existenc'), iPrecio = idx('precio');
    if (iCod < 0 || iDesc < 0 || iPrecio < 0) throw new Error('No encontré las columnas de código, descripción o precio.');
    const items = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const desc = String(r[iDesc] || '').trim();
      if (!desc) continue;
      const codigo = String(r[iCod] || '').trim();
      const existencias = numLimpio(r[iExist]);
      const precio = numLimpio(r[iPrecio]);
      items.push({ codigo, desc, existencias, precio });
    }
    if (!items.length) throw new Error('No encontré productos con precio en el archivo.');
    return items;
  }

  function abrirSubir() {
    let leido = null;
    OBSForm.abrir('Subir lista de precios', `
      <p class="full" style="margin:0;color:var(--muted)">Sube el Excel con el listado de precios. Reemplaza la lista actual completa.</p>
      <div class="field full"><label for="op-file">Archivo (.xlsx, .xls)</label><input type="file" id="op-file" accept=".xls,.xlsx"></div>
      <div class="full" id="op-res"></div>`,
    async () => {
      if (!leido) throw new Error('Escoge el archivo de precios.');
      await mutar((d) => {
        d.items = leido.items;
        d.archivo = leido.archivoNombre;
        d.subido = new Date().toISOString();
        d.por = A.uid;
        d.historial = (d.historial || []);
        d.historial.unshift({ quien: A.uid, cuando: new Date().toISOString(), archivo: leido.archivoNombre, items: leido.items.length });
        d.historial = d.historial.slice(0, 30);
      });
    }, 'Guardar lista', () => render());
    $('#obs-go').disabled = true;
    $('#op-file').addEventListener('change', async (ev) => {
      const file = ev.target.files[0]; const res = $('#op-res'); leido = null; $('#obs-go').disabled = true;
      if (!file) { res.innerHTML = ''; return; }
      if (!window.XLSX) { res.innerHTML = '<p class="rh-asis-falta">No se pudo cargar el lector de Excel. Recarga la página.</p>'; return; }
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: false });
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
        const items = parseListaPrecios(rows);
        leido = { items, archivoNombre: file.name };
        res.innerHTML = `<p class="proy-nota">${items.length} productos con precio encontrados.</p>`;
        $('#obs-go').disabled = false;
      } catch (e) { res.innerHTML = `<p class="rh-asis-falta">${esc(e.message || 'No se pudo leer el archivo.')}</p>`; }
    });
  }

  function render() {
    const d = V.datos || { items: [] };
    const cuerpo = $('#obsprecios-cuerpo');
    if (!d.items || !d.items.length) {
      cuerpo.innerHTML = `<div class="empty"><h3>Aún no hay lista de precios cargada</h3><p>${A.isAdmin ? 'Sube el Excel con el listado de precios.' : 'La administradora debe subir la lista de precios.'}</p>${A.isAdmin ? '<button class="btn primary" type="button" data-obsprecios="subir">Subir lista de precios</button>' : ''}</div>`;
      return;
    }
    const buscarActivo = document.activeElement && document.activeElement.id === 'op-buscar';
    const cursor = buscarActivo ? document.activeElement.selectionStart : null;
    const q = V.q.trim().toLowerCase();
    const items = d.items.filter((it) => !q || (it.codigo + ' ' + it.desc).toLowerCase().includes(q));
    const filas = items.map((it) => `<tr><td>${esc(it.codigo)}</td><td>${esc(it.desc)}</td><td class="n">${it.existencias.toLocaleString('es-CO')}</td><td class="n">${fmt(it.precio)}</td></tr>`).join('');
    cuerpo.innerHTML = `
      <div class="rh-barra">
        <div class="field"><label for="op-buscar">Buscar</label><input id="op-buscar" value="${esc(V.q)}" placeholder="Código o descripción" autocomplete="off"></div>
        ${A.isAdmin ? '<button class="btn" type="button" data-obsprecios="subir">Subir nueva lista</button>' : ''}
      </div>
      <p class="proy-nota">${items.length} de ${d.items.length} productos · lista subida el ${esc(dtFmt.format(new Date(d.subido)))}${d.por ? ' por ' + esc(personName ? personName(d.por) : d.por) : ''}${d.archivo ? ' · ' + esc(d.archivo) : ''}</p>
      <div class="rh-tabla-wrap"><table class="rh-tabla"><thead><tr><th>Código</th><th>Descripción</th><th class="n">Existencias</th><th class="n">Precio venta</th></tr></thead><tbody>${filas || '<tr><td colspan="4">No hay productos con esa búsqueda.</td></tr>'}</tbody></table></div>`;
    if (buscarActivo) { const inp = $('#op-buscar'); if (inp) { inp.focus(); inp.setSelectionRange(cursor, cursor); } }
  }

  async function abrir() {
    $('#obsprecios-cuerpo').innerHTML = '<div class="empty"><h3>Cargando…</h3></div>';
    try { await leer(); render(); }
    catch (e) { $('#obsprecios-cuerpo').innerHTML = `<div class="empty"><h3>No se pudo cargar</h3><p>${esc(A.msgGitHub ? A.msgGitHub(e) : e.message)}</p></div>`; }
  }

  document.addEventListener('click', (ev) => {
    if (!$('#view-obsprecios') || $('#view-obsprecios').hidden) return;
    if (ev.target.closest('[data-obsprecios="subir"]')) abrirSubir();
  });
  document.addEventListener('input', (ev) => {
    if (!$('#view-obsprecios') || $('#view-obsprecios').hidden) return;
    if (ev.target.id === 'op-buscar') { V.q = ev.target.value; render(); }
  });

  // Para otros módulos (p. ej. Cotizaciones) que quieran ofrecer traer un producto con su precio de venta.
  async function listar() { await leer(); return (V.datos && V.datos.items) || []; }

  window.OBSPRECIOS = { abrir, listar };
})();
