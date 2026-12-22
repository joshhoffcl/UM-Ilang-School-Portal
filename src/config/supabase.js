// supabase.js: the Supabase connection every other file uses (supabaseClient).

// ======================================================================
// Supabase connection and sign-in
// ======================================================================
// Project address and public (publishable) key. These are safe in the browser; row level security protects the data.
const SUPABASE_URL = "https://ucgfplbnhnjkpdowjagf.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_J9qFoCii3HEl25i-1BJN3Q_sEKZC-qe";

// The shared Supabase client every page script uses.
const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);
