/* ==========================================================================
   Sección Alumnos (vistas)

   De cada alumno hay nombre y matrícula, pero la MATRÍCULA solo la ve el administrador.
   Usuario:        ve los nombres de los alumnos de cada carrera y puede buscar por nombre.
                   El servidor ni siquiera le envía las matrículas.
   Administrador:  ve las matrículas, y agrega, edita y elimina alumnos. El modelo
                   (comun.js) exige el rol con AuthManager.requireAdmin() y el servidor lo
                   vuelve a comprobar (políticas de supabase/schema.sql).
   Cada alumno pertenece a una carrera; la matrícula no se puede repetir.
   ========================================================================== */
(function () {
  'use strict';

  const { h, AuthManager, runtime } = window.UniKino;
  const {
    icon, Toast, confirmDialog, FormField, openForm, plural,
    Career, CareerCatalog, StudentRepository
  } = window.UniKinoCommon;

  /** Reemplaza el contenido de un elemento ignorando valores vacíos y aplanando listas. */
  const mount = (target, ...nodes) => target.replaceChildren(...nodes.flat().filter(Boolean));

  /** Minúsculas y sin acentos, para que "perez" encuentre "Pérez". */
  const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /* ======================================================================
     Formulario (administrador)
     ====================================================================== */

  class StudentFormModal {
    constructor(catalog, students) {
      this.catalog = catalog;
      this.students = students;
      this.dialog = null;
    }

    close() { if (this.dialog?.open) this.dialog.close(); }

    open({ student = null, presetCareerId = null, onSaved }) {
      this.close();
      const isEdit = Boolean(student);
      const nameField = new FormField('al-name', 'Nombre completo',
        h('input', { id: 'al-name', type: 'text', maxlength: '80', autocomplete: 'off', placeholder: 'Ej. Ana Sofía Ramírez Torres', value: student?.name || '' }));
      const idInput = h('input', {
        id: 'al-mat', type: 'text', maxlength: '20', autocomplete: 'off', autocapitalize: 'characters',
        spellcheck: 'false', placeholder: 'Ej. A2024001', value: student?.matricula || ''
      });
      const idField = new FormField('al-mat', 'Matrícula', idInput);
      const hint = h('p', { class: 'hint', text: 'Letras, números o guiones (3 a 20 caracteres). Se guarda en mayúsculas y no puede repetirse.' });

      const current = student?.careerId || presetCareerId || '';
      const group = (type) => {
        const careers = this.catalog.byType(type);
        return careers.length && h('optgroup', { label: Career.TYPES[type].group },
          careers.map((c) => h('option', { value: c.id, selected: c.id === current, text: c.name })));
      };
      const select = h('select', { id: 'al-career' },
        h('option', { value: '', text: 'Elige una carrera', selected: !current }),
        group('escolarizada'), group('mixta'));
      const careerField = new FormField('al-career', 'Carrera', select);

      this.dialog = openForm({
        title: isEdit ? 'Editar alumno' : 'Agregar alumno',
        submitText: isEdit ? 'Guardar cambios' : 'Agregar alumno',
        body: [nameField.element, idField.element, hint, careerField.element],
        focus: nameField.input,
        onSubmit: async () => {
          [nameField, idField, careerField].forEach((f) => f.clear());
          const data = { name: nameField.input.value, matricula: idInput.value, careerId: select.value };
          const saved = isEdit ? await this.students.update(student.id, data) : await this.students.add(data);
          onSaved?.(saved);
        },
        showErrors: (errors) => {
          if (errors.name) nameField.setError(errors.name);
          if (errors.matricula) idField.setError(errors.matricula);
          if (errors.careerId) careerField.setError(errors.careerId);
        }
      });
    }
  }

  /* ======================================================================
     Páginas
     ====================================================================== */

  /** Pantalla para quien no tiene permiso de ver la lista (si el administrador la restringió). */
  function renderRestricted(root, backHref) {
    mount(root,
      h('h1', { text: 'ALUMNOS' }),
      h('p', { class: 'empty', text: 'La lista de alumnos es de acceso restringido.' }),
      h('a', { class: 'back', href: backHref, text: '← Regresar al inicio' })
    );
  }

  /** alumnos/index.html: elegir carrera (misma distribución que Carreras y Maestros). */
  class AlumnosIndexPage {
    constructor(root, catalog, students) {
      this.root = root;
      this.catalog = catalog;
      this.students = students;
    }

    init() {
      // Al iniciar o cerrar sesión se vuelven a pedir los datos (el administrador recibe las matrículas).
      window.addEventListener('unikino:rolechange', () => location.reload());
      this.render();
    }

    render() {
      const section = (type) => {
        const careers = this.catalog.byType(type);
        return [
          h('h2', { text: Career.TYPES[type].group }),
          careers.length
            ? h('div', { class: 'list' }, careers.map((career) => {
              const n = this.students.countByCareer(career.id);
              return h('a', { class: 'btn has-count', href: `carrera.html?c=${encodeURIComponent(career.id)}` },
                h('span', { text: career.name }),
                h('span', { class: 'count', text: plural(n, 'alumno', 'alumnos') })
              );
            }))
            : h('p', { class: 'empty', text: 'Aún no hay carreras en este grupo.' })
        ];
      };
      mount(this.root,
        h('h1', { text: 'ALUMNOS' }),
        ...section('escolarizada'),
        ...section('mixta'),
        h('a', { class: 'back', href: '../index.html', text: '← Regresar al inicio' })
      );
    }
  }

  /** alumnos/carrera.html?c=<id>: lista de alumnos de una carrera. */
  class AlumnosCareerPage {
    constructor(root, catalog, students) {
      this.root = root;
      this.catalog = catalog;
      this.students = students;
      this.career = catalog.get(new URLSearchParams(location.search).get('c'));
      this.modal = new StudentFormModal(catalog, students);
      this.query = '';
    }

    init() {
      window.addEventListener('unikino:rolechange', () => location.reload());
      this.render();
    }

    render() {
      const back = h('a', { class: 'back', href: 'index.html', text: '← Regresar a Alumnos' });
      if (!this.career) {
        document.title = 'Carrera no encontrada | Ingenierías UniKino';
        mount(this.root, h('h1', { text: 'Carrera no encontrada' }), h('p', { text: 'Elige una carrera de la lista de Alumnos.' }), back);
        return;
      }

      document.title = `Alumnos de ${this.career.name} | Ingenierías UniKino`;
      const admin = AuthManager.isAdmin;
      const total = this.students.countByCareer(this.career.id);

      this.countEl = h('p', { class: 'sub', role: 'status' });
      this.listEl = h('div', { class: 's-list-wrap' });

      const search = h('input', {
        id: 's-search', type: 'search', class: 's-search', autocomplete: 'off',
        placeholder: admin ? 'Buscar por nombre o matrícula' : 'Buscar por nombre', value: this.query
      });
      search.addEventListener('input', () => { this.query = search.value; this.renderList(); });

      mount(this.root,
        h('h1', { text: this.career.name }),
        h('div', { class: 'page-bar' },
          this.countEl,
          admin && h('button', { type: 'button', class: 'btn-solid', onclick: () => this.add() }, icon('plus'), 'Agregar alumno')
        ),
        total > 0 && h('div', { class: 's-searchbar' },
          h('label', { for: 's-search', class: 'sr-only', text: admin ? 'Buscar alumno por nombre o matrícula' : 'Buscar alumno por nombre' }), search),
        this.listEl,
        back
      );
      this.renderList();
    }

    renderList() {
      const admin = AuthManager.isAdmin;
      const all = this.students.byCareer(this.career.id);
      const q = plain(this.query.trim());
      const shown = q ? all.filter((s) => plain(s.name).includes(q) || (admin && plain(s.matricula).includes(q))) : all;

      this.countEl.textContent = q
        ? `${shown.length} de ${plural(all.length, 'alumno', 'alumnos')}`
        : plural(all.length, 'alumno', 'alumnos');

      if (!shown.length) {
        const text = all.length
          ? 'Ningún alumno coincide con la búsqueda.'
          : admin
            ? 'Aún no hay alumnos en esta carrera. Usa «Agregar alumno».'
            : 'Aún no hay alumnos para mostrar en esta carrera.';
        mount(this.listEl, h('p', { class: 'empty', text }));
        return;
      }

      mount(this.listEl, h('ul', { class: 's-list' }, shown.map((s) => h('li', { class: 's-row' },
        h('div', { class: 's-info' },
          h('span', { class: 's-name', text: s.name }),
          admin && h('span', { class: 's-mat' }, h('span', { class: 's-mat-label', text: 'Matrícula ' }), s.matricula)
        ),
        admin && h('div', { class: 'row-tools' },
          h('button', { type: 'button', class: 'mini-btn', title: 'Editar alumno', 'aria-label': `Editar a ${s.name}`, onclick: () => this.edit(s) }, icon('edit')),
          h('button', { type: 'button', class: 'mini-btn danger', title: 'Eliminar alumno', 'aria-label': `Eliminar a ${s.name}`, onclick: () => this.remove(s) }, icon('trash'))
        )
      ))));
    }

    add() {
      this.modal.open({ presetCareerId: this.career.id, onSaved: () => { Toast.show('Alumno agregado'); this.render(); } });
    }

    edit(student) {
      this.modal.open({ student, onSaved: () => { Toast.show('Cambios guardados'); this.render(); } });
    }

    async remove(student) {
      const ok = await confirmDialog({
        title: `¿Eliminar a ${student.name}?`,
        message: `Se borrará su registro (matrícula ${student.matricula}). Esta acción no se puede deshacer.`,
        confirmText: 'Eliminar alumno'
      });
      if (!ok) return;
      try {
        await this.students.remove(student.id);
        Toast.show('Alumno eliminado');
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

  const pages = { 'alumnos-index': AlumnosIndexPage, 'alumnos-carrera': AlumnosCareerPage };
  const backHref = document.body.dataset.page === 'alumnos-index' ? '../index.html' : '../index.html';

  (async () => {
    await runtime.ready;
    const backend = runtime.backend;
    const catalog = await CareerCatalog.load(backend);
    let students;
    try {
      students = await StudentRepository.load(catalog, backend);
    } catch (err) {
      if (!err.permission) throw err;
      // El administrador restringió la lista: se muestra aviso y, al iniciar sesión, se recarga.
      renderRestricted(root, backHref);
      window.addEventListener('unikino:rolechange', () => location.reload());
      return;
    }
    const Page = pages[document.body.dataset.page];
    if (Page) new Page(root, catalog, students).init();
  })().catch((err) => {
    root.replaceChildren(
      h('h1', { text: 'No se pudo cargar' }),
      h('p', { text: err.message }),
      h('button', { type: 'button', class: 'btn-solid', text: 'Reintentar', onclick: () => location.reload() })
    );
  });
})();
