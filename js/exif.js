/*
 * Before You Post — tiny metadata reader/writer. No dependencies.
 * Reads EXIF (JPEG APP1, PNG eXIf, WebP EXIF), XMP, IPTC and comments.
 * Works in the browser (window.Exif) and in Node (require).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Exif = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TAGS = {
    ifd: {
      0x010E: 'ImageDescription', 0x010F: 'Make', 0x0110: 'Model', 0x0112: 'Orientation',
      0x0131: 'Software', 0x0132: 'DateTime', 0x013B: 'Artist', 0x8298: 'Copyright',
      0x0201: 'ThumbnailOffset', 0x0202: 'ThumbnailLength',
      0x9C9B: 'XPTitle', 0x9C9C: 'XPComment', 0x9C9D: 'XPAuthor', 0x9C9E: 'XPKeywords', 0x9C9F: 'XPSubject',
      0x8769: 'ExifIFDPointer', 0x8825: 'GPSInfoPointer',
    },
    exif: {
      0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0x9010: 'OffsetTime', 0x9011: 'OffsetTimeOriginal',
      0x927C: 'MakerNote', 0x9286: 'UserComment', 0xA420: 'ImageUniqueID', 0xA430: 'CameraOwnerName',
      0xA431: 'BodySerialNumber', 0xA433: 'LensMake', 0xA434: 'LensModel', 0xA435: 'LensSerialNumber',
    },
    gps: {
      0x00: 'GPSVersionID', 0x01: 'GPSLatitudeRef', 0x02: 'GPSLatitude', 0x03: 'GPSLongitudeRef', 0x04: 'GPSLongitude',
      0x05: 'GPSAltitudeRef', 0x06: 'GPSAltitude', 0x07: 'GPSTimeStamp', 0x0C: 'GPSSpeedRef', 0x0D: 'GPSSpeed',
      0x10: 'GPSImgDirectionRef', 0x11: 'GPSImgDirection', 0x1D: 'GPSDateStamp', 0x1F: 'GPSHPositioningError',
    },
  };
  const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

  const ascii = (u8, s, e) => { let out = ''; for (let i = s; i < e; i++) out += String.fromCharCode(u8[i]); return out; };
  const utf8 = (u8) => (typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null)?.decode(u8) ?? ascii(u8, 0, u8.length);

  // ---------- TIFF / EXIF ----------
  function parseTiff(u8, start, end) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const bo = ascii(u8, start, start + 2);
    if (bo !== 'II' && bo !== 'MM') throw new Error('bad TIFF header');
    const le = bo === 'II';
    const u16 = (o) => dv.getUint16(start + o, le);
    const u32 = (o) => dv.getUint32(start + o, le);
    const i32 = (o) => dv.getInt32(start + o, le);
    const len = end - start;
    const inBounds = (o, n) => o >= 0 && o + n <= len;
    const visited = new Set();

    function readValue(type, count, valOff) {
      const size = (TYPE_SIZE[type] || 1) * count;
      const off = size > 4 ? u32(valOff) : valOff;
      if (!inBounds(off, size)) return undefined;
      const abs = start + off;
      switch (type) {
        case 2: { let s = ascii(u8, abs, abs + count); return s.replace(/\0+$/, '').trim(); }
        case 3: { const a = []; for (let i = 0; i < count; i++) a.push(u16(off + i * 2)); return count === 1 ? a[0] : a; }
        case 4: { const a = []; for (let i = 0; i < count; i++) a.push(u32(off + i * 4)); return count === 1 ? a[0] : a; }
        case 9: { const a = []; for (let i = 0; i < count; i++) a.push(i32(off + i * 4)); return count === 1 ? a[0] : a; }
        case 5: case 10: {
          const a = [];
          for (let i = 0; i < count; i++) {
            const n = type === 5 ? u32(off + i * 8) : i32(off + i * 8);
            const d = type === 5 ? u32(off + i * 8 + 4) : i32(off + i * 8 + 4);
            a.push(d ? n / d : 0);
          }
          return count === 1 ? a[0] : a;
        }
        default: return u8.slice(abs, abs + size); // BYTE / UNDEFINED
      }
    }

    function readIFD(off, names) {
      const out = {};
      if (!off || visited.has(off) || !inBounds(off, 2)) return { tags: out, next: 0 };
      visited.add(off);
      const n = u16(off);
      if (!inBounds(off + 2, n * 12 + 4)) return { tags: out, next: 0 };
      for (let i = 0; i < n; i++) {
        const e = off + 2 + i * 12;
        const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
        if (!TYPE_SIZE[type] || count > 1e6) continue;
        const name = names[tag];
        if (!name) continue;
        if (name === 'MakerNote') { out.MakerNote = count; continue; } // only keep its size
        const v = readValue(type, count, e + 8);
        if (v !== undefined) out[name] = v;
      }
      return { tags: out, next: u32(off + 2 + n * 12) };
    }

    const ifd0 = readIFD(u32(4), TAGS.ifd);
    const res = { ifd0: ifd0.tags, exif: {}, gps: {}, ifd1: {}, thumbnail: null };
    if (ifd0.tags.ExifIFDPointer) res.exif = readIFD(ifd0.tags.ExifIFDPointer, TAGS.exif).tags;
    if (ifd0.tags.GPSInfoPointer) res.gps = readIFD(ifd0.tags.GPSInfoPointer, TAGS.gps).tags;
    if (ifd0.next) {
      res.ifd1 = readIFD(ifd0.next, TAGS.ifd).tags;
      const to = res.ifd1.ThumbnailOffset, tl = res.ifd1.ThumbnailLength;
      if (to && tl && inBounds(to, tl)) res.thumbnail = u8.slice(start + to, start + to + tl);
    }
    delete res.ifd0.ExifIFDPointer; delete res.ifd0.GPSInfoPointer;
    return res;
  }

  // ---------- containers ----------
  function detectFormat(u8) {
    if (u8[0] === 0xFF && u8[1] === 0xD8) return 'jpeg';
    if (u8[0] === 0x89 && ascii(u8, 1, 4) === 'PNG') return 'png';
    if (ascii(u8, 0, 4) === 'RIFF' && ascii(u8, 8, 12) === 'WEBP') return 'webp';
    if (ascii(u8, 4, 8) === 'ftyp' && /heic|heix|hevc|heif|mif1|msf1|avif/.test(ascii(u8, 8, 24))) return 'heic';
    if (ascii(u8, 0, 3) === 'GIF') return 'gif';
    return 'unknown';
  }

  function read(input) {
    const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
    const meta = { format: detectFormat(u8), tiff: null, xmp: null, iptc: false, comments: [], errors: [] };
    const takeTiff = (s, e) => {
      try { meta.tiff = parseTiff(u8, s, e); } catch (err) { meta.errors.push(String(err.message || err)); }
    };

    if (meta.format === 'jpeg') {
      let p = 2;
      while (p + 4 <= u8.length) {
        if (u8[p] !== 0xFF) break;
        const marker = u8[p + 1];
        if (marker === 0xD8 || (marker >= 0xD0 && marker <= 0xD7) || marker === 0x01) { p += 2; continue; }
        if (marker === 0xDA || marker === 0xD9) break; // start of image data
        const len = (u8[p + 2] << 8) | u8[p + 3];
        const s = p + 4, e = p + 2 + len;
        if (e > u8.length) break;
        if (marker === 0xE1) {
          if (ascii(u8, s, s + 6) === 'Exif\0\0') { if (!meta.tiff) takeTiff(s + 6, e); }
          else if (ascii(u8, s, s + 28) === 'http://ns.adobe.com/xap/1.0/') meta.xmp = utf8(u8.slice(s + 29, e));
        } else if (marker === 0xED) {
          meta.iptc = true;
        } else if (marker === 0xFE) {
          const c = utf8(u8.slice(s, e)).trim();
          if (c) meta.comments.push(c);
        }
        p = e;
      }
    } else if (meta.format === 'png') {
      let p = 8;
      while (p + 12 <= u8.length) {
        const len = ((u8[p] << 24) >>> 0) + (u8[p + 1] << 16) + (u8[p + 2] << 8) + u8[p + 3];
        const type = ascii(u8, p + 4, p + 8);
        const s = p + 8, e = s + len;
        if (e > u8.length) break;
        if (type === 'eXIf') takeTiff(s, e);
        else if (type === 'tEXt' || type === 'iTXt') {
          const txt = ascii(u8, s, e);
          const key = txt.split('\0')[0];
          if (/xmp/i.test(key)) meta.xmp = utf8(u8.slice(s, e));
          else if (key) meta.comments.push(txt.replace(/\0+/g, ': ').slice(0, 200));
        }
        if (type === 'IEND') break;
        p = e + 4;
      }
    } else if (meta.format === 'heic') {
      try { readHeic(u8, takeTiff); } catch (err) { meta.errors.push('heic: ' + (err.message || err)); }
    } else if (meta.format === 'webp') {
      let p = 12;
      while (p + 8 <= u8.length) {
        const type = ascii(u8, p, p + 4);
        const len = u8[p + 4] | (u8[p + 5] << 8) | (u8[p + 6] << 16) | (u8[p + 7] << 24);
        const s = p + 8, e = s + len;
        if (e > u8.length) break;
        if (type === 'EXIF') takeTiff(ascii(u8, s, s + 6) === 'Exif\0\0' ? s + 6 : s, e);
        else if (type === 'XMP ') meta.xmp = utf8(u8.slice(s, e));
        p = e + (len & 1);
      }
    }
    return meta;
  }

  // ---------- HEIC / HEIF (iPhone originals): find the 'Exif' item via meta/iinf/iloc ----------
  function readHeic(u8, takeTiff) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const boxes = (start, end) => {
      const out = [];
      let p = start;
      while (p + 8 <= end) {
        let size = dv.getUint32(p); const type = ascii(u8, p + 4, p + 8); let hdr = 8;
        if (size === 1) { size = Number(dv.getBigUint64(p + 8)); hdr = 16; }
        else if (size === 0) size = end - p;
        if (size < hdr || p + size > end) break;
        out.push({ type, start: p, body: p + hdr, end: p + size });
        p += size;
      }
      return out;
    };
    const metaBox = boxes(0, u8.length).find((b) => b.type === 'meta');
    if (!metaBox) return;
    const kids = boxes(metaBox.body + 4, metaBox.end); // meta is a FullBox
    const iinf = kids.find((b) => b.type === 'iinf');
    const iloc = kids.find((b) => b.type === 'iloc');
    if (!iinf || !iloc) return;

    // item id of type 'Exif'
    const iv = u8[iinf.body];
    const entriesAt = iinf.body + 4 + (iv === 0 ? 2 : 4);
    let exifId = null;
    for (const infe of boxes(entriesAt, iinf.end)) {
      if (infe.type !== 'infe') continue;
      const v = u8[infe.body];
      if (v < 2) continue;
      let q = infe.body + 4;
      const id = v === 2 ? dv.getUint16(q) : dv.getUint32(q); q += v === 2 ? 2 : 4;
      q += 2; // protection index
      if (ascii(u8, q, q + 4) === 'Exif') { exifId = id; break; }
    }
    if (exifId === null) return;

    // where that item's bytes live
    const v = u8[iloc.body];
    let q = iloc.body + 4;
    const offSize = u8[q] >> 4, lenSize = u8[q] & 15, baseSize = u8[q + 1] >> 4, idxSize = v === 1 || v === 2 ? u8[q + 1] & 15 : 0;
    q += 2;
    const readN = (n) => { let x = 0; for (let i = 0; i < n; i++) x = x * 256 + u8[q + i]; q += n; return x; };
    const count = v < 2 ? readN(2) : readN(4);
    for (let i = 0; i < count; i++) {
      const id = v < 2 ? readN(2) : readN(4);
      if (v === 1 || v === 2) readN(2); // construction method
      readN(2); // data reference index
      const base = readN(baseSize);
      const extents = readN(2);
      let first = null;
      for (let k = 0; k < extents; k++) {
        if (idxSize) readN(idxSize);
        const off = readN(offSize), len = readN(lenSize);
        if (first === null) first = { off: base + off, len };
      }
      if (id === exifId && first) {
        const s = first.off;
        if (s + 4 > u8.length) return;
        const tiffAt = s + 4 + dv.getUint32(s); // 4-byte header offset, usually skips "Exif\0\0"
        takeTiff(tiffAt, Math.min(u8.length, s + first.len));
        return;
      }
    }
  }

  // ---------- helpers for readers ----------
  // XMP stores GPS as "3,10.7592N" (deg,min.decimal) or "3,10,45.5N" (deg,min,sec).
  function xmpCoord(xmp, name) {
    const m = new RegExp(`exif:${name}(?:="|>)\\s*([\\d.]+),([\\d.]+)(?:,([\\d.]+))?\\s*([NSEW])`, 'i').exec(xmp);
    if (!m) return null;
    let v = +m[1] + +m[2] / 60 + (m[3] ? +m[3] / 3600 : 0);
    if (/[SW]/i.test(m[4])) v = -v;
    return v;
  }

  function gpsOf(meta) {
    const g = meta.tiff && meta.tiff.gps;
    if ((!g || !Array.isArray(g.GPSLatitude) || !Array.isArray(g.GPSLongitude)) && meta.xmp) {
      const lat = xmpCoord(meta.xmp, 'GPSLatitude'), lon = xmpCoord(meta.xmp, 'GPSLongitude');
      if (lat !== null && lon !== null && !(lat === 0 && lon === 0)) return { lat, lon, source: 'xmp' };
    }
    if (!g || !Array.isArray(g.GPSLatitude) || !Array.isArray(g.GPSLongitude)) return null;
    const dms = (a) => a[0] + (a[1] || 0) / 60 + (a[2] || 0) / 3600;
    let lat = dms(g.GPSLatitude), lon = dms(g.GPSLongitude);
    if (/S/i.test(g.GPSLatitudeRef || '')) lat = -lat;
    if (/W/i.test(g.GPSLongitudeRef || '')) lon = -lon;
    if (!isFinite(lat) || !isFinite(lon) || (lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    const out = { lat, lon };
    if (typeof g.GPSAltitude === 'number') out.alt = g.GPSAltitudeRef === 1 || (g.GPSAltitudeRef && g.GPSAltitudeRef[0] === 1) ? -g.GPSAltitude : g.GPSAltitude;
    if (typeof g.GPSHPositioningError === 'number') out.accuracy = g.GPSHPositioningError;
    if (typeof g.GPSImgDirection === 'number') out.direction = g.GPSImgDirection;
    return out;
  }

  // XP* tags are UCS-2 little-endian byte arrays.
  function xpString(v) {
    if (typeof v === 'string') return v;
    if (!v || !v.length) return '';
    let s = '';
    for (let i = 0; i + 1 < v.length; i += 2) { const c = v[i] | (v[i + 1] << 8); if (!c) break; s += String.fromCharCode(c); }
    return s.trim();
  }
  // UserComment: 8-byte charset header then text.
  function userComment(v) {
    if (typeof v === 'string') return v;
    if (!v || v.length <= 8) return '';
    return ascii(v, 8, v.length).replace(/\0+/g, '').trim();
  }

  // ---------- writer (used for the demo photo and for tests) ----------
  // opts: { make, model, software, dateTime, dateTimeOriginal, offsetTime, artist, ownerName, bodySerial,
  //         lensModel, lat, lon, alt, accuracy, direction, thumbnail (Uint8Array JPEG) }
  function buildExifSegment(o) {
    const enc = new TextEncoder();
    const A = (s) => ({ type: 2, bytes: [...enc.encode(String(s)), 0] });
    const S = (n) => ({ type: 3, shorts: [n] });
    const L = (n) => ({ type: 4, longs: [n] });
    const R = (arr) => ({ type: 5, rats: arr });
    const B = (arr) => ({ type: 1, bytes: arr });
    const dmsRat = (x) => {
      x = Math.abs(x);
      const d = Math.floor(x), mf = (x - d) * 60, m = Math.floor(mf), s = Math.round((mf - m) * 60 * 10000);
      return [[d, 1], [m, 1], [s, 10000]];
    };

    const ifd0 = [], exif = [], gps = [], ifd1 = [];
    if (o.make) ifd0.push([0x010F, A(o.make)]);
    if (o.model) ifd0.push([0x0110, A(o.model)]);
    ifd0.push([0x0112, S(1)]);
    if (o.software) ifd0.push([0x0131, A(o.software)]);
    if (o.dateTime) ifd0.push([0x0132, A(o.dateTime)]);
    if (o.artist) ifd0.push([0x013B, A(o.artist)]);
    const hasExif = o.dateTimeOriginal || o.ownerName || o.bodySerial || o.lensModel || o.offsetTime;
    const hasGps = typeof o.lat === 'number' && typeof o.lon === 'number';
    if (hasExif) ifd0.push([0x8769, L(0)]);
    if (hasGps) ifd0.push([0x8825, L(0)]);
    if (o.dateTimeOriginal) exif.push([0x9003, A(o.dateTimeOriginal)]);
    if (o.offsetTime) exif.push([0x9011, A(o.offsetTime)]);
    if (o.ownerName) exif.push([0xA430, A(o.ownerName)]);
    if (o.bodySerial) exif.push([0xA431, A(o.bodySerial)]);
    if (o.lensModel) exif.push([0xA434, A(o.lensModel)]);
    if (hasGps) {
      gps.push([0x00, B([2, 3, 0, 0])]);
      gps.push([0x01, A(o.lat >= 0 ? 'N' : 'S')]);
      gps.push([0x02, R(dmsRat(o.lat))]);
      gps.push([0x03, A(o.lon >= 0 ? 'E' : 'W')]);
      gps.push([0x04, R(dmsRat(o.lon))]);
      if (typeof o.alt === 'number') { gps.push([0x05, B([o.alt < 0 ? 1 : 0])]); gps.push([0x06, R([[Math.round(Math.abs(o.alt) * 100), 100]])]); }
      if (typeof o.direction === 'number') { gps.push([0x10, A('T')]); gps.push([0x11, R([[Math.round(o.direction * 100), 100]])]); }
      if (typeof o.accuracy === 'number') gps.push([0x1F, R([[Math.round(o.accuracy * 100), 100]])]);
    }
    if (o.thumbnail) { ifd1.push([0x0103, S(6)]); ifd1.push([0x0201, L(0)]); ifd1.push([0x0202, L(o.thumbnail.length)]); }

    const valBytes = (v) => {
      if (v.bytes) return v.bytes.length;
      if (v.shorts) return v.shorts.length * 2;
      if (v.longs) return v.longs.length * 4;
      return v.rats.length * 8;
    };
    const count = (v) => (v.bytes ? v.bytes.length : v.shorts ? v.shorts.length : v.longs ? v.longs.length : v.rats.length);
    const sizeOf = (entries) => {
      let data = 0;
      for (const [, v] of entries) { const b = valBytes(v); if (b > 4) data += b + (b & 1); }
      return 2 + entries.length * 12 + 4 + data;
    };
    [ifd0, exif, gps, ifd1].forEach((e) => e.sort((a, b) => a[0] - b[0]));

    let off = 8;
    const pos = {};
    pos.ifd0 = off; off += sizeOf(ifd0);
    if (exif.length) { pos.exif = off; off += sizeOf(exif); }
    if (gps.length) { pos.gps = off; off += sizeOf(gps); }
    if (ifd1.length) { pos.ifd1 = off; off += sizeOf(ifd1); }
    const thumbAt = off;
    const total = off + (o.thumbnail ? o.thumbnail.length : 0);

    const set = (entries, tag, n) => { const e = entries.find((x) => x[0] === tag); if (e) e[1].longs = [n]; };
    set(ifd0, 0x8769, pos.exif); set(ifd0, 0x8825, pos.gps); set(ifd1, 0x0201, thumbAt);

    const buf = new Uint8Array(total);
    const dv = new DataView(buf.buffer);
    buf.set([0x49, 0x49, 0x2A, 0x00]); dv.setUint32(4, 8, true);

    const writeIFD = (entries, at, next) => {
      dv.setUint16(at, entries.length, true);
      let data = at + 2 + entries.length * 12 + 4;
      entries.forEach(([tag, v], i) => {
        const e = at + 2 + i * 12;
        dv.setUint16(e, tag, true); dv.setUint16(e + 2, v.type, true); dv.setUint32(e + 4, count(v), true);
        const b = valBytes(v);
        let w = b > 4 ? data : e + 8;
        if (b > 4) { dv.setUint32(e + 8, data, true); data += b + (b & 1); }
        if (v.bytes) v.bytes.forEach((x, k) => { buf[w + k] = x; });
        else if (v.shorts) v.shorts.forEach((x, k) => dv.setUint16(w + k * 2, x, true));
        else if (v.longs) v.longs.forEach((x, k) => dv.setUint32(w + k * 4, x, true));
        else v.rats.forEach(([n, d], k) => { dv.setUint32(w + k * 8, n, true); dv.setUint32(w + k * 8 + 4, d, true); });
      });
      dv.setUint32(at + 2 + entries.length * 12, next || 0, true);
    };
    writeIFD(ifd0, pos.ifd0, pos.ifd1);
    if (pos.exif) writeIFD(exif, pos.exif, 0);
    if (pos.gps) writeIFD(gps, pos.gps, 0);
    if (pos.ifd1) writeIFD(ifd1, pos.ifd1, 0);
    if (o.thumbnail) buf.set(o.thumbnail, thumbAt);

    const segLen = 2 + 6 + buf.length;
    if (segLen > 0xFFFF) throw new Error('EXIF too large');
    const seg = new Uint8Array(2 + segLen);
    seg.set([0xFF, 0xE1, segLen >> 8, segLen & 0xFF, 0x45, 0x78, 0x69, 0x66, 0, 0]);
    seg.set(buf, 10);
    return seg;
  }

  // Put an EXIF segment right after the JPEG SOI marker.
  function insertIntoJpeg(jpeg, seg) {
    const out = new Uint8Array(jpeg.length + seg.length);
    out.set(jpeg.subarray(0, 2), 0);
    out.set(seg, 2);
    out.set(jpeg.subarray(2), 2 + seg.length);
    return out;
  }

  return { read, gpsOf, xpString, userComment, buildExifSegment, insertIntoJpeg, detectFormat };
});
