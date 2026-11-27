/* ==========================================================================
   Módulo compartido (Carreras, Maestros, Alumnos y Calendarios)

   Modelo:   Subject, Career, CareerCatalog, CartaService, Calendar, CalendarRepository,
             SiteImage, SiteImageRepository, DirectoryRepository, Teacher, TeacherRepository, ValidationError
   Interfaz: prettyText, icon, Toast, confirmDialog, FormField
   Se carga después de functions.js, carreras-data.js y backend.js.
   ========================================================================== */
(function () {
  'use strict';

  const { h, store, AuthManager } = window.UniKino;

  /* ======================================================================
     Utilidades
     ====================================================================== */

  const ROMAN = /^[IVX]+$/;

  /** "CÁLCULO DIFERENCIAL" -> "Cálculo diferencial" (respeta siglas entre paréntesis). */
  function prettyText(text) {
    let atStart = true;
    return text.split(/(\([^)]*\))/).map((part) => {
      if (part.startsWith('(')) { atStart = false; return part; }
      return part.split(/(\s+)/).map((token) => {
        if (!token.trim()) return token;
        let word = token;
        if (word === word.toUpperCase() && !ROMAN.test(word) && /[A-ZÁÉÍÓÚÑ]/.test(word)) word = word.toLowerCase();
        if (word === 'ing.') word = 'Ing.';
        if (atStart) { word = word.charAt(0).toUpperCase() + word.slice(1); atStart = false; }
        return word;
      }).join('');
    }).join('');
  }

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const sameText = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0;
  const byName = (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });

  class ValidationError extends Error {
    constructor(errors, message = 'Revisa los campos marcados.') {
      super(message);
      this.errors = errors;
    }
  }

  /* ======================================================================
     Interfaz compartida
     ====================================================================== */

  const ICONS = {
    cap: '<path d="M22 10 12 5 2 10l10 5 10-5Z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    book: '<path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2z"/><path d="M22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 14h6M9 17h4"/>',
    filex: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="m10 13 4 4m0-4-4 4"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-8 9"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    download: '<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/>',
    upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>'
  };

  function icon(name, size = 16) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'ico');
    svg.innerHTML = ICONS[name]; // cadenas fijas del propio código
    return svg;
  }

  const Toast = {
    timer: null,
    show(message) {
      let el = document.querySelector('.toast');
      if (!el) {
        el = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
        document.body.append(el);
      }
      el.textContent = message;
      el.classList.add('show');
      clearTimeout(Toast.timer);
      Toast.timer = setTimeout(() => el.classList.remove('show'), 3200);
    }
  };

  /** Ventana de confirmación. `details` es una lista opcional de avisos. */
  function confirmDialog({ title, message, details = [], confirmText }) {
    return new Promise((resolve) => {
      const dialog = h('dialog', { class: 'dlg dlg-sm', 'aria-labelledby': 'confirm-title' },
        h('div', { class: 'dlg-body' },
          h('h3', { id: 'confirm-title', text: title }),
          message && h('p', { text: message }),
          details.length > 0 && h('ul', { class: 'confirm-list' }, details.map((d) => h('li', { text: d })))
        ),
        h('div', { class: 'dlg-foot' },
          h('button', { type: 'button', class: 'btn-ghost', text: 'Cancelar', onclick: () => dialog.close('no') }),
          h('button', { type: 'button', class: 'btn-danger', text: confirmText, onclick: () => dialog.close('yes') })
        )
      );
      dialog.addEventListener('close', () => {
        resolve(dialog.returnValue === 'yes');
        dialog.remove();
      });
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  /**
   * Ventana de formulario genérica. `onSubmit` guarda o lanza una excepción;
   * `showErrors` pinta los errores de validación en sus campos.
   */
  function openForm({ title, submitText, body, onSubmit, showErrors, focus }) {
    const summary = h('p', { class: 'form-error', role: 'alert', hidden: true });
    const dialog = h('dialog', { class: 'dlg dlg-sm', 'aria-labelledby': 'form-title' });
    const submit = h('button', { type: 'submit', class: 'btn-solid', text: submitText });
    const form = h('form', { novalidate: true },
      h('div', { class: 'dlg-body' }, h('h3', { id: 'form-title', text: title }), summary, ...body),
      h('div', { class: 'dlg-foot' },
        h('button', { type: 'button', class: 'btn-ghost', text: 'Cancelar', onclick: () => dialog.close() }),
        submit
      )
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      summary.hidden = true;
      submit.disabled = true;
      submit.textContent = 'Guardando…';
      try {
        await onSubmit();
        dialog.close();
      } catch (err) {
        summary.textContent = err.message;
        summary.hidden = false;
        if (err instanceof ValidationError) showErrors(err.errors);
      } finally {
        submit.disabled = false;
        submit.textContent = submitText;
      }
    });
    dialog.addEventListener('close', () => dialog.remove());
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();
    focus?.focus();
    return dialog;
  }

  /** Copia un texto al portapapeles. Devuelve true si se pudo. */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) { /* se intenta el método alterno */ }
    const area = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;top:0;opacity:0' });
    area.value = text;
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }

  /**
   * Valida y reduce una imagen en el navegador. Devuelve un JPG listo para subir.
   *   maxSide: lado máximo en píxeles.   aspect: si se da (ancho/alto), recorta al centro con esa proporción.
   */
  async function prepareImage(file, { maxSide = 1920, aspect = null, maxBytes = 4.5 * 1024 * 1024 } = {}) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Elige una imagen JPG, PNG o WebP.');
    if (file.size > 20 * 1024 * 1024) throw new Error('La imagen pesa más de 20 MB. Elige una más ligera.');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('No se pudo leer la imagen. Prueba con otro archivo.'));
        image.src = url;
      });
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      let sx = 0, sy = 0, sw = iw, sh = ih;
      if (aspect) { // recorte centrado
        if (iw / ih > aspect) { sw = Math.round(ih * aspect); sx = Math.round((iw - sw) / 2); }
        else { sh = Math.round(iw / aspect); sy = Math.round((ih - sh) / 2); }
      }
      const scale = Math.min(1, maxSide / Math.max(sw, sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sw * scale));
      canvas.height = Math.max(1, Math.round(sh * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; // los PNG con transparencia se ven sobre fondo blanco
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.88, 0.8, 0.7, 0.6]) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= maxBytes) return blob;
      }
      throw new Error('La imagen sigue siendo muy pesada. Prueba con otra más pequeña.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /** Campo de formulario con etiqueta y mensaje de error. */
  class FormField {
    constructor(id, label, input) {
      this.input = input;
      this.error = h('p', { class: 'field-err', id: `${id}-err`, hidden: true });
      this.element = h('div', { class: 'field' }, h('label', { for: id, text: label }), input, this.error);
    }

    setError(message) {
      this.error.textContent = message;
      this.error.hidden = false;
      this.input.setAttribute('aria-invalid', 'true');
    }

    clear() {
      this.error.hidden = true;
      this.input.removeAttribute('aria-invalid');
    }
  }

  /* ======================================================================
     Modelo de carreras
     ====================================================================== */

  /** Una materia. `pdf` describe su carta descriptiva (el archivo vive en backend.files). */
  class Subject {
    constructor({ id, name, pdf = null }) {
      this.id = id;
      this.name = name;
      this.pdf = pdf;
    }

    get hasPdf() { return this.pdf !== null; }
    toJSON() { return { id: this.id, name: this.name, pdf: this.pdf }; }

    static fromJSON(raw) {
      if (!raw || !raw.id || typeof raw.name !== 'string' || !raw.name.trim()) return null;
      const p = raw.pdf;
      const pdf = p && typeof p.filename === 'string' && typeof p.size === 'number'
        ? { filename: p.filename, size: p.size, updated: Number(p.updated) || 0 }
        : null;
      return new Subject({ id: String(raw.id), name: raw.name, pdf });
    }
  }

  /** Una carrera con su plan de estudios: lista de semestres (o ciclos), cada uno con materias. */
  class Career {
    static TYPES = Object.freeze({
      escolarizada: { label: 'Escolarizada', group: 'Escolarizadas', period: 'SEMESTRE', periodName: 'semestre' },
      mixta: { label: 'Mixta', group: 'Mixtas', period: 'CICLO', periodName: 'ciclo' }
    });

    constructor({ id, name, type, periods, order = 0 }) {
      this.id = id;
      this.name = name;
      this.type = type;
      this.periods = periods; // Subject[][]
      this.order = order;     // posición en la lista
    }

    get typeInfo() { return Career.TYPES[this.type]; }
    periodLabel(index) { return `${index + 1} ${this.typeInfo.period}`; }
    get subjects() { return this.periods.flat(); }
    subject(id) { return this.subjects.find((s) => s.id === id) || null; }
    offers(subjectId) { return this.subject(subjectId) !== null; }
    periodIndexOf(subjectId) { return this.periods.findIndex((p) => p.some((s) => s.id === subjectId)); }

    toJSON() {
      return {
        id: this.id, name: this.name, type: this.type, order: this.order,
        periods: this.periods.map((p) => p.map((s) => s.toJSON()))
      };
    }

    static fromJSON(raw, fallbackOrder = 0) {
      if (!raw || !raw.id || typeof raw.name !== 'string' || !Career.TYPES[raw.type] || !Array.isArray(raw.periods)) return null;
      const seen = new Set();
      const periods = raw.periods.map((p) => (Array.isArray(p) ? p : []).map(Subject.fromJSON).filter((s) => {
        if (!s || seen.has(s.id)) return false;
        seen.add(s.id);
        return true;
      }));
      const order = Number.isFinite(raw.order) ? raw.order : fallbackOrder;
      return new Career({ id: String(raw.id), name: raw.name, type: raw.type, periods, order });
    }
  }

  /**
   * Catálogo de carreras. Se lee una vez al abrir la página y cada cambio se
   * guarda en el backend (Firestore o modo demostración) antes de darse por
   * hecho: si el guardado falla, el cambio se deshace en memoria.
   * Las escrituras exigen rol de administrador (y el servidor lo vuelve a comprobar).
   */
  class CareerCatalog {
    static MAX_PERIODS = 12;

    constructor(careers, backend) {
      this._careers = careers;
      this.backend = backend;
    }

    static async load(backend) {
      const raw = await backend.careers.list();
      if (raw === null) {
        // Primera vez en modo demostración: se cargan las carreras iniciales.
        const catalog = new CareerCatalog(CareerCatalog.seed(window.CARRERAS_DATA || []), backend);
        for (const career of catalog._careers) await backend.careers.save(career.toJSON());
        return catalog;
      }
      const careers = raw.map((r, i) => Career.fromJSON(r, i)).filter(Boolean).sort((a, b) => a.order - b.order);
      return new CareerCatalog(careers, backend);
    }

    static seed(data) {
      return data.map((c, order) => new Career({
        id: c.id, name: c.name, type: c.type, order,
        periods: c.periods.map((p) => p.subjects.map((name) => new Subject({ id: `${c.id}:${slugify(name)}`, name })))
      }));
    }

    /* ----- consulta ----- */
    all() { return [...this._careers]; }
    get(id) { return this._careers.find((c) => c.id === id) || null; }
    byType(type) { return this._careers.filter((c) => c.type === type); }
    subjectByName(careerId, name) {
      return this.get(careerId)?.subjects.find((s) => sameText(s.name, name)) || null;
    }

    /** Busca una materia en todo el catálogo. */
    find(subjectId) {
      for (const career of this._careers) {
        const subject = career.subject(subjectId);
        if (subject) return { career, subject, periodIndex: career.periodIndexOf(subjectId) };
      }
      return null;
    }

    /* ----- carreras ----- */

    /** Carga las carreras iniciales del archivo carreras-data.js (las que aún no existan). */
    async seedInitial() {
      AuthManager.requireAdmin();
      const start = this._careers.reduce((max, c) => Math.max(max, c.order), -1) + 1;
      const pending = CareerCatalog.seed(window.CARRERAS_DATA || []).filter((c) => !this.get(c.id));
      let added = 0;
      for (const career of pending) {
        career.order = start + added;
        await this.backend.careers.save(career.toJSON());
        this._careers.push(career);
        added += 1;
      }
      return added;
    }

    async addCareer(data) {
      AuthManager.requireAdmin();
      const { errors, name } = this._checkCareer(data);
      const count = Number(data.periodCount);
      if (!Number.isInteger(count) || count < 1 || count > CareerCatalog.MAX_PERIODS) {
        errors.periodCount = `Escribe un número de 1 a ${CareerCatalog.MAX_PERIODS}.`;
      }
      if (Object.keys(errors).length) throw new ValidationError(errors);
      const career = new Career({
        id: `${slugify(name) || 'carrera'}-${Math.random().toString(36).slice(2, 6)}`,
        name, type: data.type, periods: Array.from({ length: count }, () => []),
        order: this._careers.reduce((max, c) => Math.max(max, c.order), -1) + 1
      });
      await this.backend.careers.save(career.toJSON());
      this._careers.push(career);
      return career;
    }

    async updateCareer(id, data) {
      AuthManager.requireAdmin();
      const career = this._require(id);
      const { errors, name } = this._checkCareer(data, id);
      if (Object.keys(errors).length) throw new ValidationError(errors);
      return this._commit(career, () => {
        career.name = name;
        career.type = data.type;
        return career;
      });
    }

    /** Devuelve la carrera eliminada (para que quien llama limpie sus PDF). */
    async removeCareer(id) {
      AuthManager.requireAdmin();
      const career = this._require(id);
      await this.backend.careers.remove(id);
      this._careers.splice(this._careers.indexOf(career), 1);
      return career;
    }

    /* ----- semestres o ciclos ----- */
    async addPeriod(careerId) {
      AuthManager.requireAdmin();
      const career = this._require(careerId);
      if (career.periods.length >= CareerCatalog.MAX_PERIODS) {
        throw new Error(`Una carrera puede tener hasta ${CareerCatalog.MAX_PERIODS} ${career.typeInfo.periodName}s.`);
      }
      await this._commit(career, () => { career.periods.push([]); });
    }

    /** Devuelve las materias eliminadas junto con el periodo. */
    async removePeriod(careerId, index) {
      AuthManager.requireAdmin();
      const career = this._require(careerId);
      if (career.periods.length <= 1) throw new Error('La carrera debe tener al menos un periodo.');
      if (!career.periods[index]) throw new Error('Ese periodo ya no existe.');
      return this._commit(career, () => career.periods.splice(index, 1)[0]);
    }

    /* ----- materias ----- */
    async addSubject(careerId, periodIndex, name) {
      AuthManager.requireAdmin();
      const career = this._require(careerId);
      const errors = this._checkSubject(career, periodIndex, name);
      if (Object.keys(errors).length) throw new ValidationError(errors);
      return this._commit(career, () => {
        const subject = new Subject({ id: newId('s'), name: name.trim() });
        career.periods[periodIndex].push(subject);
        return subject;
      });
    }

    async updateSubject(subjectId, { name, periodIndex }) {
      AuthManager.requireAdmin();
      const found = this.find(subjectId);
      if (!found) throw new Error('Esa materia ya no existe.');
      const { career, subject, periodIndex: current } = found;
      const errors = this._checkSubject(career, periodIndex, name, subjectId);
      if (Object.keys(errors).length) throw new ValidationError(errors);
      return this._commit(career, () => {
        subject.name = name.trim();
        if (periodIndex !== current) {
          career.periods[current] = career.periods[current].filter((s) => s.id !== subjectId);
          career.periods[periodIndex].push(subject);
        }
        return subject;
      });
    }

    async removeSubject(subjectId) {
      AuthManager.requireAdmin();
      const found = this.find(subjectId);
      if (!found) throw new Error('Esa materia ya no existe.');
      const { career, subject, periodIndex } = found;
      return this._commit(career, () => {
        career.periods[periodIndex] = career.periods[periodIndex].filter((s) => s.id !== subjectId);
        return subject;
      });
    }

    async setPdf(subjectId, meta) {
      AuthManager.requireAdmin();
      const found = this.find(subjectId);
      if (!found) throw new Error('Esa materia ya no existe.');
      await this._commit(found.career, () => { found.subject.pdf = meta; });
    }

    /* ----- internos ----- */
    _require(id) {
      const career = this.get(id);
      if (!career) throw new Error('Esa carrera ya no existe.');
      return career;
    }

    /** Aplica un cambio en memoria, lo guarda y, si el guardado falla, lo deshace. */
    async _commit(career, mutate) {
      const snapshot = JSON.stringify(career);
      try {
        const result = mutate();
        await this.backend.careers.save(career.toJSON());
        return result;
      } catch (err) {
        const fresh = Career.fromJSON(JSON.parse(snapshot));
        career.name = fresh.name;
        career.type = fresh.type;
        career.periods = fresh.periods;
        throw err;
      }
    }

    _checkCareer({ name, type }, ignoreId = null) {
      const errors = {};
      const clean = String(name || '').trim();
      if (!clean) errors.name = 'Escribe el nombre de la carrera.';
      else if (clean.length > 100) errors.name = 'El nombre es demasiado largo (máximo 100 caracteres).';
      else if (this._careers.some((c) => c.id !== ignoreId && sameText(c.name, clean))) errors.name = 'Ya existe una carrera con ese nombre.';
      if (!Career.TYPES[type]) errors.type = 'Elige el tipo de carrera.';
      return { errors, name: clean };
    }

    _checkSubject(career, periodIndex, name, ignoreId = null) {
      const errors = {};
      const clean = String(name || '').trim();
      if (!clean) errors.name = 'Escribe el nombre de la materia.';
      else if (clean.length > 120) errors.name = 'El nombre es demasiado largo (máximo 120 caracteres).';
      else if (career.subjects.some((s) => s.id !== ignoreId && sameText(s.name, clean))) errors.name = 'Esa carrera ya tiene una materia con ese nombre.';
      if (!Number.isInteger(periodIndex) || !career.periods[periodIndex]) errors.period = `Elige el ${career.typeInfo.periodName}.`;
      return errors;
    }
  }

  /* ======================================================================
     Cartas descriptivas (archivos PDF)
     El archivo vive en backend.files; en el catálogo solo queda su ficha.
     ====================================================================== */

  class CartaService {
    static MAX_BYTES = 30 * 1024 * 1024;

    constructor(catalog, backend) {
      this.catalog = catalog;
      this.backend = backend;
    }

    static async validate(file) {
      if (!file) throw new Error('Elige un archivo PDF.');
      if (file.size === 0) throw new Error('El archivo está vacío.');
      if (file.size > CartaService.MAX_BYTES) throw new Error('El PDF pesa más de 30 MB. Usa una versión más ligera.');
      const header = await file.slice(0, 5).text();
      if (header !== '%PDF-') throw new Error('El archivo no es un PDF válido.');
    }

    async upload(subjectId, file) {
      AuthManager.requireAdmin();
      if (!this.catalog.find(subjectId)) throw new Error('Esa materia ya no existe.');
      await CartaService.validate(file);
      await this.backend.files.putPdf(subjectId, file);
      await this.catalog.setPdf(subjectId, { filename: file.name, size: file.size, updated: Date.now() });
    }

    async remove(subjectId) {
      AuthManager.requireAdmin();
      await this.backend.files.removePdfs([subjectId]);
      await this.catalog.setPdf(subjectId, null);
    }

    /** Borra archivos de materias que ya no existen (mejor esfuerzo). */
    async discard(subjectIds) {
      if (!subjectIds.length) return;
      try { await this.backend.files.removePdfs(subjectIds); } catch (e) { /* los archivos huérfanos no afectan al sitio */ }
    }

    /** Abre la carta descriptiva en una pestaña nueva. Disponible para todos los roles. */
    async open(subjectId) {
      const tab = window.open('', '_blank'); // se abre ya, para que el navegador no lo bloquee
      try {
        const found = this.catalog.find(subjectId);
        const url = await this.backend.files.getPdfUrl(subjectId, found?.subject.pdf?.updated);
        if (tab) tab.location.href = url; else window.location.assign(url);
      } catch (err) {
        if (tab) tab.close();
        throw err;
      }
    }
  }

  /* ======================================================================
     Maestros (modelo compartido: Carreras necesita saber a quién afecta un borrado)
     assignments = { idCarrera: [idMateria, ...] }
     ====================================================================== */

  class Teacher {
    static TITLE = /^(dr|dra|mtro|mtra|ing|lic|m\.?c|prof)\.?$/i;

    constructor({ id, name, faculty, email, photo = '', assignments = {} }) {
      this.id = id;
      this.name = name;
      this.faculty = faculty;
      this.email = email;
      this.photo = photo;
      this.assignments = assignments;
    }

    get careerIds() { return Object.keys(this.assignments); }
    teachesIn(careerId) { return Boolean(this.assignments[careerId]?.length); }
    subjectsIn(careerId) { return [...(this.assignments[careerId] || [])]; }

    get initials() {
      const words = this.name.split(/\s+/).filter((w) => w && !Teacher.TITLE.test(w));
      const letters = words.slice(0, 2).map((w) => (w.match(/\p{L}/u) || [''])[0].toUpperCase());
      return letters.join('') || '?';
    }

    /** Foto del maestro o, si no hay, un avatar con sus iniciales. */
    get photoSrc() {
      if (this.photo) return this.photo;
      const hue = [...this.name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 360;
      const safe = this.initials.replace(/[<>&"']/g, '');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 400">`
        + `<rect width="320" height="400" fill="hsl(${hue} 32% 36%)"/>`
        + `<text x="160" y="225" font-family="Segoe UI,Arial,sans-serif" font-size="110" font-weight="600" `
        + `text-anchor="middle" fill="#fff" fill-opacity=".92">${safe}</text></svg>`;
      return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    toJSON() {
      return { id: this.id, name: this.name, faculty: this.faculty, email: this.email, photo: this.photo, assignments: this.assignments };
    }

    /** Reconstruye un maestro guardado, descartando carreras o materias que ya no existen. */
    static fromJSON(raw, catalog) {
      if (!raw || typeof raw !== 'object' || !raw.id || !raw.name) return null;
      const assignments = {};
      for (const [careerId, ids] of Object.entries(raw.assignments || {})) {
        const career = catalog.get(careerId);
        if (!career || !Array.isArray(ids)) continue;
        const valid = [...new Set(ids)].filter((id) => career.offers(id));
        if (valid.length) assignments[careerId] = valid;
      }
      return new Teacher({
        id: String(raw.id), name: String(raw.name), faculty: String(raw.faculty || ''), email: String(raw.email || ''),
        photo: typeof raw.photo === 'string' && raw.photo.startsWith('data:image/') ? raw.photo : '',
        assignments
      });
    }
  }

  /** Guarda y consulta maestros. Las escrituras exigen rol de administrador. */
  class TeacherRepository {
    static DEFAULT_FACULTY = 'Facultad de Ingeniería';
    static EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    constructor(catalog, backend, items) {
      this.catalog = catalog;
      this.backend = backend;
      this._items = items;
    }

    static async load(catalog, backend) {
      let raw = await backend.teachers.list();
      const seeding = raw === null;
      if (seeding) {
        // Solo en modo demostración: dos maestros de ejemplo.
        raw = TeacherRepository.sampleTeachers().map((t) => ({ ...t, assignments: TeacherRepository._namesToIds(catalog, t.assignments) }));
      }
      const items = raw.map((r) => Teacher.fromJSON(r, catalog)).filter(Boolean);
      const repo = new TeacherRepository(catalog, backend, items);
      repo._items = repo._pruned(); // en memoria; solo el administrador puede guardar la limpieza (reconcile)
      if (seeding) for (const teacher of repo._items) await backend.teachers.save(teacher.toJSON());
      return repo;
    }

    /* ----- consulta (todos los roles) ----- */
    list() { return [...this._items].sort(byName); }
    get(id) { return this._items.find((t) => t.id === id) || null; }
    byCareer(careerId) { return this.list().filter((t) => t.teachesIn(careerId)); }

    /**
     * Qué pasaría si desaparece una carrera o unas materias:
     * `affected` pierde alguna asignación y `removed` se queda sin ninguna.
     */
    impact({ careerId = null, subjectIds = [] }) {
      const gone = new Set(subjectIds);
      const affected = [];
      const removed = [];
      for (const teacher of this._items) {
        let touched = false;
        let remaining = 0;
        for (const [cid, ids] of Object.entries(teacher.assignments)) {
          if (cid === careerId) { touched = true; continue; }
          const left = ids.filter((id) => !gone.has(id));
          if (left.length !== ids.length) touched = true;
          if (left.length) remaining += 1;
        }
        if (touched) {
          affected.push(teacher);
          if (!remaining) removed.push(teacher);
        }
      }
      return { affected, removed };
    }

    /* ----- escritura (solo administrador) ----- */
    async add(data) {
      AuthManager.requireAdmin();
      const clean = this._validate(data);
      const teacher = new Teacher({ id: newId('m'), ...clean });
      await this.backend.teachers.save(teacher.toJSON());
      this._items.push(teacher);
      return teacher;
    }

    async update(id, data) {
      AuthManager.requireAdmin();
      const teacher = this._require(id);
      return this._commit(teacher, () => Object.assign(teacher, this._validate(data, id)));
    }

    async setPhoto(id, dataUrl) {
      AuthManager.requireAdmin();
      const teacher = this._require(id);
      return this._commit(teacher, () => { teacher.photo = dataUrl; return teacher; });
    }

    async remove(id) {
      AuthManager.requireAdmin();
      const teacher = this._require(id);
      await this.backend.teachers.remove(id);
      this._items.splice(this._items.indexOf(teacher), 1);
    }

    /** Se llama después de borrar carreras o materias para que nadie quede apuntando a algo que no existe. */
    async reconcile() {
      AuthManager.requireAdmin();
      const pruned = this._pruned();
      const before = new Map(this._items.map((t) => [t.id, JSON.stringify(t)]));
      const keep = new Set(pruned.map((t) => t.id));
      const changed = pruned.filter((t) => JSON.stringify(t) !== before.get(t.id));
      const removed = this._items.filter((t) => !keep.has(t.id));
      await Promise.all([
        ...changed.map((t) => this.backend.teachers.save(t.toJSON())),
        ...removed.map((t) => this.backend.teachers.remove(t.id))
      ]);
      this._items = pruned;
    }

    /* ----- internos ----- */
    _require(id) {
      const teacher = this.get(id);
      if (!teacher) throw new Error('Ese maestro ya no existe.');
      return teacher;
    }

    async _commit(teacher, mutate) {
      const snapshot = teacher.toJSON();
      try {
        const result = mutate();
        await this.backend.teachers.save(teacher.toJSON());
        return result;
      } catch (err) {
        Object.assign(teacher, snapshot);
        throw err;
      }
    }

    /** Maestros sin referencias a carreras o materias inexistentes (y sin los que se quedan sin nada). */
    _pruned() {
      return this._items
        .map((t) => Teacher.fromJSON(t.toJSON(), this.catalog))
        .filter((t) => t && t.careerIds.length > 0);
    }

    _validate(data, ignoreId = null) {
      const errors = {};
      const name = String(data.name || '').trim();
      const faculty = String(data.faculty || '').trim();
      const email = String(data.email || '').trim();

      if (!name) errors.name = 'Escribe el nombre del maestro.';
      else if (name.length > 80) errors.name = 'El nombre es demasiado largo (máximo 80 caracteres).';

      if (!faculty) errors.faculty = 'Escribe la facultad o el área.';
      else if (faculty.length > 120) errors.faculty = 'El texto es demasiado largo (máximo 120 caracteres).';

      if (!email) errors.email = 'Escribe el correo electrónico.';
      else if (email.length > 120 || !TeacherRepository.EMAIL.test(email)) errors.email = 'El correo no es válido.';
      else if (this._items.some((t) => t.id !== ignoreId && t.email.toLowerCase() === email.toLowerCase())) {
        errors.email = 'Ya existe un maestro con ese correo.';
      }

      const assignments = {};
      const requested = Object.entries(data.assignments || {}).filter(([careerId]) => this.catalog.get(careerId));
      if (!requested.length) {
        errors.assignments = 'Elige al menos una carrera.';
      } else {
        for (const [careerId, ids] of requested) {
          const career = this.catalog.get(careerId);
          const valid = [...new Set(ids)].filter((id) => career.offers(id));
          if (!valid.length) {
            errors.assignments = `Elige al menos una materia en ${career.name}.`;
            break;
          }
          assignments[careerId] = valid;
        }
      }

      if (Object.keys(errors).length) throw new ValidationError(errors);

      const photo = typeof data.photo === 'string' && data.photo.startsWith('data:image/') ? data.photo : '';
      return { name, faculty, email, photo, assignments };
    }

    static _namesToIds(catalog, assignments) {
      const out = {};
      for (const [careerId, names] of Object.entries(assignments || {})) {
        out[careerId] = (Array.isArray(names) ? names : [])
          .map((name) => catalog.subjectByName(careerId, name)?.id)
          .filter(Boolean);
      }
      return out;
    }

    /** Datos de ejemplo (por nombre de materia) para el modo demostración. */
    static sampleTeachers() {
      return [
        {
          id: 'ejemplo-1', name: 'Dr. Alejandro Mendoza', faculty: TeacherRepository.DEFAULT_FACULTY,
          email: 'alejandro.mendoza@universidad.edu.mx',
          assignments: {
            im: ['ÁLGEBRA', 'CÁLCULO DIFERENCIAL', 'MATEMÁTICAS DISCRETAS'],
            'iic-mixto': ['ÁLGEBRA', 'CÁLCULO DIFERENCIAL']
          }
        },
        {
          id: 'ejemplo-2', name: 'Mtra. Laura Beltrán', faculty: TeacherRepository.DEFAULT_FACULTY,
          email: 'laura.beltran@universidad.edu.mx',
          assignments: {
            im: ['CÁLCULO DIFERENCIAL', 'PROGRAMACIÓN ORIENTADA A OBJETOS'],
            idgd: ['CÁLCULO DIFERENCIAL', 'PROGRAMACIÓN ORIENTADA A OBJETOS']
          }
        }
      ];
    }
  }

  /* ======================================================================
     Alumnos: nombre y matrícula, y cada alumno pertenece a UNA carrera.
     La matrícula solo la ven y la editan los administradores: a los visitantes
     el servidor ni siquiera se las envía (llega como texto vacío).
     ====================================================================== */

  class Student {
    constructor({ id, name, matricula, careerId }) {
      this.id = id;
      this.name = name;
      this.matricula = matricula;
      this.careerId = careerId;
    }

    toJSON() {
      return { id: this.id, name: this.name, matricula: this.matricula, careerId: this.careerId };
    }

    /** Reconstruye un alumno guardado; devuelve null si su carrera ya no existe. */
    static fromJSON(raw, catalog) {
      if (!raw || !raw.id || typeof raw.name !== 'string' || typeof raw.matricula !== 'string') return null;
      if (!catalog.get(raw.careerId)) return null;
      return new Student({ id: String(raw.id), name: raw.name, matricula: raw.matricula, careerId: String(raw.careerId) });
    }
  }

  /** Guarda y consulta alumnos. Las escrituras exigen rol de administrador. */
  class StudentRepository {
    static MATRICULA = /^[A-Z0-9-]{3,20}$/;

    constructor(catalog, backend, items) {
      this.catalog = catalog;
      this.backend = backend;
      this._items = items;
    }

    static async load(catalog, backend) {
      let raw = await backend.students.list();
      if (raw === null) {
        // Solo en modo demostración: alumnos de ejemplo.
        raw = StudentRepository.sampleStudents();
        for (const sample of raw) await backend.students.save(sample);
      }
      const admin = AuthManager.isAdmin;
      const items = raw
        .map((r) => Student.fromJSON({ ...r, matricula: admin ? r.matricula : '' }, catalog))
        .filter(Boolean);
      return new StudentRepository(catalog, backend, items);
    }

    /* ----- consulta (todos los roles) ----- */
    list() { return [...this._items].sort(byName); }
    get(id) { return this._items.find((s) => s.id === id) || null; }
    byCareer(careerId) { return this.list().filter((s) => s.careerId === careerId); }
    countByCareer(careerId) { return this._items.filter((s) => s.careerId === careerId).length; }

    /* ----- escritura (solo administrador) ----- */
    async add(data) {
      AuthManager.requireAdmin();
      const clean = this._validate(data);
      const student = new Student({ id: newId('a'), ...clean });
      await this.backend.students.save(student.toJSON());
      this._items.push(student);
      return student;
    }

    async update(id, data) {
      AuthManager.requireAdmin();
      const student = this._require(id);
      const snapshot = student.toJSON();
      try {
        Object.assign(student, this._validate(data, id));
        await this.backend.students.save(student.toJSON());
        return student;
      } catch (err) {
        Object.assign(student, snapshot);
        throw err;
      }
    }

    async remove(id) {
      AuthManager.requireAdmin();
      const student = this._require(id);
      await this.backend.students.remove(id);
      this._items.splice(this._items.indexOf(student), 1);
    }

    /** Se llama después de borrar una carrera: elimina a los alumnos que se quedaron sin carrera. */
    async reconcile() {
      AuthManager.requireAdmin();
      const orphanCareers = [...new Set(this._items.filter((s) => !this.catalog.get(s.careerId)).map((s) => s.careerId))];
      for (const careerId of orphanCareers) await this.backend.students.removeByCareer(careerId);
      this._items = this._items.filter((s) => this.catalog.get(s.careerId));
    }

    /* ----- internos ----- */
    _require(id) {
      const student = this.get(id);
      if (!student) throw new Error('Ese alumno ya no existe.');
      return student;
    }

    _validate(data, ignoreId = null) {
      const errors = {};
      const name = String(data.name || '').trim().replace(/\s+/g, ' ');
      const matricula = String(data.matricula || '').trim().toUpperCase();
      const careerId = String(data.careerId || '');

      if (!name) errors.name = 'Escribe el nombre del alumno.';
      else if (name.length > 80) errors.name = 'El nombre es demasiado largo (máximo 80 caracteres).';

      if (!matricula) errors.matricula = 'Escribe la matrícula.';
      else if (!StudentRepository.MATRICULA.test(matricula)) errors.matricula = 'La matrícula debe tener de 3 a 20 caracteres: letras, números o guiones, sin espacios.';
      else if (this._items.some((s) => s.id !== ignoreId && s.matricula === matricula)) errors.matricula = 'Ya existe un alumno con esa matrícula.';

      if (!this.catalog.get(careerId)) errors.careerId = 'Elige la carrera del alumno.';

      if (Object.keys(errors).length) throw new ValidationError(errors);
      return { name, matricula, careerId };
    }

    /** Datos de ejemplo para el modo demostración. */
    static sampleStudents() {
      return [
        { id: 'ejemplo-a1', name: 'Ana Sofía Ramírez Torres', matricula: 'A2024001', careerId: 'im' },
        { id: 'ejemplo-a2', name: 'Luis Fernando Pérez Ochoa', matricula: 'A2024002', careerId: 'im' },
        { id: 'ejemplo-a3', name: 'María José Castillo Vega', matricula: 'D2023017', careerId: 'idgd' }
      ];
    }
  }

  /* ======================================================================
     Calendarios: cada uno es un título con su archivo PDF.
     Cualquiera puede verlos y descargarlos; solo el administrador los sube.
     ====================================================================== */

  class Calendar {
    constructor({ id, title, pdf = null, createdAt = 0 }) {
      this.id = id;
      this.title = title;
      this.pdf = pdf;           // { filename, size, updated }
      this.createdAt = createdAt;
    }

    /** Nombre con el que se descarga el archivo: "calendario-escolar-2026-2027.pdf". */
    get downloadName() { return `${slugify(this.title) || 'calendario'}.pdf`; }

    toJSON() { return { id: this.id, title: this.title, pdf: this.pdf, createdAt: this.createdAt }; }

    static fromJSON(raw) {
      if (!raw || !raw.id || typeof raw.title !== 'string' || !raw.title.trim()) return null;
      const p = raw.pdf;
      const pdf = p && typeof p.filename === 'string' && typeof p.size === 'number'
        ? { filename: p.filename, size: p.size, updated: Number(p.updated) || 0 }
        : null;
      return new Calendar({ id: String(raw.id), title: raw.title, pdf, createdAt: Number(raw.createdAt) || 0 });
    }
  }

  class CalendarRepository {
    constructor(backend, items) {
      this.backend = backend;
      this._items = items;
    }

    static async load(backend) {
      const raw = (await backend.calendars.list()) || [];
      return new CalendarRepository(backend, raw.map(Calendar.fromJSON).filter(Boolean));
    }

    /* ----- consulta (todos los roles) ----- */
    list() { return [...this._items].sort((a, b) => b.createdAt - a.createdAt || a.title.localeCompare(b.title, 'es')); }
    get(id) { return this._items.find((c) => c.id === id) || null; }

    /** Enlace al PDF. Con `download`, el navegador lo guarda en lugar de mostrarlo. */
    async fileUrl(id, { download = false } = {}) {
      const calendar = this._require(id);
      if (!calendar.pdf) throw new Error('Este calendario no tiene archivo.');
      return this.backend.files.getPdfUrl(id, calendar.pdf.updated, download ? calendar.downloadName : undefined);
    }

    /** Descarga el PDF. */
    async download(id) {
      const calendar = this._require(id);
      const url = await this.fileUrl(id, { download: true });
      const link = h('a', { href: url, download: calendar.downloadName, rel: 'noopener' });
      document.body.append(link);
      link.click();
      link.remove();
    }

    /** Abre el PDF en una pestaña nueva. */
    async open(id) {
      const tab = window.open('', '_blank'); // se abre ya, para que el navegador no lo bloquee
      try {
        const url = await this.fileUrl(id);
        if (tab) tab.location.href = url; else window.location.assign(url);
      } catch (err) {
        if (tab) tab.close();
        throw err;
      }
    }

    /* ----- escritura (solo administrador) ----- */
    async add({ title, file }) {
      AuthManager.requireAdmin();
      const clean = await this._validate(title, file, true);
      const id = newId('cal-');
      await this.backend.files.putPdf(id, file);
      const calendar = new Calendar({
        id, title: clean, createdAt: Date.now(),
        pdf: { filename: file.name, size: file.size, updated: Date.now() }
      });
      try {
        await this.backend.calendars.save(calendar.toJSON());
      } catch (err) {
        await this.backend.files.removePdfs([id]).catch(() => {}); // no se deja un archivo sin calendario
        throw err;
      }
      this._items.push(calendar);
      return calendar;
    }

    /** Cambia el título y, si se da `file`, reemplaza el PDF. */
    async update(id, { title, file = null }) {
      AuthManager.requireAdmin();
      const calendar = this._require(id);
      const clean = await this._validate(title, file, false);
      const snapshot = calendar.toJSON();
      try {
        if (file) await this.backend.files.putPdf(id, file);
        calendar.title = clean;
        if (file) calendar.pdf = { filename: file.name, size: file.size, updated: Date.now() };
        await this.backend.calendars.save(calendar.toJSON());
        return calendar;
      } catch (err) {
        Object.assign(calendar, snapshot);
        throw err;
      }
    }

    async remove(id) {
      AuthManager.requireAdmin();
      const calendar = this._require(id);
      await this.backend.calendars.remove(id);
      this._items.splice(this._items.indexOf(calendar), 1);
      await this.backend.files.removePdfs([id]).catch(() => {}); // un archivo huérfano no afecta al sitio
    }

    /* ----- internos ----- */
    _require(id) {
      const calendar = this.get(id);
      if (!calendar) throw new Error('Ese calendario ya no existe.');
      return calendar;
    }

    async _validate(title, file, fileRequired) {
      const errors = {};
      const clean = String(title || '').trim().replace(/\s+/g, ' ');
      if (!clean) errors.title = 'Escribe el título del calendario.';
      else if (clean.length > 120) errors.title = 'El título es demasiado largo (máximo 120 caracteres).';
      if (file || fileRequired) {
        try { await CartaService.validate(file); } catch (err) { errors.file = err.message; }
      }
      if (Object.keys(errors).length) throw new ValidationError(errors);
      return clean;
    }
  }

  /* ======================================================================
     Imágenes del sitio: una imagen con una descripción opcional.
     Por ahora se usa en Aulas (id "aulas"). Cualquiera la ve; solo el administrador la cambia.
     ====================================================================== */

  class SiteImage {
    constructor({ id, caption = '', image = null }) {
      this.id = id;
      this.caption = caption;
      this.image = image; // { filename, size, updated }
    }

    toJSON() { return { id: this.id, caption: this.caption, image: this.image }; }

    static fromJSON(raw) {
      if (!raw || !raw.id) return null;
      const i = raw.image;
      const image = i && typeof i.filename === 'string' && typeof i.size === 'number'
        ? { filename: i.filename, size: i.size, updated: Number(i.updated) || 0 }
        : null;
      return new SiteImage({ id: String(raw.id), caption: String(raw.caption || ''), image });
    }
  }

  class SiteImageRepository {
    static MAX_CAPTION = 200;

    constructor(backend, items) {
      this.backend = backend;
      this._items = items;
    }

    static async load(backend) {
      const raw = (await backend.images.list()) || [];
      return new SiteImageRepository(backend, raw.map(SiteImage.fromJSON).filter(Boolean));
    }

    /* ----- consulta (todos los roles) ----- */
    get(id) { return this._items.find((i) => i.id === id) || null; }

    async url(id) {
      const item = this.get(id);
      if (!item || !item.image) throw new Error('Todavía no hay imagen.');
      return this.backend.files.getImageUrl(id, item.image.updated);
    }

    /* ----- escritura (solo administrador) ----- */

    /**
     * Guarda la descripción y, si se da `blob` (JPG ya preparado), reemplaza la imagen.
     * La primera vez la imagen es obligatoria.
     */
    async save(id, { caption = '', blob = null, filename = '' }) {
      AuthManager.requireAdmin();
      const existing = this.get(id);
      const errors = {};
      const clean = String(caption || '').trim().replace(/\s+/g, ' ');
      if (clean.length > SiteImageRepository.MAX_CAPTION) errors.caption = `La descripción es demasiado larga (máximo ${SiteImageRepository.MAX_CAPTION} caracteres).`;
      if (!blob && !existing?.image) errors.file = 'Elige una imagen.';
      if (Object.keys(errors).length) throw new ValidationError(errors);

      const item = existing || new SiteImage({ id });
      const snapshot = item.toJSON();
      try {
        if (blob) {
          await this.backend.files.putImage(id, blob);
          item.image = { filename: filename || `${id}.jpg`, size: blob.size, updated: Date.now() };
        }
        item.caption = clean;
        await this.backend.images.save(item.toJSON());
      } catch (err) {
        Object.assign(item, snapshot);
        if (blob && !existing?.image) await this.backend.files.removeImage(id).catch(() => {}); // no queda un archivo sin registro
        throw err;
      }
      if (!existing) this._items.push(item);
      return item;
    }

    async remove(id) {
      AuthManager.requireAdmin();
      const item = this.get(id);
      if (!item) return;
      await this.backend.images.remove(id);
      this._items.splice(this._items.indexOf(item), 1);
      await this.backend.files.removeImage(id).catch(() => {}); // un archivo huérfano no afecta al sitio
    }
  }

  /* ======================================================================
     Directorio: secciones (por ejemplo "Depto. de Becas") con una lista ordenada de personas.
     Cada persona tiene nombre y, opcionalmente, cargo, correo, teléfono, notas y foto.
     La foto es un archivo en Storage ("dir-<id>"); aquí solo se guarda su versión.
     ====================================================================== */

  class Person {
    constructor({ id, name, role = '', email = '', phone = '', notes = '', photo = null }) {
      this.id = id;
      this.name = name;
      this.role = role;
      this.email = email;
      this.phone = phone;
      this.notes = notes;
      this.photo = photo; // { updated } o null
    }

    get photoKey() { return `dir-${this.id}`; }

    toJSON() {
      return { id: this.id, name: this.name, role: this.role, email: this.email, phone: this.phone, notes: this.notes, photo: this.photo };
    }

    static fromJSON(raw) {
      if (!raw || !raw.id || typeof raw.name !== 'string' || !raw.name.trim()) return null;
      const text = (v) => (typeof v === 'string' ? v : '');
      const photo = raw.photo && typeof raw.photo === 'object' ? { updated: Number(raw.photo.updated) || 0 } : null;
      return new Person({
        id: String(raw.id), name: raw.name, role: text(raw.role), email: text(raw.email),
        phone: text(raw.phone), notes: text(raw.notes), photo
      });
    }
  }

  class DirectorySection {
    constructor({ id, title, order = 0, people = [] }) {
      this.id = id;
      this.title = title;
      this.order = order;
      this.people = people; // Person[]
    }

    toJSON() { return { id: this.id, title: this.title, order: this.order, people: this.people.map((p) => p.toJSON()) }; }

    static fromJSON(raw, fallbackOrder = 0) {
      if (!raw || !raw.id || typeof raw.title !== 'string' || !raw.title.trim()) return null;
      const people = (Array.isArray(raw.people) ? raw.people : []).map(Person.fromJSON).filter(Boolean);
      return new DirectorySection({
        id: String(raw.id), title: raw.title, order: Number.isFinite(raw.order) ? raw.order : fallbackOrder, people
      });
    }
  }

  /** Guarda y consulta el directorio. Las escrituras exigen rol de administrador. */
  class DirectoryRepository {
    static MAX_PEOPLE = 200;
    static EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    constructor(backend, sections) {
      this.backend = backend;
      this._sections = sections;
    }

    static async load(backend) {
      let raw = await backend.directory.list();
      if (raw === null) {
        // Solo en modo demostración: un directorio de ejemplo con datos ficticios.
        raw = DirectoryRepository.sampleSections();
        for (const section of raw) await backend.directory.save(section);
      }
      const sections = raw.map((r, i) => DirectorySection.fromJSON(r, i)).filter(Boolean);
      return new DirectoryRepository(backend, sections);
    }

    /* ----- consulta (todos los roles) ----- */
    list() { return [...this._sections].sort((a, b) => a.order - b.order); }
    section(id) { return this._sections.find((s) => s.id === id) || null; }

    findPerson(personId) {
      for (const section of this._sections) {
        const index = section.people.findIndex((p) => p.id === personId);
        if (index !== -1) return { section, person: section.people[index], index };
      }
      return null;
    }

    async photoUrl(person) {
      if (!person.photo) return null;
      return this.backend.files.getImageUrl(person.photoKey, person.photo.updated);
    }

    /* ----- secciones (solo administrador) ----- */
    async addSection(title) {
      AuthManager.requireAdmin();
      const clean = this._checkTitle(title);
      const section = new DirectorySection({
        id: newId('sec-'), title: clean,
        order: this._sections.reduce((max, s) => Math.max(max, s.order), -1) + 1
      });
      await this.backend.directory.save(section.toJSON());
      this._sections.push(section);
      return section;
    }

    async renameSection(id, title) {
      AuthManager.requireAdmin();
      const section = this._requireSection(id);
      const clean = this._checkTitle(title, id);
      return this._commit(section, () => { section.title = clean; return section; });
    }

    async removeSection(id) {
      AuthManager.requireAdmin();
      const section = this._requireSection(id);
      await this.backend.directory.remove(id);
      this._sections.splice(this._sections.indexOf(section), 1);
      await Promise.all(section.people.filter((p) => p.photo).map((p) => this.backend.files.removeImage(p.photoKey).catch(() => {})));
    }

    /** Sube (delta = -1) o baja (delta = 1) una sección en la lista. */
    async moveSection(id, delta) {
      AuthManager.requireAdmin();
      const list = this.list();
      const index = list.findIndex((s) => s.id === id);
      const other = list[index + delta];
      if (index === -1 || !other) return;
      const section = list[index];
      const [a, b] = [section.order, other.order];
      try {
        section.order = b === a ? a + delta : b;
        other.order = a;
        await this.backend.directory.save(section.toJSON());
        await this.backend.directory.save(other.toJSON());
      } catch (err) {
        section.order = a;
        other.order = b;
        await this.backend.directory.save(section.toJSON()).catch(() => {});
        throw err;
      }
    }

    /* ----- personas (solo administrador) ----- */

    /** `photo` es un JPG ya preparado (o null). */
    async addPerson(sectionId, data, photo = null) {
      AuthManager.requireAdmin();
      const section = this._requireSection(sectionId);
      if (section.people.length >= DirectoryRepository.MAX_PEOPLE) throw new Error(`Una sección admite hasta ${DirectoryRepository.MAX_PEOPLE} personas.`);
      const clean = this._validatePerson(data);
      const person = new Person({ id: newId('p'), ...clean });
      if (photo) {
        await this.backend.files.putImage(person.photoKey, photo);
        person.photo = { updated: Date.now() };
      }
      try {
        await this._commit(section, () => { section.people.push(person); });
      } catch (err) {
        if (photo) await this.backend.files.removeImage(person.photoKey).catch(() => {});
        throw err;
      }
      return person;
    }

    /**
     * Cambia los datos de una persona. Opciones: `photo` (JPG nuevo), `removePhoto` y `sectionId`
     * (para pasarla a otra sección).
     */
    async updatePerson(personId, data, { photo = null, removePhoto = false, sectionId = null } = {}) {
      AuthManager.requireAdmin();
      const found = this._requirePerson(personId);
      const { section, person } = found;
      const target = sectionId ? this._requireSection(sectionId) : section;
      const clean = this._validatePerson(data);
      const before = person.toJSON();

      if (photo) {
        await this.backend.files.putImage(person.photoKey, photo);
      }
      const apply = () => {
        Object.assign(person, clean);
        if (photo) person.photo = { updated: Date.now() };
        else if (removePhoto) person.photo = null;
      };

      if (target === section) {
        try { await this._commit(section, apply); } catch (err) { Object.assign(person, before); throw err; }
      } else {
        // Se guarda primero en la sección nueva y luego se quita de la anterior; si algo falla, se deshace.
        const moved = new Person({ ...person.toJSON() });
        Object.assign(moved, clean);
        if (photo) moved.photo = { updated: Date.now() };
        else if (removePhoto) moved.photo = null;
        await this._commit(target, () => { target.people.push(moved); });
        try {
          await this._commit(section, () => { section.people = section.people.filter((p) => p.id !== personId); });
        } catch (err) {
          await this._commit(target, () => { target.people = target.people.filter((p) => p.id !== personId); }).catch(() => {});
          throw err;
        }
      }
      if (removePhoto && !photo && before.photo) await this.backend.files.removeImage(person.photoKey).catch(() => {});
      return this.findPerson(personId).person;
    }

    async removePerson(personId) {
      AuthManager.requireAdmin();
      const { section, person } = this._requirePerson(personId);
      await this._commit(section, () => { section.people = section.people.filter((p) => p.id !== personId); });
      if (person.photo) await this.backend.files.removeImage(person.photoKey).catch(() => {});
    }

    /** Sube (delta = -1) o baja (delta = 1) a una persona dentro de su sección. */
    async movePerson(personId, delta) {
      AuthManager.requireAdmin();
      const { section, index } = this._requirePerson(personId);
      const to = index + delta;
      if (to < 0 || to >= section.people.length) return;
      await this._commit(section, () => {
        const [person] = section.people.splice(index, 1);
        section.people.splice(to, 0, person);
      });
    }

    /* ----- internos ----- */
    _requireSection(id) {
      const section = this.section(id);
      if (!section) throw new Error('Esa sección ya no existe.');
      return section;
    }

    _requirePerson(id) {
      const found = this.findPerson(id);
      if (!found) throw new Error('Esa persona ya no existe.');
      return found;
    }

    /** Aplica un cambio en memoria, lo guarda y, si el guardado falla, lo deshace. */
    async _commit(section, mutate) {
      const snapshot = JSON.stringify(section.toJSON());
      try {
        const result = mutate();
        await this.backend.directory.save(section.toJSON());
        return result;
      } catch (err) {
        const fresh = DirectorySection.fromJSON(JSON.parse(snapshot));
        section.title = fresh.title;
        section.order = fresh.order;
        section.people = fresh.people;
        throw err;
      }
    }

    _checkTitle(title, ignoreId = null) {
      const clean = String(title || '').trim().replace(/\s+/g, ' ');
      const errors = {};
      if (!clean) errors.title = 'Escribe el título de la sección.';
      else if (clean.length > 80) errors.title = 'El título es demasiado largo (máximo 80 caracteres).';
      else if (this._sections.some((s) => s.id !== ignoreId && sameText(s.title, clean))) errors.title = 'Ya existe una sección con ese título.';
      if (Object.keys(errors).length) throw new ValidationError(errors);
      return clean;
    }

    _validatePerson(data) {
      const errors = {};
      const one = (v) => String(v || '').trim().replace(/[ \t]+/g, ' ');
      const name = one(data.name);
      const role = one(data.role);
      const email = one(data.email);
      const phone = one(data.phone);
      const notes = String(data.notes || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join('\n');

      if (!name) errors.name = 'Escribe el nombre.';
      else if (name.length > 100) errors.name = 'El nombre es demasiado largo (máximo 100 caracteres).';
      if (role.length > 100) errors.role = 'El cargo es demasiado largo (máximo 100 caracteres).';
      if (email && (email.length > 120 || !DirectoryRepository.EMAIL.test(email))) errors.email = 'El correo no es válido.';
      if (phone.length > 40) errors.phone = 'El teléfono es demasiado largo (máximo 40 caracteres).';
      if (notes.length > 400) errors.notes = 'Las notas son demasiado largas (máximo 400 caracteres).';

      if (Object.keys(errors).length) throw new ValidationError(errors);
      return { name, role, email, phone, notes };
    }

    /** Datos de ejemplo (ficticios) para el modo demostración. */
    static sampleSections() {
      const p = (id, name, extra = {}) => ({ id, name, role: '', email: '', phone: '', notes: '', photo: null, ...extra });
      return [
        { id: 'coordinacion', title: 'Coordinadora de Ingenierías', order: 0, people: [
          p('ej-1', 'Mtra. Ana Torres Ruiz', { email: 'coordinacion@ejemplo.edu.mx', notes: 'Atención de 08:00 a 13:00 y de 16:00 a 19:00 horas.' })] },
        { id: 'docentes', title: 'Docentes', order: 1, people: [
          p('ej-2', 'Luis Pérez Ochoa', { email: 'luis.perez@ejemplo.edu.mx' }),
          p('ej-3', 'María José Castillo Vega', { email: 'maria.castillo@ejemplo.edu.mx' }),
          p('ej-4', 'Carlos Ramírez Soto', { email: 'carlos.ramirez@ejemplo.edu.mx' })] },
        { id: 'becas', title: 'Depto. de Becas', order: 2, people: [
          p('ej-5', 'Lic. Sofía Herrera Luna', { email: 'becas@ejemplo.edu.mx', phone: '(000) 000 0000 ext 222' })] }
      ];
    }
  }

  window.UniKinoCommon = Object.freeze({
    prettyText, plural, ValidationError, icon, Toast, confirmDialog, FormField, openForm,
    Subject, Career, CareerCatalog, CartaService, Teacher, TeacherRepository, Student, StudentRepository,
    Calendar, CalendarRepository, SiteImage, SiteImageRepository, Person, DirectorySection, DirectoryRepository,
    copyText, prepareImage
  });
})();
