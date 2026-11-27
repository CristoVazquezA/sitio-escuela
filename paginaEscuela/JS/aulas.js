/* ==========================================================================
   Sección Aulas (vistas)

   Muestra una imagen del lugar (por ejemplo, un plano o una foto).
   Usuario:        ve la imagen y puede abrirla en grande.
   Administrador:  sube o reemplaza la imagen, cambia su descripción y la quita.
                   El modelo (comun.js) exige el rol con AuthManager.requireAdmin()
                   y el servidor lo vuelve a comprobar (supabase/schema.sql).

   La imagen se reduce en el navegador antes de subirla (máximo 1920 px de lado,
   formato JPG) para que cargue rápido y no gaste el espacio gratuito.
   ========================================================================== */
(function () {
  'use strict';

  const { h, AuthManager, runtime } = window.UniKino;
  const {
    icon, Toast, confirmDialog, FormField, openForm, ValidationError, SiteImageRepository, prepareImage
  } = window.UniKinoCommon;

  const IMAGE_ID = 'aulas';

  /** Reemplaza el contenido de un elemento ignorando valores vacíos y aplanando listas. */
  const mount = (target, ...nodes) => target.replaceChildren(...nodes.flat().filter(Boolean));

  class AulasPage {
    constructor(root, images) {
      this.root = root;
      this.images = images;
      this.dialog = null;
    }

    init() {
      window.addEventListener('unikino:rolechange', () => { this.closeDialog(); this.render(); });
      this.render();
    }

    closeDialog() { if (this.dialog?.open) this.dialog.close(); }

    render() {
      const admin = AuthManager.isAdmin;
      const item = this.images.get(IMAGE_ID);
      const has = Boolean(item?.image);

      this.figure = h('div', { class: 'aula-stage' });
      mount(this.root,
        h('h1', { text: 'AULAS' }),
        admin && h('div', { class: 'page-bar end' },
          h('button', { type: 'button', class: 'btn-solid', onclick: () => this.edit() }, icon('upload'), has ? 'Reemplazar imagen' : 'Subir imagen'),
          has && h('button', { type: 'button', class: 'btn-ghost', onclick: () => this.edit({ captionOnly: true }) }, icon('edit'), 'Editar descripción'),
          has && h('button', { type: 'button', class: 'btn-danger-ghost', onclick: () => this.remove() }, icon('trash'), 'Quitar imagen')
        ),
        this.figure,
        h('a', { class: 'back', href: '../index.html', text: '← Regresar al inicio' })
      );
      if (has) this.showImage(item);
      else {
        mount(this.figure, h('p', { class: 'empty', text: admin
          ? 'Todavía no hay una imagen de las aulas. Usa «Subir imagen».'
          : 'Aún no hay una imagen publicada.' }));
      }
    }

    async showImage(item) {
      mount(this.figure, h('p', { class: 'loading', role: 'status', text: 'Cargando imagen…' }));
      try {
        const url = await this.images.url(IMAGE_ID);
        const img = h('img', { class: 'aula-img', src: url, alt: item.caption || 'Imagen de las aulas' });
        img.addEventListener('error', () => {
          mount(this.figure, h('p', { class: 'empty', text: 'No se pudo cargar la imagen. Inténtalo de nuevo más tarde.' }));
        });
        mount(this.figure,
          h('figure', { class: 'aula-figure' },
            h('a', { href: url, target: '_blank', rel: 'noopener', title: 'Abrir la imagen en grande' }, img),
            item.caption && h('figcaption', { class: 'aula-caption', text: item.caption })
          ),
          h('p', { class: 'aula-open' }, h('a', { href: url, target: '_blank', rel: 'noopener', text: 'Abrir la imagen en grande' }))
        );
      } catch (err) {
        mount(this.figure, h('p', { class: 'empty', text: err.message }));
      }
    }

    /* ----- administrador ----- */
    edit({ captionOnly = false } = {}) {
      this.closeDialog();
      const item = this.images.get(IMAGE_ID);
      const has = Boolean(item?.image);

      const captionField = new FormField('aula-caption', 'Descripción (opcional)',
        h('input', { id: 'aula-caption', type: 'text', maxlength: String(SiteImageRepository.MAX_CAPTION), autocomplete: 'off', placeholder: 'Ej. Plano del edificio de aulas', value: item?.caption || '' }));
      const fileInput = h('input', { id: 'aula-file', type: 'file', accept: 'image/jpeg,image/png,image/webp' });
      const fileField = new FormField('aula-file', has ? 'Nueva imagen' : 'Imagen', fileInput);
      const hint = h('p', { class: 'hint', text: has
        ? `Imagen actual: ${item.image.filename}. Si no eliges otra, se conserva. Se acepta JPG, PNG o WebP; se reduce automáticamente.`
        : 'JPG, PNG o WebP. Se reduce automáticamente para que cargue rápido.' });

      this.dialog = openForm({
        title: captionOnly ? 'Editar descripción' : (has ? 'Reemplazar imagen' : 'Subir imagen'),
        submitText: 'Guardar',
        body: captionOnly ? [captionField.element] : [fileField.element, hint, captionField.element],
        focus: captionOnly ? captionField.input : fileInput,
        onSubmit: async () => {
          [captionField, fileField].forEach((f) => f.clear());
          let blob = null;
          const file = captionOnly ? null : fileInput.files[0];
          if (file) {
            try { blob = await prepareImage(file); } catch (err) { throw new ValidationError({ file: err.message }); }
          }
          await this.images.save(IMAGE_ID, { caption: captionField.input.value, blob, filename: file?.name || '' });
          Toast.show('Cambios guardados');
          this.render();
        },
        showErrors: (errors) => {
          if (errors.file) fileField.setError(errors.file);
          if (errors.caption) captionField.setError(errors.caption);
        }
      });
    }

    async remove() {
      const ok = await confirmDialog({
        title: '¿Quitar la imagen de las aulas?',
        message: 'Se borrará la imagen y su descripción. Esta acción no se puede deshacer.',
        confirmText: 'Quitar imagen'
      });
      if (!ok) return;
      try {
        await this.images.remove(IMAGE_ID);
        Toast.show('Imagen eliminada');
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
    const images = await SiteImageRepository.load(runtime.backend);
    new AulasPage(root, images).init();
  })().catch((err) => {
    root.replaceChildren(
      h('h1', { text: 'No se pudo cargar' }),
      h('p', { text: err.message }),
      h('button', { type: 'button', class: 'btn-solid', text: 'Reintentar', onclick: () => location.reload() })
    );
  });
})();
