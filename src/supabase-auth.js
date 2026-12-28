import { createClient } from "@supabase/supabase-js";

// Authentication must use a dedicated Supabase client without the custom
// accessToken option used by the separate school-data client.
export const SUPABASE_URL = "https://zbgefxsshxcaqnemijfq.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_lH8PGmgmhcoG-2s20wTPyw_zOrp3WIV";

export const authClient = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true
    }
  }
);
