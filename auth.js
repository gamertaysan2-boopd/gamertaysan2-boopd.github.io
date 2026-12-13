// Sesión y roles con Firebase, hecho para las reglas originales de Firestore
// (users: nombre, email, role, bloqueado, createdAt). El saldo es demo (en memoria).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
    getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
    signOut, sendEmailVerification, sendPasswordResetEmail, deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    getFirestore, doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const SALDO_DEMO = 50000;
const fmt = (n) => Number(n || 0).toLocaleString("es-CO");
let registrando = false;

function edad(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    const hoy = new Date();
    let e = hoy.getFullYear() - y;
    const mes = hoy.getMonth() + 1;
    if (mes < m || (mes === m && hoy.getDate() < d)) e--;
    return e;
}

function traducirError(err) {
    const c = (err && err.code) || "";
    const t = {
        "permission-denied": "Las reglas de Firestore no permiten esto.",
        "auth/email-already-in-use": "Ese correo ya tiene una cuenta. Prueba entrar.",
        "auth/invalid-email": "El correo no es válido.",
        "auth/weak-password": "La contraseña es muy débil (mínimo 8, con letras y números).",
        "auth/operation-not-allowed": "Falta activar Correo/contraseña en Firebase → Authentication → Método de acceso.",
        "auth/unauthorized-domain": "Falta agregar tu dominio en Firebase → Authentication → Configuración → Dominios autorizados.",
        "auth/configuration-not-found": "Firebase Authentication no está iniciado: entra a Authentication y pulsa Comenzar.",
        "auth/invalid-api-key": "La apiKey de firebase-config.js no es válida.",
        "auth/network-request-failed": "Sin conexión. Revisa tu internet.",
        "auth/too-many-requests": "Demasiados intentos. Espera un momento.",
        "failed-precondition": "Falta crear la base de datos en Firebase → Firestore Database.",
        "not-found": "Falta crear la base de datos en Firebase → Firestore Database.",
        "unavailable": "Firestore no responde. Revisa tu internet."
    };
    return (t[c] || "Ocurrió un error.") + (c ? " [" + c + "]" : "");
}

function perfil(uid, d) {
    return {
        uid,
        nombre: d.nombre || "",
        email: d.email || "",
        role: d.role || "usuario",
        bloqueado: d.bloqueado === true,
        saldo: SALDO_DEMO
    };
}

// ===== Modal =====
function mensaje(texto, tipo) {
    const el = $("auth-mensaje");
    if (!texto) { el.hidden = true; el.textContent = ""; return; }
    el.textContent = texto;
    el.className = "auth-mensaje " + (tipo || "error");
    el.hidden = false;
}
function abrirAuth(tab, conservarMensaje) {
    if (!conservarMensaje) mensaje("");
    cambiarTab(tab || "login", true);
    $("auth-modal").style.display = "flex";
}
function cerrarAuth() { $("auth-modal").style.display = "none"; }
function cambiarTab(tab, conservarMensaje) {
    const login = tab === "login";
    if (!conservarMensaje) mensaje("");
    $("form-login").hidden = !login;
    $("form-registro").hidden = login;
    $("tab-login").classList.toggle("active", login);
    $("tab-registro").classList.toggle("active", !login);
    $("auth-titulo").textContent = login ? "Iniciar sesión" : "Crear cuenta";
}

// ===== Registro =====
async function enviarRegistro(e) {
    e.preventDefault();
    mensaje("");
    const nombre = $("reg-nombre").value.trim();
    const email = $("reg-email").value.trim().toLowerCase();
    const clave = $("reg-clave").value;
    const clave2 = $("reg-clave2").value;

    if (nombre.length < 2 || nombre.length > 40) return mensaje("El nombre debe tener entre 2 y 40 caracteres.");
    const nac = $("reg-nacimiento");
    if (nac) {
        if (!nac.value) return mensaje("Indica tu fecha de nacimiento.");
        if (edad(nac.value) < 18) return mensaje("Debes ser mayor de 18 años.");
    } else if ($("reg-mayor") && !$("reg-mayor").checked) {
        return mensaje("Debes confirmar que eres mayor de 18 años.");
    }
    if (clave.length < 8 || !/[A-Za-z]/.test(clave) || !/[0-9]/.test(clave)) return mensaje("La contraseña debe tener mínimo 8 caracteres, con letras y números.");
    if (clave !== clave2) return mensaje("Las contraseñas no coinciden.");

    registrando = true;
    let cred = null;
    try {
        cred = await createUserWithEmailAndPassword(auth, email, clave);
        await setDoc(doc(db, "users", cred.user.uid), {
            nombre, email, role: "usuario", bloqueado: false, createdAt: serverTimestamp()
        });
        try { await sendEmailVerification(cred.user); } catch (_) {}
        window.sesion = perfil(cred.user.uid, { nombre, email, role: "usuario", bloqueado: false });
        registrando = false;
        pintarSesion();
        $("form-registro").reset();
        cerrarAuth();
    } catch (err) {
        registrando = false;
        if (cred) { try { await deleteUser(cred.user); } catch (_) {} }
        mensaje(traducirError(err));
    }
}

// ===== Login =====
async function enviarLogin(e) {
    e.preventDefault();
    mensaje("");
    try {
        await signInWithEmailAndPassword(auth, $("login-email").value.trim().toLowerCase(), $("login-clave").value);
        $("form-login").reset();
        cerrarAuth();
    } catch (err) {
        mensaje(err.code === "auth/network-request-failed" ? traducirError(err) : "Correo o contraseña incorrectos.");
    }
}

async function recuperarClave() {
    const email = $("login-email").value.trim().toLowerCase();
    if (!email) return mensaje("Escribe tu correo arriba y vuelve a pulsar.");
    try { await sendPasswordResetEmail(auth, email); } catch (_) {}
    mensaje("Si el correo existe, te enviamos un enlace para restablecer la contraseña.", "ok");
}

async function cerrarSesion() { await signOut(auth); }

onAuthStateChanged(auth, async (user) => {
    if (registrando) return;
    if (!user) { window.sesion = null; pintarSesion(); return; }
    try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (!snap.exists()) {
            await signOut(auth);
            abrirAuth("login");
            return mensaje("Tu perfil no existe. Crea la cuenta de nuevo.");
        }
        const p = perfil(user.uid, snap.data());
        if (p.bloqueado) {
            await signOut(auth);
            abrirAuth("login");
            return mensaje("Tu cuenta está bloqueada.");
        }
        window.sesion = p;
        pintarSesion();
    } catch (err) {
        window.sesion = null;
        pintarSesion();
    }
});

function pintarSesion() {
    const s = window.sesion;
    $("btn-ingresar").hidden = !!s;
    $("btn-salir").hidden = !s;
    $("user-chip").hidden = !s;
    $("saldo-badge").hidden = !s;
    const staff = !!s && (s.role === "admin" || s.role === "moderador");
    $("nav-panel").hidden = !staff;
    const panel = $("panel");
    if (panel) panel.hidden = !staff;
    if (s) {
        $("user-nombre").textContent = s.nombre;
        const rol = $("user-rol");
        rol.textContent = s.role;
        rol.className = "rol-badge rol-" + s.role;
        $("saldo-usuario").textContent = fmt(s.saldo);
    }
    if (staff && panel) cargarUsuarios();
    cargarCrud();
}

// ===== Apuesta (demo: el saldo vive en memoria) =====
window.confirmarApuesta = async function (monto) {
    const s = window.sesion;
    if (monto > s.saldo) throw new Error("saldo");
    s.saldo -= monto;
    $("saldo-usuario").textContent = fmt(s.saldo);
    return s.saldo;
};

window.realizarApuesta = async function () {
    if (!window.sesion) {
        alert("Inicia sesión para confirmar tu apuesta.");
        abrirAuth("login");
        return;
    }
    const monto = parseFloat($("monto-apuesta").value) || 0;
    if (typeof cuotaSeleccionada === "undefined" || cuotaSeleccionada === 0) {
        alert("Por favor, selecciona una cuota primero.");
        return;
    }
    if (monto < 1000) { alert("El monto mínimo para apostar es $1.000."); return; }
    if (monto > window.sesion.saldo) { alert("Saldo insuficiente."); return; }
    await window.confirmarApuesta(monto);
    alert(`¡Apuesta confirmada por $${fmt(monto)} a ${equipoSeleccionado}!`);
};

// ===== Panel de usuarios =====
async function cargarUsuarios() {
    const s = window.sesion;
    const cuerpo = $("tabla-usuarios");
    if (!s || !cuerpo) return;
    $("panel-error").textContent = "";
    try {
        const res = await getDocs(collection(db, "users"));
        const lista = res.docs.map((d) => perfil(d.id, d.data()))
            .sort((a, b) => a.nombre.localeCompare(b.nombre));
        cuerpo.replaceChildren();
        lista.forEach((u) => cuerpo.appendChild(filaUsuario(u, s)));
        $("stat-total").textContent = lista.length;
        $("stat-staff").textContent = lista.filter((u) => u.role !== "usuario").length;
        $("stat-bloqueados").textContent = lista.filter((u) => u.bloqueado).length;
    } catch (err) {
        $("panel-error").textContent = "No se pudo cargar: " + traducirError(err);
    }
}

function celda(texto) {
    const td = document.createElement("td");
    td.textContent = texto;
    return td;
}

function filaUsuario(u, s) {
    const esAdmin = s.role === "admin";
    const esYo = u.uid === s.uid;
    const tr = document.createElement("tr");

    const tdRol = document.createElement("td");
    if (esAdmin && !esYo) {
        const sel = document.createElement("select");
        ["usuario", "moderador", "admin"].forEach((r) => {
            const o = document.createElement("option");
            o.value = r; o.textContent = r; o.selected = r === u.role;
            sel.appendChild(o);
        });
        sel.addEventListener("change", () => actualizar(u.uid, { role: sel.value }));
        tdRol.appendChild(sel);
    } else {
        const span = document.createElement("span");
        span.className = "rol-badge rol-" + u.role;
        span.textContent = u.role;
        tdRol.appendChild(span);
    }

    const tdEstado = document.createElement("td");
    const st = document.createElement("span");
    st.className = "estado " + (u.bloqueado ? "estado-bloqueado" : "estado-activo");
    st.textContent = u.bloqueado ? "Bloqueado" : "Activo";
    tdEstado.appendChild(st);

    const tdAccion = document.createElement("td");
    if (!esYo && (esAdmin || (s.role === "moderador" && u.role === "usuario"))) {
        const b = document.createElement("button");
        b.className = "btn-tabla";
        b.textContent = u.bloqueado ? "Desbloquear" : "Bloquear";
        b.addEventListener("click", () => actualizar(u.uid, { bloqueado: !u.bloqueado }));
        tdAccion.appendChild(b);
    }

    tr.append(celda(u.nombre), celda(u.email), tdRol, tdEstado, tdAccion);
    return tr;
}

async function actualizar(uid, cambios) {
    $("panel-error").textContent = "";
    try {
        await updateDoc(doc(db, "users", uid), cambios);
    } catch (err) {
        $("panel-error").textContent = "No se pudo actualizar: " + traducirError(err);
    }
    await cargarUsuarios();
}


// ===== CRUD de deportes y ligas (solo admin; requiere las reglas de deportes y ligas) =====
let deportes = [];
let ligas = [];
const DEPORTES_SQL = [{ id: "1", nombre: "Futbol" }, { id: "2", nombre: "Voleibol" }, { id: "3", nombre: "Baloncesto" }];
const LIGAS_SQL = [
    { id: "1", idDeporte: 1, nombre: "Liga Colombiana", pais: "Colombia" },
    { id: "2", idDeporte: 1, nombre: "LaLiga", pais: "España" },
    { id: "3", idDeporte: 2, nombre: "Liga de Voleibol", pais: "Colombia" },
    { id: "4", idDeporte: 3, nombre: "NBA", pais: "Estados Unidos" }
];

function botonTabla(texto, fn) {
    const b = document.createElement("button");
    b.className = "btn-tabla";
    b.textContent = texto;
    b.style.marginRight = "6px";
    b.addEventListener("click", fn);
    return b;
}

async function cargarCrud() {
    const sec = $("crud");
    if (!sec) return;
    const s = window.sesion;
    const admin = !!s && s.role === "admin";
    sec.hidden = !admin;
    if (!admin) return;
    $("crud-error").textContent = "";
    try {
        const [rd, rl] = await Promise.all([getDocs(collection(db, "deportes")), getDocs(collection(db, "ligas"))]);
        deportes = rd.docs.map((d) => ({ id: d.id, nombre: d.data().nombre })).sort((a, b) => Number(a.id) - Number(b.id));
        ligas = rl.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => Number(a.id) - Number(b.id));
        const nom = (id) => (deportes.find((d) => Number(d.id) === Number(id)) || {}).nombre || "?";

        const td = $("tabla-deportes");
        td.replaceChildren();
        deportes.forEach((d) => {
            const tr = document.createElement("tr");
            const acc = document.createElement("td");
            acc.append(botonTabla("Editar", () => editarDeporte(d)), botonTabla("Eliminar", () => borrarDeporte(d)));
            tr.append(celda(d.id), celda(d.nombre), acc);
            td.appendChild(tr);
        });

        const tl = $("tabla-ligas");
        tl.replaceChildren();
        ligas.forEach((l) => {
            const tr = document.createElement("tr");
            const acc = document.createElement("td");
            acc.append(botonTabla("Editar", () => editarLiga(l)), botonTabla("Eliminar", () => borrarLiga(l)));
            tr.append(celda(l.id), celda(nom(l.idDeporte)), celda(l.nombre), celda(l.pais), acc);
            tl.appendChild(tr);
        });

        const sel = $("liga-deporte");
        sel.replaceChildren();
        deportes.forEach((d) => {
            const o = document.createElement("option");
            o.value = d.id; o.textContent = d.nombre;
            sel.appendChild(o);
        });
    } catch (err) {
        $("crud-error").textContent = "No se pudo cargar: " + traducirError(err) + " (¿pegaste las reglas de deportes y ligas?)";
    }
}

const siguienteId = (lista) => String(Math.max(0, ...lista.map((x) => Number(x.id) || 0)) + 1);

async function crudOp(fn) {
    $("crud-error").textContent = "";
    try { await fn(); } catch (err) { $("crud-error").textContent = "No se pudo guardar: " + traducirError(err); }
    await cargarCrud();
}

async function agregarDeporte(e) {
    e.preventDefault();
    const nombre = $("dep-nombre").value.trim();
    if (!nombre) return;
    if (deportes.some((d) => d.nombre.toLowerCase() === nombre.toLowerCase())) {
        $("crud-error").textContent = "Ese deporte ya existe.";
        return;
    }
    await crudOp(() => setDoc(doc(db, "deportes", siguienteId(deportes)), { nombre }));
    $("dep-nombre").value = "";
}

async function editarDeporte(d) {
    const nombre = (prompt("Nuevo nombre del deporte:", d.nombre) || "").trim();
    if (!nombre || nombre === d.nombre) return;
    await crudOp(() => updateDoc(doc(db, "deportes", d.id), { nombre }));
}

async function borrarDeporte(d) {
    if (ligas.some((l) => Number(l.idDeporte) === Number(d.id))) {
        $("crud-error").textContent = "Primero elimina las ligas de " + d.nombre + ".";
        return;
    }
    if (!confirm("¿Eliminar el deporte " + d.nombre + "?")) return;
    await crudOp(() => deleteDoc(doc(db, "deportes", d.id)));
}

async function agregarLiga(e) {
    e.preventDefault();
    const nombre = $("liga-nombre").value.trim();
    const pais = $("liga-pais").value.trim();
    const idDeporte = Number($("liga-deporte").value);
    if (!nombre || !pais || !idDeporte) return;
    if (ligas.some((l) => l.nombre.toLowerCase() === nombre.toLowerCase() && l.pais.toLowerCase() === pais.toLowerCase())) {
        $("crud-error").textContent = "Esa liga ya existe en ese país.";
        return;
    }
    await crudOp(() => setDoc(doc(db, "ligas", siguienteId(ligas)), { idDeporte, nombre, pais }));
    $("liga-nombre").value = "";
    $("liga-pais").value = "";
}

async function editarLiga(l) {
    const nombre = (prompt("Nombre de la liga:", l.nombre) || "").trim();
    if (!nombre) return;
    const pais = (prompt("País:", l.pais) || "").trim();
    if (!pais || (nombre === l.nombre && pais === l.pais)) return;
    await crudOp(() => updateDoc(doc(db, "ligas", l.id), { nombre, pais }));
}

async function borrarLiga(l) {
    if (!confirm("¿Eliminar la liga " + l.nombre + "?")) return;
    await crudOp(() => deleteDoc(doc(db, "ligas", l.id)));
}

async function cargarDatosIniciales() {
    await crudOp(async () => {
        const batch = writeBatch(db);
        DEPORTES_SQL.forEach((d) => batch.set(doc(db, "deportes", d.id), { nombre: d.nombre }));
        LIGAS_SQL.forEach((l) => batch.set(doc(db, "ligas", l.id), { idDeporte: l.idDeporte, nombre: l.nombre, pais: l.pais }));
        await batch.commit();
    });
}

// ===== Compatibilidad con el HTML nuevo: quita lo que estas reglas no permiten =====
(function limpiarHtml() {
    document.querySelectorAll(".tabla-usuarios thead th").forEach((th) => {
        if (th.textContent.trim() === "Saldo") th.remove();
    });
    ["btn-seed", "crud"].forEach((id) => { const el = $(id); if (el) el.remove(); });
    const panel = $("panel");
    if (panel) {
        const sec = document.createElement("section");
        sec.id = "crud";
        sec.className = "container";
        sec.hidden = true;
        sec.innerHTML = `
            <div class="section-header"><h2><i class="fa-solid fa-database"></i> Deportes y ligas</h2></div>
            <p id="crud-error" class="panel-error"></p>
            <button type="button" class="btn-tabla" id="btn-seed">Cargar deportes y ligas del SQL</button>
            <h3 style="margin-top:1rem">Deportes</h3>
            <form id="form-deporte" style="display:flex;flex-wrap:wrap;gap:8px;margin:0.8rem 0">
                <input type="text" id="dep-nombre" placeholder="Nombre del deporte" maxlength="40" required style="flex:1 1 140px;padding:0.6rem;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff">
                <button type="submit" class="btn-tabla">Agregar</button>
            </form>
            <div class="tabla-wrap"><table class="tabla-usuarios">
                <thead><tr><th>ID</th><th>Nombre</th><th>Acción</th></tr></thead>
                <tbody id="tabla-deportes"></tbody></table></div>
            <h3 style="margin-top:1.5rem">Ligas</h3>
            <form id="form-liga" style="display:flex;flex-wrap:wrap;gap:8px;margin:0.8rem 0">
                <select id="liga-deporte" required style="flex:1 1 140px;padding:0.6rem;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff"></select>
                <input type="text" id="liga-nombre" placeholder="Nombre de la liga" maxlength="80" required style="flex:1 1 140px;padding:0.6rem;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff">
                <input type="text" id="liga-pais" placeholder="País" maxlength="60" required style="flex:1 1 140px;padding:0.6rem;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff">
                <button type="submit" class="btn-tabla">Agregar</button>
            </form>
            <div class="tabla-wrap"><table class="tabla-usuarios">
                <thead><tr><th>ID</th><th>Deporte</th><th>Liga</th><th>País</th><th>Acción</th></tr></thead>
                <tbody id="tabla-ligas"></tbody></table></div>`;
        panel.insertAdjacentElement("afterend", sec);
        $("form-deporte").addEventListener("submit", agregarDeporte);
        $("form-liga").addEventListener("submit", agregarLiga);
        $("btn-seed").addEventListener("click", cargarDatosIniciales);
    }
})();

Object.assign(window, {
  
