// Run: node tests/exif.test.js
const assert = require('assert');
const Exif = require('../js/exif.js');
const Risk = require('../js/risk.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n       ')); }
}

// A minimal "JPEG": SOI + EOI. Enough for container parsing.
const bareJpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xD9]);
const fakeThumb = new Uint8Array(500).map((_, i) => (i < 2 ? [0xFF, 0xD8][i] : i % 251));

const FULL = {
  make: 'DemoCam', model: 'DC-2026', software: 'DemoCam Gallery 3.1',
  dateTime: '2026:12:05 21:14:08', dateTimeOriginal: '2026:12:05 21:14:08', offsetTime: '+08:00',
  artist: 'Alex Tan', bodySerial: 'DC2026-58831', lensModel: 'DemoCam 26mm f/1.8',
  lat: 3.17932, lon: 101.70561, alt: 62.5, accuracy: 4.8, direction: 135.2, thumbnail: fakeThumb,
};
const withAll = Exif.insertIntoJpeg(bareJpeg, Exif.buildExifSegment(FULL));

console.log('Reader / writer');
test('detects formats', () => {
  assert.strictEqual(Exif.detectFormat(bareJpeg), 'jpeg');
  assert.strictEqual(Exif.detectFormat(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0, 0, 0, 0])), 'png');
  const heic = new Uint8Array(24); heic.set([...Buffer.from('ftypheic')], 4);
  assert.strictEqual(Exif.detectFormat(heic), 'heic');
});
test('round-trips every tag', () => {
  const m = Exif.read(withAll);
  assert.deepStrictEqual(m.errors, []);
  assert.strictEqual(m.tiff.ifd0.Make, 'DemoCam');
  assert.strictEqual(m.tiff.ifd0.Model, 'DC-2026');
  assert.strictEqual(m.tiff.ifd0.Artist, 'Alex Tan');
  assert.strictEqual(m.tiff.exif.DateTimeOriginal, '2026:12:05 21:14:08');
  assert.strictEqual(m.tiff.exif.BodySerialNumber, 'DC2026-58831');
  assert.strictEqual(m.tiff.exif.LensModel, 'DemoCam 26mm f/1.8');
  assert.strictEqual(m.tiff.thumbnail.length, fakeThumb.length);
  assert.deepStrictEqual([...m.tiff.thumbnail.slice(0, 10)], [...fakeThumb.slice(0, 10)]);
});
test('GPS decodes to the same coordinates', () => {
  const g = Exif.gpsOf(Exif.read(withAll));
  assert.ok(Math.abs(g.lat - FULL.lat) < 1e-5, g.lat);
  assert.ok(Math.abs(g.lon - FULL.lon) < 1e-5, g.lon);
  assert.strictEqual(Math.round(g.alt * 10), 625);
  assert.strictEqual(Math.round(g.accuracy * 10), 48);
});
test('southern / western hemisphere signs', () => {
  const g = Exif.gpsOf(Exif.read(Exif.insertIntoJpeg(bareJpeg, Exif.buildExifSegment({ lat: -33.8568, lon: -151.2153 }))));
  assert.ok(g.lat < 0 && g.lon < 0);
});
test('no metadata -> nothing found', () => {
  const m = Exif.read(bareJpeg);
  assert.strictEqual(m.tiff, null);
  assert.strictEqual(Exif.gpsOf(m), null);
});
test('garbage input does not throw', () => {
  const junk = new Uint8Array(300).map((_, i) => (i * 37) & 255); junk[0] = 0xFF; junk[1] = 0xD8;
  Exif.read(junk);
  const badTiff = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, 0x00, 0x10, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2A, 0, 0xFF, 0xFF, 0xFF, 0x7F, 0xFF, 0xD9]);
  Exif.read(badTiff);
});
test('reads EXIF inside PNG eXIf chunk', () => {
  const seg = Exif.buildExifSegment({ lat: 5.4141, lon: 100.3288 });
  const tiff = seg.slice(10);
  const chunk = new Uint8Array(12 + tiff.length);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, tiff.length); chunk.set([...Buffer.from('eXIf')], 4); chunk.set(tiff, 8);
  const png = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ...chunk]);
  assert.ok(Exif.gpsOf(Exif.read(png)));
});

test('reads EXIF inside a HEIC (meta/iinf/iloc) container', () => {
  const tiff = Exif.buildExifSegment({ make: 'Apple', model: 'iPhone', lat: 1.4927, lon: 103.7414 }).slice(10);
  const box = (type, body) => { const b = new Uint8Array(8 + body.length); new DataView(b.buffer).setUint32(0, b.length); b.set([...Buffer.from(type)], 4); b.set(body, 8); return b; };
  const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; a.forEach((x) => { o.set(x, p); p += x.length; }); return o; };
  const ftyp = box('ftyp', new Uint8Array([...Buffer.from('heic'), 0, 0, 0, 0, ...Buffer.from('mif1heic')]));
  const infe = box('infe', new Uint8Array([2, 0, 0, 0, 0, 1, 0, 0, ...Buffer.from('Exif'), 0]));
  const iinf = box('iinf', cat(new Uint8Array([0, 0, 0, 0, 0, 1]), infe));
  const payload = cat(new Uint8Array([0, 0, 0, 6]), new Uint8Array([...Buffer.from('Exif'), 0, 0]), tiff);
  const ilocBody = (off) => { const b = new Uint8Array(4 + 2 + 2 + 2 + 2 + 2 + 8); const d = new DataView(b.buffer); b[4] = 0x44; b[5] = 0x00; d.setUint16(6, 1); d.setUint16(8, 1); d.setUint16(10, 0); d.setUint16(12, 1); d.setUint32(14, off); d.setUint32(18, payload.length); return b; };
  const metaLen = (iloc) => 8 + 4 + iinf.length + iloc.length;
  const ilocLen = 8 + ilocBody(0).length;
  const mdatStart = ftyp.length + metaLen({ length: ilocLen }) + 8;
  const meta = box('meta', cat(new Uint8Array(4), iinf, box('iloc', ilocBody(mdatStart))));
  const heic = cat(ftyp, meta, box('mdat', payload));
  const m = Exif.read(heic);
  assert.strictEqual(m.format, 'heic');
  const g = Exif.gpsOf(m);
  assert.ok(g && Math.abs(g.lat - 1.4927) < 1e-4, JSON.stringify(m.errors));
  assert.strictEqual(m.tiff.ifd0.Make, 'Apple');
});

test('GPS stored only in XMP is found', () => {
  const g = Exif.gpsOf({ tiff: null, xmp: '<x:xmpmeta><rdf:Description exif:GPSLatitude="3,10.7592N" exif:GPSLongitude="101,42.3366E"/></x:xmpmeta>' });
  assert.ok(g && Math.abs(g.lat - 3.17932) < 1e-4 && Math.abs(g.lon - 101.70561) < 1e-4, JSON.stringify(g));
});
test('phone-wiped location gives a clear note', () => {
  const noGps = Exif.read(Exif.insertIntoJpeg(bareJpeg, Exif.buildExifSegment({ make: 'X', model: 'Y', dateTimeOriginal: '2026:01:01 10:00:00' })));
  assert.strictEqual(Risk.analyze(noGps).gpsNote, 'missing');
  const zeroed = Exif.read(Exif.insertIntoJpeg(bareJpeg, Exif.buildExifSegment({ make: 'X', lat: 0, lon: 0 })));
  assert.strictEqual(Risk.analyze(zeroed).gpsNote, 'wiped');
  assert.strictEqual(Risk.analyze(withAll).gpsNote, null);
});

console.log('Risk');
test('full metadata -> red with GPS first', () => {
  const r = Risk.analyze(Exif.read(withAll));
  assert.strictEqual(r.level, 'red');
  assert.strictEqual(r.findings[0].severity, 'high');
  const ids = r.findings.map((f) => f.id);
  for (const id of ['gps', 'owner', 'serial', 'time', 'device', 'software', 'thumbnail', 'altitude', 'direction']) assert.ok(ids.includes(id), id);
});
test('nearest place is offline and sensible', () => {
  const r = Risk.analyze(Exif.read(withAll));
  assert.strictEqual(r.findings.find((f) => f.id === 'gps').values.place.name, 'Kuala Lumpur');
  assert.strictEqual(Risk.nearestPlace(48.85, 2.35), null);
});
test('only time + device -> yellow', () => {
  const m = Exif.read(Exif.insertIntoJpeg(bareJpeg, Exif.buildExifSegment({ make: 'X', model: 'Y', dateTimeOriginal: '2026:01:01 10:00:00' })));
  assert.strictEqual(Risk.analyze(m).level, 'yellow');
});
test('only device -> green', () => {
  const m = Exif.read(Exif.insertIntoJpeg(bareJpeg, Exif.buildExifSegment({ make: 'X', model: 'Y' })));
  assert.strictEqual(Risk.analyze(m).level, 'green');
});
test('clean file -> green, zero findings', () => {
  const r = Risk.analyze(Exif.read(bareJpeg));
  assert.strictEqual(r.level, 'green');
  assert.strictEqual(r.count, 0);
});
test('cropped preview mismatch is high', () => {
  const r = Risk.analyze(Exif.read(withAll), { thumbMismatch: true });
  assert.strictEqual(r.findings.find((f) => f.id === 'thumbnail').severity, 'high');
});

let I18N = null;
try { I18N = require('../js/i18n.js'); } catch (e) { /* written later */ }
if (I18N) {
  console.log('Translations');
  const ids = ['gps', 'altitude', 'direction', 'thumbnail', 'owner', 'serial', 'time', 'device', 'software', 'text', 'xmp', 'iptc', 'makernote'];
  for (const lang of ['zh', 'en', 'ms']) {
    test(`${lang} complete`, () => {
      for (const k of Object.keys(I18N.ui.en)) assert.ok(I18N.ui[lang][k], 'ui.' + k);
      for (const id of ids) assert.ok(I18N.findings[lang][id] && I18N.findings[lang][id].title && I18N.findings[lang][id].why, 'findings.' + id);
    });
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
