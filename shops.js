"use strict";
/* B&M: a log of the record shops you've visited, grouped by city, with notes and a map of each city.
   Saved in this browser only (localStorage "wall.shops"), so a phone and a computer keep separate logs.
   Pins come from OpenStreetMap's Nominatim (the shop's address, or its name, in its city); drag a pin to fix it. */
const Shops = (() => {
  const KEY = "wall.shops";
  // shops logged before Notes existed kept "sells" and "vibe" apart; they're folded into notes as they load
  const load = () => {
    let list; try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
    let moved = false;
    for (const s of list) if ("sells" in s || "vibe" in s){
      s.notes = [s.notes, s.sells, s.vibe].filter(Boolean).join("\n\n"); delete s.sells; delete s.vibe; moved = true;
    }
    if (moved) save(list);
    return list;
  };
  const save = list => localStorage.setItem(KEY, JSON.stringify(list));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const shut = new Set(JSON.parse(localStorage.getItem("wall.shops.shut") || "[]"));
  let root, editing = null, q = "", sure = false; // editing: a shop's id, "new", or null

  function form(s){
    s = s || { city: load()[0]?.city || "" };
    const cities = [...new Set(load().map(x => x.city).filter(Boolean))].sort();
    return `<form id="shopForm" autocomplete="off">
      <label>Shop<input name="name" required value="${esc(s.name)}" placeholder="Name of the shop"></label>
      <label>City<input name="city" required list="shopCities" value="${esc(s.city)}" placeholder="City"></label>
      <datalist id="shopCities">${cities.map(c => `<option value="${esc(c)}">`).join("")}</datalist>
      <label>Neighbourhood<input name="area" value="${esc(s.area)}" placeholder="Optional"></label>
      <label>Visited<input name="visited" type="date" value="${esc(s.visited)}"></label>
      <label class="wide">Address<input name="address" value="${esc(s.address)}" placeholder="Optional, puts the pin in the right spot"></label>
      <label class="wide">Notes<textarea name="notes" placeholder="What they sell, the vibe, prices, crates worth digging…">${esc(s.notes)}</textarea></label>
      <div class="acts">
        ${s.id ? `<button type="button" class="sbtn bad" data-act="del">${sure ? "Tap again to delete" : "Delete"}</button>` : ""}
        <button type="button" class="sbtn" data-act="cancel">Cancel</button>
        <button type="submit" class="sbtn go">${s.id ? "Save" : "Add shop"}</button>
      </div></form>`;
  }

  function card(s){
    const meta = [s.area, s.visited && new Date(s.visited + "T12:00").toLocaleDateString(undefined, { month: "short", year: "numeric" })].filter(Boolean).join(" · ");
    return `<div class="shop" data-id="${esc(s.id)}"><h3>${esc(s.name)}</h3>${meta ? `<div class="meta">${esc(meta)}</div>` : ""}
      ${s.notes ? `<p>${esc(s.notes)}</p>` : ""}${s.lat == null && s.geo === "none" ? `<div class="nopin">Couldn't find it on the map. Add an address to place it.</div>` : ""}</div>`;
  }

  function render(){
    root = root || document.getElementById("shops");
    const all = load(), t = q.trim().toLowerCase();
    const list = t ? all.filter(s => [s.name, s.city, s.area, s.address, s.notes].join(" ").toLowerCase().includes(t)) : all;
    const byCity = {};
    for (const s of list) (byCity[s.city || "Somewhere"] ||= []).push(s);
    const cities = Object.keys(byCity).sort((a, b) => a.localeCompare(b));
    const head = `<div class="shead"><input id="shopQ" type="search" placeholder="Search shops, cities, genres…" value="${esc(q)}">
      <button class="sbtn go" data-act="new">Add shop</button></div>`;
    const body = cities.map(c => {
      const shops = byCity[c].sort((a, b) => a.name.localeCompare(b.name));
      return `<section class="city${shut.has(c) && !t ? " shut" : ""}" data-city="${esc(c)}"><h2>${esc(c)} <small>${shops.length} shop${shops.length > 1 ? "s" : ""}</small></h2>
        <div class="smap" data-city="${esc(c)}"></div>
        ${shops.map(s => editing === s.id ? form(s) : card(s)).join("")}</section>`;
    }).join("");
    root.innerHTML = head + (editing === "new" ? form() : "") +
      (body || `<p class="snone">${all.length ? "No shops match" : "No shops logged yet. Add the first one you've been to."}</p>`);
    const f = root.querySelector("#shopForm");
    if (f) f.querySelector("input[name=name]").focus({ preventScroll: true });
    drawMaps(byCity);
    locate();
  }

  /* ---------- maps: Leaflet is fetched the first time B&M opens ---------- */
  let leaflet = null, maps = [];
  function loadLeaflet(){
    return leaflet ||= new Promise((ok, no) => {
      const css = document.createElement("link");
      css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.append(css);
      const js = document.createElement("script");
      js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      js.onload = () => ok(window.L); js.onerror = () => { leaflet = null; no(new Error("map didn't load")); };
      document.head.append(js);
    });
  }
  const pin = () => L.divIcon({ className: "spin", iconSize: [14, 14], iconAnchor: [7, 7] });
  async function drawMaps(byCity){
    for (const m of maps) m.remove(); maps = [];
    const boxes = [...root.querySelectorAll(".smap")];
    if (!boxes.length) return;
    try { await loadLeaflet(); } catch { for (const b of boxes) b.classList.add("hidden"); return; }
    if (!document.contains(boxes[0])) return; // redrawn while Leaflet was loading
    for (const box of boxes){
      const shops = (byCity[box.dataset.city] || []).filter(s => s.lat != null);
      if (!shops.length){ box.classList.add("hidden"); continue; }
      const map = L.map(box, { scrollWheelZoom: false, attributionControl: true });
      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", { maxZoom: 19, subdomains: "abcd",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>' }).addTo(map);
      const pts = [];
      for (const s of shops){
        const m = L.marker([s.lat, s.lon], { icon: pin(), draggable: true, title: s.name }).addTo(map)
          .bindTooltip(esc(s.name), { direction: "top", offset: [0, -8], className: "stip" });
        m.on("click", () => { const c = root.querySelector(`.shop[data-id="${CSS.escape(s.id)}"]`); c?.scrollIntoView({ behavior: "smooth", block: "center" }); c?.classList.add("flash"); setTimeout(() => c?.classList.remove("flash"), 900); });
        // dragging a pin moves where that shop sits, for when the address search got it wrong
        m.on("dragend", () => { const p = m.getLatLng(), list = load(), x = list.find(y => y.id === s.id); if (x){ x.lat = p.lat; x.lon = p.lng; x.geo = "moved"; save(list); } });
        pts.push([s.lat, s.lon]);
      }
      pts.length > 1 ? map.fitBounds(pts, { padding: [30, 30], maxZoom: 16 }) : map.setView(pts[0], 15);
      maps.push(map);
    }
  }

  /* ---------- finding shops on the map, one at a time (Nominatim allows one request a second) ---------- */
  let locating = false;
  const geoKey = s => [s.name, s.address, s.area, s.city].join("|");
  async function geocode(q){
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(q), { headers: { "Accept-Language": "en" } });
    if (!r.ok) throw new Error("geocode " + r.status);
    const [hit] = await r.json();
    return hit ? { lat: +hit.lat, lon: +hit.lon } : null;
  }
  async function locate(){
    if (locating) return; locating = true;
    try {
      for (;;){
        const s = load().find(x => x.geoFor !== geoKey(x));
        if (!s) break;
        const tries = [s.address && [s.name, s.address, s.city], s.address && [s.address, s.city], [s.name, s.area, s.city], [s.name, s.city]]
          .filter(Boolean).map(a => a.filter(Boolean).join(", "));
        let hit = null;
        for (const q of [...new Set(tries)]){ hit = await geocode(q); await new Promise(r => setTimeout(r, 1100)); if (hit) break; }
        const list = load(), x = list.find(y => y.id === s.id);
        if (!x) continue;
        if (hit) Object.assign(x, hit, { geo: "found" }); else { delete x.lat; delete x.lon; x.geo = "none"; }
        x.geoFor = geoKey(x); save(list);
        if (!root.classList.contains("hidden") && !editing && !root.contains(document.activeElement)) render();
      }
    } catch {} finally { locating = false; }
  }

  function bind(){
    root = document.getElementById("shops");
    root.addEventListener("input", e => {
      if (e.target.id !== "shopQ") return;
      q = e.target.value; const pos = e.target.selectionStart; render();
      const i = root.querySelector("#shopQ"); i.focus(); i.setSelectionRange(pos, pos);
    });
    root.addEventListener("click", e => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "new"){ editing = "new"; sure = false; render(); return; }
      if (act === "cancel"){ editing = null; sure = false; render(); return; }
      if (act === "del"){
        if (!sure){ sure = true; e.target.textContent = "Tap again to delete"; return; }
        save(load().filter(s => s.id !== editing)); editing = null; sure = false; render(); return;
      }
      if (e.target.closest("form")) return;
      const h = e.target.closest(".city h2");
      if (h){ const c = h.parentNode.dataset.city; shut.has(c) ? shut.delete(c) : shut.add(c);
        localStorage.setItem("wall.shops.shut", JSON.stringify([...shut])); h.parentNode.classList.toggle("shut"); return; }
      const card = e.target.closest(".shop");
      if (card && !getSelection().toString()){ editing = card.dataset.id; sure = false; render(); }
    });
    root.addEventListener("submit", e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target)); for (const k in d) d[k] = d[k].trim();
      if (!d.name || !d.city) return;
      const list = load();
      if (editing === "new") list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...d, added: Date.now() });
      else { const i = list.findIndex(s => s.id === editing); if (i >= 0) list[i] = { ...list[i], ...d }; }
      // a pin dragged by hand stays put unless the name, address or city changes (geoFor no longer matches then)
      save(list); shut.delete(d.city); editing = null; render();
    });
    root.addEventListener("keydown", e => { if (e.key === "Escape" && editing){ editing = null; sure = false; render(); } });
  }
  return { render, bind };
})();
