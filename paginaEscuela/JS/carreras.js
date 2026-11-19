/* ==========================================================================
   Sección Carreras (vistas)

   Usuario:        ve las carreras y sus materias, y abre la carta descriptiva (PDF).
   Administrador:  crea, edita y elimina carreras y materias, y carga o quita
                   el PDF de cada materia. El modelo (comun.js) exige el rol
                   con AuthManager.requireAdmin(), no solo la interfaz.
   ========================================================================== */
(function () {
  'use strict';

  const { h, AuthManager, runtime } = window.UniKino;
  const {
    prettyText, ValidationError, icon, Toast, confirmDialog, FormField,
    Career, CareerCatalog, CartaService, TeacherRepository
  } = window.UniKinoCommon;

  /* ======================================================================
     Utilidades
     ====================================================================== */

  /** Reemplaza el contenido de un elemento ignorando valores vacíos y aplanando listas. */
  const mount = (target, ...nodes) => target.replaceChildren(...nodes.flat().filter(Boolean));

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function formatSize(bytes) {
    return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  /** Avisos sobre los maestros que se verían afectados por un borrado. */
  function describeImpact({ affected, removed }) {
    const lines = [];
    const kept = affected.length - removed.length;
    if (kept > 0) lines.push(`${plural(kept, 'maestro dejará', 'maestros dejarán')} de impartir lo que se elimina.`);
    if (removed.length) {
      lines.push(`${plural(removed.length, 'maestro se eliminará', 'maestros se eliminarán')} porque no le quedaría ninguna materia: ${removed.map((t) => t.name).join(', ')}.`);
    }
    return lines;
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

  /* ======================================================================
     Formularios (administrador)
     ====================================================================== */

  class CareerFormModal {
    constructor(catalog) {
      this.catalog = catalog;
      this.dialog = null;
    }

    close() { if (this.dialog?.open) this.dialog.close(); }

    open({ career = null, onSaved }) {
      this.close();
      const isEdit = Boolean(career);
      const nameField = new FormField('c-name', 'Nombre de la carrera',
        h('input', { id: 'c-name', type: 'text', maxlength: '100', autocomplete: 'off', value: career?.name || '' }));

      const radios = Object.entries(Career.TYPES).map(([value, info]) => h('label', { class: 'radio' },
        h('input', { type: 'radio', name: 'c-type', value, checked: (career?.type || 'escolarizada') === value }),
        h('span', { text: `${info.label} (${info.periodName}s)` })
      ));
      const selectedType = () => radios.map((r) => r.firstChild).find((i) => i.checked)?.value;

      const countInput = h('input', { id: 'c-count', type: 'number', min: '1', max: String(CareerCatalog.MAX_PERIODS), value: '9' });
      const countField = new FormField('c-count', '', countInput);
      const countLabel = countField.element.querySelector('label');
      const refreshCountLabel = () => { countLabel.textContent = `Cantidad de ${Career.TYPES[selectedType()].periodName}s`; };
      radios.forEach((r) => r.firstChild.addEventListener('change', refreshCountLabel));
      refreshCountLabel();

      const typeError = h('p', { class: 'field-err', hidden: true });
      const typeGroup = h('fieldset', { class: 'radios' }, h('legend', { text: 'Tipo' }), h('div', { class: 'row' }, radios), typeError);

      this.dialog = openForm({
        title: isEdit ? 'Editar carrera' : 'Agregar carrera',
        submitText: isEdit ? 'Guardar cambios' : 'Crear carrera',
        body: [nameField.element, typeGroup, !isEdit && countField.element],
        focus: nameField.input,
        onSubmit: async () => {
          [nameField, countField].forEach((f) => f.clear());
          typeError.hidden = true;
          const data = { name: nameField.input.value, type: selectedType(), periodCount: countInput.value };
          const saved = isEdit ? await this.catalog.updateCareer(career.id, data) : await this.catalog.addCareer(data);
          onSaved?.(saved);
        },
        showErrors: (errors) => {
          if (errors.name) nameField.setError(errors.name);
          if (errors.periodCount) countField.setError(errors.periodCount);
          if (errors.type) { typeError.textContent = errors.type; typeError.hidden = false; }
        }
      });
    }
  }

  class SubjectFormModal {
    constructor(catalog) {
      this.catalog = catalog;
      this.dialog = null;
    }

    close() { if (this.dialog?.open) this.dialog.close(); }

    open({ career, subject = null, periodIndex = 0, onSaved }) {
      this.close();
      const isEdit = Boolean(subject);
      const current = isEdit ? career.periodIndexOf(subject.id) : periodIndex;
      const nameField = new FormField('s-name', 'Nombre de la materia',
        h('input', { id: 's-name', type: 'text', maxlength: '120', autocomplete: 'off', value: subject?.name || '' }));
      const select = h('select', { id: 's-period' }, career.periods.map((_, i) =>
        h('option', { value: String(i), selected: i === current, text: prettyText(career.periodLabel(i)) })));
      const periodField = new FormField('s-period', `${Career.TYPES[career.type].periodName[0].toUpperCase()}${Career.TYPES[career.type].periodName.slice(1)}`, select);

      this.dialog = openForm({
        title: isEdit ? 'Editar materia' : 'Agregar materia',
        submitText: isEdit ? 'Guardar cambios' : 'Agregar materia',
        body: [nameField.element, periodField.element],
        focus: nameField.input,
        onSubmit: async () => {
          [nameField, periodField].forEach((f) => f.clear());
          const index = Number(select.value);
          const saved = isEdit
            ? await this.catalog.updateSubject(subject.id, { name: nameField.input.value, periodIndex: index })
            : await this.catalog.addSubject(career.id, index, nameField.input.value);
          onSaved?.(saved);
        },
        showErrors: (errors) => {
          if (errors.name) nameField.setError(errors.name);
          if (errors.period) periodField.setError(errors.period);
        }
      });
    }
  }

  /* ======================================================================
     Páginas
     ====================================================================== */

  /** carreras/index.html: lista de carreras. */
  class CarrerasIndexPage {
    constructor(root, { catalog, teachers, cartas }) {
      this.root = root;
      this.catalog = catalog;
      this.teachers = teachers;
      this.cartas = cartas;
      this.modal = new CareerFormModal(catalog);
    }

    init() {
      window.addEventListener('unikino:rolechange', () => { this.modal.close(); this.render(); });
      this.render();
    }

    render() {
      const admin = AuthManager.isAdmin;
      const link = (career) => h('a', { class: 'btn', href: `carrera.html?c=${encodeURIComponent(career.id)}`, text: career.name });
      const row = (career) => admin
        ? h('div', { class: 'career-row' },
          link(career),
          h('div', { class: 'row-tools' },
            h('button', { type: 'button', class: 'mini-btn', title: 'Editar carrera', 'aria-label': `Editar ${career.name}`, onclick: () => this.edit(career) }, icon('edit')),
            h('button', { type: 'button', class: 'mini-btn danger', title: 'Eliminar carrera', 'aria-label': `Eliminar ${career.name}`, onclick: () => this.remove(career) }, icon('trash'))
          ))
        : link(career);

      const section = (type) => {
        const careers = this.catalog.byType(type);
        return [
          h('h2', { text: Career.TYPES[type].group }),
          careers.length
            ? h('div', { class: 'list' }, careers.map(row))
            : h('p', { class: 'empty', text: admin ? 'Aún no hay carreras en este grupo. Usa «Agregar carrera».' : 'Aún no hay carreras en este grupo.' })
        ];
      };

      const none = this.catalog.all().length === 0;
      const seedBox = none && h('div', { class: 'empty' },
        h('p', { text: admin
          ? 'Todavía no hay carreras en el sitio. Puedes cargar las 5 carreras iniciales (con sus planes de estudio) o crear una desde cero.'
          : 'Aún no hay carreras publicadas.' }),
        admin && h('button', { type: 'button', class: 'btn-solid', onclick: () => this.seed() }, icon('plus'), 'Cargar carreras iniciales'));

      mount(this.root, 
        h('h1', { text: 'CARRERAS' }),
        admin && h('div', { class: 'page-bar end' },
          h('button', { type: 'button', class: 'btn-solid', onclick: () => this.add() }, icon('plus'), 'Agregar carrera')),
        none ? seedBox : [...section('escolarizada'), ...section('mixta')],
        h('a', { class: 'back', href: '../index.html', text: '← Regresar al inicio' })
      );
    }

    async seed() {
      try {
        const added = await this.catalog.seedInitial();
        Toast.show(added ? `Se cargaron ${added} carreras` : 'Las carreras iniciales ya estaban cargadas');
        this.render();
      } catch (err) {
        Toast.show(err.message);
      }
    }

    add() {
      this.modal.open({ onSaved: () => { Toast.show('Carrera creada'); this.render(); } });
    }

    edit(career) {
      this.modal.open({ career, onSaved: () => { Toast.show('Cambios guardados'); this.render(); } });
    }

    async remove(career) {
      const ids = career.subjects.map((s) => s.id);
      const pdfs = career.subjects.filter((s) => s.hasPdf).length;
      const details = [
        `${plural(ids.length, 'materia', 'materias')} del plan de estudios.`,
        ...(pdfs ? [`${plural(pdfs, 'carta descriptiva', 'cartas descriptivas')} (PDF).`] : []),
        ...describeImpact(this.teachers.impact({ careerId: career.id }))
      ];
      const ok = await confirmDialog({
        title: `¿Eliminar ${career.name}?`,
        message: 'Esta acción no se puede deshacer. Se eliminará:',
        details,
        confirmText: 'Eliminar carrera'
      });
      if (!ok) return;
      try {
        await this.catalog.removeCareer(career.id);
        await this.teachers.reconcile();
        await this.cartas.discard(ids);
        Toast.show('Carrera eliminada');
        this.render();
      } catch (err) {
        Toast.show(err.message);
      }
    }
  }

  /** carreras/carrera.html?c=<id>: plan de estudios con las cartas descriptivas. */
  class CarreraPage {
    constructor(root, { catalog, teachers, cartas }) {
      this.root = root;
      this.catalog = catalog;
      this.teachers = teachers;
      this.cartas = cartas;
      this.careerId = new URLSearchParams(location.search).get('c');
      this.careerModal = new CareerFormModal(catalog);
      this.subjectModal = new SubjectFormModal(catalog);
      this.pendingSubjectId = null;
      this.fileInput = h('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true, tabindex: '-1' });
      this.fileInput.addEventListener('change', () => this.onFileChosen());
    }

    get career() { return this.catalog.get(this.careerId); }

    init() {
      document.body.append(this.fileInput);
      window.addEventListener('unikino:rolechange', () => {
        this.careerModal.close();
        this.subjectModal.close();
        this.render();
      });
      this.render();
    }

    render() {
      const career = this.career;
      const back = h('a', { class: 'back', href: 'index.html', text: '← Regresar a Carreras' });
      if (!career) {
        document.title = 'Carrera no encontrada | Ingenierías UniKino';
        mount(this.root, 
          h('h1', { text: 'Carrera no encontrada' }),
          h('p', { text: 'Puede que se haya eliminado. Elige otra de la lista de Carreras.' }),
          back
        );
        return;
      }

      document.title = `${career.name} | Ingenierías UniKino`;
      const admin = AuthManager.isAdmin;
      const total = career.subjects.length;
      const withPdf = career.subjects.filter((s) => s.hasPdf).length;

      mount(this.root, 
        h('h1', { text: career.name }),
        h('div', { class: 'page-bar full' },
          h('p', { class: 'sub', text: `${career.typeInfo.label}: ${plural(total, 'materia', 'materias')}, ${plural(withPdf, 'con carta descriptiva', 'con carta descriptiva')}` }),
          admin && h('div', { class: 'row' },
            h('button', { type: 'button', class: 'btn-ghost', onclick: () => this.editCareer() }, icon('edit'), 'Editar carrera'),
            h('button', { type: 'button', class: 'btn-ghost', onclick: () => this.addPeriod() }, icon('plus'), `Agregar ${career.typeInfo.periodName}`),
            h('button', { type: 'button', class: 'btn-solid', onclick: () => this.addSubject(0) }, icon('plus'), 'Agregar materia')
          )
        ),
        h('div', { class: 'sem-grid' }, career.periods.map((subjects, index) => this.renderPeriod(career, subjects, index, admin))),
        back
      );
    }

    renderPeriod(career, subjects, index, admin) {
      const label = career.periodLabel(index);
      return h('div', { class: 'sem' },
        h('div', { class: 'sem-head' },
          h('h3', { text: label }),
          admin && h('div', { class: 'row-tools' },
            h('button', { type: 'button', class: 'mini-btn', title: 'Agregar materia aquí', 'aria-label': `Agregar materia en ${label}`, onclick: () => this.addSubject(index) }, icon('plus')),
            career.periods.length > 1 && h('button', { type: 'button', class: 'mini-btn danger', title: `Eliminar ${career.typeInfo.periodName}`, 'aria-label': `Eliminar ${label}`, onclick: () => this.removePeriod(index) }, icon('trash'))
          )
        ),
        subjects.length
          ? h('ul', { class: 'subjects' }, subjects.map((s) => this.renderSubject(s, admin)))
          : h('p', { class: 'sem-empty', text: 'Sin materias' })
      );
    }

    renderSubject(subject, admin) {
      const title = subject.hasPdf
        ? h('button', {
          type: 'button', class: 'subj-link',
          title: `Abrir la carta descriptiva (${subject.pdf.filename}, ${formatSize(subject.pdf.size)})`,
          onclick: () => this.openPdf(subject)
        }, icon('pdf'), h('span', { class: 'subj-text', text: subject.name }))
        : h('span', { class: 'subj-plain' },
          h('span', { class: 'subj-text', text: subject.name }),
          h('span', { class: 'subj-nopdf', text: 'Sin PDF' }));

      const tools = admin && h('div', { class: 'subj-tools' },
        h('button', { type: 'button', class: 'mini-btn', title: subject.hasPdf ? 'Reemplazar PDF' : 'Subir PDF', 'aria-label': `${subject.hasPdf ? 'Reemplazar' : 'Subir'} la carta descriptiva de ${subject.name}`, onclick: () => this.pickPdf(subject) }, icon('upload')),
        subject.hasPdf && h('button', { type: 'button', class: 'mini-btn', title: 'Quitar PDF', 'aria-label': `Quitar la carta descriptiva de ${subject.name}`, onclick: () => this.removePdf(subject) }, icon('filex')),
        h('button', { type: 'button', class: 'mini-btn', title: 'Editar materia', 'aria-label': `Editar ${subject.name}`, onclick: () => this.editSubject(subject) }, icon('edit')),
        h('button', { type: 'button', class: 'mini-btn danger', title: 'Eliminar materia', 'aria-label': `Eliminar ${subject.name}`, onclick: () => this.removeSubject(subject) }, icon('trash'))
      );

      return h('li', { class: 'subj' }, title, tools);
    }

    /* ----- todos los roles ----- */
    async openPdf(subject) {
      try { await this.cartas.open(subject.id); } catch (err) { Toast.show(err.message); }
    }

    /* ----- administrador: PDF ----- */
    pickPdf(subject) {
      this.pendingSubjectId = subject.id;
      this.fileInput.value = '';
      this.fileInput.click();
    }

    async onFileChosen() {
      const file = this.fileInput.files[0];
      const id = this.pendingSubjectId;
      if (!file || !id) return;
      Toast.show('Cargando carta descriptiva…');
      try {
        await this.cartas.upload(id, file);
        Toast.show('Carta descriptiva guardada');
      } catch (err) {
        Toast.show(err.message);
      }
      this.render();
    }

    async removePdf(subject) {
      const ok = await confirmDialog({
        title: `¿Quitar la carta descriptiva de ${prettyText(subject.name)}?`,
        message: `Se borrará el archivo ${subject.pdf.filename}. La materia se conserva.`,
        confirmText: 'Quitar PDF'
      });
      if (!ok) return;
      try {
        await this.cartas.remove(subject.id);
        Toast.show('Carta descriptiva eliminada');
        this.render();
      } catch (err) {
        Toast.show(err.message);
      }
    }

    /* ----- administrador: carrera, semestres y materias ----- */
    editCareer() {
      this.careerModal.open({ career: this.career, onSaved: () => { Toast.show('Cambios guardados'); this.render(); } });
    }

    async addPeriod() {
      try {
        await this.catalog.addPeriod(this.careerId);
        Toast.show(`${Career.TYPES[this.career.type].periodName[0].toUpperCase()}${Career.TYPES[this.career.type].periodName.slice(1)} agregado`);
        this.render();
      } catch (err) {
        Toast.show(err.message);
      }
    }

    async removePeriod(index) {
      const career = this.career;
      const subjects = career.periods[index];
      const pdfs = subjects.filter((s) => s.hasPdf).length;
      const details = [
        `${plural(subjects.length, 'materia', 'materias')} de este ${career.typeInfo.periodName}.`,
        ...(pdfs ? [`${plural(pdfs, 'carta descriptiva', 'cartas descriptivas')} (PDF).`] : []),
        ...describeImpact(this.teachers.impact({ subjectIds: subjects.map((s) => s.id) })),
        `Los periodos siguientes se recorren un lugar.`
      ];
      const ok = await confirmDialog({
        title: `¿Eliminar ${prettyText(career.periodLabel(index))}?`,
        message: 'Esta acción no se puede deshacer. Se eliminará:',
        details,
        confirmText: `Eliminar ${career.typeInfo.periodName}`
      });
      if (!ok) return;
      try {
        const removed = await this.catalog.removePeriod(this.careerId, index);
        await this.teachers.reconcile();
        await this.cartas.discard(removed.map((s) => s.id));
        Toast.show(`${Career.TYPES[career.type].periodName[0].toUpperCase()}${Career.TYPES[career.type].periodName.slice(1)} eliminado`);
        this.render();
      } catch (err) {
        Toast.show(err.message);
      }
    }

    addSubject(periodIndex) {
      this.subjectModal.open({ career: this.career, periodIndex, onSaved: () => { Toast.show('Materia agregada'); this.render(); } });
    }

    editSubject(subject) {
      this.subjectModal.open({ career: this.career, subject, onSaved: () => { Toast.show('Cambios guardados'); this.render(); } });
    }

    async removeSubject(subject) {
      const details = [
        ...(subject.hasPdf ? [`Su carta descriptiva (${subject.pdf.filename}).`] : []),
        ...describeImpact(this.teachers.impact({ subjectIds: [subject.id] }))
      ];
      const ok = await confirmDialog({
        title: `¿Eliminar ${prettyText(subject.name)}?`,
        message: details.length ? 'Esta acción no se puede deshacer. También se eliminará:' : 'Esta acción no se puede deshacer.',
        details,
        confirmText: 'Eliminar materia'
      });
      if (!ok) return;
      try {
        await this.catalog.removeSubject(subject.id);
        await this.teachers.reconcile();
        await this.cartas.discard([subject.id]);
        Toast.show('Materia eliminada');
        this.render();
      } catch (err) {
        Toast.show(err.message);
      }
    }
  }

  /* ======================================================================
     Arranque
     ====================================================================== */

  const root = document.getElementById('app');
  if (!root) return;
  root.replaceChildren(h('p', { class: 'loading', role: 'status', text: 'Cargando…' }));

  const pages = { 'carreras-index': CarrerasIndexPage, 'carreras-carrera': CarreraPage };

  (async () => {
    await runtime.ready;
    const backend = runtime.backend;
    const catalog = await CareerCatalog.load(backend);
    const teachers = await TeacherRepository.load(catalog, backend);
    const cartas = new CartaService(catalog, backend);
    const Page = pages[document.body.dataset.page];
    if (Page) new Page(root, { catalog, teachers, cartas }).init();
  })().catch((err) => {
    root.replaceChildren(
      h('h1', { text: 'No se pudo cargar' }),
      h('p', { text: err.message }),
      h('button', { type: 'button', class: 'btn-solid', text: 'Reintentar', onclick: () => location.reload() })
    );
  });
})();
