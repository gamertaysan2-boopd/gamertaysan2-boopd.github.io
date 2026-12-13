async function cambiarNombre(uid, nuevoNombreRaw, u, inputEl, btnGuardar) {
    const nuevoNombre = nuevoNombreRaw.trim().slice(0, 40);
    $("panel-error").textContent = "";

    if (nuevoNombre.length < 2 || nuevoNombre.length > 40) {
        $("panel-error").textContent = "El nombre debe tener entre 2 y 40 caracteres.";
        inputEl.focus();
        return;
    }

    if (nuevoNombre === u.nombre) {
        cargarUsuarios();
        return;
    }

    inputEl.disabled = true;
    if (btnGuardar) btnGuardar.disabled = true;

    try {
        await updateDoc(doc(db, "users", uid), {
            nombre: nuevoNombre,
            updatedAt: serverTimestamp()
        });
        u.nombre = nuevoNombre;

        // Si el admin editó su propio nombre, actualiza también la sesión visible
        if (window.sesion && uid === window.sesion.uid) {
            window.sesion.nombre = nuevoNombre;
            pintarSesion();
        } else {
            await cargarUsuarios();
        }
    } catch (err) {
        $("panel-error").textContent = "No se pudo cambiar el nombre: " + traducirError(err);
        inputEl.disabled = false;
        if (btnGuardar) btnGuardar.disabled = false;
    }
}
