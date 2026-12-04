// ---------------------------------------------------------------------
// App configuration.
//
// SUPABASE_URL and SUPABASE_ANON_KEY are PUBLIC values (they are meant to
// be visible in the browser). Your data is protected by Row Level Security
// and by login. NEVER put the "service_role" key here or anywhere in this repo.
//
// Find both values in: Supabase Dashboard -> Project Settings -> API
// ---------------------------------------------------------------------
export const CONFIG = {
  SUPABASE_URL: 'https://stwzucfldakxggxysmpt.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_r9jae0mipTlGRoupEARvVQ_0PmgKlX9',   // publishable (public) key

  CURRENCY: 'Rs',          // shown before amounts
  ALLOW_SIGNUP: true,      // set to false after you have created your own account
};
