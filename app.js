/* Womo Dashboard – Live-Anbindung an Home Assistant über die WebSocket-API. */
(() => {
  "use strict";

  const CFG = window.DASHBOARD;
  const STORE_KEY = "womo-dashboard-connection";
  const NOTICE_ENTITY = "input_text.womo_hinweistext"; // Hinweise aus HA-Skripten als Toast anzeigen

  const $ = (sel) => document.querySelector(sel);
  const nf = (d) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });

  const states = {};          // entity_id -> state object
  const tileEls = new Map();  // entity_id -> [render functions]
  let mode = "off";           // off | on | demo
  let ws = null, msgId = 0, pending = new Map(), retry = 0, retryTimer = null, demoTimer = null;

  // ---------- Einstellungen ----------
  function loadConn() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || null; } catch { return null; }
  }
  function saveConn(c) {
    try { c ? localStorage.setItem(STORE_KEY, JSON.stringify(c)) : localStorage.removeItem(STORE_KEY); } catch {}
  }
  function normUrl(u) { return u.trim().replace(/\/+$/, ""); }

  // ---------- Hilfsfunktionen ----------
  const UNAVAILABLE = new Set(["unavailable", "unknown", "", undefined, null]);
  const WEATHER = {
    "clear-night": "Klare Nacht", cloudy: "Bewölkt", exceptional: "Unwetter", fog: "Nebel", hail: "Hagel",
    lightning: "Gewitter", "lightning-rainy": "Gewitter & Regen", partlycloudy: "Teils bewölkt",
    pouring: "Starkregen", rainy: "Regen", snowy: "Schnee", "snowy-rainy": "Schneeregen", sunny: "Sonnig",
    windy: "Windig", "windy-variant": "Windig & bewölkt",
  };
  const TEXT = { on: "An", off: "Aus", idle: "Frei", active: "Aktiv", paused: "Pausiert", home: "Zuhause", not_home: "Unterwegs" };

  function unitOf(s, tile) { return tile.unit ?? s?.attributes?.unit_of_measurement ?? ""; }
  function fmtVal(s, tile) {
    if (!s || UNAVAILABLE.has(s.state)) return null;
    const n = Number(s.state);
    if (s.state !== "" && Number.isFinite(n)) return nf(tile.decimals ?? (Number.isInteger(n) ? 0 : 1)).format(n);
    return TEXT[s.state] ?? s.state;
  }
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(t) { return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function watch(ids, fn) {
    for (const id of [].concat(ids)) {
      if (!tileEls.has(id)) tileEls.set(id, []);
      tileEls.get(id).push(fn);
    }
    fn();
  }
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 3500);
  }
  function confirmDlg(text) {
    return new Promise((resolve) => {
      const d = $("#confirm");
      $("#confirm-text").textContent = text;
      d.returnValue = "";
      d.addEventListener("close", () => resolve(d.returnValue === "yes"), { once: true });
      d.showModal();
    });
  }

  // ---------- Kacheln ----------
  function baseTile(tile) {
    const t = el("div", "tile" + (tile.big ? " big" : ""));
    t.append(el("div", "label", esc(tile.label)));
    return t;
  }

  const builders = {
    value(tile) {
      const t = baseTile(tile);
      const v = el("div", "val");
      t.append(v);
      watch(tile.entity, () => {
        const s = states[tile.entity];
        let text = fmtVal(s, tile);
        if (tile.entity.startsWith("timer.") && s?.state === "active" && s.attributes?.finishes_at) {
          text = "bis " + new Date(s.attributes.finishes_at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
        }
        t.classList.toggle("unavailable", text == null);
        v.innerHTML = text == null ? "nicht verfügbar" : esc(text) + (unitOf(s, tile) ? `<span class="unit">${esc(unitOf(s, tile))}</span>` : "");
      });
      return t;
    },

    gauge(tile) {
      const t = baseTile(tile);
      const v = el("div", "val");
      const bar = el("div", "bar", "<i></i>");
      t.append(v, bar);
      watch(tile.entity, () => {
        const s = states[tile.entity];
        const text = fmtVal(s, { decimals: 0 });
        const n = Math.max(0, Math.min(100, Number(s?.state)));
        t.classList.toggle("unavailable", text == null);
        t.classList.toggle("alert", text != null && tile.warnBelow != null && n < tile.warnBelow);
        t.classList.toggle("warn", text != null && tile.warnBelow != null && n >= tile.warnBelow && n < tile.warnBelow * 2);
        v.innerHTML = text == null ? "nicht verfügbar" : `${esc(text)}<span class="unit">%</span>`;
        bar.firstChild.style.width = (text == null ? 0 : n) + "%";
      });
      return t;
    },

    binary(tile) {
      const t = baseTile(tile);
      const v = el("div", "val");
      t.append(v);
      watch(tile.entity, () => {
        const s = states[tile.entity];
        const ok = s && !UNAVAILABLE.has(s.state);
        const on = s?.state === "on";
        t.classList.toggle("unavailable", !ok);
        t.classList.toggle("alert", ok && on && !!tile.alertOn);
        t.classList.toggle("good", ok && !on && !!tile.alertOn);
        v.textContent = !ok ? "nicht verfügbar" : on ? tile.on : tile.off;
      });
      return t;
    },

    toggle(tile) {
      const t = baseTile(tile);
      t.classList.add("control");
      t.tabIndex = 0;
      t.setAttribute("role", "switch");
      const row = el("div", "switch");
      const v = el("div", "val");
      row.append(v, el("span", "knob"));
      t.append(row);
      watch(tile.entity, () => {
        const s = states[tile.entity];
        const ok = s && !UNAVAILABLE.has(s.state);
        t.classList.toggle("unavailable", !ok);
        t.classList.toggle("is-on", s?.state === "on");
        t.setAttribute("aria-checked", s?.state === "on");
        v.textContent = !ok ? "nicht verfügbar" : s.state === "on" ? "An" : "Aus";
      });
      const act = async () => {
        const s = states[tile.entity];
        if (!s || UNAVAILABLE.has(s.state)) return toast(`${tile.label} ist gerade nicht erreichbar.`);
        const turnOn = s.state !== "on";
        if (tile.confirm && !(await confirmDlg(`${tile.label} wirklich ${turnOn ? "einschalten" : "ausschalten"}?`))) return;
        const domain = tile.entity.split(".")[0];
        await run(t, () => callService(domain, turnOn ? "turn_on" : "turn_off", tile.entity));
      };
      t.addEventListener("click", act);
      t.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } });
      return t;
    },

    script(tile) {
      const t = baseTile(tile);
      t.classList.add("control");
      t.tabIndex = 0;
      t.setAttribute("role", "button");
      const v = el("div", "val");
      t.append(v);
      const stateId = tile.stateEntity || tile.entity;
      watch([tile.entity, stateId], () => {
        const s = states[stateId];
        const on = s?.state === "on";
        t.classList.toggle("is-on", !!tile.stateEntity && on);
        v.textContent = tile.stateEntity ? (UNAVAILABLE.has(s?.state) ? "–" : on ? "Läuft" : "Aus") : "Starten ▸";
      });
      const act = async () => {
        if (tile.confirm && !(await confirmDlg(`„${tile.label}“ ausführen?`))) return;
        await run(t, () => callService("script", "turn_on", tile.entity));
      };
      t.addEventListener("click", act);
      t.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } });
      return t;
    },

    number(tile) {
      const t = baseTile(tile);
      const row = el("div", "stepper");
      const minus = el("button", "", "−"), plus = el("button", "", "+"), v = el("div", "val");
      minus.setAttribute("aria-label", "weniger");
      plus.setAttribute("aria-label", "mehr");
      row.append(minus, v, plus);
      t.append(row);
      let local = null, timer = null;
      const show = () => {
        const s = states[tile.entity];
        const n = local ?? Number(s?.state);
        const ok = s && Number.isFinite(n);
        t.classList.toggle("unavailable", !ok);
        const step = s?.attributes?.step ?? 1;
        const dec = String(step).includes(".") ? String(step).split(".")[1].length : 0;
        v.innerHTML = ok ? `${nf(dec).format(n)}<span class="unit">${esc(unitOf(s, tile))}</span>` : "–";
      };
      watch(tile.entity, () => { if (timer == null) local = null; show(); });
      const bump = (dir) => {
        const s = states[tile.entity];
        if (!s) return;
        const a = s.attributes || {};
        const step = a.step ?? 1;
        const cur = local ?? Number(s.state);
        local = Math.min(a.max ?? Infinity, Math.max(a.min ?? -Infinity, Math.round((cur + dir * step) / step) * step));
        show();
        clearTimeout(timer);
        timer = setTimeout(async () => {
          timer = null;
          const value = local;
          try { await callService("input_number", "set_value", tile.entity, { value }); }
          catch (e) { toast("Fehler: " + e.message); local = null; show(); }
        }, 700);
      };
      minus.addEventListener("click", () => bump(-1));
      plus.addEventListener("click", () => bump(1));
      return t;
    },

    level(tile) {
      const t = baseTile(tile);
      const wrap = el("div", "level", `
        <svg viewBox="0 0 80 80" aria-hidden="true">
          <circle class="ring" cx="40" cy="40" r="37"/>
          <circle class="ring" cx="40" cy="40" r="12" fill="none"/>
          <line class="cross" x1="3" y1="40" x2="77" y2="40"/><line class="cross" x1="40" y1="3" x2="40" y2="77"/>
          <circle class="bubble" cx="40" cy="40" r="8"/>
        </svg>`);
      const v = el("div", "label");
      t.append(wrap, v);
      const bubble = wrap.querySelector(".bubble");
      watch([tile.x, tile.y, tile.x0, tile.y0], () => {
        const [x, y, x0, y0] = [tile.x, tile.y, tile.x0, tile.y0].map((id) => Number(states[id]?.state));
        const ok = [x, y, x0, y0].every(Number.isFinite);
        t.classList.toggle("unavailable", !ok);
        if (!ok) { v.textContent = "nicht verfügbar"; return; }
        const dx = x - x0, dy = y - y0, d = Math.hypot(dx, dy);
        const k = 29 / Math.max(20, d); // max. Ausschlag im Kreis
        bubble.setAttribute("cx", 40 + Math.max(-29, Math.min(29, dx * (d > 20 ? k : 29 / 20))));
        bubble.setAttribute("cy", 40 + Math.max(-29, Math.min(29, dy * (d > 20 ? k : 29 / 20))));
        t.classList.toggle("warn", d > 3 && d <= 8);
        t.classList.toggle("alert", d > 8);
        v.textContent = d <= 3 ? "Steht gerade" : `Abweichung X ${dx > 0 ? "+" : ""}${dx}, Y ${dy > 0 ? "+" : ""}${dy}`;
      });
      return t;
    },

    weather(tile) {
      const t = baseTile(tile);
      const v = el("div", "val"), sub = el("div", "label");
      t.append(v, sub);
      watch(tile.entity, () => {
        const s = states[tile.entity];
        if (!s || UNAVAILABLE.has(s.state)) { t.classList.add("unavailable"); v.textContent = "nicht verfügbar"; sub.textContent = ""; return; }
        t.classList.remove("unavailable");
        const a = s.attributes || {};
        v.innerHTML = a.temperature != null ? `${nf(1).format(a.temperature)}<span class="unit">${esc(a.temperature_unit || "°C")}</span>` : "–";
        sub.textContent = [WEATHER[s.state] || s.state, a.humidity != null ? `${a.humidity} %` : "", a.wind_speed != null ? `Wind ${nf(0).format(a.wind_speed)} ${a.wind_speed_unit || "km/h"}` : ""]
          .filter(Boolean).join(" · ");
      });
      return t;
    },
  };

  async function run(tileEl, fn) {
    if (mode === "off") return openSettings();
    tileEl.classList.add("busy");
    try { await fn(); } catch (e) { toast("Fehler: " + e.message); }
    finally { tileEl.classList.remove("busy"); }
  }

  function render() {
    $("#title").textContent = CFG.title || "Dashboard";
    const main = $("#main"), tabs = $("#tabs");
    for (const sec of CFG.sections) {
      const s = el("section", "section");
      s.id = sec.id;
      s.append(el("h2", "", esc(sec.title)));
      const grid = el("div", "grid");
      for (const tile of sec.tiles) {
        const b = builders[tile.type];
        if (b) grid.append(b(tile));
        else console.warn("Unbekannter Kachel-Typ", tile);
      }
      s.append(grid);
      main.append(s);

      const btn = el("button", "", esc(sec.title));
      btn.addEventListener("click", () => s.scrollIntoView({ behavior: "smooth", block: "start" }));
      btn.dataset.target = sec.id;
      tabs.append(btn);
    }
    // aktiven Bereich in den Tabs markieren
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) {
        for (const b of tabs.children) b.setAttribute("aria-current", b.dataset.target === e.target.id);
      }
    }, { rootMargin: "-40% 0px -55% 0px" });
    document.querySelectorAll(".section").forEach((s) => io.observe(s));
  }

  function setState(id, s) {
    const prev = states[id];
    states[id] = s;
    if (id === NOTICE_ENTITY && prev && s && s.state && s.state !== prev.state) toast(s.state);
    for (const fn of tileEls.get(id) || []) fn();
  }
  function touchUpdated() {
    $("#updated").textContent = (mode === "demo" ? "Demo-Daten · " : "Aktualisiert ") +
      new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  function setConn(m, label) {
    mode = m;
    const c = $("#conn");
    c.dataset.state = m;
    c.textContent = label;
  }

  // ---------- WebSocket ----------
  function connect(conn) {
    stopDemo();
    disconnect();
    const url = normUrl(conn.url).replace(/^http/i, "ws") + "/api/websocket";
    setConn("off", "Verbinde …");
    try { ws = new WebSocket(url); } catch (e) { return fail("Ungültige Adresse: " + e.message); }
    const sock = ws;

    sock.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === "auth_required") sock.send(JSON.stringify({ type: "auth", access_token: conn.token }));
      else if (m.type === "auth_invalid") { fail("Token ungültig. Bitte in den Einstellungen prüfen."); sock.close(); retry = -1; }
      else if (m.type === "auth_ok") {
        retry = 0;
        setConn("on", "Live");
        hideBanner();
        send({ type: "get_states" }).then((list) => {
          for (const s of list) setState(s.entity_id, s);
          touchUpdated();
        });
        send({ type: "subscribe_events", event_type: "state_changed" }, (ev2) => {
          const d = ev2.data;
          setState(d.entity_id, d.new_state);
          if (tileEls.has(d.entity_id)) touchUpdated();
        });
      } else if (m.type === "result" || m.type === "event") {
        const p = pending.get(m.id);
        if (!p) return;
        if (m.type === "event") return p.onEvent?.(m.event);
        if (!p.onEvent) pending.delete(m.id);
        m.success ? p.resolve(m.result) : p.reject(new Error(m.error?.message || "Unbekannter Fehler"));
      }
    };
    sock.onclose = () => {
      if (sock !== ws) return;
      for (const p of pending.values()) p.reject(new Error("Verbindung getrennt"));
      pending.clear();
      if (retry < 0) return;
      const wait = Math.min(30000, 1000 * 2 ** retry++);
      setConn("off", "Getrennt");
      showBanner(`Keine Verbindung zu Home Assistant. Neuer Versuch in ${Math.round(wait / 1000)} s … <button id="b-set">Einstellungen</button>`);
      retryTimer = setTimeout(() => connect(conn), wait);
    };
  }
  function disconnect() {
    clearTimeout(retryTimer);
    if (ws) { const s = ws; ws = null; s.onclose = null; s.close(); }
    pending.clear();
  }
  function fail(msg) {
    setConn("off", "Fehler");
    showBanner(esc(msg) + ' <button id="b-set">Einstellungen</button>');
  }
  function send(msg, onEvent) {
    return new Promise((resolve, reject) => {
      if (!ws || ws.readyState !== 1) return reject(new Error("Nicht verbunden"));
      const id = ++msgId;
      pending.set(id, { resolve, reject, onEvent });
      ws.send(JSON.stringify({ id, ...msg }));
    });
  }
  function callService(domain, service, entityId, data = {}) {
    if (mode === "demo") return demoService(domain, service, entityId, data);
    return send({ type: "call_service", domain, service, service_data: data, target: { entity_id: entityId } });
  }

  // ---------- Demo-Modus ----------
  function startDemo() {
    disconnect();
    setConn("demo", "Demo");
    showBanner('Demo mit Beispielwerten. <button id="b-set">Mit Home Assistant verbinden</button>');
    const data = window.DEMO_STATES || {};
    for (const [id, s] of Object.entries(data)) setState(id, { entity_id: id, ...s });
    touchUpdated();
    clearInterval(demoTimer);
    demoTimer = setInterval(() => {
      const jitter = (id, d, digits) => {
        const s = states[id];
        if (!s) return;
        setState(id, { ...s, state: (Number(s.state) + (Math.random() - .5) * d).toFixed(digits) });
      };
      jitter("sensor.c3_7d_78_ef_3b_45_stromstarke", .2, 2);
      jitter("sensor.c0_d6_3c_5d_7d_ce_leistung", 2, 1);
      jitter("sensor.womo_innenraum_temperatur", .1, 1);
      touchUpdated();
    }, 4000);
  }
  function stopDemo() { clearInterval(demoTimer); }
  async function demoService(domain, service, id, data) {
    await new Promise((r) => setTimeout(r, 250));
    const s = states[id] || { entity_id: id, attributes: {} };
    if (service === "turn_on" && domain === "script") {
      const relay = "light.ambiente_bett_leuchte";
      if (id === "script.womo_heizung_schalten") setState(relay, { ...states[relay], state: states[relay]?.state === "on" ? "off" : "on" });
      else toast("Demo: Skript ausgeführt");
    } else if (service === "turn_on" || service === "turn_off") setState(id, { ...s, state: service === "turn_on" ? "on" : "off" });
    else if (service === "set_value") setState(id, { ...s, state: String(data.value) });
  }

  // ---------- Oberfläche ----------
  function showBanner(html) {
    const b = $("#banner");
    b.innerHTML = html;
    b.hidden = false;
    b.querySelector("#b-set")?.addEventListener("click", openSettings);
  }
  function hideBanner() { $("#banner").hidden = true; }
  function openSettings() {
    const c = loadConn() || {};
    $("#f-url").value = c.url || "";
    $("#f-token").value = c.token || "";
    $("#settings").showModal();
  }

  $("#btn-settings").addEventListener("click", openSettings);
  $("#btn-cancel").addEventListener("click", () => $("#settings").close());
  $("#btn-demo").addEventListener("click", () => { $("#settings").close(); startDemo(); });
  $("#btn-logout").addEventListener("click", () => {
    saveConn(null);
    disconnect();
    $("#settings").close();
    for (const id of Object.keys(states)) setState(id, undefined);
    setConn("off", "Getrennt");
    showBanner('Abgemeldet. <button id="b-set">Verbinden</button>');
  });
  $("#settings-form").addEventListener("submit", () => {
    const c = { url: normUrl($("#f-url").value), token: $("#f-token").value.trim() };
    saveConn(c);
    retry = 0;
    connect(c);
  });

  // Start
  render();
  const params = new URLSearchParams(location.search);
  const saved = loadConn();
  if (params.has("demo")) startDemo();
  else if (saved?.url && saved?.token) connect(saved);
  else {
    // Wird die Seite direkt aus Home Assistant (/local/) ausgeliefert, Adresse vorbelegen.
    if (location.pathname.startsWith("/local/")) $("#f-url").value = location.origin;
    startDemo();
  }
})();
