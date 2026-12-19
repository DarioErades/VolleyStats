// Sincronización de la tablet con VolleyStats Nube: sube los partidos y equipos que cambian y
// baja los de otras tablets del club. Los partidos apuntados en el escritorio no se bajan (la
// tablet necesita sus propios eventos para seguir un partido), pero se ven en la web.
import { getNube, setNube, allMatches, allTeams, getBorrados, quitarBorrado, ponerRemoto, quitarRemoto, alCambiar, unirEquipoLocal } from './store.js';
import { exportPayload } from './stats.js';
import { uid } from './engine.js';

export const SERVIDOR_POR_DEFECTO = '';
const POS_NOMBRE = { S: 'Colocador', OP: 'Opuesto', MB: 'Central', OH: 'Receptor', L: 'Líbero' };
const POS_CODIGO = { colocador: 'S', opuesto: 'OP', central: 'MB', receptor: 'OH', 'líbero': 'L', libero: 'L' };
// Igual que en el servidor: sin tildes, mayúsculas ni signos, para reconocer el mismo equipo.
const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const oyentes = new Set();
const oyentesRemotos = new Set();
export function suscribirNube(f) { oyentes.add(f); f(estadoNube()); return () => oyentes.delete(f); }
export function alRecibirRemoto(f) { oyentesRemotos.add(f); return () => oyentesRemotos.delete(f); }
const emitir = () => oyentes.forEach((f) => f(estadoNube()));
const emitirRemoto = (id) => oyentesRemotos.forEach((f) => { try { f(id); } catch { /* noop */ } });

let sincronizando = false;
export function estadoNube() {
  const n = getNube();
  return { ...n, servidor: n.servidor || SERVIDOR_POR_DEFECTO, vinculado: !!n.token, sincronizando };
}

async function comprimirGzip(texto) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('gzip');
    const w = cs.writable.getWriter();
    w.write(new TextEncoder().encode(texto));
    w.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  } catch {
    return null;
  }
}

async function peticion(metodo, ruta, cuerpo, conToken = true) {
  const n = estadoNube();
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), 15000);
  try {
    const headers = { 'Content-Type': 'application/json', ...(conToken ? { Authorization: `Bearer ${n.token}` } : {}) };
    let body;
    if (cuerpo) {
      const json = JSON.stringify(cuerpo);
      const gz = json.length > 2048 ? await comprimirGzip(json) : null;
      if (gz) { body = gz; headers['Content-Encoding'] = 'gzip'; }
      else body = json;
    }
    const r = await fetch(`${n.servidor.replace(/\/+$/, '')}${ruta}`, { method: metodo, headers, body, signal: ctrl.signal });
    let d = null;
    try { d = await r.json(); } catch { /* vacío */ }
    if (!r.ok) { const err = new Error(d?.error || `Error ${r.status}`); err.status = r.status; throw err; }
    return d;
  } finally {
    clearTimeout(tm);
  }
}

function dispositivo() {
  const m = /Android [\d.]+; ([^;)]+)/.exec(navigator.userAgent);
  return `Tablet${m ? ` · ${m[1].replace(/ Build.*/, '')}` : ''}`;
}

function trasVincular(servidor, r) {
  const clubId = r.club_id || (r.clubs.length === 1 ? r.clubs[0].id : null);
  const anterior = getNube();
  const mismoSitio = anterior.servidor === servidor && anterior.clubId === clubId;
  setNube({
    servidor, token: r.token, usuario: r.usuario, clubs: r.clubs.map((c) => ({ id: c.id, nombre: c.nombre })),
    clubId, clubNombre: r.clubs.find((c) => c.id === clubId)?.nombre || '', ultimoError: '',
    ...(mismoSitio ? {} : { cursor: 0, subidos: { p: {}, e: {} } })
  });
  emitir();
  if (clubId) sincronizar().catch(() => {});
}

export async function vincularConCodigo(servidor, codigo) {
  const s = (servidor || SERVIDOR_POR_DEFECTO).trim();
  if (!s) throw new Error('Indica la URL de tu servidor de VolleyStats Nube.');
  setNube({ servidor: s });
  trasVincular(s, await peticion('POST', '/api/vincular', { codigo, tipo: 'tablet', dispositivo: dispositivo() }, false));
}

export async function vincularConCuenta(servidor, email, password) {
  const s = (servidor || SERVIDOR_POR_DEFECTO).trim();
  if (!s) throw new Error('Indica la URL de tu servidor de VolleyStats Nube.');
  setNube({ servidor: s });
  trasVincular(s, await peticion('POST', '/api/login', { email, password, tipo: 'tablet', dispositivo: dispositivo() }, false));
}

export function elegirClub(id) {
  const n = getNube();
  const club = (n.clubs || []).find((c) => c.id === id);
  if (!club) return;
  if (n.clubId !== id) setNube({ cursor: 0, subidos: { p: {}, e: {} } });
  setNube({ clubId: id, clubNombre: club.nombre });
  emitir();
  sincronizar().catch(() => {});
}

export async function desvincular() {
  try { await peticion('POST', '/api/logout'); } catch (e) { /* sin conexión: da igual */ }
  setNube({ token: '', clubId: null, clubNombre: '', clubs: [], usuario: null, cursor: 0, subidos: { p: {}, e: {} } });
  emitir();
}

// ---------- conversión de equipos ----------
const equipoANube = (t) => ({
  uid: t.id, actualizado: t.updatedAt || 1, nombre: t.name,
  jugadores: (t.roster || []).map((p) => ({ dorsal: Number(p.dorsal), nombre: p.name || '', posicion: POS_NOMBRE[p.pos] || '', es_libero: p.pos === 'L' ? 1 : 0 }))
});

function equipoDesdeNube(doc, actual) {
  const previos = new Map((actual?.roster || []).map((p) => [Number(p.dorsal), p]));
  return {
    id: doc.uid, name: doc.nombre || 'Equipo', updatedAt: doc.actualizado,
    roster: (doc.jugadores || []).filter((j) => j.activo !== 0).map((j) => ({
      id: previos.get(Number(j.dorsal))?.id || uid(), dorsal: String(j.dorsal),
      name: [j.nombre, j.apellidos].filter(Boolean).join(' ').trim(),
      pos: j.es_libero ? 'L' : (POS_CODIGO[normalizar(j.posicion)] || previos.get(Number(j.dorsal))?.pos || 'OH')
    }))
  };
}

// Plantilla unida: la de aquí y los jugadores de la otra que no estén (por dorsal).
function unirRoster(aqui, otra) {
  const hay = new Set((aqui || []).map((p) => Number(p.dorsal)));
  return [...(aqui || []), ...(otra || []).filter((p) => !hay.has(Number(p.dorsal)))];
}

// ---------- sincronizar ----------
const cambiadoAqui = (obj, subidos) => (obj.updatedAt || obj.createdAt || 1) > (subidos[obj.id] || 0);

async function bajar() {
  for (let vueltas = 0; vueltas < 500; vueltas++) {
    const n = getNube();
    const subidos = n.subidos || { p: {}, e: {} };
    const r = await peticion('GET', `/api/clubs/${n.clubId}/cambios?desde=${n.cursor || 0}&tablet=1`);
    r.equipos.forEach((d) => {
      // En la nube este equipo se unió con otro: aquí también (sus partidos pasan al otro).
      if (d.fusionadoEn) {
        const viejo = allTeams().find((t) => t.id === d.uid);
        if (viejo) {
          const destino = allTeams().find((t) => t.id === d.fusionadoEn);
          const t = unirEquipoLocal(d.uid, d.fusionadoEn, destino ? unirRoster(destino.roster, viejo.roster) : viejo.roster);
          subidos.e[d.fusionadoEn] = t.updatedAt || 1;
        }
        delete subidos.e[d.uid];
        return;
      }
      // Primera vez: aquí hay un equipo con el mismo nombre que aún no está en la nube. Es el mismo:
      // toma el id de la nube, se unen las plantillas y la unión se sube después.
      if (!d.borrado && !allTeams().some((t) => t.id === d.uid)) {
        const mismo = allTeams().find((t) => !(t.id in subidos.e) && normalizar(t.name) === normalizar(d.nombre));
        if (mismo) {
          unirEquipoLocal(mismo.id, d.uid, unirRoster(mismo.roster, equipoDesdeNube(d, mismo).roster), d.nombre, Date.now());
          return;
        }
      }
      const local = allTeams().find((t) => t.id === d.uid);
      if (local && cambiadoAqui(local, subidos.e)) return; // gana lo de aquí: se subirá
      if (d.borrado) { if (local) quitarRemoto('equipo', d.uid); delete subidos.e[d.uid]; return; }
      const t = equipoDesdeNube(d, local);
      ponerRemoto('equipo', t);
      subidos.e[d.uid] = t.updatedAt;
    });
    r.partidos.forEach((d) => {
      const local = allMatches().find((m) => m.id === d.uid);
      if (local && cambiadoAqui(local, subidos.p)) return;
      if (d.borrado) { if (local) quitarRemoto('partido', d.uid); delete subidos.p[d.uid]; return; }
      if (!d.tablet || !d.tablet.events) return; // partido del escritorio: solo se ve en la web
      const act = d.tablet_actualizado || d.actualizado;
      if (local && (local.updatedAt || 0) >= act) return;
      ponerRemoto('partido', { ...d.tablet, id: d.uid, undo: [], updatedAt: act });
      subidos.p[d.uid] = act;
      emitirRemoto(d.uid);
    });
    setNube({ cursor: r.cursor, subidos });
    if (!r.mas) break;
  }
}

function equipoUidDe(m, teams) {
  if (m.teamId) return m.teamId;
  return teams.find((t) => normalizar(t.name) === normalizar(m.team))?.id || '';
}

async function subir() {
  const n = getNube();
  const subidos = n.subidos || { p: {}, e: {} };
  const teams = allTeams();
  const equipos = teams.filter((t) => cambiadoAqui(t, subidos.e)).map(equipoANube);
  const partidos = allMatches().filter((m) => cambiadoAqui(m, subidos.p)).map((m) => {
    const payload = exportPayload(m);
    payload.partido.equipo_uid = equipoUidDe(m, teams);
    return { uid: m.id, actualizado: m.updatedAt || m.createdAt || 1, tablet: payload };
  });
  const borrados = getBorrados();
  equipos.push(...borrados.filter((b) => b.tipo === 'equipo').map((b) => ({ uid: b.id, actualizado: b.t, borrado: true })));
  partidos.push(...borrados.filter((b) => b.tipo === 'partido').map((b) => ({ uid: b.id, actualizado: b.t, borrado: true })));
  const res = { partidos: 0, equipos: 0 };
  const enviar = async (lote) => {
    const r = await peticion('POST', `/api/clubs/${n.clubId}/cambios`, { ...lote, tablet: true });
    const marcar = (tipo, clave, enviados, aceptados) => {
      const ok = new Set(aceptados.map((x) => x.uid));
      const canon = new Map(aceptados.filter((x) => x.canonico && x.canonico !== x.uid).map((x) => [x.uid, x.canonico]));
      enviados.forEach((x) => {
        if (!ok.has(x.uid)) return;
        if (canon.has(x.uid)) {
          // La nube ya tenía este equipo con otro id (subido desde otro dispositivo): se usa ese.
          const viejo = allTeams().find((t) => t.id === x.uid);
          const destino = allTeams().find((t) => t.id === canon.get(x.uid));
          const t = unirEquipoLocal(x.uid, canon.get(x.uid), destino && viejo ? unirRoster(destino.roster, viejo.roster) : null);
          delete subidos.e[x.uid];
          subidos.e[canon.get(x.uid)] = t?.updatedAt || 1;
          res.equipos++;
          return;
        }
        if (x.borrado) quitarBorrado(tipo, x.uid); else subidos[clave][x.uid] = x.actualizado;
        res[tipo === 'equipo' ? 'equipos' : 'partidos']++;
      });
    };
    marcar('equipo', 'e', lote.equipos || [], r.equipos);
    marcar('partido', 'p', lote.partidos || [], r.partidos);
    // Había una versión más nueva en la nube: se queda la de la nube y se limpian borrados rechazados.
    r.rechazados.equipos.forEach((d) => {
      quitarBorrado('equipo', d.uid);
      if (!d.borrado) { ponerRemoto('equipo', equipoDesdeNube(d, allTeams().find((t) => t.id === d.uid))); subidos.e[d.uid] = d.actualizado; }
    });
    r.rechazados.partidos.forEach((d) => {
      quitarBorrado('partido', d.uid);
      if (d.tablet?.events) { ponerRemoto('partido', { ...d.tablet, id: d.uid, undo: [], updatedAt: d.actualizado }); subidos.p[d.uid] = d.actualizado; emitirRemoto(d.uid); }
    });
    setNube({ subidos });
  };
  if (equipos.length) await enviar({ equipos });
  for (let i = 0; i < partidos.length; i += 5) await enviar({ partidos: partidos.slice(i, i + 5) });
  return res;
}

let enCurso = null;
export async function sincronizar() {
  if (enCurso) return enCurso;
  const n = getNube();
  if (!n.token || !n.clubId) return null;
  sincronizando = true;
  emitir();
  enCurso = (async () => {
    try {
      await bajar();
      const r = await subir();
      setNube({ ultimaSync: Date.now(), ultimoError: '' });
      return r;
    } catch (e) {
      const mensaje = e.status === 401 ? 'La sesión ya no es válida: vuelve a vincular la tablet.' : e.status ? e.message : 'Sin conexión con el servidor';
      setNube({ ultimoError: mensaje, ...(e.status === 401 ? { token: '' } : {}) });
      throw new Error(mensaje);
    } finally {
      sincronizando = false;
      enCurso = null;
      emitir();
    }
  })();
  return enCurso;
}

// Sincronización automática: al abrir, al volver a la app, un rato después de cada cambio y cada pocos minutos.
let espera = null;
export function iniciarNube() {
  const intentar = () => sincronizar().catch(() => {});
  alCambiar(() => { clearTimeout(espera); espera = setTimeout(intentar, 20000); });
  setTimeout(intentar, 3000);
  setInterval(intentar, 3 * 60 * 1000);
  try { window.Capacitor?.Plugins?.App?.addListener?.('resume', intentar); } catch (e) { /* solo en nativo */ }
  window.addEventListener('online', intentar);
}
