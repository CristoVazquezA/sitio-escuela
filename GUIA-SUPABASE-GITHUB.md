# Guía: publicar el sitio con GitHub Pages + Supabase

Tiempo aproximado: 40–60 minutos. Todo se hace desde el navegador (no necesitas
instalar nada si subes los archivos por la web de GitHub).

## Qué contiene esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `paginaEscuela/` | El sitio web. Es lo que se publica. |
| `paginaEscuela/JS/supabase-config.js` | **Aquí pegas los datos de tu proyecto Supabase** (paso 7). |
| `supabase/schema.sql` | Crea las tablas, los permisos y las políticas de seguridad (paso 2). |
| `.github/workflows/pages.yml` | Publica el sitio automáticamente en GitHub Pages. |
| `opcional/mantener-activo.yml` | Opcional: ayuda a que Supabase gratuito no se pause (ver "Plan gratuito"). |

Mientras `supabase-config.js` tenga los valores de ejemplo, el sitio funciona en
**modo demostración**: guarda todo solo en tu navegador, con usuario y contraseña
`admin` / `admin`. Sirve para probar, pero no se comparte con nadie.

## Cómo funciona la seguridad (resumen)

- Todos pueden **ver** carreras, maestros y abrir los PDF sin iniciar sesión.
- Solo los **administradores** pueden crear, editar y borrar. Se inicia sesión con
  **Ctrl + Alt + A** (no hay botón visible), con correo y contraseña de Supabase.
- Ser administrador no depende del código de la página: depende de que la cuenta tenga
  una fila en la tabla `admins`, que solo se crea a mano desde el panel de Supabase.
  Las **políticas** de `schema.sql` lo verifican en el servidor en cada operación, así que
  aunque alguien modifique la página en su navegador, el servidor rechaza el cambio.
- El sitio solo usa la **clave pública** de Supabase. Esa clave la ve cualquiera y está
  bien que así sea: sin las políticas no daría ningún permiso de escritura.
  **Nunca** pegues en el sitio la clave `secret` ni la `service_role`.

---

# Parte 1. Supabase

## Paso 1. Crear el proyecto

1. Entra a https://supabase.com e inicia sesión (puedes usar tu cuenta de GitHub).
2. **New project**. Elige tu organización, ponle nombre (por ejemplo `escuela-ingenierias`),
   crea una **contraseña de base de datos** (guárdala en un lugar seguro) y elige la región
   más cercana (por ejemplo, oeste de EE. UU.).
3. Plan **Free** para empezar. Espera un par de minutos a que termine de crearse.

## Paso 2. Crear tablas y seguridad

1. Menú izquierdo: **SQL Editor** > **New query**.
2. Abre `supabase/schema.sql` con el Bloc de notas, copia **todo** su contenido y pégalo.
3. Pulsa **Run**. Debe terminar con "Success". Puedes ejecutarlo más de una vez sin problema.

## Paso 3. Crear la cuenta del administrador

1. **Authentication** > **Users** > **Add user** > **Create new user**.
2. Escribe el correo y una contraseña larga. Marca **Auto Confirm User**.
3. Repite para cada administrador (cuentas individuales; nunca una compartida).

## Paso 4. Registrar a los administradores

En **SQL Editor** > **New query** ejecuta esto (cambia el correo por el del administrador):

```sql
insert into public.admins (user_id, email)
select id, email from auth.users where email = 'admin@tuescuela.mx';
```

Para comprobar: `select * from public.admins;` debe mostrar su fila. Repite el `insert`
para cada administrador.

## Paso 5. Impedir que alguien se cree una cuenta

En **Authentication** busca el ajuste **Allow new users to sign up** (puede estar en
"Sign In / Providers") y **desactívalo**. Así nadie puede registrarse por su cuenta.
(Aunque se registraran, no podrían escribir: no estarían en `admins`. Esto es una capa extra.)

## Paso 6. Copiar los datos de conexión

**Project Settings** > **API Keys** (o **API**). Copia:
- La **Project URL** (`https://xxxx.supabase.co`).
- La clave **publishable** (empieza con `sb_publishable_...`) o, en proyectos antiguos, la clave **anon**.

> No copies la clave `secret` ni la `service_role`.

## Paso 7. Pegarlos en el sitio

Abre `paginaEscuela/JS/supabase-config.js` y reemplaza `TU_PROYECTO.supabase.co` y
`TU_CLAVE_PUBLICA` por esos dos valores.

---

# Parte 2. GitHub Pages

## Paso 8. Crear el repositorio

1. Crea una cuenta en https://github.com y pulsa **New repository**.
2. Nombre: por ejemplo `sitio-escuela`. Visibilidad: **Public** (en el plan gratuito,
   GitHub Pages solo funciona con repositorios públicos). Pulsa **Create repository**.

> Como el repositorio es público, cualquiera puede ver sus archivos. Aquí solo hay código
> y la clave pública de Supabase; no subas contraseñas ni la clave `secret`.

## Paso 9. Subir los archivos

**Opción A, desde la web de GitHub:**
1. En el repositorio nuevo: **uploading an existing file**.
2. Arrastra el **contenido** de esta carpeta (`paginaEscuela`, `supabase`, `opcional`, la guía)
   y pulsa **Commit changes**.
3. Las carpetas que empiezan con punto (como `.github`) a veces no se suben al arrastrar.
   Para el flujo de publicación: **Add file** > **Create new file**, en el nombre escribe
   `.github/workflows/pages.yml` (al escribir las diagonales se crean las carpetas), pega
   el contenido del archivo `pages.yml` de esta carpeta y **Commit changes**.

**Opción B, con Git (si lo tienes instalado):**
```bash
git init
git add .
git commit -m "Sitio de la escuela"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/sitio-escuela.git
git push -u origin main
```

*(Alternativa sin `pages.yml`: renombra la carpeta `paginaEscuela` a `docs`, y en el paso 10
elige "Deploy from a branch", rama `main`, carpeta `/docs`.)*

## Paso 10. Activar GitHub Pages

1. En el repositorio: **Settings** > **Pages**.
2. En **Build and deployment** > **Source** elige **GitHub Actions**.
3. Ve a la pestaña **Actions**: verás la ejecución "Publicar sitio en GitHub Pages". Cuando
   termine con palomita verde, tu sitio estará en
   `https://TU_USUARIO.github.io/sitio-escuela/`.

Cada vez que subas un cambio al repositorio, el sitio se republica solo (1–2 minutos).

---

# Parte 3. Primer uso

1. Abre el sitio, ve a **Carreras** y pulsa **Ctrl + Alt + A**.
2. Inicia sesión con el correo y la contraseña del administrador.
3. En Carreras pulsa **Cargar carreras iniciales** (carga las 5 carreras con su plan de estudios).
4. Sube las cartas descriptivas (icono de subir junto a cada materia) y registra a los maestros.

Los cambios que haces desde la página se guardan en Supabase y se ven al instante para
todos; **no** hace falta volver a subir nada a GitHub.

---

## Lista de verificación (hazla antes de usar datos reales)

Con una ventana de incógnito (sin sesión):
- [ ] Se ven las carreras, las materias y los maestros.
- [ ] No hay botones de administración ni de inicio de sesión.
- [ ] Un PDF subido se abre.

Con la sesión de administrador:
- [ ] Puedes crear, editar y borrar una carrera de prueba, una materia y un maestro.
- [ ] Puedes subir y quitar un PDF; un archivo que no sea PDF se rechaza.
- [ ] Una cuenta de Supabase que **no** esté en `admins` no puede entrar ("no tiene permisos").

Prueba de seguridad (desde una terminal, cambiando los dos valores). Debe **rechazarse**:
```bash
curl -i -X POST "https://TU_PROYECTO.supabase.co/rest/v1/carreras" \
  -H "apikey: TU_CLAVE_PUBLICA" -H "Content-Type: application/json" \
  -d '{"id":"prueba","name":"x","type":"mixta","position":0,"periods":[[]]}'
```
La respuesta debe ser un error (401 o 403, "permission denied" o "row-level security"). Si
dijera `201 Created`, **borra la fila y revisa el paso 2**. (En PowerShell escribe `curl.exe`.)

También en Supabase: **Table Editor** debe mostrar las tres tablas (`admins`, `carreras`,
`maestros`) con "RLS enabled".

> **Qué se probó y qué no:** el script SQL se ejecutó en un PostgreSQL real con roles que
> imitan los de Supabase, y se verificó que los visitantes solo leen, una cuenta sin permiso
> no escribe, un administrador sí, y los datos inválidos se rechazan. El sitio se probó con la
> librería real de Supabase contra un servidor simulado. **No se pudo probar contra un
> proyecto real de Supabase ni contra GitHub Pages**, por eso conviene la lista anterior.

---

## Plan gratuito de Supabase: lo que debes saber

(Según la información consultada al preparar este paquete; confirma las cifras vigentes en
https://supabase.com/pricing.)

- **Pausa por inactividad:** los proyectos gratuitos se pausan tras una semana sin actividad.
  Al pausarse, el sitio muestra "No se pudo cargar" hasta que alguien lo reactiva en el
  panel de Supabase (**Restore project**). Los datos no se pierden.
  - La forma fiable de evitarlo es el **plan Pro** (de pago, unos 25 USD al mes).
  - Opcional y sin garantía: `opcional/mantener-activo.yml` consulta la API cada 3 días desde
    GitHub (instrucciones dentro del archivo). GitHub puede desactivar tareas programadas de
    repositorios públicos sin actividad por 60 días.
- **Límites:** 500 MB de base de datos, 1 GB de archivos y 5 GB de transferencia al mes. Con
  PDF de 1–2 MB, 5 GB alcanzan para unas 2,500–5,000 aperturas al mes. Las fotos de los maestros
  se guardan reducidas (unos 30–60 KB cada una).
- **Respaldos:** revisa en tu panel qué respaldos incluye tu plan. En el gratuito, no cuentes con
  copias descargables automáticas: exporta periódicamente las tablas (**Table Editor** >
  **Export** > CSV) y conserva los PDF originales.

## Mantenimiento

- **Agregar un administrador:** pasos 3 y 4. **Quitar uno:** `delete from public.admins where email = '...';`
  y elimina su usuario en Authentication > Users.
- **Cambiar una contraseña:** Authentication > Users > abre el usuario.
- **Actualizar el sitio:** sube los archivos cambiados al repositorio (Add file > Upload files, o `git push`).
- **Dominio propio:** Settings > Pages > Custom domain.
- **Si el inicio de sesión falla:** revisa que el correo exista en Authentication > Users, que esté
  confirmado ("Auto Confirm User") y que tenga fila en `admins`.

## Privacidad

Los correos y las fotos de los maestros quedan visibles en internet. Confirma con la escuela
el aviso de privacidad y el consentimiento correspondiente (normativa mexicana de protección
de datos personales).

## Límites conocidos del diseño

- Si dos administradores editan **la misma carrera** al mismo tiempo, gana quien guarde al último.
- El inicio de sesión no incluye verificación en dos pasos.
- La librería de Supabase viene incluida en `paginaEscuela/JS/vendor/supabase.js` (versión indicada
  en su primera línea), así que el sitio no depende de un CDN externo.
