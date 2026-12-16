/* Supabase connection for online reservation requests.
   Paste your project's URL and its public "anon" key (Supabase → Project Settings → API).
   The anon key is meant to be public: the database rules in supabase/setup.sql let visitors
   add a request but never read one. Leave both empty to turn online requests off. */
const SUPABASE = {
  url: '',
  anonKey: ''
};
