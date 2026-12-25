// sky-tracker-v2.js: time/location sky rotation + phone pointing for Aladin Lite v3
// Usage: A.init.then(() => { const aladin = A.aladin('#aladin-lite-div', {...}); initSkyTracker(aladin); });
function initSkyTracker(aladin) {
  const D = Math.PI / 180;
  let rotSign = 0; // detected from the map on the first draw
  aladin.setFrame('ICRS'); // the roll angle is measured from equatorial north
  const sin = a => Math.sin(a * D), cos = a => Math.cos(a * D);
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const wrap = a => ((a % 360) + 360) % 360;
  let lat = null, lon = null, offset = 0, speed = 1, simTime = Date.now(), last = Date.now();
  let locked = null, gyro = false, dragging = false, raw = null, iosOffset = null, yawFix = 0, lastDraw = 0;

  const jd = () => simTime / 86400000 + 2440587.5;
  const lst = () => wrap(280.46061837 + 360.98564736629 * (jd() - 2451545) + lon);
  // local axes in East-North-Up: meridian/equator point, west, celestial pole
  const axes = () => [[0, -sin(lat), cos(lat)], [-1, 0, 0], [0, cos(lat), sin(lat)]];

  // Precession between J2000 (Aladin) and the current date (sign: +1 to date, -1 back)
  function precess(ra, dec, sign) {
    const y = (jd() - 2451545) / 365.25 * sign;
    const t = Math.tan(Math.max(-85, Math.min(85, dec)) * D);
    return [wrap(ra + y * (3.075 + 1.336 * sin(ra) * t) * 15 / 3600),
            dec + y * 20.04 * cos(ra) / 3600];
  }
  function enuToSky(v) {
    const [m, w, p] = axes();
    const H = Math.atan2(dot(v, w), dot(v, m)) / D;
    const dec = Math.asin(Math.max(-1, Math.min(1, dot(v, p)))) / D;
    return precess(wrap(lst() - H), dec, -1);
  }
  function skyToEnu(ra0, dec0) {
    const [ra, dec] = precess(ra0, dec0, 1), H = lst() - ra, [m, w, p] = axes();
    return [0, 1, 2].map(i => cos(dec)*cos(H)*m[i] + cos(dec)*sin(H)*w[i] + sin(dec)*p[i]);
  }
  // Move the view to direction v, rolled so that `up` points to the top of the screen
  function show(v, up) {
    const [ra1, d1] = enuToSky(v);
    const n = v.map((x, i) => x + 0.01 * up[i]), len = Math.hypot(...n);
    const [ra2, d2] = enuToSky(n.map(x => x / len));
    const pa = Math.atan2(sin(ra2 - ra1) * cos(d2),
      cos(d1) * sin(d2) - sin(d1) * cos(d2) * cos(ra2 - ra1)) / D;
    aladin.gotoRaDec(ra1, d1);
    if (!rotSign) { // turn the map by 30 degrees and see which way north moved
      aladin.setRotation(30);
      const step = d1 < 89 ? 0.01 : -0.01;
      const c = aladin.world2pix(ra1, d1), north = aladin.world2pix(ra1, d1 + step);
      if (c && north) rotSign = (north[0] - c[0]) * Math.sign(step) > 0 ? 1 : -1;
    }
    aladin.setRotation((rotSign || 1) * pa);
    const alt = Math.asin(Math.max(-1, Math.min(1, v[2]))) / D;
    const az = wrap(Math.atan2(v[0], v[1]) / D);
    info.textContent = `Az ${az.toFixed(1)}°  Alt ${alt.toFixed(1)}°${alt < 0 ? ' (below horizon)' : ''}`;
  }

  // ---- UI ----
  const ui = document.createElement('div');
  ui.style.cssText = 'position:fixed;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:1000;display:flex;flex-wrap:wrap;gap:6px;padding:8px;border-radius:10px;background:rgba(10,14,28,.85);color:#fff;font:14px system-ui';
  ui.innerHTML = `<input type="datetime-local" data-k="time">
    <button data-k="now">Now</button>
    <select data-k="speed"><option value="0">Pause</option><option value="1" selected>1×</option>
      <option value="60">60×</option><option value="600">600×</option></select>
    <input data-k="lat" type="number" step="any" placeholder="Latitude" style="width:90px">
    <input data-k="lon" type="number" step="any" placeholder="Longitude" style="width:90px">
    <button data-k="gps">Use my location</button>
    <button data-k="gyro">Point with phone</button>
    <button data-k="sync">Sync to target</button>
    <span data-k="info">Set your location to start</span>`;
  document.body.appendChild(ui);
  const el = k => ui.querySelector(`[data-k="${k}"]`), info = el('info');

  el('time').onchange = e => { if (e.target.value) { simTime = new Date(e.target.value).getTime(); speed = 0; el('speed').value = '0'; } };
  el('now').onclick = () => { simTime = Date.now(); speed = 1; el('speed').value = '1'; };
  el('speed').onchange = e => { speed = +e.target.value; };
  el('lat').onchange = el('lon').onchange = () => {
    if (el('lat').value === '' || el('lon').value === '') return;
    lat = +el('lat').value; lon = +el('lon').value; capture();
  };
  el('gps').onclick = () => navigator.geolocation.getCurrentPosition(p => {
    el('lat').value = p.coords.latitude.toFixed(4);
    el('lon').value = p.coords.longitude.toFixed(4);
    el('lat').onchange();
  }, () => { info.textContent = 'Location blocked. Type latitude and longitude.'; });

  // Remember where in the local sky you are looking, so it turns with time
  function capture() { if (lat !== null) locked = skyToEnu(...aladin.getRaDec()); }
  const box = aladin.aladinDiv || document.getElementById('aladin-lite-div');
  box.addEventListener('pointerdown', () => { dragging = true; });
  window.addEventListener('pointerup', () => { if (dragging) { dragging = false; capture(); } });
  box.addEventListener('wheel', () => capture());

  // ---- Gyroscope ----
  function onOrient(e) {
    if (e.alpha === null) return;
    if (e.webkitCompassHeading !== undefined) { // iOS: alpha is relative, so tie it to the compass
      if (Math.abs(e.beta) < 60) iosOffset = (360 - e.webkitCompassHeading) - e.alpha;
      if (iosOffset === null) { info.textContent = 'Hold the phone flatter for a moment'; return; }
      raw = [e.alpha + iosOffset, e.beta, e.gamma];
    } else if (e.absolute) raw = [e.alpha, e.beta, e.gamma];
  }
  function pointing() {
    const [a0, b, g] = raw, a = a0 + yawFix;
    const x = [cos(a)*cos(g) - sin(a)*sin(b)*sin(g), cos(g)*sin(a) + cos(a)*sin(b)*sin(g), -cos(b)*sin(g)];
    const y = [-cos(b)*sin(a), cos(a)*cos(b), sin(b)];
    const v = [-(cos(a)*sin(g) + cos(g)*sin(a)*sin(b)), -(sin(a)*sin(g) - cos(a)*cos(g)*sin(b)), -cos(b)*cos(g)];
    const s = screen.orientation ? screen.orientation.angle : (window.orientation || 0);
    return { v, up: x.map((xi, i) => xi * sin(s) + y[i] * cos(s)) };
  }
  el('gyro').onclick = async () => {
    if (lat === null) { info.textContent = 'Set your location first'; return; }
    const name = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    if (gyro) {
      gyro = false; window.removeEventListener(name, onOrient);
      el('gyro').textContent = 'Point with phone'; capture(); return;
    }
    if (window.DeviceOrientationEvent?.requestPermission &&
        await DeviceOrientationEvent.requestPermission() !== 'granted') {
      info.textContent = 'Motion access was denied'; return;
    }
    gyro = true; raw = null; window.addEventListener(name, onOrient);
    el('gyro').textContent = 'Stop pointing';
  };
  // Compass fix: aim the phone at a known object, search it on the map, then tap Sync
  el('sync').onclick = () => {
    if (!gyro || !raw) { info.textContent = 'Start pointing first'; return; }
    const t = skyToEnu(...aladin.getRaDec()), v = pointing().v;
    yawFix += (Math.atan2(t[1], t[0]) - Math.atan2(v[1], v[0])) / D;
    syncing = false; el('sync').textContent = 'Sync to target';
  };
  // While you pick the target, freeze the gyro so the search is not overwritten
  let syncing = false;
  const doSync = el('sync').onclick;
  el('sync').onclick = () => {
    if (!syncing && gyro) { syncing = true; el('sync').textContent = 'Aim, search, tap again'; return; }
    doSync();
  };

  // ---- Virtual ground ----
  const ground = document.createElement('canvas');
  ground.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5';
  if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
  box.appendChild(ground);
  const g2 = ground.getContext('2d');
  let showGround = true, lastGround = 0;
  const toggle = document.createElement('button');
  toggle.textContent = 'Hide ground';
  toggle.onclick = () => { showGround = !showGround; toggle.textContent = showGround ? 'Hide ground' : 'Show ground'; };
  ui.insertBefore(toggle, info);

  // Skyline height in degrees for each azimuth: rolling hills plus small treetops.
  // Set both parts to 0 for a flat, true horizon.
  function skyline(az) {
    const hills = 1.8 + sin(az * 3 + 40) + 0.6 * sin(az * 7) + 0.3 * sin(az * 17 + 90);
    const trees = Math.max(0, sin(az * 5 + 20)) * Math.abs(sin(az * 97)) * 1.5;
    return hills + trees;
  }
  function drawGround(t) {
    requestAnimationFrame(drawGround);
    if (t - lastGround < 60) return;
    lastGround = t;
    const W = box.clientWidth, H = box.clientHeight, S = 4; // S = pixels per sample
    ground.width = Math.ceil(W / S); ground.height = Math.ceil(H / S);
    if (!showGround || lat === null) return;
    const img = g2.createImageData(ground.width, ground.height);
    for (let j = 0; j < ground.height; j++) {
      for (let i = 0; i < ground.width; i++) {
        const c = aladin.pix2world((i + 0.5) * S, (j + 0.5) * S);
        if (!c || !isFinite(c[0])) continue;
        const v = skyToEnu(c[0], c[1]);
        const alt = Math.asin(Math.max(-1, Math.min(1, v[2]))) / D;
        if (alt > 6) continue;
        const depth = skyline(Math.atan2(v[0], v[1]) / D) - alt;
        if (depth <= 0) continue;
        const shade = Math.max(0.35, 1 - depth / 40);
        img.data.set([22 * shade, 34 * shade, 28 * shade, 235], (j * ground.width + i) * 4);
      }
    }
    g2.putImageData(img, 0, 0);
    g2.font = 'bold 7px system-ui'; g2.textAlign = 'center'; g2.fillStyle = '#ffd27a';
    ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].forEach((name, k) => {
      const v = [sin(k * 45), cos(k * 45), 0];
      const p = aladin.world2pix(...enuToSky(v));
      if (p) g2.fillText(name, p[0] / S, p[1] / S + 6);
    });
  }
  requestAnimationFrame(drawGround);

  // ---- Loop ----
  let smooth = null;
  function tick() {
    requestAnimationFrame(tick);
    const now = Date.now(); simTime += (now - last) * speed; last = now;
    if (now - lastDraw < (gyro ? 50 : 500) || lat === null || dragging) return;
    lastDraw = now;
    if (document.activeElement !== el('time'))
      el('time').value = new Date(simTime - new Date(simTime).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    if (gyro) {
      if (!raw || syncing) return;
      const p = pointing();
      const mix = (o, n) => { const r = o.map((x, i) => x * 0.75 + n[i] * 0.25), l = Math.hypot(...r); return r.map(x => x / l); };
      smooth = smooth ? { v: mix(smooth.v, p.v), up: mix(smooth.up, p.up) } : p;
      show(smooth.v, smooth.up);
    } else {
      if (!locked) capture();
      // "up" is toward the zenith, like a horizon view
      const up = [0, 1, 2].map(i => (i === 2 ? 1 : 0) - locked[2] * locked[i]);
      const l = Math.hypot(...up) || 1;
      show(locked, up.map(x => x / l));
    }
  }
  tick();
  el('gps').onclick(); // ask for location as soon as the app opens
}
