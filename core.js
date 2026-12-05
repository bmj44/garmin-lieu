/* Lecture des données Garmin : fichiers FIT, GPX et export JSON (summarizedActivities). Aucune dépendance. */
(function (root) {
  'use strict';
  const SEMI = 180 / 2147483648, FIT_EPOCH = 631065600;
  const LABELS = {
    running: 'Course à pied', street_running: 'Course sur route', trail_running: 'Trail',
    treadmill_running: 'Tapis de course', track_running: 'Piste', ultra_run: 'Ultra-trail',
    cycling: 'Vélo', road_biking: 'Vélo de route', mountain_biking: 'VTT', gravel_cycling: 'Gravel',
    indoor_cycling: 'Vélo en salle', virtual_ride: 'Vélo virtuel', e_bike_fitness: 'Vélo électrique',
    e_bike_mountain: 'VTT électrique', cyclocross: 'Cyclo-cross',
    walking: 'Marche', casual_walking: 'Marche loisir', speed_walking: 'Marche rapide',
    hiking: 'Randonnée', mountaineering: 'Alpinisme',
    lap_swimming: 'Natation en piscine', open_water_swimming: 'Natation en eau libre', swimming: 'Natation',
    rowing: 'Aviron', indoor_rowing: 'Rameur', paddling: 'Pagaie',
    stand_up_paddleboarding: 'Paddle', kayaking: 'Kayak', canoeing: 'Canoë',
    resort_skiing: 'Ski alpin', backcountry_skiing: 'Ski de randonnée', cross_country_skiing: 'Ski de fond',
    snowboarding: 'Snowboard', snowshoeing: 'Raquettes',
    soccer: 'Football', basketball: 'Basket', tennis: 'Tennis',
    mobility: 'Mobilité', training: 'Entraînement', strength_training: 'Musculation',
    cardio_training: 'Cardio', fitness_equipment: 'Cardio', yoga: 'Yoga', other: 'Autre'
  };
  const GROUPS = {
    running: 'Course à pied', street_running: 'Course à pied', trail_running: 'Course à pied',
    treadmill_running: 'Course à pied', track_running: 'Course à pied', ultra_run: 'Course à pied',
    cycling: 'Vélo', road_biking: 'Vélo', mountain_biking: 'Vélo', gravel_cycling: 'Vélo',
    indoor_cycling: 'Vélo', virtual_ride: 'Vélo', e_bike_fitness: 'Vélo',
    e_bike_mountain: 'Vélo', cyclocross: 'Vélo',
    walking: 'Marche & Randonnée', casual_walking: 'Marche & Randonnée', speed_walking: 'Marche & Randonnée',
    hiking: 'Marche & Randonnée', mountaineering: 'Marche & Randonnée',
    lap_swimming: 'Natation', open_water_swimming: 'Natation', swimming: 'Natation',
    rowing: 'Sports nautiques', indoor_rowing: 'Sports nautiques', paddling: 'Sports nautiques',
    stand_up_paddleboarding: 'Sports nautiques', kayaking: 'Sports nautiques', canoeing: 'Sports nautiques',
    resort_skiing: 'Sports d’hiver', backcountry_skiing: 'Sports d’hiver', cross_country_skiing: 'Sports d’hiver',
    snowboarding: 'Sports d’hiver', snowshoeing: 'Sports d’hiver',
    mobility: 'Fitness & Salle', training: 'Fitness & Salle', strength_training: 'Fitness & Salle',
    cardio_training: 'Fitness & Salle', fitness_equipment: 'Fitness & Salle', yoga: 'Fitness & Salle'
  };
  const FIT_SPORT = { 0: 'other', 1: 'running', 2: 'cycling', 4: 'fitness_equipment', 5: 'swimming', 10: 'training', 11: 'walking', 15: 'rowing', 17: 'hiking' };
  const SIZE = { 0: 1, 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 10: 1, 11: 2, 12: 4 };
  const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

  const validLatLng = (lat, lng) => typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  const cleanStr = (s, max = 120) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : null;
  const normKey = k => String(k || 'other').toLowerCase().replace(/[^a-z0-9_]/g, '').replace(/_v\d+$/, '');

  function label(k) {
    k = normKey(k);
    if (Object.prototype.hasOwnProperty.call(LABELS, k)) return LABELS[k];
    if (k.includes('trail') && !k.includes('snowshoe')) return 'Trail';
    return k ? (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, ' ') : 'Autre';
  }

  function sportGroup(k) {
    k = normKey(k);
    if (Object.prototype.hasOwnProperty.call(GROUPS, k)) return GROUPS[k];
    if (k.includes('run') || k.includes('trail')) return 'Course à pied';
    if (k.includes('cycl') || k.includes('bik') || k.includes('ride')) return 'Vélo';
    if (k.includes('walk') || k.includes('hik')) return 'Marche & Randonnée';
    if (k.includes('swim')) return 'Natation';
    if (k.includes('ski') || k.includes('snow')) return 'Sports d’hiver';
    return 'Autres';
  }

  function rd(dv, p, s, t, le) {
    t &= 31;
    if (SIZE[t] !== s || p < 0 || p + s > dv.byteLength) return null;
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

  function downsampleTrack(pts, maxPts = 4000) {
    if (!Array.isArray(pts) || pts.length <= maxPts) return pts;
    const out = [];
    const stride = (pts.length - 1) / (maxPts - 1);
    for (let i = 0; i < maxPts - 1; i++) {
      out.push(pts[Math.round(i * stride)]);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function parseFit(buf) {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength < 14 || buf.byteLength > 100 * 1024 * 1024) return null;
    const dv = new DataView(buf);
    if (String.fromCharCode(dv.getUint8(8), dv.getUint8(9), dv.getUint8(10), dv.getUint8(11)) !== '.FIT') return null;
    const hs = dv.getUint8(0);
    if (hs < 12 || hs >= buf.byteLength) return null;
    const end = Math.min(hs + dv.getUint32(4, true), buf.byteLength);
    const defs = Object.create(null);
    let p = hs, session = null, rec = null, steps = 0, lastTs = null;
    const laps = [], rawTrk = [];
    const MAX_STEPS = 2000000;

    while (p < end) {
      if (++steps > MAX_STEPS) return null;
      const h = dv.getUint8(p++);
      let local, isDef = false, hasDev = false, compOff = null;
      if (h & 0x80) { local = (h >> 5) & 3; compOff = h & 31; }
      else { local = h & 15; isDef = !!(h & 0x40); hasDev = !!(h & 0x20); }
      if (isDef) {
        if (p + 5 > end) break;
        p++;
        const le = dv.getUint8(p++) === 0, g = dv.getUint16(p, le); p += 2;
        const nf = dv.getUint8(p++), fields = [];
        if (p + nf * 3 > end) break;
        for (let i = 0; i < nf; i++) {
          const s = dv.getUint8(p + 1);
          if (s === 0) return null;
          fields.push({ n: dv.getUint8(p), s, t: dv.getUint8(p + 2) });
          p += 3;
        }
        let dev = 0;
        if (hasDev) {
          if (p + 1 > end) break;
          const nd = dv.getUint8(p++);
          if (p + nd * 3 > end) break;
          for (let i = 0; i < nd; i++) { dev += dv.getUint8(p + 1); p += 3; }
        }
        defs[local] = { le, g, fields, dev };
        continue;
      }
      const d = defs[local];
      if (!d) break;
      const recSize = d.fields.reduce((acc, f) => acc + f.s, 0) + d.dev;
      if (recSize <= 0 || p + recSize > end) break;

      if (d.g === 18 || d.g === 19 || d.g === 20) {
        const o = Object.create(null);
        let q = p;
        for (const f of d.fields) { o[f.n] = rd(dv, q, f.s, f.t, d.le); q += f.s; }
        let recTs = typeof o[253] === 'number' ? o[253] : null;
        if (recTs == null && compOff != null && typeof lastTs === 'number') {
          const delta = (compOff - (lastTs & 31) + 32) & 31;
          recTs = lastTs + delta;
        }
        if (typeof recTs === 'number') lastTs = recTs;

        if (d.g === 18 && !session) {
          session = o;
        } else if (d.g === 19 && laps.length < 500) {
          laps.push([o[9] != null ? Math.round(o[9] / 100) / 1000 : null, o[8] != null ? Math.round(o[8] / 1000) : null, o[15]]);
        } else if (d.g === 20) {
          if (o[0] != null && o[1] != null) {
            const pLat = Math.round(o[0] * SEMI * 1e6) / 1e6;
            const pLng = Math.round(o[1] * SEMI * 1e6) / 1e6;
            const alt = typeof o[2] === 'number' ? Math.round(((o[2] / 5) - 500) * 10) / 10 : null;
            const pTs = typeof recTs === 'number' ? recTs + FIT_EPOCH : null;
            if (validLatLng(pLat, pLng) && rawTrk.length < 15000) {
              rawTrk.push([pLat, pLng, alt, pTs]);
            }
            if (!(rec && rec.lat != null)) rec = { lat: o[0], lng: o[1], ts: recTs };
          } else if (!rec) {
            rec = { lat: null, ts: recTs };
          }
        }
      }
      p += recSize;
    }
    if (!session) return null;
    let rawLat = session[3], rawLng = session[4];
    if ((rawLat == null || rawLng == null) && rec && rec.lat != null) { rawLat = rec.lat; rawLng = rec.lng; }
    const t0 = session[2] != null ? session[2] : (rec && rec.ts);
    if (t0 == null || typeof t0 !== 'number') return null;
    const lat = rawLat != null ? rawLat * SEMI : null;
    const lng = rawLng != null ? rawLng * SEMI : null;
    if (!validLatLng(lat, lng)) return null;
    const secs = session[8] != null ? session[8] : session[7];
    let sport = FIT_SPORT[session[5]] || 'other';
    if (sport === 'running' && session[6] === 1) sport = 'treadmill_running';
    else if (sport === 'running' && session[6] === 2) sport = 'trail_running';
    else if (sport === 'running' && session[6] === 3) sport = 'track_running';
    else if (sport === 'cycling' && session[6] === 6) sport = 'indoor_cycling';
    else if (sport === 'cycling' && session[6] === 7) sport = 'road_biking';
    else if (sport === 'cycling' && session[6] === 8) sport = 'mountain_biking';
    else if (sport === 'cycling' && session[6] === 46) sport = 'gravel_cycling';
    return {
      ts: t0 + FIT_EPOCH,
      lat, lng,
      sport,
      s: secs != null ? Math.max(0, Math.round(secs / 1000)) : 0,
      km: session[9] != null ? Math.max(0, Math.round(session[9] / 1000) / 100) : 0,
      asc: session[22], desc: session[23], hr: session[16], hrmax: session[17], cal: session[11],
      el: session[7] != null ? Math.max(0, Math.round(session[7] / 1000)) : undefined,
      laps: laps.length > 1 ? laps : undefined,
      trk: rawTrk.length > 1 ? downsampleTrack(rawTrk, 4000) : undefined
    };
  }

  function parseGarminJson(text) {
    if (typeof text !== 'string' || text.length > 80 * 1024 * 1024) return [];
    let data;
    try { data = JSON.parse(text); } catch { return []; }
    const out = [];
    const seen = new WeakSet();

    function push(o) {
      let lat = o.startLatitude, lng = o.startLongitude;
      if (typeof lat !== 'number' || typeof lng !== 'number') return;
      if (Math.abs(lat) > 180 || Math.abs(lng) > 180) { lat *= SEMI; lng *= SEMI; }
      if (!validLatLng(lat, lng)) return;
      let ts = o.beginTimestamp != null ? o.beginTimestamp : (o.startTimeGmt != null ? o.startTimeGmt : o.startTimeLocal);
      if (typeof ts === 'string') ts = Date.parse(ts);
      if (typeof ts !== 'number' || !Number.isFinite(ts)) return;
      if (ts > 1e11) ts = ts / 1000;
      let dur = o.duration != null ? o.duration : (o.movingDuration != null ? o.movingDuration : o.elapsedDuration);
      dur = (typeof dur === 'number' && Number.isFinite(dur) ? dur : 0) / 1000;
      let dist = typeof o.distance === 'number' && Number.isFinite(o.distance) ? o.distance : 0;
      const cm = dur > 0 && dist / dur > 30;
      dist = cm ? dist / 100 : dist;
      const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
      const elev = x => (num(x) === undefined ? undefined : Math.round(cm ? x / 100 : x));
      let t = o.activityType;
      t = t && typeof t === 'object' ? t.typeKey : (t || o.sportType || 'other');
      out.push({
        ts: Math.round(ts), lat, lng,
        sport: cleanStr(String(t).toLowerCase(), 60) || 'other',
        s: Math.max(0, Math.round(dur)),
        km: Math.max(0, Math.round(dist / 10) / 100),
        name: cleanStr(o.name, 140),
        asc: elev(o.elevationGain), desc: elev(o.elevationLoss),
        hr: num(o.avgHr) && Math.round(o.avgHr),
        hrmax: num(o.maxHr) && Math.round(o.maxHr),
        cal: num(o.calories) && Math.round(o.calories / 4.184)
      });
    }

    (function walk(o, depth) {
      if (!o || typeof o !== 'object' || depth > 20 || seen.has(o)) return;
      seen.add(o);
      if (Array.isArray(o)) { for (const item of o) walk(item, depth + 1); return; }
      if ('startLatitude' in o || 'beginTimestamp' in o || 'activityId' in o) { push(o); return; }
      for (const k of Object.keys(o)) {
        if (!FORBIDDEN_KEYS.has(k)) walk(o[k], depth + 1);
      }
    })(data, 0);
    return out;
  }

  function parseGpx(text) {
    if (typeof text !== 'string' || text.length > 50 * 1024 * 1024 || typeof DOMParser === 'undefined') return null;
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) return null;
    let pts = [...doc.getElementsByTagName('trkpt')];
    if (!pts.length) pts = [...doc.getElementsByTagName('rtept')];
    if (!pts.length) return null;

    const coords = [];
    for (const pt of pts) {
      const lat = Number(pt.getAttribute('lat'));
      const lng = Number(pt.getAttribute('lon'));
      if (validLatLng(lat, lng)) coords.push({ pt, lat, lng });
    }
    if (!coords.length) return null;

    const getTime = el => {
      const tEl = el ? el.getElementsByTagName('time')[0] : null;
      if (!tEl || !tEl.textContent) return null;
      const ms = Date.parse(tEl.textContent.trim());
      return Number.isFinite(ms) ? ms / 1000 : null;
    };

    const R = Math.PI / 180;
    let km = 0;
    for (let i = 1; i < coords.length; i++) {
      const a = [coords[i - 1].lat * R, coords[i - 1].lng * R];
      const b = [coords[i].lat * R, coords[i].lng * R];
      const x = Math.sin((b[0] - a[0]) / 2) ** 2 + Math.cos(a[0]) * Math.cos(b[0]) * Math.sin((b[1] - a[1]) / 2) ** 2;
      km += 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
    }

    const t0 = getTime(coords[0].pt) || getTime(doc.documentElement);
    const t1 = getTime(coords[coords.length - 1].pt);
    if (t0 == null) return null;

    const trk = doc.getElementsByTagName('trk')[0] || doc.documentElement;
    const tyEl = trk.getElementsByTagName('type')[0];
    const nmEl = trk.getElementsByTagName('name')[0];

    const allTrkPts = coords.map(c => {
      const eleEl = c.pt.getElementsByTagName('ele')[0];
      const eleNum = eleEl && eleEl.textContent ? Number(eleEl.textContent.trim()) : NaN;
      const ele = Number.isFinite(eleNum) ? Math.round(eleNum * 10) / 10 : null;
      const ptTs = getTime(c.pt);
      return [
        Math.round(c.lat * 1e6) / 1e6,
        Math.round(c.lng * 1e6) / 1e6,
        ele,
        ptTs != null ? Math.round(ptTs) : null
      ];
    });
    const trkPts = downsampleTrack(allTrkPts, 4000);

    return {
      ts: Math.round(t0),
      lat: coords[0].lat,
      lng: coords[0].lng,
      sport: tyEl ? (cleanStr(tyEl.textContent.toLowerCase(), 60) || 'other') : 'other',
      s: t1 && t1 >= t0 ? Math.round(t1 - t0) : 0,
      km: Math.round(km * 100) / 100,
      name: nmEl ? cleanStr(nmEl.textContent, 140) : null,
      trk: trkPts.length > 1 ? trkPts : undefined
    };
  }

  function escapeXml(s) {
    return String(s || '').replace(/[<>&'"]/g, ch => ({
      '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;'
    }[ch]));
  }

  function normalizePoint(p) {
    if (Array.isArray(p) && validLatLng(p[0], p[1])) {
      return [
        Math.round(p[0] * 1e6) / 1e6,
        Math.round(p[1] * 1e6) / 1e6,
        typeof p[2] === 'number' && Number.isFinite(p[2]) ? p[2] : null,
        typeof p[3] === 'number' && Number.isFinite(p[3]) && p[3] > 0 ? p[3] : null
      ];
    }
    if (p && typeof p === 'object') {
      const lat = typeof p.lat === 'number' ? p.lat : (typeof p.latitude === 'number' ? p.latitude : null);
      const lng = typeof p.lng === 'number' ? p.lng : (typeof p.lon === 'number' ? p.lon : (typeof p.longitude === 'number' ? p.longitude : null));
      if (validLatLng(lat, lng)) {
        const ele = typeof p.ele === 'number' && Number.isFinite(p.ele) ? p.ele : (typeof p.alt === 'number' && Number.isFinite(p.alt) ? p.alt : null);
        const ts = typeof p.ts === 'number' && Number.isFinite(p.ts) && p.ts > 0 ? p.ts : (typeof p.time === 'number' && Number.isFinite(p.time) && p.time > 0 ? p.time : null);
        return [Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6, ele, ts];
      }
    }
    return null;
  }

  function buildGpx(act) {
    if (!act || !validLatLng(act.lat, act.lng)) return null;
    const title = cleanStr(act.n || label(act.t), 120) || 'Trace Garmin';
    const sportLbl = cleanStr(label(act.t), 60) || 'other';
    const isoStart = act.ts ? new Date(act.ts * 1000).toISOString() : new Date().toISOString();
    const rawList = Array.isArray(act.trk) && act.trk.length > 0
      ? act.trk
      : (Array.isArray(act.track) && act.track.length > 0 ? act.track : null);

    const pts = [];
    if (rawList) {
      for (const item of rawList) {
        const np = normalizePoint(item);
        if (np) pts.push(np);
      }
    }
    if (!pts.length) {
      pts.push([
        Math.round(act.lat * 1e6) / 1e6,
        Math.round(act.lng * 1e6) / 1e6,
        typeof act.ele === 'number' && Number.isFinite(act.ele) ? act.ele : null,
        act.ts || null
      ]);
    }

    const trkptLines = pts.map(p => {
      const parts = [`      <trkpt lat="${p[0]}" lon="${p[1]}">`];
      if (typeof p[2] === 'number' && Number.isFinite(p[2])) {
        parts.push(`        <ele>${p[2]}</ele>`);
      }
      if (typeof p[3] === 'number' && Number.isFinite(p[3]) && p[3] > 0) {
        parts.push(`        <time>${new Date(p[3] * 1000).toISOString()}</time>`);
      }
      parts.push('      </trkpt>');
      return parts.join('\n');
    });

    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="Mes sorties par lieu" xmlns="http://www.topografix.com/GPX/1/1">',
      '  <metadata>',
      `    <name>${escapeXml(title)}</name>`,
      `    <time>${escapeXml(isoStart)}</time>`,
      '  </metadata>',
      '  <trk>',
      `    <name>${escapeXml(title)}</name>`,
      `    <type>${escapeXml(sportLbl)}</type>`,
      '    <trkseg>',
      trkptLines.join('\n'),
      '    </trkseg>',
      '  </trk>',
      '</gpx>'
    ].join('\n');
  }

  const api = Object.freeze({ parseFit, parseGarminJson, parseGpx, buildGpx, label, sportGroup });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GarminCore = api;
})(this);
