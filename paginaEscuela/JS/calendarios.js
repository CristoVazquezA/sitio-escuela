/* ==========================================================================
   Sección Calendarios (vistas)

   Usuario:        ve la lista de calendarios y los descarga (o los abre) en PDF.
   Administrador:  agrega calendarios (título + PDF), cambia el título, reemplaza
                   el PDF y los elimina. El modelo (comun.js) exige el rol con
                   AuthManager.requireAdmin() y el servidor lo vuelve a comprobar.
   ========================================================================== */
(function () {
  'use strict';

  const { h, AuthManager, runtime } = window.UniKino;
  const {
    icon, Toast, confirmDialog, FormField, openForm, plural, CalendarRepository
  } = window.UniKinoCommon;

  /** Reemplaza el contenido de un elemento ignorando valores vacíos y aplanando listas. */
  const mount = (target, ...nodes) => target.replaceChildren(...nodes.flat().filter(Boolean));

  function formatSize(bytes) {
    return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function formatDate(ms) {
    return ms ? new Date(ms).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  }

  /* ======================================================================
     Formulario (administrador)
     ====================================================================== */

  class CalendarFormModal {
    constructor(repository) {
      this.repository = repository;
      this.dialog = null;
    }

    close() { if (this.dialog?.open) this.dialog.close(); }

    open({ calendar = null, onSaved }) {
      this.close();
      const isEdit = Boolean(calendar);
      const titleField = new FormField('cal-title', 'Título',
        h('input', { id: 'cal-title', type: 'text', maxlength: '120', autocomplete: 'off', placeholder: 'Ej. Calendario escolar 2026-2027', value: calendar?.title || '' }));
      const fileInput = h('input', { id: 'cal-file', type: 'file', accept: 'application/pdf,.pdf' });
      const fileField = new FormField('cal-file', isEdit ? 'Reemplazar el PDF (opcional)' : 'Archivo PDF', fileInput);
      const hint = h('p', {
        class: 'hint',
        text: isEdit
          ? `Archivo actual: ${calendar.pdf?.filename || 'ninguno'}. Si no eliges otro, se conserva.`
          : 'Solo archivos PDF, de hasta 30 MB.'
      });

      this.dialog = openForm({
        title: isEdit ? 'Editar calendario' : 'Agregar calendario',
        submitText: isEdit ? 'Guardar cambios' : 'Agregar calendario',
        body: [titleField.element, fileField.element, hint],
        focus: titleField.input,
        onSubmit: async () => {
          [titleField, fileField].forEach((f) => f.clear());
          const data = { title: titleField.input.value, file: fileInput.files[0] || null };
          const saved = isEdit ? await this.repository.update(calendar.id, data) : await this.repository.add(data);
          onSaved?.(saved);
        },
        showErrors: (errors) => {
          if (errors.title) titleField.setError(errors.title);
          if (errors.file) fileField.setError(errors.file);
        }
      });
    }
  }

  /* ======================================================================
     Página
     ====================================================================== */

  class CalendariosPage {
    constructor(root, repository) {
      this.root = root;
      this.repository = repository;
      this.modal = new CalendarFormModal(repository);
    }

    init() {
      window.addEventListener('unikino:rolechange', () => { this.modal.close(); this.render(); });
      this.render();
    }

    render() {
      const admin = AuthManager.isAdmin;
      const calendars = this.repository.list();
      const emptyText = admin
        ? 'Aún no hay calendarios. Usa «Agregar calendario» para subir el primero.'
        : 'Aún no hay calendarios publicados.';

      mount(this.root,
        h('h1', { text: 'CALENDARIOS' }),
        h('div', { class: 'page-bar' },
          h('p', { class: 'sub', text: plural(calendars.length, 'calendario', 'calendarios') }),
          admin && h('button', { type: 'button', class: 'btn-solid', onclick: () => this.add() }, icon('plus'), 'Agregar calendario')
        ),
        calendars.length
          ? h('ul', { class: 'cal-list' }, calendars.map((c) => this.renderRow(c, admin)))
          : h('p', { class: 'empty', text: emptyText }),
        h('a', { class: 'back', href: '../index.html', text: '← Regresar al inicio' })
      );
    }

    renderRow(calendar, admin) {
      const meta = [
        'PDF',
        calendar.pdf ? formatSize(calendar.pdf.size) : null,
        calendar.pdf?.updated ? `actualizado el ${formatDate(calendar.pdf.updated)}` : null
      ].filter(Boolean).join(' · ');

      return h('li', { class: 'cal-row' },
        h('span', { class: 'cal-icon' }, icon('pdf', 26)),
        h('div', { class: 'cal-info' },
          h('h3', { class: 'cal-title', text: calendar.title }),
          h('p', { class: 'cal-meta', text: meta })
        ),
        h('div', { class: 'cal-actions' },
          h('button', { type: 'button', class: 'btn-solid btn-sm', onclick: () => this.download(calendar) }, icon('download'), 'Descargar'),
          h('button', { type: 'button', class: 'btn-ghost btn-sm', 'aria-label': `Ver ${calendar.title} en el navegador`, onclick: () => this.open(calendar) }, 'Ver'),
          admin && h('span', { class: 'row-tools' },
            h('button', { type: 'button', class: 'mini-btn', title: 'Editar calendario', 'aria-label': `Editar ${calendar.title}`, onclick: () => this.edit(calendar) }, icon('edit')),
            h('button', { type: 'button', class: 'mini-btn danger', title: 'Eliminar calendario', 'aria-label': `Eliminar ${calendar.title}`, onclick: () => this.remove(calendar) }, icon('trash'))
          )
        )
      );
    }

    /* ----- todos los roles ----- */
    async download(calendar) {
      try { await this.repository.download(calendar.id); } catch (err) { Toast.show(err.message); }
    }

    async open(calendar) {
      try { await this.repository.open(calendar.id); } catch (err) { Toast.show(err.message); }
    }

    /* ----- administrador ----- */
    add() {
      this.modal.open({ onSaved: () => { Toast.show('Calendario agregado'); this.render(); } });
    }

    edit(calendar) {
      this.modal.open({ calendar, onSaved: () => { Toast.show('Cambios guardados'); this.render(); } });
    }

    async remove(calendar) {
      const ok = await confirmDialog({
        title: `¿Eliminar «${calendar.title}»?`,
        message: 'Se borrará también su archivo PDF. Esta acción no se puede deshacer.',
        confirmText: 'Eliminar calendario'
      });
      if (!ok) return;
      try {
        await this.repository.remove(calendar.id);
        Toast.show('Calendario eliminado');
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

  (async () => {
    await runtime.ready;
    const repository = await CalendarRepository.load(runtime.backend);
    new CalendariosPage(root, repository).init();
  })().catch((err) => {
    root.replaceChildren(
      h('h1', { text: 'No se pudo cargar' }),
      h('p', { text: err.message }),
      h('button', { type: 'button', class: 'btn-solid', text: 'Reintentar', onclick: () => location.reload() })
    );
  });
})();
