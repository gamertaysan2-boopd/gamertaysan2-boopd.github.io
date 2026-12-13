// Sesión, roles, saldo y datos (deporte / liga / auditoria_saldo) con Firebase.
// Estructura equivalente a base-de-datos/proyecto_deportivo.sql
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
    getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
    signOut, sendEmailVerification, sendPasswordResetEmail, deleteUser
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
    getFirestore, doc, getDoc, getDocs, collection, query, where, updateDoc, setDoc, deleteDoc,
    writeBatch, runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const SALDO_INICIAL = 50000;
const fmt = (n) => Number(n || 0).toLocaleString("es-CO");
let registrando = false;

// Datos iniciales (secciones 9 y 10 del SQL)
const DEPORTES_SQL = [
    { id: "1", nombre: "Futbol" },
    { id: "2", nombre: "Voleibol" },
    { id: "3", nombre: "Baloncesto" }
];
const LIGAS_SQL = [
    { id: "1", idDeporte: 1, nombre: "Liga Colombiana", pais: "Colombia" },
    { id: "2", idDeporte: 1, nombre: "LaLiga", pais: "España" },
    { id: "3", idDeporte: 2, nombre: "Liga de Voleibol", pais: "Colombia" },
    { id: "4", idDeporte: 3, nombre: "NBA", pais: "Estados Unidos" }
];
const ID_DEPORTE = { futbol: 1, voleibol: 2, baloncesto: 3 };

// fn_edad del SQL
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
        "permission-denied": "Las reglas de Firestore no permiten esto. Revisa que pegaste firestore.rules completo y lo publicaste.",
        "auth/email-already-in-use": "Ese correo ya tiene una cuenta. Prueba entrar.",
        "auth/invalid-email": "El correo no es válido.",
        "auth/weak-password": "La contraseña es muy débil (mínimo 8, con letras y números).",
        "auth/operation-not-allowed": "Falta activar Correo/contraseña en Firebase → Authentication → Método de acceso.",
        "auth/unauthorized-domain": "Falta agregar tu dominio en Firebase → Authentication → Configuración → Dominios autorizados.",
        "auth/configuration-not-found": "Firebase Authentication no está iniciado: entra a Authentication y pulsa Comenzar.",
        "auth/invalid-api-key": "La apiKey de firebase-config.js no es válida.",
        "auth/network-request-failed": "Sin conexión. Revisa tu internet.",
        "auth/too-many-requests": "Demasiados intentos. Espera un momento.",
        "failed-precondition": "Falta crear la base de datos: Firebase → Firestore Database → Crear base de datos.",
        "not-found": "Falta crear la base de datos: Firebase → Firestore Database → Crear base de datos.",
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
        estado: d.estado || (d.bloqueado ? "SUSPENDIDO" : "ACTIVO"),
        saldo: Number(d.saldo || 0),
        fechaNacimiento: d.fechaNacimiento || ""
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

// ===== Registro (sp_registrar_usuario + trg_usuario_bi + sp_agregar_puntos) =====
async function enviarRegistro(e) {
    e.preventDefault();
    mensaje("");
    const nombre = $("reg-nombre").value.trim();
    const email = $("reg-email").value.trim().toLowerCase();
    const clave = $("reg-clave").value;
    const clave2 = $("reg-clave2").value;
    const nacimiento = $("reg-nacimiento").value;

    if (nombre.length < 2 || nombre.length > 40) return mensaje("El nombre debe tener entre 2 y 40 caracteres.");
    if (!nacimiento) return mensaje("Indica tu fecha de nacimiento.");
    if (edad(nacimiento) < 18) return mensaje("El usuario debe ser mayor de 18 años.");
    if (clave.length < 8 || !/[A-Za-z]/.test(clave) || !/[0-9]/.test(clave)) return mensaje("La contraseña debe tener mínimo 8 caracteres, con letras y números.");
    if (clave !== clave2) return mensaje("Las contraseñas no coinciden.");

    registrando = true;
    let cred = null;
    try {
        cred = await createUserWithEmailAndPassword(auth, email, clave);
        const batch = writeBatch(db);
        batch.set(doc(db, "users", cred.user.uid), {
            nombre, email, role: "usuario", estado: "ACTIVO",
            saldo: SALDO_INICIAL, fechaNacimiento: nacimiento, createdAt: serverTimestamp()
        });
        batch.set(doc(collection(db, "auditoria_saldo")), {
            uid: cred.user.uid, porUid: cred.user.uid,
            saldoAnterior: 0, saldoNuevo: SALDO_INICIAL, fecha: serverTimestamp()
        });
        await batch.commit();
        try { await sendEmailVerification(cred.user); } catch (_) {}
        window.sesion = perfil(cred.user.uid, { nombre, email, role: "usuario", estado: "ACTIVO", saldo: SALDO_INICIAL, fechaNacimiento: nacimiento });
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
        if (p.estado !== "ACTIVO") {
            await signOut(auth);
            abrirAuth("login");
            return mensaje(p.estado === "SUSPENDIDO" ? "Tu cuenta está suspendida." : "Tu cuenta está cerrada.");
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

// ===== Apostar: descuenta saldo y deja fila en auditoria_saldo =====
window.confirmarApuesta = async function (monto) {
    const s = window.sesion;
    const refUser = doc(db, "users", s.uid);
    const nuevo = await runTransaction(db, async (tx) => {
        const snap = await tx.get(refUser);
        const d = snap.data();
        const actual = Number(d.saldo || 0);
        if ((d.estado || "ACTIVO") !== "ACTIVO") throw new Error("cuenta");
        if (monto > actual) throw new Error("saldo");
        const n = actual - monto;
        tx.update(refUser, { saldo: n });
        tx.set(doc(collection(db, "auditoria_saldo")), {
            uid: s.uid, porUid: s.uid, saldoAnterior: actual, saldoNuevo: n, fecha: serverTimestamp()
        });
        return n;
    });
    s.saldo = nuevo;
    $("saldo-usuario").textContent = fmt(nuevo);
    return nuevo;
};

// Historial de saldo (auditoria_saldo): toca el saldo en la barra
async function verHistorial() {
    const s = window.sesion;
    if (!s) return;
    try {
        const res = await getDocs(query(collection(db, "auditoria_saldo"), where("uid", "==", s.uid)));
        const filas = res.docs.map((d) => d.data())
            .sort((a, b) => (b.fecha?.seconds || 0) - (a.fecha?.seconds || 0))
            .slice(0, 10)
            .map((r) => {
                const f = r.fecha ? new Date(r.fecha.seconds * 1000).toLocaleString("es-CO") : "";
                return `${f}: $${fmt(r.saldoAnterior)} → $${fmt(r.saldoNuevo)}`;
            });
        alert(filas.length ? "Últimos movimientos de saldo:\n\n" + filas.join("\n") : "Sin movimientos todavía.");
    } catch (err) {
        alert("No se pudo cargar el historial.");
    }
}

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
        $("stat-bloqueados").textContent = lista.filter((u) => u.estado !== "ACTIVO").length;
        const seed = $("btn-seed");
        if (seed) seed.hidden = s.role !== "admin";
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

    const tdNombre = celda(u.nombre);
    if (esAdmin) {
        const b = document.createElement("button");
        b.className = "btn-tabla";
        b.textContent = "✏️";
        b.title = "Editar nombre";
        b.style.marginLeft = "8px";
        b.addEventListener("click", () => cambiarNombre(u));
        tdNombre.appendChild(b);
    }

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
    st.className = "estado " + (u.estado === "ACTIVO" ? "estado-activo" : "estado-bloqueado");
    st.textContent = u.estado;
    tdEstado.appendChild(st);

    const tdSaldo = celda("$" + fmt(u.saldo));
    const tdAccion = document.createElement("td");

    const puedeSuspender = !esYo && u.estado !== "CERRADO" && (esAdmin || (s.role === "moderador" && u.role === "usuario"));
    if (puedeSuspender) {
        const b = document.createElement("button");
        b.className = "btn-tabla";
        const suspendido = u.estado === "SUSPENDIDO";
        b.textContent = suspendido ? "Reactivar" : "Suspender";
        b.addEventListener("click", () => actualizar(u.uid, { estado: suspendido ? "ACTIVO" : "SUSPENDIDO" }));
        tdAccion.appendChild(b);
    }
    if (esAdmin) {
        const b = document.createElement("button");
        b.className = "btn-tabla";
        b.textContent = "+ Puntos";
        b.style.marginLeft = "6px";
        b.addEventListener("click", () => agregarPuntos(u));
        tdAccion.appendChild(b);
    }

    tr.append(tdNombre, celda(u.email), tdRol, tdEstado, tdSaldo, tdAccion);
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

async function cambiarNombre(u) {
    const n = (prompt("Nuevo nombre (2 a 40 caracteres):", u.nombre) || "").trim().slice(0, 40);
    if (!n || n === u.nombre) return;
    if (n.length < 2) { $("panel-error").textContent = "El nombre debe tener entre 2 y 40 caracteres."; return; }
    await actualizar(u.uid, { nombre: n, updatedAt: serverTimestamp() });
    if (window.sesion && u.uid === window.sesion.uid) {
        window.sesion.nombre = n;
        pintarSesion();
    }
}

// sp_agregar_puntos del SQL: monto > 0 + fila en auditoria_saldo
async function agregarPuntos(u) {
    const monto = Number(prompt("Puntos a agregar a " + u.nombre + ":", "10000"));
    if (!Number.isFinite(monto) || monto <= 0) {
        $("panel-error").textContent = "Los puntos deben ser mayores a cero.";
        return;
    }
    $("panel-error").textContent = "";
    try {
        const refUser = doc(db, "users", u.uid);
        await runTransaction(db, async (tx) => {
            const snap = await tx.get(refUser);
            const actual = Number(snap.data().saldo || 0);
            const nuevo = actual + monto;
            tx.update(refUser, { saldo: nuevo });
            tx.set(doc(collection(db, "auditoria_saldo")), {
                uid: u.uid, porUid: window.sesion.uid,
                saldoAnterior: actual, saldoNuevo: nuevo, fecha: serverTimestamp()
            });
        });
        if (u.uid === window.sesion.uid) {
            window.sesion.saldo += monto;
            pintarSesion();
        }
    } catch (err) {
        $("panel-error").textContent = "No se pudo agregar: " + traducirError(err);
    }
    await cargarUsuarios();
}

// Carga deporte y liga del SQL en Firestore (solo admin, una vez)
async function cargarDatosIniciales() {
    $("panel-error").textContent = "";
    try {
        const batch = writeBatch(db);
        DEPORTES_SQL.forEach((d) => batch.set(doc(db, "deportes", d.id), { nombre: d.nombre }));
        LIGAS_SQL.forEach((l) => batch.set(doc(db, "ligas", l.id), { idDeporte: l.idDeporte, nombre: l.nombre, pais: l.pais }));
        await batch.commit();
        alert("Deportes y ligas cargados.");
        pintarLigas();
    } catch (err) {
        $("panel-error").textContent = "No se pudo cargar: " + traducirError(err);
    }
}

// Ligas del deporte (tabla liga) en la página de detalle
async function pintarLigas() {
    const cont = $("lista-ligas");
    if (!cont) return;
    const id = ID_DEPORTE[new URLSearchParams(location.search).get("deporte")];
    if (!id) return;
    try {
        const res = await getDocs(query(collection(db, "ligas"), where("idDeporte", "==", id)));
        cont.replaceChildren();
        if (res.empty) { cont.textContent = "Ligas: aún no cargadas."; return; }
        const titulo = document.createElement("strong");
        titulo.textContent = "Ligas disponibles:";
        cont.appendChild(titulo);
        res.docs.forEach((d) => {
            const l = d.data();
            const chip = document.createElement("span");
            chip.className = "liga-chip";
            chip.textContent = l.nombre + " · " + l.pais;
            cont.appendChild(chip);
        });
    } catch (err) {
        cont.textContent = "";
    }
}


// ===== CRUD de deportes y ligas (solo admin) =====
let deportes = [];
let ligas = [];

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
        deportes = rd.docs.map((d) => ({ id: d.id, nombre: d.data().nombre }))
            .sort((a, b) => Number(a.id) - Number(b.id));
        ligas = rl.docs.map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => Number(a.id) - Number(b.id));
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
        $("crud-error").textContent = "No se pudo cargar: " + traducirError(err);
    }
}

function siguienteId(lista) {
    return String(Math.max(0, ...lista.map((x) => Number(x.id) || 0)) + 1);
}

async function crudOp(fn) {
    $("crud-error").textContent = "";
    try { await
