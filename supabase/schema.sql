-- ============================================================================
-- Esquema y seguridad del sitio de la escuela (Supabase / PostgreSQL)
--
-- Cómo usarlo: Supabase > SQL Editor > New query > pegar TODO este archivo > Run.
-- Se puede ejecutar más de una vez sin romper nada.
--
-- Modelo de seguridad:
--   * Cualquiera puede LEER carreras y maestros, y abrir los PDF (sitio público).
--   * Solo un administrador puede crear, modificar o borrar.
--   * Administrador = su cuenta tiene una fila en la tabla "admins". Esa fila
--     solo se crea a mano desde el SQL Editor; ninguna cuenta puede crearla.
--   * La seguridad a nivel de fila (RLS) está activada en todas las tablas.
-- ============================================================================

-- 1. Tablas ------------------------------------------------------------------

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email   text
);

create table if not exists public.carreras (
  id       text primary key,
  name     text    not null check (char_length(name) between 1 and 100),
  type     text    not null check (type in ('escolarizada', 'mixta')),
  position integer not null default 0,
  periods  jsonb   not null check (jsonb_typeof(periods) = 'array' and jsonb_array_length(periods) between 1 and 12)
);

create table if not exists public.maestros (
  id          text primary key,
  name        text  not null check (char_length(name) between 1 and 80),
  faculty     text  not null check (char_length(faculty) between 1 and 120),
  email       text  not null check (char_length(email) <= 120 and email ~ '^[^@ ]+@[^@ ]+[.][^@ ]+$'),
  photo       text  not null default '' check (char_length(photo) <= 150000 and (photo = '' or photo like 'data:image/%')),
  assignments jsonb not null default '{}'::jsonb check (jsonb_typeof(assignments) = 'object')
);

-- 2. Función que dice si quien hace la petición es administrador ---------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins where user_id = (select auth.uid())
  );
$$;

-- 3. Permisos y seguridad a nivel de fila (RLS) -------------------------------

alter table public.admins   enable row level security;
alter table public.carreras enable row level security;
alter table public.maestros enable row level security;

grant usage on schema public to anon, authenticated;
revoke all on public.admins, public.carreras, public.maestros from anon, authenticated;
grant select on public.carreras, public.maestros to anon, authenticated;
grant insert, update, delete on public.carreras, public.maestros to authenticated;
grant select on public.admins to authenticated;

-- admins: cada persona solo puede ver si SU cuenta es administradora.
drop policy if exists "admins: ver la propia fila" on public.admins;
create policy "admins: ver la propia fila" on public.admins
  for select to authenticated
  using (user_id = (select auth.uid()));

-- carreras
drop policy if exists "carreras: lectura publica" on public.carreras;
create policy "carreras: lectura publica" on public.carreras
  for select to anon, authenticated using (true);

drop policy if exists "carreras: admin crea" on public.carreras;
create policy "carreras: admin crea" on public.carreras
  for insert to authenticated with check (public.is_admin());

drop policy if exists "carreras: admin modifica" on public.carreras;
create policy "carreras: admin modifica" on public.carreras
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "carreras: admin borra" on public.carreras;
create policy "carreras: admin borra" on public.carreras
  for delete to authenticated using (public.is_admin());

-- maestros
drop policy if exists "maestros: lectura publica" on public.maestros;
create policy "maestros: lectura publica" on public.maestros
  for select to anon, authenticated using (true);

drop policy if exists "maestros: admin crea" on public.maestros;
create policy "maestros: admin crea" on public.maestros
  for insert to authenticated with check (public.is_admin());

drop policy if exists "maestros: admin modifica" on public.maestros;
create policy "maestros: admin modifica" on public.maestros
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "maestros: admin borra" on public.maestros;
create policy "maestros: admin borra" on public.maestros
  for delete to authenticated using (public.is_admin());

-- 4. Archivos PDF (Storage) ----------------------------------------------------
-- El bucket es público: los enlaces a los PDF se abren sin iniciar sesión.
-- Solo se aceptan PDF de hasta 30 MB. Subir, reemplazar y borrar: solo administradores.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cartas', 'cartas', true, 31457280, array['application/pdf'])
on conflict (id) do update
  set public = true,
      file_size_limit = 31457280,
      allowed_mime_types = array['application/pdf'];

drop policy if exists "cartas: admin ve" on storage.objects;
create policy "cartas: admin ve" on storage.objects
  for select to authenticated
  using (bucket_id = 'cartas' and public.is_admin());

drop policy if exists "cartas: admin sube" on storage.objects;
create policy "cartas: admin sube" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cartas' and public.is_admin());

drop policy if exists "cartas: admin reemplaza" on storage.objects;
create policy "cartas: admin reemplaza" on storage.objects
  for update to authenticated
  using (bucket_id = 'cartas' and public.is_admin())
  with check (bucket_id = 'cartas' and public.is_admin());

drop policy if exists "cartas: admin borra" on storage.objects;
create policy "cartas: admin borra" on storage.objects
  for delete to authenticated
  using (bucket_id = 'cartas' and public.is_admin());

-- 5. Comprobación (opcional): las tres tablas deben aparecer con rowsecurity = true
-- select tablename, rowsecurity from pg_tables where schemaname = 'public';
