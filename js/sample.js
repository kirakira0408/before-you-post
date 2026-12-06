/*
 * Before You Post — builds the demo photos in the browser (no image files needed).
 * All data is fictional: "Alex Tan", the serial number and house "No. 23" are made up;
 * the GPS point is a public park (Taman Tasik Titiwangsa, Kuala Lumpur).
 */
(function () {
  'use strict';

  const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Living room: door + house number plate on the left, sofa for sale on the right.
  function drawRoom() {
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 900;
    const g = c.getContext('2d');

    // wall + floor
    let grad = g.createLinearGradient(0, 0, 0, 640);
    grad.addColorStop(0, '#efe6d6'); grad.addColorStop(1, '#e3d6c0');
    g.fillStyle = grad; g.fillRect(0, 0, 1200, 640);
    grad = g.createLinearGradient(0, 640, 0, 900);
    grad.addColorStop(0, '#b4875a'); grad.addColorStop(1, '#8f6640');
    g.fillStyle = grad; g.fillRect(0, 640, 1200, 260);
    g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 2;
    for (let x = -200; x < 1400; x += 120) { g.beginPath(); g.moveTo(x, 640); g.lineTo(x - 140, 900); g.stroke(); }

    // front door (open to the corridor)
    g.fillStyle = '#7a4b2a'; g.fillRect(70, 170, 230, 470);
    g.fillStyle = '#8c5a35'; g.fillRect(90, 190, 190, 200); g.fillRect(90, 410, 190, 210);
    g.fillStyle = '#d9b44a'; g.beginPath(); g.arc(270, 420, 10, 0, Math.PI * 2); g.fill();

    // house number plate (this is what the cropped photo hides, but the hidden preview keeps)
    g.fillStyle = '#1f3b57'; rr(g, 60, 40, 250, 110, 12); g.fill();
    g.fillStyle = '#ffffff'; g.font = 'bold 82px system-ui, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('23', 185, 85);
    g.font = '600 20px system-ui, Arial, sans-serif';
    g.fillText('JALAN MAWAR 5', 185, 132);

    // window
    g.fillStyle = '#ffffff'; g.fillRect(760, 60, 330, 230);
    grad = g.createLinearGradient(0, 70, 0, 280);
    grad.addColorStop(0, '#9fd3f5'); grad.addColorStop(1, '#d9f0ff');
    g.fillStyle = grad; g.fillRect(775, 75, 300, 200);
    g.fillStyle = '#ffffff'; g.fillRect(920, 75, 10, 200); g.fillRect(775, 170, 300, 10);
    g.fillStyle = '#8fb98a'; g.beginPath(); g.ellipse(840, 268, 70, 30, 0, Math.PI, 0); g.fill();

    // plant
    g.fillStyle = '#c96f45'; rr(g, 1110, 540, 70, 100, 8); g.fill();
    g.fillStyle = '#3f8f5a';
    for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(1145 + Math.cos(i) * 30, 500 - i * 12, 18, 42, i * 0.5 - 1.5, 0, Math.PI * 2); g.fill(); }

    // sofa
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(770, 790, 360, 30, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2f7f86'; rr(g, 470, 420, 600, 210, 40); g.fill();            // back
    g.fillStyle = '#3a939b'; rr(g, 440, 560, 660, 170, 36); g.fill();            // seat
    g.fillStyle = '#2b737a'; rr(g, 410, 500, 110, 250, 40); g.fill(); rr(g, 1020, 500, 110, 250, 40); g.fill(); // arms
    g.fillStyle = '#45a5ad'; rr(g, 530, 470, 230, 130, 30); g.fill(); rr(g, 780, 470, 230, 130, 30); g.fill(); // cushions
    g.fillStyle = '#4b3423'; g.fillRect(460, 745, 22, 40); g.fillRect(1060, 745, 22, 40);
    // price tag
    g.save(); g.translate(860, 655); g.rotate(-0.12);
    g.fillStyle = '#fff7c2'; rr(g, -70, -32, 140, 64, 8); g.fill();
    g.fillStyle = '#c0392b'; g.font = 'bold 34px system-ui, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('RM350', 0, 2); g.restore();
    return c;
  }

  function drawGarden() {
    const c = document.createElement('canvas');
    c.width = 1000; c.height = 750;
    const g = c.getContext('2d');
    let grad = g.createLinearGradient(0, 0, 0, 500);
    grad.addColorStop(0, '#7cc4f2'); grad.addColorStop(1, '#d8f0ff');
    g.fillStyle = grad; g.fillRect(0, 0, 1000, 750);
    g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(820, 130, 60, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#6fb36b'; g.beginPath(); g.ellipse(250, 620, 520, 220, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#4f9a57'; g.beginPath(); g.ellipse(800, 680, 520, 230, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#6b4a2f'; g.fillRect(470, 330, 36, 190);
    g.fillStyle = '#2f7d46'; g.beginPath(); g.arc(488, 300, 110, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ff7aa8';
    for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(120 + i * 60, 640 + Math.sin(i) * 25, 9, 0, Math.PI * 2); g.fill(); }
    return c;
  }

  async function risky() {
    const room = drawRoom();
    // The seller crops to the sofa only...
    const crop = document.createElement('canvas');
    crop.width = 840; crop.height = 540;
    crop.getContext('2d').drawImage(room, 360, 330, 840, 540, 0, 0, 840, 540);
    // ...but the phone stored a preview of the ORIGINAL, uncropped photo.
    const th = document.createElement('canvas');
    th.width = 240; th.height = 180;
    th.getContext('2d').drawImage(room, 0, 0, 240, 180);

    const main = new Uint8Array(await (await toBlob(crop, 'image/jpeg', 0.9)).arrayBuffer());
    const thumb = new Uint8Array(await (await toBlob(th, 'image/jpeg', 0.75)).arrayBuffer());
    const seg = Exif.buildExifSegment({
      make: 'DemoCam', model: 'DC-2026 Phone', software: 'DemoCam Gallery 3.1',
      dateTime: '2026:12:05 21:14:08', dateTimeOriginal: '2026:12:05 21:14:08', offsetTime: '+08:00',
      artist: 'Alex Tan', bodySerial: 'DC2026-58831',
      lat: 3.17932, lon: 101.70561, alt: 62, accuracy: 4.8, direction: 135, thumbnail: thumb,
    });
    const bytes = Exif.insertIntoJpeg(main, seg);
    return new File([bytes], 'sofa-for-sale.jpg', { type: 'image/jpeg' });
  }

  async function clean() {
    const blob = await toBlob(drawGarden(), 'image/jpeg', 0.9);
    return new File([blob], 'garden.jpg', { type: 'image/jpeg' });
  }

  window.Sample = { risky, clean };
})();
