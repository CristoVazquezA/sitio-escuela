/* ==========================================================================
   Módulo compartido (Carreras y Maestros)

   Modelo:   Subject, Career, CareerCatalog, CartaService,
             Teacher, TeacherRepository, ValidationError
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

  window.UniKinoCommon = Object.freeze({
    prettyText, ValidationError, icon, Toast, confirmDialog, FormField,
    Subject, Career, CareerCatalog, CartaService, Teacher, TeacherRepository
  });
})();
