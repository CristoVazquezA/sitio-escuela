/* ==========================================================================
   Sección Maestros (vistas)

   El modelo (Career, CareerCatalog, Teacher, TeacherRepository) vive en
   comun.js y se comparte con la sección de Carreras.
   Roles:
     - Usuario:        solo ve las tarjetas y copia el correo.
     - Administrador:  crea, edita y elimina tarjetas (el repositorio lo exige
                       con AuthManager.requireAdmin(), no solo la interfaz).
   ========================================================================== */
(function () {
  'use strict';

  const { h, AuthManager, runtime } = window.UniKino;
  const {
    prettyText, ValidationError, icon, Toast, confirmDialog,
    CareerCatalog, Teacher, TeacherRepository
  } = window.UniKinoCommon;

  /* ======================================================================
     Utilidades propias de esta sección
     ====================================================================== */

  /** Reemplaza el contenido de un elemento ignorando valores vacíos y aplanando listas. */
  const mount = (target, ...nodes) => target.replaceChildren(...nodes.flat().filter(Boolean));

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

  const MAX_PHOTO_CHARS = 140000; // las reglas de Firestore aceptan hasta 150,000

  /** Recorta al formato 4:5 y reduce la foto para que quepa en el almacenamiento. */
  async function imageFileToDataUrl(file, width = 360, height = 450) {
    if (!file || !file.type.startsWith('image/')) throw new Error('El archivo debe ser una imagen.');
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        image.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const scale = Math.max(width / img.width, height / img.height);
      const sw = width / scale;
      const sh = height / scale;
      canvas.getContext('2d').drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, width, height);
      for (const quality of [0.85, 0.7, 0.55, 0.4]) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= MAX_PHOTO_CHARS) return dataUrl;
      }
      throw new Error('La foto es demasiado pesada. Prueba con otra imagen.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /* ======================================================================
     Vistas
     ====================================================================== */

  /** Dibuja una tarjeta de maestro para una carrera concreta. */
  class TeacherCardView {
    constructor({ onEdit, onDelete, onPhoto }) {
      this.onEdit = onEdit;
      this.onDelete = onDelete;
      this.onPhoto = onPhoto;
    }

    render(teacher, career, isAdmin) {
      // Solo se muestran las materias de la carrera que se está consultando.
      const subjects = teacher.subjectsIn(career.id).map((id) => career.subject(id)).filter(Boolean);
      const count = `${subjects.length} ${subjects.length === 1 ? 'clase' : 'clases'}`;

      const copyButton = h('button', {
        type: 'button', class: 'icon-btn', title: 'Copiar correo',
        'aria-label': `Copiar el correo de ${teacher.name}`
      }, icon('copy'));
      copyButton.addEventListener('click', async () => {
        const ok = await copyText(teacher.email);
        Toast.show(ok ? 'Correo copiado' : 'No se pudo copiar el correo');
        if (!ok) return;
        copyButton.replaceChildren(icon('check'));
        copyButton.classList.add('done');
        setTimeout(() => {
          copyButton.replaceChildren(icon('copy'));
          copyButton.classList.remove('done');
        }, 1500);
      });

      const photoColumn = h('div', { class: 't-photo' },
        h('img', { src: teacher.photoSrc, alt: `Foto de ${teacher.name}`, width: '360', height: '450' })
      );
      if (isAdmin) {
        const file = h('input', { type: 'file', accept: 'image/*', hidden: true, tabindex: '-1' });
        file.addEventListener('change', () => {
          if (file.files[0]) this.onPhoto(teacher, file.files[0]);
        });
        photoColumn.append(
          file,
          h('button', { type: 'button', class: 'link-btn', onclick: () => file.click() }, icon('camera'), 'Cambiar foto')
        );
      }

      const footer = h('footer', { class: 't-foot' },
        h('span', { text: 'Perfil académico' }),
        isAdmin && h('div', { class: 't-actions' },
          h('button', { type: 'button', class: 'btn-ghost btn-sm', text: 'Editar', 'aria-label': `Editar a ${teacher.name}`, onclick: () => this.onEdit(teacher) }),
          h('button', { type: 'button', class: 'btn-danger-ghost btn-sm', text: 'Eliminar', 'aria-label': `Eliminar a ${teacher.name}`, onclick: () => this.onDelete(teacher) })
        ),
        h('span', { class: 't-status' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), 'Docente activo')
      );

      return h('article', { class: 't-card' },
        photoColumn,
        h('div', { class: 't-body' },
          h('span', { class: 't-badge' }, icon('cap'), 'Docente'),
          h('h3', { class: 't-name', text: teacher.name }),
          h('p', { class: 't-faculty', text: teacher.faculty }),
          h('p', { class: 't-email' }, icon('mail'), h('span', { text: teacher.email }), copyButton),
          h('div', { class: 't-classes' },
            h('div', { class: 't-classes-head' },
              h('span', { class: 't-classes-title' }, icon('book'), 'Clases que imparte'),
              h('span', { class: 't-count', text: count })
            ),
            h('ul', { class: 'chips' }, subjects.map((s) => h('li', { class: 'chip', text: prettyText(s.name) })))
          )
        ),
        footer
      );
    }
  }

  /** Ventana para crear o editar la tarjeta de un maestro (solo administrador). */
  class TeacherFormModal {
    constructor(catalog, repository) {
      this.catalog = catalog;
      this.repository = repository;
      this.dialog = null;
    }

    close() {
      if (this.dialog?.open) this.dialog.close();
    }

    open({ teacher = null, presetCareerId = null, onSaved }) {
      this.close();
      const isEdit = Boolean(teacher);
      const state = { photo: teacher?.photo || '', picks: new Map() };
      if (teacher) {
        for (const [careerId, subjects] of Object.entries(teacher.assignments)) state.picks.set(careerId, new Set(subjects));
      } else if (presetCareerId) {
        state.picks.set(presetCareerId, new Set());
      }

      const fieldError = (id) => h('p', { class: 'field-err', id: `${id}-err`, hidden: true });
      const field = (id, label, input) => h('div', { class: 'field' }, h('label', { for: id, text: label }), input, fieldError(id));

      const summary = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const nameInput = h('input', { id: 'f-name', type: 'text', maxlength: '80', autocomplete: 'off', placeholder: 'Ej. Dra. María López', value: teacher?.name || '' });
      const facultyInput = h('input', { id: 'f-faculty', type: 'text', autocomplete: 'off', value: teacher?.faculty || TeacherRepository.DEFAULT_FACULTY });
      const emailInput = h('input', { id: 'f-email', type: 'email', autocomplete: 'off', placeholder: 'nombre@universidad.edu.mx', value: teacher?.email || '' });

      /* Foto */
      const preview = h('img', { class: 'f-photo-img', alt: 'Vista previa de la foto', width: '90', height: '112' });
      const refreshPreview = () => {
        preview.src = state.photo || new Teacher({ id: 'x', name: nameInput.value.trim() || 'Nuevo maestro', faculty: '', email: '' }).photoSrc;
      };
      const photoError = h('p', { class: 'field-err', hidden: true });
      const fileInput = h('input', { type: 'file', accept: 'image/*', hidden: true, tabindex: '-1' });
      fileInput.addEventListener('change', async () => {
        photoError.hidden = true;
        if (!fileInput.files[0]) return;
        try {
          state.photo = await imageFileToDataUrl(fileInput.files[0]);
          refreshPreview();
        } catch (err) {
          photoError.textContent = err.message;
          photoError.hidden = false;
        }
        fileInput.value = '';
      });
      nameInput.addEventListener('input', () => { if (!state.photo) refreshPreview(); });
      refreshPreview();

      const photoBlock = h('div', { class: 'f-photo' },
        preview,
        h('div', { class: 'f-photo-actions' },
          h('span', { class: 'f-label', text: 'Foto' }),
          h('div', { class: 'row' },
            h('button', { type: 'button', class: 'btn-ghost btn-sm', text: 'Elegir foto', onclick: () => fileInput.click() }),
            h('button', { type: 'button', class: 'btn-ghost btn-sm', text: 'Quitar foto', onclick: () => { state.photo = ''; refreshPreview(); } })
          ),
          photoError
        ),
        fileInput
      );

      /* Carreras y materias */
      const assignError = h('p', { class: 'field-err', id: 'f-assign-err', hidden: true });
      const careerBlock = (career) => {
        const selected = () => state.picks.get(career.id);
        const counter = h('span', { class: 'f-count' });
        const updateCounter = () => { counter.textContent = selected() ? `${selected().size} ${selected().size === 1 ? 'seleccionada' : 'seleccionadas'}` : ''; };

        const panel = h('div', { class: 'f-subjects', hidden: !selected() });
        career.periods.forEach((subjects, index) => {
          if (!subjects.length) return;
          panel.append(h('div', { class: 'f-period' },
            h('p', { class: 'f-period-title', text: prettyText(career.periodLabel(index)) }),
            h('div', { class: 'picks' }, subjects.map((subject) => {
              const box = h('input', { type: 'checkbox', value: subject.id, checked: Boolean(selected()?.has(subject.id)) });
              box.addEventListener('change', () => {
                if (box.checked) selected().add(subject.id); else selected().delete(subject.id);
                updateCounter();
              });
              return h('label', { class: 'pick' }, box, h('span', { text: prettyText(subject.name) }));
            }))
          ));
        });
        if (!career.subjects.length) {
          panel.append(h('p', { class: 'hint', text: 'Esta carrera todavía no tiene materias registradas.' }));
        }

        const toggle = h('input', { type: 'checkbox', id: `f-career-${career.id}`, checked: Boolean(selected()) });
        toggle.addEventListener('change', () => {
          if (toggle.checked) state.picks.set(career.id, new Set());
          else state.picks.delete(career.id);
          panel.hidden = !toggle.checked;
          panel.querySelectorAll('input').forEach((i) => { i.checked = false; });
          updateCounter();
        });
        updateCounter();

        return h('div', { class: 'f-career' },
          h('label', { class: 'f-career-head', for: toggle.id }, toggle, h('span', { class: 'f-career-name', text: career.name }), counter),
          panel
        );
      };

      const careerGroup = (title, type) => h('div', { class: 'f-group' },
        h('p', { class: 'f-group-title', text: title }),
        this.catalog.byType(type).map(careerBlock)
      );

      const careersField = h('fieldset', { class: 'f-careers' },
        h('legend', { text: 'Carreras y materias que imparte' }),
        h('p', { class: 'hint', text: 'Marca cada carrera donde da clase y elige sus materias. Cada lista muestra solo las materias del plan de esa carrera.' }),
        careerGroup('Escolarizadas', 'escolarizada'),
        careerGroup('Mixtas', 'mixta'),
        assignError
      );

      /* Envío */
      const dialog = h('dialog', { class: 'dlg dlg-lg', 'aria-labelledby': 'form-title' });
      const submitText = isEdit ? 'Guardar cambios' : 'Guardar maestro';
      const submit = h('button', { type: 'submit', class: 'btn-solid', text: submitText });
      const form = h('form', { novalidate: true },
        h('div', { class: 'dlg-body' },
          h('h3', { id: 'form-title', text: isEdit ? 'Editar maestro' : 'Agregar maestro' }),
          summary,
          photoBlock,
          field('f-name', 'Nombre completo', nameInput),
          field('f-faculty', 'Facultad o área', facultyInput),
          field('f-email', 'Correo electrónico', emailInput),
          careersField
        ),
        h('div', { class: 'dlg-foot' },
          h('button', { type: 'button', class: 'btn-ghost', text: 'Cancelar', onclick: () => dialog.close() }),
          submit
        )
      );

      const clearErrors = () => {
        summary.hidden = true;
        dialog.querySelectorAll('.field-err').forEach((el) => { el.hidden = true; });
        dialog.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
      };
      const showError = (id, input, message) => {
        const el = dialog.querySelector(`#${id}`);
        el.textContent = message;
        el.hidden = false;
        input?.setAttribute('aria-invalid', 'true');
      };

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearErrors();
        submit.disabled = true;
        submit.textContent = 'Guardando…';
        const data = {
          name: nameInput.value,
          faculty: facultyInput.value,
          email: emailInput.value,
          photo: state.photo,
          assignments: Object.fromEntries([...state.picks].map(([id, subjects]) => [id, [...subjects]]))
        };
        try {
          const saved = isEdit ? await this.repository.update(teacher.id, data) : await this.repository.add(data);
          dialog.close();
          onSaved?.(saved);
        } catch (err) {
          if (!(err instanceof ValidationError)) {
            summary.textContent = err.message;
            summary.hidden = false;
            return;
          }
          summary.textContent = err.message;
          summary.hidden = false;
          if (err.errors.name) showError('f-name-err', nameInput, err.errors.name);
          if (err.errors.faculty) showError('f-faculty-err', facultyInput, err.errors.faculty);
          if (err.errors.email) showError('f-email-err', emailInput, err.errors.email);
          if (err.errors.assignments) showError('f-assign-err', null, err.errors.assignments);
          const firstInvalid = dialog.querySelector('[aria-invalid="true"]') || (err.errors.assignments && careersField);
          firstInvalid?.scrollIntoView({ block: 'center' });
          if (firstInvalid?.focus && firstInvalid !== careersField) firstInvalid.focus();
        } finally {
          submit.disabled = false;
          submit.textContent = submitText;
        }
      });

      dialog.addEventListener('close', () => {
        dialog.remove();
        if (this.dialog === dialog) this.dialog = null;
      });
      dialog.append(form);
      document.body.append(dialog);
      this.dialog = dialog;
      dialog.showModal();
      nameInput.focus();
    }
  }

  /** maestros/index.html: elegir carrera (misma distribución que Carreras). */
  class MaestrosIndexPage {
    constructor(root, catalog, repository) {
      this.root = root;
      this.catalog = catalog;
      this.repository = repository;
    }

    render() {
      const section = (title, type) => [
        h('h2', { text: title }),
        h('div', { class: 'list' }, this.catalog.byType(type).map((career) => {
          const n = this.repository.byCareer(career.id).length;
          return h('a', { class: 'btn has-count', href: `carrera.html?c=${encodeURIComponent(career.id)}` },
            h('span', { text: career.name }),
            h('span', { class: 'count', text: `${n} ${n === 1 ? 'maestro' : 'maestros'}` })
          );
        }))
      ];
      mount(this.root, 
        h('h1', { text: 'MAESTROS' }),
        ...section('Escolarizadas', 'escolarizada'),
        ...section('Mixtas', 'mixta'),
        h('a', { class: 'back', href: '../index.html', text: '← Regresar al inicio' })
      );
    }

    init() {
      this.render();
    }
  }

  /** maestros/carrera.html?c=<id>: tarjetas de los maestros de una carrera. */
  class MaestrosCareerPage {
    constructor(root, catalog, repository) {
      this.root = root;
      this.catalog = catalog;
      this.repository = repository;
      this.career = catalog.get(new URLSearchParams(location.search).get('c'));
      this.modal = new TeacherFormModal(catalog, repository);
      this.cards = new TeacherCardView({
        onEdit: (teacher) => this.edit(teacher),
        onDelete: (teacher) => this.remove(teacher),
        onPhoto: (teacher, file) => this.changePhoto(teacher, file)
      });
    }

    init() {
      window.addEventListener('unikino:rolechange', () => {
        this.modal.close();
        this.render();
      });
      this.render();
    }

    render() {
      const back = h('a', { class: 'back', href: 'index.html', text: '← Regresar a Maestros' });
      if (!this.career) {
        document.title = 'Carrera no encontrada | Ingenierías UniKino';
        mount(this.root, 
          h('h1', { text: 'Carrera no encontrada' }),
          h('p', { text: 'Elige una carrera de la lista de Maestros.' }),
          back
        );
        return;
      }

      document.title = `Maestros de ${this.career.name} | Ingenierías UniKino`;
      const isAdmin = AuthManager.isAdmin;
      const teachers = this.repository.byCareer(this.career.id);

      const emptyText = isAdmin
        ? 'Aún no hay maestros en esta carrera. Usa «Agregar maestro» para crear la primera tarjeta.'
        : 'Aún no hay maestros registrados en esta carrera.';

      mount(this.root, 
        h('h1', { text: this.career.name }),
        h('div', { class: 'page-bar' },
          h('p', { class: 'sub', text: `${teachers.length} ${teachers.length === 1 ? 'maestro' : 'maestros'}` }),
          isAdmin && h('button', { type: 'button', class: 'btn-solid', onclick: () => this.add() }, icon('plus'), 'Agregar maestro')
        ),
        teachers.length
          ? h('div', { class: 't-list' }, teachers.map((t) => this.cards.render(t, this.career, isAdmin)))
          : h('p', { class: 'empty', text: emptyText }),
        back
      );
    }

    add() {
      this.modal.open({
        presetCareerId: this.career.id,
        onSaved: () => { Toast.show('Maestro agregado'); this.render(); }
      });
    }

    edit(teacher) {
      this.modal.open({
        teacher,
        onSaved: () => { Toast.show('Cambios guardados'); this.render(); }
      });
    }

    async remove(teacher) {
      const n = teacher.careerIds.length;
      const confirmed = await confirmDialog({
        title: `¿Eliminar a ${teacher.name}?`,
        message: n > 1
          ? `Se borrará su tarjeta de las ${n} carreras donde aparece. Esta acción no se puede deshacer.`
          : 'Se borrará su tarjeta. Esta acción no se puede deshacer.',
        confirmText: 'Eliminar maestro'
      });
      if (!confirmed) return;
      try {
        await this.repository.remove(teacher.id);
        Toast.show('Maestro eliminado');
        this.render();
      } catch (err) {
        Toast.show(err.message);
      }
    }

    async changePhoto(teacher, file) {
      try {
        await this.repository.setPhoto(teacher.id, await imageFileToDataUrl(file));
        Toast.show('Foto actualizada');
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

  const pages = { 'maestros-index': MaestrosIndexPage, 'maestros-carrera': MaestrosCareerPage };

  (async () => {
    await runtime.ready;
    const backend = runtime.backend;
    const catalog = await CareerCatalog.load(backend);
    const repository = await TeacherRepository.load(catalog, backend);
    const Page = pages[document.body.dataset.page];
    if (Page) new Page(root, catalog, repository).init();
  })().catch((err) => {
    root.replaceChildren(
      h('h1', { text: 'No se pudo cargar' }),
      h('p', { text: err.message }),
      h('button', { type: 'button', class: 'btn-solid', text: 'Reintentar', onclick: () => location.reload() })
    );
  });
})();
