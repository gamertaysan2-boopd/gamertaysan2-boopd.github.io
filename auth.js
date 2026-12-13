import {
    doc, getDoc, setDoc, addDoc, getDocs, updateDoc, deleteDoc,
    collection, query, where, orderBy, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/**
 * CREATE: Crea un documento con ID automático (addDoc) o con un ID específico (setDoc).
 */
export async function crearDocumento(db, coleccion, datos, idPersonalizado = null) {
    const payload = {
        ...datos,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    };

    if (idPersonalizado) {
        const ref = doc(db, coleccion, idPersonalizado);
        await setDoc(ref, payload, { merge: false });
        return { id: idPersonalizado, ...payload };
    }

    const colRef = collection(db, coleccion);
    const docRef = await addDoc(colRef, payload);
    return { id: docRef.id, ...payload };
}

/**
 * READ: Obtiene un documento por ID o una lista de documentos con orden opcional.
 */
export async function obtenerDocumentoPorId(db, coleccion, id) {
    const ref = doc(db, coleccion, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
}

export async function listarDocumentos(db, coleccion, { campoOrden = "createdAt", direccion = "desc", filtro = null } = {}) {
    const colRef = collection(db, coleccion);
    const restricciones = [];

    if (filtro && filtro.campo && filtro.operador && filtro.valor !== undefined) {
        restricciones.push(where(filtro.campo, filtro.operador, filtro.valor));
    }
    if (campoOrden) {
        restricciones.push(orderBy(campoOrden, direccion));
    }

    const q = restricciones.length > 0 ? query(colRef, ...restricciones) : colRef;
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * UPDATE: Actualiza campos específicos de un documento existente.
 */
export async function actualizarDocumento(db, coleccion, id, cambios) {
    const ref = doc(db, coleccion, id);
    const payload = {
        ...cambios,
        updatedAt: serverTimestamp()
    };
    await updateDoc(ref, payload);
    return { id, ...payload };
}

/**
 * DELETE: Elimina un documento por ID.
 */
export async function eliminarDocumento(db, coleccion, id) {
    const ref = doc(db, coleccion, id);
    await deleteDoc(ref);
    return id;
}
