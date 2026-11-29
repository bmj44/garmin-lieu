/* Lecture des données Garmin : fichiers FIT, GPX et export JSON (summarizedActivities). Aucune dépendance. */
(function (root) {
  const SEMI = 180 / 2147483648, FIT_EPOCH = 631065600;
  const LABELS = {running:'Course à pied',trail_running:'Trail',treadmill_running:'Tapis de course',cycling:'Vélo',
    road_biking:'Vélo de route',mountain_biking:'VTT',gravel_cycling:'Gravel',indoor_cycling:'Vélo en salle',
    walking:'Marche',hiking:'Randonnée',lap_swimming:'Natation',open_water_swimming:'Natation en eau libre',
    swimming:'Natation',rowing:'Aviron',resort_skiing:'Ski alpin',soccer:'Football',basketball:'Basket',
    tennis:'Tennis',paddling:'Pagaie',stand_up_paddleboarding:'Paddle',kayaking:'Kayak',mobility:'Mobilité',training:'Entraînement',fitness_equipment:'Cardio',other:'Autre'};
  const FIT_SPORT = {0:'other',1:'running',2:'cycling',4:'fitness_equipment',5:'swimming',10:'training',11:'walking',15:'rowing',17:'hiking'};
  const SIZE = {0:1,1:1,2:1,3:2,4:2,5:4,6:4,10:1,11:2,12:4};

  function label(k) {
    k = String(k || 'other').toLowerCase().replace(/_v\d+$/, '');
    return LABELS[k] || (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' ');
  }

  function rd(dv, p, s, t, le) {
    t &= 31;
    if (SIZE[t] !== s) return null;
    let v;
    switch (t) {
      case 0: case 2: case 10: v = dv.getUint8(p); return v === 255 ? null : v;
      case 1: return dv.getInt8(p);
      case 3: return dv.getInt16(p, le);
      case 4: case 11: v = dv.getUint16(p, le); return v === 65535 ? null : v;
      case 5: v = dv.getInt32(p, le); return v === 2147483647 ? null : v;
      case 6: case 12: v = dv.getUint32(p, le); return v === 4294967295 ? null : v;
    }
    return null;
  }

  /** Lit un fichier FIT et renvoie {ts, lat, lng, sport, s, km} ou null si ce n'est pas une activité. */
  function parseFit(buf) {
    const dv = new DataView(buf);
    if (buf.byteLength < 14 || String.fromCharCode(dv.getUint8(8), dv.getUint8(9), dv.getUint8(10), dv.getUint8(11)) !== '.FIT') return null;
    const hs = dv.getUint8(0), end = Math.min(hs + dv.getUint32(4, true), buf.byteLength);
    const defs = {};
    let p = hs, session = null, rec = null;
    const laps = [];
    while (p < end) {
      const h = dv.getUint8(p++);
      let local, isDef = false, hasDev = false;
      if (h & 0x80) local = (h >> 5) & 3;
      else { local = h & 15; isDef = !!(h & 0x40); hasDev = !!(h & 0x20); }
      if (isDef) {
        p++;
        const le = dv.getUint8(p++) === 0, g = dv.getUint16(p, le); p += 2;
        const nf = dv.getUint8(p++), fields = [];
        for (let i = 0; i < nf; i++) { fields.push({n: dv.getUint8(p), s: dv.getUint8(p + 1), t: dv.getUint8(p + 2)}); p += 3; }
        let dev = 0;
        if (hasDev) { const nd = dv.getUint8(p++); for (let i = 0; i < nd; i++) { dev += dv.getUint8(p + 1); p += 3; } }
        defs[local] = {le, g, fields, dev};
        continue;
      }
      const d = defs[local];
      if (!d) break;
      if ((d.g === 18 && !session) || d.g === 19 || (d.g === 20 && !(rec && rec.lat != null))) {
        const o = {};
        let q = p;
        for (const f of d.fields) { o[f.n] = rd(dv, q, f.s, f.t, d.le); q += f.s; }
        if (d.g === 18) session = o;
        else if (d.g === 19) laps.push([o[9] != null ? Math.round(o[9] / 100) / 1000 : null, o[8] != null ? Math.round(o[8] / 1000) : null, o[15]]);
        else if (o[0] != null && o[1] != null) rec = {lat: o[0], lng: o[1], ts: o[253]};
        else if (!rec) rec = {lat: null, ts: o[253]};
      }
      for (const f of d.fields) p += f.s;
      p += d.dev;
    }
    if (!session) return null;
    let lat = session[3], lng = session[4];
    if ((lat == null || lng == null) && rec && rec.lat != null) { lat = rec.lat; lng = rec.lng; }
    const t0 = session[2] != null ? session[2] : (rec && rec.ts);
    if (t0 == null) return null;
    const secs = session[8] != null ? session[8] : session[7];
    return {
      ts: t0 + FIT_EPOCH,
      lat: lat != null ? lat * SEMI : null, lng: lng != null ? lng * SEMI : null,
      sport: FIT_SPORT[session[5]] || 'other',
      s: secs != null ? Math.round(secs / 1000) : 0,
      km: session[9] != null ? Math.round(session[9] / 1000) / 100 : 0,   // cm -> km
      asc: session[22], desc: session[23], hr: session[16], hrmax: session[17], cal: session[11],
      el: session[7] != null ? Math.round(session[7] / 1000) : undefined,
      laps: laps.length > 1 ? laps : undefined
    };
  }

  /** Export Garmin (summarizedActivities.json). Détecte seul les unités (cm/m, ms/s). */
  function parseGarminJson(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return []; }
    const out = [];
    function push(o) {
      let lat = o.startLatitude, lng = o.startLongitude;
      if (lat == null || lng == null) return;
      if (Math.abs(lat) > 180 || Math.abs(lng) > 180) { lat *= SEMI; lng *= SEMI; }
      let ts = o.beginTimestamp != null ? o.beginTimestamp : (o.startTimeGmt != null ? o.startTimeGmt : o.startTimeLocal);
      if (typeof ts === 'string') ts = Date.parse(ts);
      if (typeof ts !== 'number' || !isFinite(ts)) return;
      if (ts > 1e11) ts = ts / 1000;
      let dur = o.duration != null ? o.duration : (o.movingDuration != null ? o.movingDuration : o.elapsedDuration);
      dur = (dur || 0) / 1000;                                 // export Garmin : durées en millisecondes
      let dist = o.distance || 0;
      const cm = dur && dist / dur > 30;                       // plus de 30 m/s : c'était des centimètres
      dist = cm ? dist / 100 : dist;
      const num = x => (typeof x === 'number' && isFinite(x) ? x : undefined);
      const elev = x => (num(x) === undefined ? undefined : Math.round(cm ? x / 100 : x));
      let t = o.activityType;
      t = t && typeof t === 'object' ? t.typeKey : (t || o.sportType || 'other');
      out.push({ts: Math.round(ts), lat, lng, sport: String(t).toLowerCase(), s: Math.round(dur),
        km: Math.round(dist / 10) / 100, name: o.name || null,
        asc: elev(o.elevationGain), desc: elev(o.elevationLoss),
        hr: num(o.avgHr) && Math.round(o.avgHr), hrmax: num(o.maxHr) && Math.round(o.maxHr),
        cal: num(o.calories) && Math.round(o.calories / 4.184)});   // l'export donne des kilojoules
    }
    (function walk(o) {
      if (Array.isArray(o)) return o.forEach(walk);
      if (o && typeof o === 'object') {
        if ('startLatitude' in o || 'beginTimestamp' in o || 'activityId' in o) return push(o);
        Object.values(o).forEach(walk);
      }
    })(data);
    return out;
  }

  /** GPX : premier point, durée et distance cumulée. */
  function parseGpx(text) {
    const pts = [...text.matchAll(/<trkpt[^>]*lat="([-\d.]+)"[^>]*lon="([-\d.]+)"[^>]*>([\s\S]*?)<\/trkpt>/g)];
    if (!pts.length) return null;
    const time = s => { const m = /<time>([^<]+)<\/time>/.exec(s); return m ? Date.parse(m[1]) / 1000 : null; };
    const R = Math.PI / 180;
    let km = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = [+pts[i - 1][1] * R, +pts[i - 1][2] * R], b = [+pts[i][1] * R, +pts[i][2] * R];
      const x = Math.sin((b[0] - a[0]) / 2) ** 2 + Math.cos(a[0]) * Math.cos(b[0]) * Math.sin((b[1] - a[1]) / 2) ** 2;
      km += 12742 * Math.asin(Math.sqrt(x));
    }
    const t0 = time(pts[0][3]) || time(text), t1 = time(pts[pts.length - 1][3]);
    const ty = /<type>([^<]+)<\/type>/.exec(text), nm = /<name>([^<]+)<\/name>/.exec(text);
    if (t0 == null) return null;
    return {ts: Math.round(t0), lat: +pts[0][1], lng: +pts[0][2], sport: ty ? ty[1].toLowerCase() : 'other',
      s: t1 ? Math.round(t1 - t0) : 0, km: Math.round(km * 100) / 100, name: nm ? nm[1] : null};
  }

  const api = {parseFit, parseGarminJson, parseGpx, label};
  if (typeof module !== 'undefined') module.exports = api; else root.GarminCore = api;
})(this);
