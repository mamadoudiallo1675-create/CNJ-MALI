// Assises CNJ-Mali : site public + espace administration (Firebase Auth + Firestore)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDiO0Ba1uiQ2CcU30VjU5yt4Q9zLP0drwI",
  authDomain: "cnj-mali.firebaseapp.com",
  projectId: "cnj-mali",
  storageBucket: "cnj-mali.firebasestorage.app",
  messagingSenderId: "456268310501",
  appId: "1:456268310501:web:0d07ea379f922961e5310c",
  measurementId: "G-4JSFFXZ2D9"
};
// Doit correspondre à l'adresse e-mail codée dans firestore.rules
const ADMIN_EMAIL = "mamadoudiallo1675@gmail.com";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* ---------- utilitaires ---------- */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MOIS = ["JAN", "FÉV", "MAR", "AVR", "MAI", "JUN", "JUL", "AOÛ", "SEP", "OCT", "NOV", "DÉC"];
const money = n => Number(n || 0).toLocaleString("fr-FR") + " FCFA";
const OPS = {
  orange: { label: "Orange Money", color: "var(--om)" },
  moov: { label: "Moov Money", color: "var(--moov)" },
  wave: { label: "Wave", color: "var(--wave)" },
  sama: { label: "Sama Money", color: "var(--sama)" }
};
const STATUTS = ["en-attente", "confirmee", "refusee"];
const clean = (v, n = 200) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const cleanText = (v, n = 1000) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, "").trim().slice(0, n);
const num = (v, min, max, d = 0) => { const x = Math.floor(+v); return isFinite(x) ? Math.min(max, Math.max(min, x)) : d; };
const todayIso = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const fmtDate = iso => { const d = new Date(iso + "T12:00:00"); return isNaN(d) ? iso : d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); };
const mkCode = () => { const b = new Uint8Array(8); crypto.getRandomValues(b); return "CNJ-" + Array.from(b, x => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[x % 32]).join(""); };
const statusOf = r => STATUTS.includes(r.status) ? r.status : "en-attente";
const confirmedOf = ev => Number(ev.confirmedSeats) || 0;
const remaining = ev => Math.max(0, (Number(ev.cap) || 0) - confirmedOf(ev));
const payReady = op => !!(state.settings && state.settings[op]);
const evById = id => state.events.find(e => e.id === id);

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), 3800);
}
function copy(text) {
  navigator.clipboard?.writeText(text).then(() => toast("Copié"), () => toast("Copie impossible : sélectionnez le texte"));
}

/* ---------- état ---------- */
const state = { news: [], events: [], res: [], reqs: [], settings: {}, mine: {} };
let isAdmin = false;
let adminUnsubs = [];

/* ---------- réservations de cet appareil (codes seulement) ---------- */
function mineCodes() {
  try {
    const v = JSON.parse(localStorage.getItem("cnj-mine"));
    return Array.isArray(v) ? v.filter(x => typeof x === "string").slice(0, 50) : [];
  } catch (e) { return []; }
}
function addMine(code) {
  const l = [code, ...mineCodes().filter(c => c !== code)].slice(0, 50);
  try { localStorage.setItem("cnj-mine", JSON.stringify(l)); } catch (e) { /* stockage indisponible */ }
}
async function loadMine() {
  for (const c of mineCodes()) {
    if (state.mine[c] !== undefined) continue;
    try {
      const s = await getDoc(doc(db, "reservations", c));
      state.mine[c] = s.exists() ? s.data() : { missing: true };
    } catch (e) { state.mine[c] = { missing: true }; }
    renderMine();
  }
}

/* ---------- rendu public ---------- */
function renderPublic() {
  const news = [...state.news].sort((a, b) => (b.at || "").localeCompare(a.at || "")).slice(0, 6);
  $("#feed-note").textContent = news.length ? "" : "Aucune actualité publiée pour le moment.";
  $("#pub-news").innerHTML = news.map(x => `<article class="card news"><div class="meta"><span class="tag">${esc(x.cat)}</span><span>${esc(x.at ? new Date(x.at + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "")}</span></div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></article>`).join("");

  const today = todayIso();
  const evs = state.events.filter(e => e.date >= today && e.status !== "annule").sort((a, b) => a.date.localeCompare(b.date));
  $("#ev-note").textContent = evs.length ? "" : "Aucun événement à venir pour le moment.";
  $("#pub-events").innerHTML = evs.map(ev => {
    const d = new Date(ev.date + "T12:00:00"), left = remaining(ev), free = !(Number(ev.price) > 0);
    const can = ev.status === "ouvert" && left > 0;
    const av = left <= 0 ? '<span class="avail full">Complet</span>'
      : left <= 10 ? `<span class="avail low">Plus que ${left} place${left > 1 ? "s" : ""}</span>`
      : `<span class="avail">${left} places disponibles</span>`;
    const label = ev.status !== "ouvert" ? "Réservations fermées" : left <= 0 ? "Complet" : "Réserver";
    return `<article class="card evc"><div class="date"><b>${d.getDate()}</b><span>${MOIS[d.getMonth()]}</span></div><div class="body"><h3>${esc(ev.title)}</h3><div class="facts-line"><span>${esc(fmtDate(ev.date))}${ev.time ? " à " + esc(ev.time) : ""}</span><span>${esc(ev.place)}</span></div>${ev.desc ? `<p>${esc(ev.desc)}</p>` : ""}<div class="facts-line" style="align-items:center"><span class="price">${free ? "Gratuit" : money(ev.price)}</span>${av}</div><div><button class="btn sm" data-book="${esc(ev.id)}" ${can ? "" : "disabled"}>${label}</button></div></div></article>`;
  }).join("");
  renderMine();
}

function renderMine() {
  const codes = mineCodes();
  $("#mine-wrap").hidden = !codes.length;
  const L = { "en-attente": "En attente de vérification", confirmee: "Confirmée", refusee: "Refusée" };
  $("#mine").innerHTML = codes.map(c => {
    const r = state.mine[c];
    if (!r) return `<div class="item"><p class="note">Code <b>${esc(c)}</b> : chargement…</p></div>`;
    if (r.missing) return `<div class="item"><p class="note">Code <b>${esc(c)}</b> : réservation introuvable.</p></div>`;
    const st = statusOf(r);
    return `<div class="item"><div class="top"><b>${esc(r.eventTitle)}</b><span class="pill ${st}">${L[st]}</span></div><p class="note">Code <b>${esc(c)}</b> · ${esc(r.seats)} place${r.seats > 1 ? "s" : ""} · ${r.amount > 0 ? money(r.amount) + " via " + esc(OPS[r.op]?.label || "") : "Gratuit"}</p></div>`;
  }).join("");
}

/* ---------- rendu administration ---------- */
function renderAdmin() {
  if (!isAdmin) return;
  const pendR = state.res.filter(r => statusOf(r) === "en-attente").length;
  const pendQ = state.reqs.filter(r => (r.status || "en-attente") === "en-attente").length;
  const conf = state.res.filter(r => statusOf(r) === "confirmee");
  const tile = (v, l) => `<div class="tile"><b>${v}</b><span>${l}</span></div>`;
  $("#tiles").innerHTML =
    tile(state.events.filter(e => e.date >= todayIso() && e.status !== "annule").length, "événements à venir") +
    tile(pendR, "paiements à vérifier") +
    tile(conf.reduce((a, r) => a + (+r.seats || 0), 0), "places confirmées") +
    tile(conf.reduce((a, r) => a + (+r.amount || 0), 0).toLocaleString("fr-FR"), "FCFA confirmés") +
    tile(pendQ, "demandes d'adhésion à traiter") +
    tile(state.news.length, "actualités publiées");
  $("#b-res").hidden = !pendR; $("#b-res").textContent = pendR;
  $("#b-reqs").hidden = !pendQ; $("#b-reqs").textContent = pendQ;

  const S = { ouvert: "Ouvert", ferme: "Fermé", annule: "Annulé" };
  $("#adm-events").innerHTML = state.events.length ? [...state.events].sort((a, b) => a.date.localeCompare(b.date)).map(ev => {
    const c = confirmedOf(ev), pct = Math.min(100, Math.round(100 * c / (Number(ev.cap) || 1)));
    const pend = state.res.filter(r => r.eventId === ev.id && statusOf(r) === "en-attente").reduce((a, r) => a + (+r.seats || 0), 0);
    return `<div class="item"><div class="top"><b>${esc(ev.title)}</b><span class="tag">${S[ev.status] || ""}</span></div><p class="note">${esc(fmtDate(ev.date))}${ev.time ? " à " + esc(ev.time) : ""} · ${esc(ev.place)} · ${Number(ev.price) > 0 ? money(ev.price) : "Gratuit"}</p><div class="bar-cap" role="img" aria-label="${c} places confirmées sur ${esc(ev.cap)}"><i style="width:${pct}%"></i></div><p class="note">${c} confirmées sur ${esc(ev.cap)} places${pend ? ` · ${pend} en attente de vérification` : ""}</p><div class="acts"><button class="btn ghost sm" data-edit="${esc(ev.id)}">Modifier</button><button class="btn ghost sm" data-seeres="${esc(ev.id)}">Réservations</button><button class="btn danger sm" data-del="events" data-id="${esc(ev.id)}">Supprimer</button></div></div>`;
  }).join("") : '<div class="empty">Aucun événement. Remplissez le formulaire pour organiser le premier.</div>';

  const fe = $("#f-ev"), cur = fe.value;
  fe.innerHTML = '<option value="">Tous les événements</option>' + state.events.map(e => `<option value="${esc(e.id)}">${esc(e.title)}</option>`).join("");
  fe.value = state.events.some(e => e.id === cur) ? cur : "";
  const fs = $("#f-st").value;
  const refCount = {};
  state.res.forEach(r => { const k = String(r.ref || "").toLowerCase(); if (k) refCount[k] = (refCount[k] || 0) + 1; });
  const rows = state.res
    .filter(r => (!fe.value || r.eventId === fe.value) && (!fs || statusOf(r) === fs))
    .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
  const L = { "en-attente": "À vérifier", confirmee: "Confirmée", refusee: "Refusée" };
  $("#adm-res").innerHTML = rows.length ? rows.map(r => {
    const st = statusOf(r), ev = evById(r.eventId), k = esc(r.id), w = [];
    if (!ev) w.push("Événement introuvable");
    else if ((Number(r.amount) || 0) !== (Number(ev.price) || 0) * (+r.seats || 0)) w.push("Montant déclaré différent du montant attendu (" + money((Number(ev.price) || 0) * (+r.seats || 0)) + ")");
    if (r.ref && refCount[String(r.ref).toLowerCase()] > 1) w.push("Référence de paiement utilisée dans plusieurs réservations");
    return `<div class="item"><div class="top"><b>${esc(r.name)}</b><span class="pill ${st}">${L[st]}</span></div><p class="note">${esc(r.eventTitle)} · ${esc(r.seats)} place${r.seats > 1 ? "s" : ""} · ${r.amount > 0 ? money(r.amount) + " via " + esc(OPS[r.op]?.label || "") : "Gratuit"}</p><p class="note">Code ${k} · Tél. ${esc(r.phone)}${r.ref ? " · Réf. paiement : " + esc(r.ref) : ""}</p>${w.map(t => `<p class="note warnx">⚠ ${esc(t)}</p>`).join("")}<div class="acts"><button class="btn sm" data-res="${k}" data-next="confirmee" ${st === "confirmee" ? "disabled" : ""}>${r.amount > 0 ? "Confirmer le paiement" : "Confirmer la place"}</button><button class="btn ghost sm" data-res="${k}" data-next="refusee" ${st === "refusee" ? "disabled" : ""}>Refuser</button>${st !== "en-attente" ? `<button class="btn ghost sm" data-res="${k}" data-next="en-attente">Remettre à vérifier</button>` : ""}</div></div>`;
  }).join("") : '<div class="empty">Aucune réservation pour ce filtre.</div>';

  $("#adm-news").innerHTML = state.news.length ? [...state.news].sort((a, b) => (b.at || "").localeCompare(a.at || "")).map(x => `<div class="item"><div class="top"><b>${esc(x.title)}</b><span class="tag">${esc(x.cat)}</span></div><p>${esc(x.text)}</p><div class="acts"><button class="btn danger sm" data-del="news" data-id="${esc(x.id)}">Supprimer</button></div></div>`).join("") : '<div class="empty">Aucune actualité publiée.</div>';

  const Q = { "en-attente": "En attente", validee: "Validée", refusee: "Refusée" };
  $("#adm-reqs").innerHTML = state.reqs.length ? [...state.reqs].sort((a, b) => (b.at || "").localeCompare(a.at || "")).map(r => {
    const st = r.status || "en-attente", k = esc(r.id);
    return `<div class="item"><div class="top"><b>${esc(r.nom)}</b><span class="pill ${st}">${Q[st] || ""}</span></div><p class="note">${esc(r.type)} · ${esc(r.zone)} · ${esc(r.eff)} membres</p><p class="note">Responsable : ${esc(r.resp)} · ${esc(r.contact)}</p>${r.obj ? `<p>${esc(r.obj)}</p>` : ""}<div class="acts"><button class="btn sm" data-st="validee" data-id="${k}">Valider</button><button class="btn ghost sm" data-st="refusee" data-id="${k}">Refuser</button><button class="btn danger sm" data-del="reqs" data-id="${k}">Supprimer</button></div></div>`;
  }).join("") : '<div class="empty">Aucune demande d\'adhésion pour le moment.</div>';

  const s = state.settings || {};
  for (const k of ["holder", "orange", "moov", "wave", "sama", "note"]) {
    const el = $("#p-" + k);
    if (el && document.activeElement !== el) el.value = s[k] || "";
  }
}
function renderAll() { renderPublic(); renderAdmin(); }

/* ---------- données : écoutes publiques ---------- */
onSnapshot(collection(db, "news"),
  s => { state.news = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); },
  () => { $("#feed-note").textContent = "Actualités momentanément indisponibles."; });
onSnapshot(collection(db, "events"),
  s => { state.events = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); },
  () => { $("#ev-note").textContent = "Événements momentanément indisponibles."; });
onSnapshot(doc(db, "settings", "payment"),
  s => { state.settings = s.exists() ? s.data() : {}; renderAll(); },
  () => { });

/* ---------- données : écoutes administrateur (seulement si connecté) ---------- */
function startAdminListeners() {
  stopAdminListeners();
  adminUnsubs.push(onSnapshot(collection(db, "reservations"),
    s => { state.res = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); },
    () => toast("Accès aux réservations refusé")));
  adminUnsubs.push(onSnapshot(collection(db, "requests"),
    s => { state.reqs = s.docs.map(d => ({ id: d.id, ...d.data() })); renderAll(); },
    () => toast("Accès aux demandes refusé")));
}
function stopAdminListeners() {
  adminUnsubs.forEach(u => u());
  adminUnsubs = [];
  state.res = []; state.reqs = [];
}

/* ---------- authentification ---------- */
onAuthStateChanged(auth, user => {
  const was = isAdmin;
  isAdmin = !!user && user.email === ADMIN_EMAIL;
  if (user && !isAdmin) { signOut(auth); toast("Ce compte n'est pas administrateur."); return; }
  if (isAdmin && !was) startAdminListeners();
  if (!isAdmin && was) stopAdminListeners();
  $("#gate").hidden = isAdmin;
  $("#adm-body").hidden = !isAdmin;
  $("#mode").textContent = isAdmin ? "Connecté : " + user.email : "";
  $("#mode").hidden = !isAdmin;
  route();
  renderAll();
});
$("#li-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("#li-err").textContent = "";
  try {
    await signInWithEmailAndPassword(auth, $("#li-email").value.trim(), $("#li-pass").value);
    $("#li-pass").value = "";
  } catch (err) {
    $("#li-err").textContent = "Connexion refusée. Vérifiez l'adresse et le mot de passe.";
  }
});
{
  const lo = document.createElement("button");
  lo.type = "button"; lo.id = "logout"; lo.className = "btn ghost sm"; lo.textContent = "Se déconnecter";
  lo.addEventListener("click", () => signOut(auth));
  $(".adm-head").appendChild(lo);
}

/* ---------- écritures administrateur ---------- */
async function saveEvent(o, id) {
  if (id) await updateDoc(doc(db, "events", id), o);
  else await addDoc(collection(db, "events"), { ...o, confirmedSeats: 0, createdAt: todayIso() });
}
// Change le statut d'une réservation et met à jour les places confirmées, dans une transaction
async function setResStatus(code, next) {
  await runTransaction(db, async tx => {
    const rref = doc(db, "reservations", code);
    const rs = await tx.get(rref);
    if (!rs.exists()) throw new Error("absent");
    const r = rs.data(), prev = statusOf(r);
    if (prev === next) return;
    const seats = Number(r.seats) || 0;
    let delta = 0;
    if (prev === "confirmee") delta -= seats;
    if (next === "confirmee") delta += seats;
    if (delta !== 0) {
      const eref = doc(db, "events", r.eventId);
      const es = await tx.get(eref);
      if (!es.exists()) throw new Error("evenement");
      const ev = es.data(), cur = Number(ev.confirmedSeats) || 0;
      if (delta > 0 && seats > (Number(ev.cap) || 0) - cur) throw new Error("places");
      tx.update(eref, { confirmedSeats: cur + delta });
    }
    tx.update(rref, { status: next });
  });
}

/* ---------- réservation (visiteur) ---------- */
let bk = null;
let busy = false;
function openModal(html) {
  $("#modal").innerHTML = html;
  $("#scrim").hidden = false;
  document.body.style.overflow = "hidden";
  setTimeout(() => { ($("#modal [autofocus]") || $("#modal input,#modal button"))?.focus(); }, 30);
}
function closeModal() { $("#scrim").hidden = true; document.body.style.overflow = ""; bk = null; }
function startBooking(id) {
  const ev = evById(id);
  if (!ev) return;
  bk = { ev, step: 1, data: { name: "", phone: "", seats: 1, op: "" } };
  renderBooking();
}
function renderBooking() {
  const { ev, step, data } = bk;
  const price = Number(ev.price) || 0, free = price <= 0, left = remaining(ev);
  const total = price * data.seats;
  const head = t => `<div class="mh"><h3 id="m-title">${t}</h3><button class="iconbtn" type="button" data-close aria-label="Fermer"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
  const steps = n => `<div class="steps" aria-hidden="true"><i class="on"></i><i class="${n >= 2 ? "on" : ""}"></i><i class="${n >= 3 ? "on" : ""}"></i></div>`;
  if (step === 1) {
    const max = Math.min(10, left);
    openModal(`${head("Réserver : " + esc(ev.title))}${steps(1)}
      <p class="note">${esc(fmtDate(ev.date))}${ev.time ? " à " + esc(ev.time) : ""} · ${esc(ev.place)}</p>
      <form id="bk1" novalidate>
        <div class="row"><label for="b-name">Nom complet<input id="b-name" required maxlength="80" autocomplete="name" autofocus value="${esc(data.name)}"></label>
        <label for="b-phone">Téléphone<input id="b-phone" required maxlength="20" inputmode="tel" autocomplete="tel" placeholder="Ex. 70 00 00 00" value="${esc(data.phone)}"></label></div>
        <label for="b-seats">Nombre de places (max ${max})<input id="b-seats" type="number" min="1" max="${max}" value="${data.seats}" inputmode="numeric"></label>
        ${free ? "" : `<fieldset class="ops"><legend>Service de paiement</legend>${Object.entries(OPS).map(([k, o]) => { const ok = payReady(k); return `<label class="op ${ok ? "" : "off"}"><input type="radio" name="op" value="${k}" ${ok ? "" : "disabled"} ${data.op === k ? "checked" : ""}><span class="dot" style="background:${o.color}"></span><span>${o.label}${ok ? "" : "<small>Non disponible</small>"}</span></label>`; }).join("")}</fieldset>`}
        <div class="sum"><span>Total</span><span id="b-total">${free ? "Gratuit" : money(total)}</span></div>
        <p class="note">Votre nom et votre téléphone servent uniquement à gérer cette réservation et sont visibles de l'administration du CNJ.</p>
        <div id="b-err" class="err" role="alert"></div>
        <button class="btn" type="submit">${free ? "Confirmer la réservation" : "Continuer vers le paiement"}</button>
      </form>`);
  } else if (step === 2) {
    const o = OPS[data.op], number = state.settings[data.op];
    openModal(`${head("Payer avec " + o.label)}${steps(2)}
      <div class="pay" data-copy-root><div class="note">Montant à envoyer</div><div class="amt">${money(total)}</div>
        <div class="note">Numéro ${esc(o.label)}${state.settings.holder ? " de " + esc(state.settings.holder) : ""}</div>
        <div class="num"><span>${esc(number)}</span><button class="btn ghost sm" type="button" data-copy="${esc(number)}">Copier</button></div>
        ${state.settings.note ? `<p>${esc(state.settings.note)}</p>` : ""}</div>
      <ol style="margin:0;padding-left:20px;display:grid;gap:6px"><li>Ouvrez votre application ${esc(o.label)}.</li><li>Envoyez exactement ${money(total)} au numéro ci-dessus.</li><li>Notez la référence de la transaction reçue par SMS, puis saisissez-la ci-dessous.</li></ol>
      <p class="note">Ce site ne débite aucun compte. Le paiement se fait dans votre application.</p>
      <p class="note"><b>Sécurité :</b> ne communiquez jamais votre code PIN, même au CNJ.</p>
      <form id="bk2" novalidate><label for="b-ref">Référence de la transaction<input id="b-ref" required maxlength="40" autofocus autocomplete="off" placeholder="Ex. MP240101.1234.A12345"></label>
        <div id="b-err" class="err" role="alert"></div>
        <div class="acts"><button class="btn ghost" type="button" data-back>Retour</button><button class="btn" type="submit">J'ai payé, envoyer la réservation</button></div></form>`);
  } else {
    const r = bk.result;
    openModal(`${head("Réservation enregistrée")}${steps(3)}
      <div class="code" data-copy-root><span>${esc(r.id)}</span></div>
      <p>${r.amount > 0 ? "Votre paiement va être vérifié par l'équipe du CNJ. Votre place sera confirmée après cette vérification." : "Votre place est enregistrée. Elle sera confirmée par l'équipe du CNJ."} Gardez ce code : il identifie votre réservation.</p>
      <p class="note">Le suivi apparaît plus bas dans la page, sous « Mes réservations ».</p>
      <div class="acts"><button class="btn ghost" type="button" data-copy="${esc(r.id)}">Copier le code</button><button class="btn" type="button" data-close>Terminer</button></div>`);
  }
}

async function submitReservation(ref) {
  if (busy || !bk) return;
  busy = true;
  const say = m => { const el = $("#b-err"); if (el) el.textContent = m; };
  try {
    const ev = evById(bk.ev.id);
    if (!ev || ev.status !== "ouvert" || ev.date < todayIso()) return say("Cet événement n'accepte plus de réservations.");
    const seats = num(bk.data.seats, 1, 10, 1);
    if (seats > remaining(ev)) return say("Il ne reste pas assez de places.");
    const price = Number(ev.price) || 0;
    const code = mkCode();
    const r = {
      eventId: ev.id, eventTitle: clean(ev.title, 120), code,
      name: bk.data.name, phone: bk.data.phone, seats,
      amount: price * seats, op: price > 0 ? bk.data.op : "", ref: price > 0 ? ref : "",
      status: "en-attente", at: todayIso()
    };
    await setDoc(doc(db, "reservations", code), r);
    addMine(code);
    state.mine[code] = r;
    bk.result = { ...r, id: code };
    bk.step = 3;
    renderBooking();
    renderMine();
  } catch (err) {
    say("La réservation n'a pas pu être enregistrée. Vérifiez votre connexion et réessayez.");
  } finally {
    busy = false;
  }
}

/* ---------- confidentialité ---------- */
function openPrivacy() {
  bk = null;
  openModal(`<div class="mh"><h3 id="m-title">Confidentialité et données personnelles</h3><button class="iconbtn" type="button" data-close aria-label="Fermer"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div style="display:grid;gap:10px">
    <p><b>Données collectées.</b> Réservation : nom, téléphone, nombre de places, service de paiement et référence de transaction. Adhésion : nom de l'organisation, zone, responsable, contact, effectif et objet.</p>
    <p><b>Finalité.</b> Traiter votre réservation ou votre demande d'adhésion. Aucune donnée n'est vendue ni utilisée à des fins publicitaires.</p>
    <p><b>Qui y a accès.</b> Les administrateurs du CNJ. Le site ne reçoit ni ne conserve de code PIN, de mot de passe ou de numéro de carte, et il ne débite aucun compte.</p>
    <p><b>Vos droits.</b> Accès, rectification et suppression de vos données : adressez votre demande au secrétariat du CNJ.</p>
    <p><b>Sur cet appareil.</b> La liste « Mes réservations » ne contient que les codes de réservation. Vous pouvez l'effacer ci-dessous.</p>
    <p class="note">Texte à faire valider par le conseil juridique du CNJ avant la mise en production.</p></div>
    <div class="acts"><button class="btn ghost" type="button" data-clear>Effacer les codes de cet appareil</button><button class="btn" type="button" data-close>Fermer</button></div>`);
}

/* ---------- événements ---------- */
const COLL = { events: "events", news: "news", reqs: "requests" };
document.addEventListener("click", async e => {
  const t = e.target;
  let x;
  if ((x = t.closest("[data-book]"))) { startBooking(x.dataset.book); return; }
  if (t.closest("[data-close]") || t.id === "scrim") { closeModal(); return; }
  if (t.closest("[data-back]")) { bk.step = 1; renderBooking(); return; }
  if ((x = t.closest("[data-copy]"))) { copy(x.dataset.copy); return; }
  if (t.closest("[data-privacy]")) { openPrivacy(); return; }
  if (t.closest("[data-clear]")) {
    try { localStorage.removeItem("cnj-mine"); } catch (err) { /* ignore */ }
    state.mine = {}; renderMine(); toast("Codes effacés de cet appareil"); return;
  }
  if ((x = t.closest("[data-del]"))) {
    if (!isAdmin) return toast("Réservé aux administrateurs");
    if (x.dataset.armed !== "1") {
      x.dataset.armed = "1"; x.dataset.label = x.textContent; x.textContent = "Confirmer la suppression";
      setTimeout(() => { if (x.isConnected && x.dataset.armed === "1") { x.dataset.armed = ""; x.textContent = x.dataset.label; } }, 4000);
      return;
    }
    try { await deleteDoc(doc(db, COLL[x.dataset.del], x.dataset.id)); toast("Supprimé"); }
    catch (err) { toast("Action refusée"); }
    return;
  }
  if ((x = t.closest("[data-st]"))) {
    if (!isAdmin) return toast("Réservé aux administrateurs");
    try { await updateDoc(doc(db, "requests", x.dataset.id), { status: x.dataset.st }); toast("Demande mise à jour"); }
    catch (err) { toast("Action refusée"); }
    return;
  }
  if ((x = t.closest("[data-res]"))) {
    if (!isAdmin) return toast("Réservé aux administrateurs");
    try { await setResStatus(x.dataset.res, x.dataset.next); toast("Réservation mise à jour"); }
    catch (err) { toast(err.message === "places" ? "Places insuffisantes : confirmation impossible" : "Action refusée"); }
    return;
  }
  if ((x = t.closest("[data-edit]"))) {
    const ev = evById(x.dataset.edit);
    if (!ev) return;
    $("#e-id").value = ev.id; $("#e-t").value = ev.title; $("#e-d").value = ev.date; $("#e-h").value = ev.time || "";
    $("#e-l").value = ev.place; $("#e-x").value = ev.desc || ""; $("#e-p").value = ev.price || 0; $("#e-c").value = ev.cap || 1; $("#e-s").value = ev.status || "ouvert";
    $("#ev-title").textContent = "Modifier l'événement"; $("#ev-save").textContent = "Enregistrer"; $("#ev-cancel").hidden = false;
    $("#e-t").focus();
    return;
  }
  if (t.closest("#ev-cancel")) { resetEvForm(); return; }
  if ((x = t.closest("[data-seeres]"))) { selectTab("res"); $("#f-ev").value = x.dataset.seeres; renderAdmin(); return; }
  if ((x = t.closest("[data-tab]"))) { selectTab(x.dataset.tab); return; }
});
document.addEventListener("input", e => {
  if (!bk || bk.step !== 1) return;
  if (e.target.id === "b-seats") {
    const s = Math.max(1, +e.target.value || 1), p = Number(bk.ev.price) || 0;
    $("#b-total").textContent = p > 0 ? money(p * s) : "Gratuit";
  }
});
document.addEventListener("submit", async e => {
  const f = e.target;
  if (f.id === "bk1") {
    e.preventDefault();
    const name = clean($("#b-name").value, 80), phone = clean($("#b-phone").value, 20).replace(/[^\d+ ]/g, "");
    const seats = Math.floor(+$("#b-seats").value), op = (f.querySelector("input[name=op]:checked") || {}).value || "";
    const left = remaining(bk.ev), free = !(Number(bk.ev.price) > 0), err = m => { $("#b-err").textContent = m; };
    const digits = phone.replace(/\D/g, "");
    if (name.length < 2) return err("Saisissez votre nom.");
    if (digits.length < 8 || digits.length > 15) return err("Saisissez un numéro de téléphone valide.");
    if (!(seats >= 1) || seats > Math.min(10, left)) return err("Choisissez entre 1 et " + Math.min(10, left) + " places.");
    if (!free && (!op || !OPS[op] || !payReady(op))) return err("Choisissez un service de paiement.");
    Object.assign(bk.data, { name, phone, seats, op });
    if (free) await submitReservation("");
    else { bk.step = 2; renderBooking(); }
  } else if (f.id === "bk2") {
    e.preventDefault();
    const ref = clean($("#b-ref").value, 40);
    if (!/^[\w.\-\/ ]{4,40}$/.test(ref)) { $("#b-err").textContent = "Référence invalide : 4 à 40 caractères (lettres, chiffres, points ou tirets)."; return; }
    await submitReservation(ref);
  }
});

/* ---------- administration : formulaires ---------- */
function resetEvForm() {
  $("#ev-form").reset(); $("#e-id").value = "";
  $("#ev-title").textContent = "Organiser un événement"; $("#ev-save").textContent = "Publier l'événement"; $("#ev-cancel").hidden = true;
}
$("#ev-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (!isAdmin) return toast("Réservé aux administrateurs");
  const o = {
    title: clean($("#e-t").value, 120), date: $("#e-d").value, time: $("#e-h").value, place: clean($("#e-l").value, 120),
    desc: cleanText($("#e-x").value, 1000), price: num($("#e-p").value, 0, 10000000, 0), cap: num($("#e-c").value, 1, 100000, 1),
    status: $("#e-s").value
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date) || (o.time && !/^\d{2}:\d{2}$/.test(o.time))) return toast("Date ou heure invalide");
  if (!["ouvert", "ferme", "annule"].includes(o.status)) o.status = "ferme";
  if (!o.title || !o.place) return toast("Renseignez l'intitulé, la date et le lieu");
  try {
    const id = $("#e-id").value;
    await saveEvent(o, id);
    toast(id ? "Événement modifié" : "Événement publié");
    resetEvForm();
  } catch (err) { toast("Action refusée"); }
});
$("#pay-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (!isAdmin) return toast("Réservé aux administrateurs");
  const o = {};
  for (const k of ["holder", "orange", "moov", "wave", "sama", "note"]) o[k] = clean($("#p-" + k).value, k === "note" ? 300 : 60);
  for (const k of ["orange", "moov", "wave", "sama"]) {
    if (!o[k]) continue;
    const d = o[k].replace(/\D/g, "");
    if (!/^[+\d ]{8,20}$/.test(o[k]) || d.length < 8 || d.length > 15) return toast("Numéro invalide : " + OPS[k].label);
  }
  o.updatedAt = todayIso();
  try {
    await setDoc(doc(db, "settings", "payment"), o);
    $("#pay-msg").textContent = "Enregistré.";
    setTimeout(() => { $("#pay-msg").textContent = ""; }, 2500);
  } catch (err) { toast("Action refusée"); }
});
$("#news-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (!isAdmin) return toast("Réservé aux administrateurs");
  const title = clean($("#n-t").value, 140), text = cleanText($("#n-x").value, 3000);
  const cat = $$("#n-c option").map(o => o.value).includes($("#n-c").value) ? $("#n-c").value : "Communiqué";
  if (!title || !text) return toast("Renseignez le titre et le texte");
  try {
    await addDoc(collection(db, "news"), { title, cat, text, at: todayIso() });
    e.target.reset();
    toast("Actualité publiée");
  } catch (err) { toast("Action refusée"); }
});

/* ---------- demande d'adhésion (visiteur) ---------- */
const hp = document.createElement("input");
hp.type = "text"; hp.name = "website"; hp.tabIndex = -1; hp.autocomplete = "off"; hp.setAttribute("aria-hidden", "true");
hp.style.cssText = "position:absolute;left:-9999px;width:1px;height:1px;opacity:0";
$("#adh-form").appendChild(hp);
let lastAdh = 0;
$("#adh-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (hp.value) { $("#adh-msg").textContent = "Demande enregistrée."; return; }
  const req = ["#a-nom", "#a-zone", "#a-resp", "#a-contact", "#a-eff"].filter(s => !$(s).value.trim());
  if (req.length) { $("#adh-msg").textContent = ""; $("#adh-note").textContent = "Renseignez les champs obligatoires."; $(req[0]).focus(); return; }
  if (Date.now() - lastAdh < 20000) { $("#adh-msg").textContent = ""; $("#adh-note").textContent = "Patientez quelques secondes avant un nouvel envoi."; return; }
  const types = ["Association", "Organisation", "Mouvement", "Fédération"];
  const o = {
    nom: clean($("#a-nom").value, 120), type: types.includes($("#a-type").value) ? $("#a-type").value : types[0],
    zone: clean($("#a-zone").value, 120), resp: clean($("#a-resp").value, 100), contact: clean($("#a-contact").value, 80),
    eff: num($("#a-eff").value, 1, 1000000, 1), obj: cleanText($("#a-obj").value, 1000), at: todayIso(), status: "en-attente"
  };
  try {
    lastAdh = Date.now();
    await addDoc(collection(db, "requests"), o);
    $("#adh-msg").textContent = "Demande enregistrée.";
    $("#adh-note").textContent = "";
    e.target.reset();
    toast("Demande envoyée");
  } catch (err) {
    lastAdh = 0;
    $("#adh-msg").textContent = "";
    $("#adh-note").textContent = "L'envoi a échoué. Vérifiez votre connexion et réessayez.";
  }
});

/* ---------- navigation, thème, routage ---------- */
const burger = $("#burger"), nav = $("#pubnav");
burger.addEventListener("click", () => { const o = nav.classList.toggle("open"); burger.setAttribute("aria-expanded", o); });
nav.addEventListener("click", e => { if (e.target.closest("a")) { nav.classList.remove("open"); burger.setAttribute("aria-expanded", "false"); } });
$("#theme").addEventListener("click", () => {
  const r = document.documentElement, dark = r.dataset.theme ? r.dataset.theme === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
  r.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("cnj-theme", r.dataset.theme); } catch (e) { /* ignore */ }
});
try { const th = localStorage.getItem("cnj-theme"); if (th) document.documentElement.dataset.theme = th; } catch (e) { /* ignore */ }

function route() {
  const h = location.hash.slice(1), mob = window.matchMedia("(max-width:900px)").matches, adm = h === "admin" && !mob;
  document.body.classList.toggle("is-admin", adm);
  if (adm || !h) window.scrollTo(0, 0);
  else { const el = document.getElementById(h); if (el) el.scrollIntoView(); }
}
window.addEventListener("hashchange", route);
$("#back").addEventListener("click", () => setTimeout(route, 0));
$("#home-link").addEventListener("click", e => { e.preventDefault(); history.replaceState(null, "", location.pathname + location.search); route(); });
function selectTab(name) {
  $$("[data-tab]").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === name));
  $$("[data-pane]").forEach(p => { p.hidden = p.dataset.pane !== name; });
}
$("#f-ev").addEventListener("change", renderAdmin);
$("#f-st").addEventListener("change", renderAdmin);
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#scrim").hidden) closeModal(); });

// Limites de saisie (en plus des règles Firestore)
const ML = { "e-t": 120, "e-l": 120, "e-x": 1000, "n-t": 140, "n-x": 3000, "p-holder": 60, "p-orange": 20, "p-moov": 20, "p-wave": 20, "p-sama": 20, "p-note": 300, "a-nom": 120, "a-zone": 120, "a-resp": 100, "a-contact": 80, "a-obj": 1000 };
Object.entries(ML).forEach(([k, n]) => { const el = document.getElementById(k); if (el) el.maxLength = n; });

// Scrollspy
try {
  const links = new Map($$('#pubnav a[href^="#"]').map(a => [a.getAttribute("href").slice(1), a]));
  const io = new IntersectionObserver(es => es.forEach(en => {
    if (en.isIntersecting) { links.forEach(a => a.classList.remove("active")); links.get(en.target.id)?.classList.add("active"); }
  }), { rootMargin: "-40% 0px -55% 0px" });
  links.forEach((a, id) => { const el = document.getElementById(id); if (el && id !== "admin") io.observe(el); });
} catch (e) { /* ignore */ }

// Affichage initial : espace admin masqué jusqu'à la connexion
$("#adm-body").hidden = true;
$("#gate").hidden = false;
route();
loadMine();
