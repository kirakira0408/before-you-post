/*
 * Before You Post — turn raw metadata into findings a normal person understands.
 * Pure functions; browser (window.Risk) and Node (require).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./exif.js'));
  else root.Risk = factory(root.Exif);
})(typeof self !== 'undefined' ? self : this, function (Exif) {
  'use strict';

  // Approximate town centres for an offline "near ..." hint (no network needed).
  const PLACES = [
    ['Kuala Lumpur', 3.1478, 101.6953], ['Petaling Jaya', 3.1073, 101.6067], ['Shah Alam', 3.0733, 101.5185],
    ['Subang Jaya', 3.0567, 101.5851], ['Klang', 3.0449, 101.4456], ['Cheras', 3.0858, 101.7452],
    ['Ampang', 3.1500, 101.7616], ['Puchong', 3.0333, 101.6167], ['Kajang', 2.9935, 101.7871],
    ['Cyberjaya', 2.9213, 101.6559], ['Putrajaya', 2.9264, 101.6964], ['Seremban', 2.7297, 101.9381],
    ['Rawang', 3.3213, 101.5767], ['Selayang', 3.2550, 101.6500], ['Gombak', 3.2531, 101.7019],
    ['Melaka', 2.1896, 102.2501], ['Johor Bahru', 1.4927, 103.7414], ['Iskandar Puteri', 1.4260, 103.6460],
    ['Batu Pahat', 1.8548, 102.9325], ['Muar', 2.0442, 102.5689], ['Kluang', 2.0251, 103.3328],
    ['Ipoh', 4.5975, 101.0901], ['Taiping', 4.8500, 100.7333], ['George Town', 5.4141, 100.3288],
    ['Butterworth', 5.3991, 100.3638], ['Bayan Lepas', 5.2945, 100.2593], ['Sungai Petani', 5.6470, 100.4877],
    ['Alor Setar', 6.1248, 100.3678], ['Kangar', 6.4414, 100.1986], ['Kota Bharu', 6.1254, 102.2381],
    ['Kuala Terengganu', 5.3302, 103.1408], ['Kuantan', 3.8077, 103.3260], ['Temerloh', 3.4500, 102.4167],
    ['Kota Kinabalu', 5.9804, 116.0735], ['Sandakan', 5.8402, 118.1179], ['Tawau', 4.2448, 117.8912],
    ['Kuching', 1.5535, 110.3593], ['Miri', 4.3995, 113.9914], ['Sibu', 2.2870, 111.8305],
    ['Bintulu', 3.1667, 113.0333], ['Labuan', 5.2831, 115.2308], ['Singapore', 1.3521, 103.8198],
  ];

  function distanceKm(a, b, c, d) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (c - a) * rad, dLon = (d - b) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }

  function nearestPlace(lat, lon) {
    let best = null;
    for (const [name, a, b] of PLACES) {
      const km = distanceKm(lat, lon, a, b);
      if (!best || km < best.km) best = { name, km };
    }
    return best && best.km <= 60 ? { name: best.name, km: Math.round(best.km * 10) / 10 } : null;
  }

  const first = (...vals) => vals.find((v) => typeof v === 'string' && v.trim()) || null;

  // EXIF date "2026:12:05 21:14:08" -> "2026-12-05 21:14"
  function prettyDate(s) {
    const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})/.exec(s || '');
    return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : s;
  }

  const SEVERITY = { high: 3, medium: 2, low: 1 };

  /**
   * analyze(meta, opts?) -> { level, findings: [{ id, severity, values }], count }
   * opts.thumbMismatch = true when the hidden preview's shape differs from the photo
   * (the app checks this after decoding both) — it may show parts that were cropped out.
   */
  function analyze(meta, opts) {
    const t = (meta && meta.tiff) || { ifd0: {}, exif: {}, gps: {}, ifd1: {} };
    const i0 = t.ifd0 || {}, ex = t.exif || {};
    const findings = [];
    const add = (id, severity, values) => findings.push({ id, severity, values: values || {} });

    const gps = Exif.gpsOf(meta);
    if (gps) {
      add('gps', 'high', {
        lat: gps.lat.toFixed(5), lon: gps.lon.toFixed(5),
        accuracy: gps.accuracy ? Math.round(gps.accuracy) : null,
        place: nearestPlace(gps.lat, gps.lon),
        mapUrl: `https://www.google.com/maps?q=${gps.lat.toFixed(6)},${gps.lon.toFixed(6)}`,
      });
      if (typeof gps.alt === 'number') add('altitude', 'low', { alt: Math.round(gps.alt) });
      if (typeof gps.direction === 'number') add('direction', 'low', { deg: Math.round(gps.direction) });
    }

    if (meta && meta.tiff && meta.tiff.thumbnail && meta.tiff.thumbnail.length > 100) {
      const mismatch = !!(opts && opts.thumbMismatch);
      add('thumbnail', mismatch ? 'high' : 'medium', { bytes: meta.tiff.thumbnail.length, mismatch });
    }

    const owner = first(i0.Artist, ex.CameraOwnerName, Exif.xpString(i0.XPAuthor), i0.Copyright);
    if (owner) add('owner', 'high', { name: owner });

    const serial = first(ex.BodySerialNumber, ex.LensSerialNumber, ex.ImageUniqueID);
    if (serial) add('serial', 'medium', { serial });

    const when = first(ex.DateTimeOriginal, ex.DateTimeDigitized, i0.DateTime);
    if (when) add('time', 'medium', { when: prettyDate(when), tz: first(ex.OffsetTimeOriginal, ex.OffsetTime) });

    const device = [first(i0.Make), first(i0.Model)].filter(Boolean);
    if (device.length) {
      const make = device[0], model = device[1] || '';
      add('device', 'low', { device: model.toLowerCase().startsWith(make.toLowerCase()) ? model : device.join(' '), lens: first(ex.LensModel) });
    }

    if (first(i0.Software)) add('software', 'low', { software: i0.Software });

    const texts = [i0.ImageDescription, Exif.xpString(i0.XPComment), Exif.xpString(i0.XPTitle), Exif.xpString(i0.XPSubject),
      Exif.xpString(i0.XPKeywords), Exif.userComment(ex.UserComment), ...((meta && meta.comments) || [])]
      .filter((s) => typeof s === 'string' && s.trim() && !/^(ASCII|UNICODE)?$/.test(s.trim()));
    if (texts.length) add('text', 'medium', { text: texts.join(' | ').slice(0, 160) });

    if (meta && meta.xmp) {
      const locationInXmp = /(GPSLatitude|photoshop:City|Iptc4xmpCore:Location|exif:GPS)/i.test(meta.xmp);
      add('xmp', locationInXmp ? 'high' : 'low', { location: locationInXmp });
    }
    if (meta && meta.iptc) add('iptc', 'low', {});
    if (ex.MakerNote) add('makernote', 'low', { bytes: ex.MakerNote });

    findings.sort((a, b) => SEVERITY[b.severity] - SEVERITY[a.severity]);
    const top = findings.length ? findings[0].severity : null;
    const level = top === 'high' ? 'red' : top === 'medium' ? 'yellow' : 'green';

    // Why is there no location? Phones often strip or zero it when a photo is picked for upload.
    let gpsNote = null;
    if (!gps) {
      const g = t.gps || {};
      if (Object.keys(g).length) gpsNote = 'wiped';                 // GPS block exists but is empty / zeroed
      else if (Object.keys(i0).length || Object.keys(ex).length) gpsNote = 'missing'; // other EXIF kept, location removed
    }
    return { level, findings, count: findings.length, gpsNote };
  }

  return { analyze, nearestPlace, distanceKm, prettyDate };
});
