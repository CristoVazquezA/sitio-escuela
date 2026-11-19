/* ==========================================================================
   Funciones globales del sitio (se cargan en todas las páginas)
   - Utilidades de DOM y almacenamiento
   - AuthManager: roles "usuario" (por defecto) y "administrador"
   - AdminAccess: acceso de administrador SOLO por combinación de teclas

   AuthManager no guarda contraseñas ni decide quién es administrador:
   delega en un "proveedor" (backend.js): Supabase Auth en producción o un
   acceso de demostración local. La seguridad real vive en las políticas de
   la base de datos (supabase/schema.sql).
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- Utilidades ---------- */

  /** Crea un elemento DOM. Los textos se insertan como texto (nunca como HTML). */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === null || value === undefined || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'text') el.textContent = value;
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
      else if (value === true) el.setAttribute(key, '');
      else el.setAttribute(key, value);
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      el.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return el;
  }

  /** Acceso seguro a localStorage / sessionStorage (puede estar bloqueado). */
  const store = {
    get(area, key) {
      try { return JSON.parse(window[area].getItem(key)); } catch (e) { return null; }
    },
    set(area, key, value) {
      try { window[area].setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
    remove(area, key) {
      try { window[area].removeItem(key); } catch (e) { /* sin acción */ }
    }
  };

  /** Lo llena backend.js: `backend` (datos y archivos) y `ready` (promesa de arranque). */
  const runtime = { backend: null, ready: Promise.resolve() };

  /* ---------- Roles y autenticación ---------- */

  class AuthManager {
    static ROLES = Object.freeze({ USER: 'usuario', ADMIN: 'administrador' });
    static MAX_ATTEMPTS = 5;
    static LOCK_SECONDS = 30;

    static #LOCK_KEY = 'unikino.bloqueo';
    static #provider = null;
    static #state = { admin: false, label: '' };

    /**
     * Conecta un proveedor con:  onChange(callback), signIn(usuario, clave), signOut().
     * El callback recibe { admin: boolean, label: string }.
     */
    static useProvider(provider) {
      AuthManager.#provider = provider;
      provider.onChange((state) => {
        const changed = Boolean(state.admin) !== AuthManager.#state.admin;
        AuthManager.#state = { admin: Boolean(state.admin), label: state.label || '' };
        if (changed) AuthManager.#announce();
      });
    }

    /** Rol activo. Por defecto todo visitante es "usuario". */
    static get role() {
      return AuthManager.#state.admin ? AuthManager.ROLES.ADMIN : AuthManager.ROLES.USER;
    }

    static get isAdmin() {
      return AuthManager.#state.admin;
    }

    static get label() {
      return AuthManager.#state.label;
    }

    static async login(user, pass) {
      if (!AuthManager.#provider) {
        return { ok: false, message: 'El sitio todavía está cargando. Inténtalo de nuevo en un momento.' };
      }
      const lock = store.get('sessionStorage', AuthManager.#LOCK_KEY) || { attempts: 0, until: 0 };
      const remaining = Math.ceil((lock.until - Date.now()) / 1000);
      if (remaining > 0) {
        return { ok: false, message: `Demasiados intentos. Espera ${remaining} s e inténtalo de nuevo.` };
      }

      let result;
      try {
        result = await AuthManager.#provider.signIn(user, pass);
      } catch (err) {
        return { ok: false, message: 'No se pudo iniciar sesión. Inténtalo de nuevo.' };
      }

      if (!result.ok) {
        if (result.countAttempt !== false) {
          lock.attempts = (lock.attempts || 0) + 1;
          if (lock.attempts >= AuthManager.MAX_ATTEMPTS) {
            lock.attempts = 0;
            lock.until = Date.now() + AuthManager.LOCK_SECONDS * 1000;
          }
          store.set('sessionStorage', AuthManager.#LOCK_KEY, lock);
        }
        return { ok: false, message: result.message };
      }

      store.remove('sessionStorage', AuthManager.#LOCK_KEY);
      return { ok: true };
    }

    static async logout() {
      await AuthManager.#provider?.signOut();
    }

    /**
     * Comodidad para fallar rápido en la interfaz. La protección verdadera la
     * aplican las políticas del servidor: aunque alguien se salte esta función,
     * Supabase rechaza la escritura.
     */
    static requireAdmin() {
      if (!AuthManager.isAdmin) throw new Error('Esta acción es solo para el administrador.');
    }

    static #announce() {
      window.dispatchEvent(new CustomEvent('unikino:rolechange', { detail: { role: AuthManager.role } }));
    }
  }

  /* ---------- Acceso de administrador (solo por teclado) ---------- */

  class AdminAccess {
    /** Combinación de teclas: Ctrl + Alt + A */
    static matchesCombo(e) {
      return e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && e.code === 'KeyA';
    }

    static init() {
      document.addEventListener('keydown', (e) => {
        if (e.repeat || !AdminAccess.matchesCombo(e)) return;
        e.preventDefault();
        AdminAccess.open();
      });
      window.addEventListener('unikino:rolechange', AdminAccess.renderBadge);
      AdminAccess.renderBadge();
    }

    static open() {
      if (AuthManager.isAdmin || document.querySelector('dialog.dlg-login')) return;

      const useEmail = runtime.backend?.kind === 'supabase';
      const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const user = h('input', {
        id: 'login-user', type: useEmail ? 'email' : 'text', autocomplete: 'username',
        autocapitalize: 'off', spellcheck: 'false'
      });
      const pass = h('input', { id: 'login-pass', type: 'password', autocomplete: 'current-password' });
      const submit = h('button', { type: 'submit', class: 'btn-solid', text: 'Entrar' });

      const dialog = h('dialog', { class: 'dlg dlg-sm dlg-login', 'aria-labelledby': 'login-title' });
      const form = h('form', { novalidate: true },
        h('div', { class: 'dlg-body' },
          h('h3', { id: 'login-title', text: 'Acceso de administrador' }),
          error,
          h('div', { class: 'field' }, h('label', { for: 'login-user', text: useEmail ? 'Correo electrónico' : 'Usuario' }), user),
          h('div', { class: 'field' }, h('label', { for: 'login-pass', text: 'Contraseña' }), pass)
        ),
        h('div', { class: 'dlg-foot' },
          h('button', { type: 'button', class: 'btn-ghost', text: 'Cancelar', onclick: () => dialog.close() }),
          submit
        )
      );

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        submit.disabled = true;
        submit.textContent = 'Entrando…';
        error.hidden = true;
        const result = await AuthManager.login(user.value.trim(), pass.value);
        submit.disabled = false;
        submit.textContent = 'Entrar';
        if (result.ok) {
          dialog.close();
          return;
        }
        error.textContent = result.message;
        error.hidden = false;
        pass.value = '';
        pass.focus();
      });

      dialog.addEventListener('close', () => dialog.remove());
      dialog.append(form);
      document.body.append(dialog);
      dialog.showModal();
      user.focus();
    }

    static renderBadge() {
      document.querySelectorAll('.admin-badge').forEach((el) => el.remove());
      if (!AuthManager.isAdmin) return;
      document.body.append(
        h('div', { class: 'admin-badge', role: 'status' },
          h('span', { text: 'Modo administrador' }),
          h('button', { type: 'button', text: 'Cerrar sesión', onclick: () => AuthManager.logout() })
        )
      );
    }
  }

  window.UniKino = Object.freeze({ h, store, AuthManager, runtime });
  AdminAccess.init();
})();
