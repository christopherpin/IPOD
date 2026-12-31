"use strict";
/* B&M: a log of the record shops you've visited, grouped by city, with what they sell and the vibe.
   Saved in this browser only (localStorage "wall.shops"), so a phone and a computer keep separate logs. */
const Shops = (() => {
  const KEY = "wall.shops";
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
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
      <label class="wide">What they sell<textarea name="sells" placeholder="New, used, genres, prices, crates worth digging…">${esc(s.sells)}</textarea></label>
      <label class="wide">Vibe<textarea name="vibe" placeholder="What it felt like in there">${esc(s.vibe)}</textarea></label>
      <div class="acts">
        ${s.id ? `<button type="button" class="sbtn bad" data-act="del">${sure ? "Tap again to delete" : "Delete"}</button>` : ""}
        <button type="button" class="sbtn" data-act="cancel">Cancel</button>
        <button type="submit" class="sbtn go">${s.id ? "Save" : "Add shop"}</button>
      </div></form>`;
  }

  function card(s){
    const meta = [s.area, s.visited && new Date(s.visited + "T12:00").toLocaleDateString(undefined, { month: "short", year: "numeric" })].filter(Boolean).join(" · ");
    return `<div class="shop" data-id="${esc(s.id)}"><h3>${esc(s.name)}</h3>${meta ? `<div class="meta">${esc(meta)}</div>` : ""}
      ${s.sells ? `<p><b>Sells</b>${esc(s.sells)}</p>` : ""}${s.vibe ? `<p><b>Vibe</b>${esc(s.vibe)}</p>` : ""}</div>`;
  }

  function render(){
    root = root || document.getElementById("shops");
    const all = load(), t = q.trim().toLowerCase();
    const list = t ? all.filter(s => [s.name, s.city, s.area, s.sells, s.vibe].join(" ").toLowerCase().includes(t)) : all;
    const byCity = {};
    for (const s of list) (byCity[s.city || "Somewhere"] ||= []).push(s);
    const cities = Object.keys(byCity).sort((a, b) => a.localeCompare(b));
    const head = `<div class="shead"><input id="shopQ" type="search" placeholder="Search shops, cities, genres…" value="${esc(q)}">
      <button class="sbtn go" data-act="new">Add shop</button></div>`;
    const body = cities.map(c => {
      const shops = byCity[c].sort((a, b) => a.name.localeCompare(b.name));
      return `<section class="city${shut.has(c) && !t ? " shut" : ""}" data-city="${esc(c)}"><h2>${esc(c)} <small>${shops.length} shop${shops.length > 1 ? "s" : ""}</small></h2>
        ${shops.map(s => editing === s.id ? form(s) : card(s)).join("")}</section>`;
    }).join("");
    root.innerHTML = head + (editing === "new" ? form() : "") +
      (body || `<p class="snone">${all.length ? "No shops match" : "No shops logged yet. Add the first one you've been to."}</p>`);
    const f = root.querySelector("#shopForm");
    if (f) f.querySelector("input[name=name]").focus({ preventScroll: true });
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
      save(list); shut.delete(d.city); editing = null; render();
    });
    root.addEventListener("keydown", e => { if (e.key === "Escape" && editing){ editing = null; sure = false; render(); } });
  }
  return { render, bind };
})();
