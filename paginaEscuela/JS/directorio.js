/* ==========================================================================
   Sección Directorio (vistas)

   Secciones (por ejemplo "Coordinadora de Ingenierías" o "Depto. de Becas"), cada una con
   una lista de personas: foto, nombre, cargo, notas, correo y teléfono.
   Usuario:        solo ve la información (y puede copiar o abrir un correo o llamar).
   Administrador:  agrega, edita, elimina y reordena secciones y personas, y sube fotos.
                   El modelo (comun.js) exige el rol con AuthManager.requireAdmin() y el
                   servidor lo vuelve a comprobar (políticas de supabase/schema.sql).
   ========================================================================== */
(function () {
  'use strict';

  const { h, AuthManager, runtime } = window.UniKino;
  const {
    icon, Toast, confirmDialog, FormField, openForm, plural, copyText, prepareImage,
    ValidationError, Teacher, DirectoryRepository
  } = window.UniKinoCommon;

  /** Reemplaza el contenido de un elemento ignorando valores vacíos y aplanando listas. */
  const mount = (target, ...nodes) => target.replaceChildren(...nodes.flat().filter(Boolean));

  /** Avatar con las iniciales, para quien no tiene foto. */
  const avatar = (name) => new Teacher({ id: 'x', name, faculty: '', email: '' }).photoSrc;

  /** El correo se parte después de la arroba (con <wbr>, que no se copia) en lugar de a media palabra. */
  function emailParts(email) {
    const at = email.indexOf('@');
    return at === -1 ? [email] : [email.slice(0, at + 1), h('wbr'), email.slice(at + 1)];
  }

  /** Número que se marca: se ignora la extensión ("ext 222"). Devuelve '' si no parece un teléfono. */
  function dialNumber(phone) {
    const main = phone.split(/\bext\b\.?|\bx\b/i)[0].replace(/[^\d+]/g, '');
    return main.replace(/\D/g, '').length >= 7 ? main : '';
  }

  /* ======================================================================
     Formularios (administrador)
     ====================================================================== */

  class DirectoryForms {
    constructor(repository) {
      this.repository = repository;
      this.dialog = null;
    }

    close() { if (this.dialog?.open) this.dialog.close(); }

    openSection({ section = null, onSaved }) {
      this.close();
      const isEdit = Boolean(section);
      const titleField = new FormField('sec-title', 'Título de la sección',
        h('input', { id: 'sec-title', type: 'text', maxlength: '80', autocomplete: 'off', placeholder: 'Ej. Depto. de Becas', value: section?.title || '' }));
      this.dialog = openForm({
        title: isEdit ? 'Editar sección' : 'Agregar sección',
        submitText: isEdit ? 'Guardar cambios' : 'Agregar sección',
        body: [titleField.element],
        focus: titleField.input,
        onSubmit: async () => {
          titleField.clear();
          const saved = isEdit
            ? await this.repository.renameSection(section.id, titleField.input.value)
            : await this.repository.addSection(titleField.input.value);
          onSaved?.(saved);
        },
        showErrors: (errors) => { if (errors.title) titleField.setError(errors.title); }
      });
    }

    openPerson({ person = null, sectionId, onSaved }) {
      this.close();
      const isEdit = Boolean(person);
      const field = (id, label, input) => new FormField(id, label, input);
      const text = (id, value, extra = {}) => h('input', { id, type: 'text', autocomplete: 'off', value: value || '', ...extra });

      const name = field('per-name', 'Nombre', text('per-name', person?.name, { maxlength: '100', placeholder: 'Ej. Mtra. Ana Torres Ruiz' }));
      const role = field('per-role', 'Cargo o puesto (opcional)', text('per-role', person?.role, { maxlength: '100', placeholder: 'Ej. Coordinador de carrera' }));
      const email = field('per-email', 'Correo (opcional)', text('per-email', person?.email, { maxlength: '120', type: 'email', placeholder: 'nombre@universidad.edu.mx' }));
      const phone = field('per-phone', 'Teléfono (opcional)', text('per-phone', person?.phone, { maxlength: '40', type: 'tel', placeholder: 'Ej. (662) 000 0000 ext 222' }));
      const notes = field('per-notes', 'Notas (opcional)', h('textarea', { id: 'per-notes', rows: '3', maxlength: '400', placeholder: 'Ej. horario de atención' }, person?.notes || ''));

      const select = h('select', { id: 'per-section' }, this.repository.list().map((s) =>
        h('option', { value: s.id, selected: s.id === (person ? this.repository.findPerson(person.id).section.id : sectionId), text: s.title })));
      const sectionField = field('per-section', 'Sección', select);

      const fileInput = h('input', { id: 'per-photo', type: 'file', accept: 'image/jpeg,image/png,image/webp' });
      const photoField = field('per-photo', person?.photo ? 'Cambiar la foto (opcional)' : 'Foto (opcional)', fileInput);
      const removeBox = person?.photo ? h('input', { id: 'per-nophoto', type: 'checkbox' }) : null;
      const removeRow = removeBox && h('label', { class: 'check-row', for: 'per-nophoto' }, removeBox, h('span', { text: 'Quitar la foto actual' }));
      const hint = h('p', { class: 'hint', text: 'JPG, PNG o WebP. Se recorta y se reduce automáticamente. Sin foto se muestran las iniciales.' });

      this.dialog = openForm({
        title: isEdit ? 'Editar persona' : 'Agregar persona',
        submitText: isEdit ? 'Guardar cambios' : 'Agregar persona',
        body: [name.element, role.element, email.element, phone.element, notes.element, sectionField.element, photoField.element, removeRow, hint],
        focus: name.input,
        onSubmit: async () => {
          [name, role, email, phone, notes, photoField].forEach((f) => f.clear());
          let photo = null;
          if (fileInput.files[0]) {
            try { photo = await prepareImage(fileInput.files[0], { maxSide: 600, aspect: 4 / 5, maxBytes: 1.5 * 1024 * 1024 }); } catch (err) { throw new ValidationError({ photo: err.message }); }
          }
          const data = { name: name.input.value, role: role.input.value, email: email.input.value, phone: phone.input.value, notes: notes.input.value };
          const saved = isEdit
            ? await this.repository.updatePerson(person.id, data, { photo, removePhoto: Boolean(removeBox?.checked), sectionId: select.value })
            : await this.repository.addPerson(select.value, data, photo);
          onSaved?.(saved);
        },
        showErrors: (errors) => {
          if (errors.name) name.setError(errors.name);
          if (errors.role) role.setError(errors.role);
          if (errors.email) email.setError(errors.email);
          if (errors.phone) phone.setError(errors.phone);
          if (errors.notes) notes.setError(errors.notes);
          if (errors.photo) photoField.setError(errors.photo);
        }
      });
    }
  }

  /* ======================================================================
     Página
     ====================================================================== */

  class DirectorioPage {
    constructor(root, repository) {
      this.root = root;
      this.repository = repository;
      this.forms = new DirectoryForms(repository);
    }

    init() {
      window.addEventListener('unikino:rolechange', () => { this.forms.close(); this.render(); });
      this.render();
    }

    render() {
      const admin = AuthManager.isAdmin;
      const sections = this.repository.list();
      mount(this.root,
        h('h1', { text: 'DIRECTORIO' }),
        admin && h('div', { class: 'page-bar end' },
          h('button', { type: 'button', class: 'btn-solid', onclick: () => this.addSection() }, icon('plus'), 'Agregar sección')),
        sections.length
          ? sections.map((s, i) => this.renderSection(s, i, sections.length, admin))
          : h('p', { class: 'empty', text: admin
            ? 'El directorio está vacío. Usa «Agregar sección» para empezar (por ejemplo, «Coordinación»).'
            : 'Aún no hay información en el directorio.' }),
        h('a', { class: 'back', href: '../index.html', text: '← Regresar al inicio' })
      );
    }

    renderSection(section, index, total, admin) {
      const tool = (label, iconName, handler, { danger = false, disabled = false } = {}) => h('button', {
        type: 'button', class: `mini-btn${danger ? ' danger' : ''}`, title: label, 'aria-label': `${label}: ${section.title}`, disabled, onclick: handler
      }, icon(iconName));

      return h('section', { class: 'dir-section', 'aria-label': section.title },
        h('div', { class: 'dir-head' },
          h('h2', { text: section.title }),
          admin && h('div', { class: 'row-tools' },
            h('button', { type: 'button', class: 'btn-solid btn-sm', onclick: () => this.addPerson(section) }, icon('plus'), 'Agregar persona'),
            tool('Subir sección', 'up', () => this.moveSection(section, -1), { disabled: index === 0 }),
            tool('Bajar sección', 'down', () => this.moveSection(section, 1), { disabled: index === total - 1 }),
            tool('Editar sección', 'edit', () => this.editSection(section)),
            tool('Eliminar sección', 'trash', () => this.removeSection(section), { danger: true })
          )
        ),
        section.people.length
          ? h('ul', { class: `dir-grid${section.people.length === 1 ? ' single' : ''}` },
            section.people.map((p, i) => this.renderPerson(p, section, i, admin)))
          : h('p', { class: 'empty', text: admin ? 'Esta sección aún no tiene personas.' : 'Sin información por ahora.' })
      );
    }

    renderPerson(person, section, index, admin) {
      const img = h('img', { class: 'dir-photo', src: avatar(person.name), alt: `Foto de ${person.name}`, width: '480', height: '600', loading: 'lazy' });
      if (person.photo) {
        this.repository.photoUrl(person).then((url) => { if (url) img.src = url; }).catch(() => { /* se queda el avatar */ });
      }

      let copyBtn = null;
      if (person.email) {
        copyBtn = h('button', { type: 'button', class: 'icon-btn', title: 'Copiar correo', 'aria-label': `Copiar el correo de ${person.name}` }, icon('copy'));
        copyBtn.addEventListener('click', async () => {
          const ok = await copyText(person.email);
          Toast.show(ok ? 'Correo copiado' : 'No se pudo copiar el correo');
          if (!ok) return;
          copyBtn.replaceChildren(icon('check'));
          setTimeout(() => copyBtn.replaceChildren(icon('copy')), 1500);
        });
      }
      const dial = person.phone ? dialNumber(person.phone) : '';

      const tool = (label, iconName, handler, { danger = false, disabled = false } = {}) => h('button', {
        type: 'button', class: `mini-btn${danger ? ' danger' : ''}`, title: label, 'aria-label': `${label}: ${person.name}`, disabled, onclick: handler
      }, icon(iconName));

      return h('li', { class: 'dir-card' },
        img,
        h('div', { class: 'dir-info' },
          h('h3', { class: 'dir-name', text: person.name }),
          person.role && h('p', { class: 'dir-role', text: person.role }),
          person.notes && h('p', { class: 'dir-notes', text: person.notes }),
          person.email && h('p', { class: 'dir-line' }, icon('mail'),
            h('a', { href: `mailto:${person.email}` }, ...emailParts(person.email)), copyBtn),
          person.phone && h('p', { class: 'dir-line' }, icon('phone'),
            dial ? h('a', { href: `tel:${dial}`, text: person.phone }) : h('span', { text: person.phone })),
          admin && h('div', { class: 'row-tools dir-tools' },
            tool('Subir', 'up', () => this.movePerson(person, -1), { disabled: index === 0 }),
            tool('Bajar', 'down', () => this.movePerson(person, 1), { disabled: index === section.people.length - 1 }),
            tool('Editar', 'edit', () => this.editPerson(person)),
            tool('Eliminar', 'trash', () => this.removePerson(person), { danger: true })
          )
        )
      );
    }

    /* ----- administrador ----- */
    async run(action, success) {
      try {
        await action();
        if (success) Toast.show(success);
        this.render();
      } catch (err) {
        Toast.show(err.message);
        this.render();
      }
    }

    addSection() { this.forms.openSection({ onSaved: () => { Toast.show('Sección agregada'); this.render(); } }); }
    editSection(section) { this.forms.openSection({ section, onSaved: () => { Toast.show('Cambios guardados'); this.render(); } }); }
    moveSection(section, delta) { return this.run(() => this.repository.moveSection(section.id, delta)); }

    async removeSection(section) {
      const n = section.people.length;
      const ok = await confirmDialog({
        title: `¿Eliminar la sección «${section.title}»?`,
        message: n ? `También se eliminarán sus ${plural(n, 'persona', 'personas')} y sus fotos. Esta acción no se puede deshacer.` : 'Esta acción no se puede deshacer.',
        confirmText: 'Eliminar sección'
      });
      if (ok) await this.run(() => this.repository.removeSection(section.id), 'Sección eliminada');
    }

    addPerson(section) { this.forms.openPerson({ sectionId: section.id, onSaved: () => { Toast.show('Persona agregada'); this.render(); } }); }
    editPerson(person) { this.forms.openPerson({ person, onSaved: () => { Toast.show('Cambios guardados'); this.render(); } }); }
    movePerson(person, delta) { return this.run(() => this.repository.movePerson(person.id, delta)); }

    async removePerson(person) {
      const ok = await confirmDialog({
        title: `¿Eliminar a ${person.name}?`,
        message: 'Se quitará del directorio' + (person.photo ? ', junto con su foto' : '') + '. Esta acción no se puede deshacer.',
        confirmText: 'Eliminar'
      });
      if (ok) await this.run(() => this.repository.removePerson(person.id), 'Persona eliminada');
    }
  }

  /* ======================================================================
     Arranque
     ====================================================================== */

  const root = document.getElementById('app');
  if (!root) return;
  root.replaceChildren(h('p', { class: 'loading', role: 'status', text: 'Cargando…' }));

  (async () => {
    await runtime.ready;
    const repository = await DirectoryRepository.load(runtime.backend);
    new DirectorioPage(root, repository).init();
  })().catch((err) => {
    root.replaceChildren(
      h('h1', { text: 'No se pudo cargar' }),
      h('p', { text: err.message }),
      h('button', { type: 'button', class: 'btn-solid', text: 'Reintentar', onclick: () => location.reload() })
    );
  });
})();
