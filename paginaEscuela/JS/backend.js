/* ==========================================================================
   Capa de datos y de acceso (backend)

   Dos implementaciones con la misma interfaz:
     - SupabaseBackend: producción (Auth + Postgres + Storage de Supabase).
     - LocalBackend:    demostración, todo en este navegador (sin servidor).
   Se elige según JS/supabase-config.js. Si Supabase está configurado y falla,
   NO se cae al modo local (para no aparentar que se guardó algo): se muestra
   un error.

   Interfaz:
     backend.kind                  'supabase' | 'local'
     backend.auth                  onChange(cb), signIn(usuario, clave), signOut()
     backend.careers / .teachers / .students / .calendars / .images / .directory
                                   list() -> [json] | null, save(json), remove(id)
                                   (students también: removeByCareer(careerId))
     backend.files                 putPdf(id, file), removePdfs(ids),
                                   getPdfUrl(id, version, downloadName),
                                   putImage(id, blob), removeImage(id), getImageUrl(id, version)
   `list()` devuelve null solo en modo local la primera vez (para cargar datos de ejemplo).
   ========================================================================== */
(function () {
  'use strict';

  const { store, AuthManager, runtime } = window.UniKino;
  const SCRIPT_URL = (document.currentScript && document.currentScript.src) || new URL('JS/backend.js', document.baseURI).href;

  /* ======================================================================
     Modo demostración (local)
     ====================================================================== */

  class LocalAuthProvider {
    static USER = 'admin';
    static PASS = 'admin';
    static KEY = 'unikino.rol';

    onChange(callback) {
      this._callback = callback;
      callback({ admin: store.get('sessionStorage', LocalAuthProvider.KEY) === 'administrador', label: 'demostración' });
    }

    async signIn(user, pass) {
      if (user !== LocalAuthProvider.USER || pass !== LocalAuthProvider.PASS) {
        return { ok: false, message: 'Usuario o contraseña incorrectos.' };
      }
      store.set('sessionStorage', LocalAuthProvider.KEY, 'administrador');
      this._callback({ admin: true, label: 'demostración' });
      return { ok: true };
    }

    async signOut() {
      store.remove('sessionStorage', LocalAuthProvider.KEY);
      this._callback({ admin: false, label: '' });
    }
  }

  /** Lista de documentos guardada como un arreglo en localStorage. */
  class LocalCollection {
    constructor(key) { this.key = key; }

    _read() {
      const raw = store.get('localStorage', this.key);
      return Array.isArray(raw) ? raw : null;
    }

    _write(items) {
      if (!store.set('localStorage', this.key, items)) {
        throw new Error('No se pudo guardar en el navegador. Revisa que el almacenamiento no esté lleno o bloqueado.');
      }
    }

    async list() { return this._read(); }

    async save(json) {
      const items = this._read() || [];
      const index = items.findIndex((i) => i.id === json.id);
      if (index === -1) items.push(json); else items[index] = json;
      this._write(items);
    }

    async remove(id) {
      this._write((this._read() || []).filter((i) => i.id !== id));
    }
  }

  class LocalStudents extends LocalCollection {
    async removeByCareer(careerId) {
      this._write((this._read() || []).filter((i) => i.careerId !== careerId));
    }
  }

  /** Archivos PDF en IndexedDB (no caben en localStorage). */
  class LocalFiles {
    static DB_NAME = 'unikino-cartas';
    static STORE = 'cartas';

    constructor() { this._dbPromise = null; }

    _open() {
      if (!this._dbPromise) {
        this._dbPromise = new Promise((resolve, reject) => {
          if (!window.indexedDB) { reject(new Error('Este navegador no permite guardar archivos PDF.')); return; }
          const request = indexedDB.open(LocalFiles.DB_NAME, 1);
          request.onupgradeneeded = () => request.result.createObjectStore(LocalFiles.STORE, { keyPath: 'id' });
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(new Error('El navegador no permite guardar archivos PDF.'));
        });
        this._dbPromise.catch(() => { this._dbPromise = null; });
      }
      return this._dbPromise;
    }

    async _run(mode, work) {
      const db = await this._open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(LocalFiles.STORE, mode);
        const request = work(tx.objectStore(LocalFiles.STORE));
        tx.oncomplete = () => resolve(request ? request.result : undefined);
        tx.onabort = tx.onerror = () => {
          const quota = tx.error && tx.error.name === 'QuotaExceededError';
          reject(new Error(quota ? 'No hay espacio suficiente en el navegador para este archivo.' : 'No se pudo guardar el archivo.'));
        };
      });
    }

    async putPdf(id, file) {
      await this._run('readwrite', (s) => s.put({ id, blob: file.slice(0, file.size, 'application/pdf'), filename: file.name }));
    }

    async removePdfs(ids) {
      await this._run('readwrite', (s) => { ids.forEach((id) => s.delete(id)); });
    }

    async putImage(id, blob) {
      await this._run('readwrite', (s) => s.put({ id: `img:${id}`, blob, filename: `${id}.jpg` }));
    }

    async removeImage(id) {
      await this._run('readwrite', (s) => { s.delete(`img:${id}`); });
    }

    async getImageUrl(id) {
      const record = await this._run('readonly', (s) => s.get(`img:${id}`));
      if (!record) throw new Error('No se encontró la imagen.');
      return URL.createObjectURL(record.blob);
    }

    async getPdfUrl(id) { // la versión y el nombre de descarga no hacen falta con archivos locales
      const record = await this._run('readonly', (s) => s.get(id));
      if (!record) throw new Error('No se encontró el archivo de esta carta descriptiva.');
      const url = URL.createObjectURL(new Blob([record.blob], { type: 'application/pdf' }));
      setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
      return url;
    }
  }

  class LocalBackend {
    constructor() {
      this.kind = 'local';
      this.auth = new LocalAuthProvider();
      this.careers = new LocalCollection('unikino.carreras.v1');
      this.teachers = new LocalCollection('unikino.maestros.v2');
      this.students = new LocalStudents('unikino.alumnos.v1');
      this.calendars = new LocalCollection('unikino.calendarios.v1');
      this.images = new LocalCollection('unikino.imagenes.v1');
      this.directory = new LocalCollection('unikino.directorio.v1');
      this.files = new LocalFiles();
    }
  }

  /* ======================================================================
     Supabase
     ====================================================================== */

  /** Traduce errores de Supabase a mensajes claros en español. */
  function explain(err) {
    const code = String((err && (err.code || err.error_code)) || '');
    const status = Number(err && (err.status || err.statusCode)) || 0;
    const text = String((err && err.message) || '');
    if (/jwt expired/i.test(text) || code === 'PGRST301') {
      return new Error('Tu sesión expiró. Cierra sesión y vuelve a entrar como administrador.');
    }
    if (code === '42501' || status === 401 || status === 403 || /row-level security|permission denied|not authorized|unauthorized/i.test(text)) {
      const denied = new Error('No tienes permiso para esta acción. Cierra sesión y vuelve a entrar como administrador.');
      denied.permission = true; // las pantallas pueden distinguir "sin permiso" de otros errores
      return denied;
    }
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(text)) {
      return new Error('No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.');
    }
    if (status === 429) return new Error('Demasiadas solicitudes seguidas. Espera un momento e inténtalo de nuevo.');
    if (status === 413 || /payload too large|maximum allowed size|exceeded the maximum/i.test(text)) {
      return new Error('El archivo es demasiado grande para el servidor.');
    }
    if (code === '23505') return new Error('Ya existe un registro con esos datos (por ejemplo, una matrícula repetida).');
    if (code === '23503') return new Error('La carrera de este registro ya no existe. Recarga la página.');
    if (code === '23514' || code === '22001') return new Error('Algún dato no cumple las reglas del servidor (por ejemplo, es demasiado largo).');
    return new Error(text || 'Ocurrió un error inesperado.');
  }

  class SupabaseAuthProvider {
    constructor(client) {
      this.client = client;
      this._callback = () => {};
    }

    onChange(callback) { this._callback = callback; }

    /**
     * Es administrador quien tiene una fila en la tabla admins (se crea a mano en el panel de Supabase).
     * Devuelve true/false, o null si no se pudo comprobar (por ejemplo, sin conexión).
     */
    async _isAdmin(session) {
      if (!session) return false;
      const { data, error } = await this.client.from('admins').select('user_id').eq('user_id', session.user.id);
      if (error) return null;
      return Array.isArray(data) && data.length > 0;
    }

    async _apply(session) {
      const admin = await this._isAdmin(session);
      this._callback({ admin: admin === true, label: session && admin ? session.user.email || '' : '' });
      // Solo se cierra la sesión si se confirmó que NO es administrador (no por una falla de red).
      if (session && admin === false) await this.client.auth.signOut().catch(() => {});
    }

    /** Lee la sesión abierta (útil al recargar la página) y vigila los cambios. */
    async init() {
      const { data } = await this.client.auth.getSession();
      await this._apply(data.session);
      this.client.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION') return;
        // Supabase pide no hacer consultas dentro de este callback: se difieren.
        setTimeout(() => { this._apply(session); }, 0);
      });
    }

    async signIn(email, pass) {
      const { data, error } = await this.client.auth.signInWithPassword({ email, password: pass });
      if (error) {
        const code = String(error.code || '');
        const text = String(error.message || '');
        if (code === 'invalid_credentials' || code === 'validation_failed' || /invalid login credentials/i.test(text)) {
          return { ok: false, message: 'Correo o contraseña incorrectos.' };
        }
        if (code === 'email_not_confirmed') {
          return { ok: false, message: 'La cuenta no está confirmada. En Supabase, abre Authentication > Users y confírmala.', countAttempt: false };
        }
        if (code === 'over_request_rate_limit' || Number(error.status) === 429) {
          return { ok: false, message: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.', countAttempt: false };
        }
        if (code === 'user_banned') return { ok: false, message: 'Esta cuenta está deshabilitada.', countAttempt: false };
        if (/fetch|network/i.test(text) || error.name === 'AuthRetryableFetchError') {
          return { ok: false, message: 'Sin conexión. Revisa tu internet.', countAttempt: false };
        }
        return { ok: false, message: 'No se pudo iniciar sesión. Inténtalo de nuevo.', countAttempt: false };
      }
      const admin = await this._isAdmin(data.session);
      if (admin === null) {
        await this.client.auth.signOut().catch(() => {});
        return { ok: false, message: 'No se pudo verificar el permiso de administrador. Revisa tu conexión e inténtalo de nuevo.', countAttempt: false };
      }
      if (!admin) {
        await this.client.auth.signOut().catch(() => {});
        return { ok: false, message: 'Esta cuenta no tiene permisos de administrador.' };
      }
      return { ok: true };
    }

    async signOut() {
      await this.client.auth.signOut();
    }
  }

  /** Lee todas las filas de una tabla, de 1000 en 1 (el servidor devuelve como máximo 1000 por consulta). */
  async function fetchAll(client, table, orderColumn = 'id') {
    const PAGE = 1000;
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from(table).select('*').order(orderColumn).range(from, from + PAGE - 1);
      if (error) throw explain(error);
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    return rows;
  }

  /** Tabla de Postgres. `codec` adapta el JSON del modelo a las columnas. */
  class SupabaseTable {
    constructor(client, table, codec) {
      this.client = client;
      this.table = table;
      this.codec = codec;
    }

    async list() {
      return (await fetchAll(this.client, this.table)).map((row) => this.codec.decode(row));
    }

    async save(json) {
      const { error } = await this.client.from(this.table).upsert(this.codec.encode(json), { onConflict: 'id' });
      if (error) throw explain(error);
    }

    async remove(id) {
      const { data, error } = await this.client.from(this.table).delete().eq('id', id).select('id');
      if (error) throw explain(error);
      if (data.length === 0) {
        // Con RLS, un borrado sin permiso no da error: simplemente no borra nada. Se comprueba.
        const check = await this.client.from(this.table).select('id').eq('id', id);
        if (check.error) throw explain(check.error);
        if (check.data.length > 0) throw explain({ code: '42501', message: 'row-level security' });
      }
    }
  }

  const careerCodec = {
    // "order" es palabra reservada en SQL: la columna se llama "position".
    encode: (c) => ({ id: c.id, name: c.name, type: c.type, position: c.order, periods: c.periods }),
    decode: (r) => ({ id: r.id, name: r.name, type: r.type, order: r.position, periods: r.periods })
  };
  const identityCodec = { encode: (x) => x, decode: (x) => x };

  /**
   * Alumnos. El nombre y la carrera están en la tabla pública "alumnos"; la matrícula está en
   * "alumnos_matriculas", que el servidor solo deja leer a los administradores. Por eso un visitante
   * recibe los alumnos con la matrícula vacía y solo un administrador recibe las matrículas.
   */
  class SupabaseStudents {
    constructor(client) {
      this.client = client;
      this.table = new SupabaseTable(client, 'alumnos', identityCodec);
    }

    async list() {
      const rows = await fetchAll(this.client, 'alumnos');
      const matriculas = new Map();
      if (AuthManager.isAdmin) {
        for (const m of await fetchAll(this.client, 'alumnos_matriculas', 'student_id')) matriculas.set(m.student_id, m.matricula);
      }
      return rows.map((r) => ({ id: r.id, name: r.name, careerId: r.career_id, matricula: matriculas.get(r.id) || '' }));
    }

    /** Guarda alumno y matrícula en una sola operación del servidor (si algo falla, no se guarda nada). */
    async save(json) {
      const { error } = await this.client.rpc('guardar_alumno', {
        p_id: json.id, p_name: json.name, p_matricula: json.matricula, p_career_id: json.careerId
      });
      if (error) throw explain(error);
    }

    remove(id) { return this.table.remove(id); } // la matrícula se borra en cascada

    async removeByCareer(careerId) {
      const { error } = await this.client.from('alumnos').delete().eq('career_id', careerId);
      if (error) throw explain(error);
    }
  }

  const calendarCodec = {
    encode: (c) => ({ id: c.id, title: c.title, pdf: c.pdf, created_at: c.createdAt }),
    decode: (r) => ({ id: r.id, title: r.title, pdf: r.pdf, createdAt: Number(r.created_at) || 0 })
  };

  const directoryCodec = {
    encode: (d) => ({ id: d.id, title: d.title, position: d.order, people: d.people }),
    decode: (r) => ({ id: r.id, title: r.title, order: r.position, people: r.people })
  };

  class SupabaseFiles {
    static BUCKET = 'cartas';
    static IMAGE_BUCKET = 'imagenes';

    constructor(client) {
      this.client = client;
      this.bucket = client.storage.from(SupabaseFiles.BUCKET);
      this.imageBucket = client.storage.from(SupabaseFiles.IMAGE_BUCKET);
    }

    /** Nombre de archivo seguro: Storage no admite caracteres como ":" en la ruta. La conversión no se repite para ids distintos. */
    _key(id) {
      return id.replace(/[^A-Za-z0-9-]/g, (c) => `_${c.charCodeAt(0).toString(16)}_`) + '.pdf';
    }

    _imageKey(id) { return this._key(id).replace(/\.pdf$/, '.jpg'); }

    async putPdf(id, file) {
      // La librería usa el tipo que traiga el propio archivo (y puede venir vacío); se fuerza application/pdf.
      const pdf = file.slice(0, file.size, 'application/pdf');
      const { error } = await this.bucket.upload(this._key(id), pdf, { contentType: 'application/pdf', upsert: true });
      if (error) throw explain(error);
    }

    async putImage(id, blob) {
      const jpeg = blob.slice(0, blob.size, 'image/jpeg');
      const { error } = await this.imageBucket.upload(this._imageKey(id), jpeg, { contentType: 'image/jpeg', upsert: true });
      if (error) throw explain(error);
    }

    async removeImage(id) {
      const { error } = await this.imageBucket.remove([this._imageKey(id)]);
      if (error) throw explain(error);
    }

    /** Las imágenes están en un bucket público; `version` evita que el navegador muestre una versión vieja. */
    async getImageUrl(id, version) {
      const { data } = this.imageBucket.getPublicUrl(this._imageKey(id));
      return version ? `${data.publicUrl}?v=${encodeURIComponent(version)}` : data.publicUrl;
    }

    async removePdfs(ids) {
      if (!ids.length) return;
      const { error } = await this.bucket.remove(ids.map((id) => this._key(id)));
      if (error) throw explain(error);
    }

    /**
     * Los PDF están en un bucket público: el enlace funciona sin iniciar sesión.
     * Con `downloadName`, el servidor lo entrega como descarga con ese nombre de archivo.
     */
    async getPdfUrl(id, version, downloadName) {
      const { data } = this.bucket.getPublicUrl(this._key(id), downloadName ? { download: downloadName } : undefined);
      const separator = data.publicUrl.includes('?') ? '&' : '?';
      const url = version ? `${data.publicUrl}${separator}v=${encodeURIComponent(version)}` : data.publicUrl;
      let response;
      try {
        response = await fetch(url, { method: 'HEAD' });
      } catch (err) {
        throw explain(err);
      }
      if (!response.ok) throw new Error('No se encontró el archivo de esta carta descriptiva.');
      return url;
    }
  }

  class SupabaseBackend {
    /** La librería está incluida en el sitio (JS/vendor/supabase.js), sin depender de un CDN. */
    static LIB_URL = new URL('vendor/supabase.js', SCRIPT_URL).href;

    static async create(config) {
      const lib = await import(SupabaseBackend.LIB_URL);
      const client = lib.createClient(config.url, config.anonKey, {
        auth: {
          storage: window.sessionStorage, // la sesión se cierra al cerrar la pestaña
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      });
      return new SupabaseBackend(client);
    }

    constructor(client) {
      this.kind = 'supabase';
      this.auth = new SupabaseAuthProvider(client);
      this.careers = new SupabaseTable(client, 'carreras', careerCodec);
      this.teachers = new SupabaseTable(client, 'maestros', identityCodec);
      this.students = new SupabaseStudents(client);
      this.calendars = new SupabaseTable(client, 'calendarios', calendarCodec);
      this.images = new SupabaseTable(client, 'imagenes', identityCodec);
      this.directory = new SupabaseTable(client, 'directorio', directoryCodec);
      this.files = new SupabaseFiles(client);
    }
  }

  /* ======================================================================
     Arranque
     ====================================================================== */

  const config = window.SUPABASE_CONFIG;
  const configured = Boolean(config && config.url && config.anonKey && !/^TU_/.test(config.anonKey) && !/TU_PROYECTO/.test(config.url));

  runtime.ready = (async () => {
    if (configured) {
      let backend;
      try {
        backend = await SupabaseBackend.create(config);
        AuthManager.useProvider(backend.auth);
        await backend.auth.init();
      } catch (err) {
        console.error('Supabase:', err);
        throw new Error('No se pudo conectar con el servidor. Inténtalo de nuevo en unos minutos.');
      }
      runtime.backend = backend;
      return;
    }
    const backend = new LocalBackend();
    AuthManager.useProvider(backend.auth);
    runtime.backend = backend;
    document.addEventListener('DOMContentLoaded', () => {
      const note = document.createElement('div');
      note.className = 'demo-note';
      note.textContent = 'Modo demostración: los datos se guardan solo en este navegador.';
      document.body.append(note);
    });
  })();
  runtime.ready.catch(() => { /* cada página muestra el error a su manera */ });
})();
