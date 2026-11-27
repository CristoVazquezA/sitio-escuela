/* ==========================================================================
   Configuración de Supabase

   1) En Supabase: Project Settings > API (o "API Keys").
   2) Copia la "Project URL" y la clave PÚBLICA ("publishable key", empieza con
      sb_publishable_..., o la clave "anon" en proyectos antiguos).
   3) Pégalas aquí abajo.

   NUNCA pegues aquí la clave "secret" ni la "service_role": esas dan control
   total y cualquiera que abra la página podría verlas.

   Mientras estos valores sigan siendo de ejemplo, el sitio funciona en
   MODO DEMOSTRACIÓN: guarda todo solo en el navegador (usuario y contraseña
   de prueba: admin / admin). En ese modo nada se comparte con otras personas.

   La URL y la clave pública NO son secretas: cualquier visitante puede verlas.
   La seguridad la dan las políticas de la base de datos (supabase/schema.sql).
   ========================================================================== */
window.SUPABASE_CONFIG = {
  url: 'https://oujmscxwckdbfvlfqlzk.supabase.co',
  anonKey: 'sb_publishable_-Td_vvy04aTNt2RRctDAPg__4Nm6FgI'
};
