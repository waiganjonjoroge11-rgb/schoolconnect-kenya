import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://schoolconnect-kenya.web.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return reply(401, { error: "Sign in as the platform administrator first." });

  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: authData, error: authError } = await caller.auth.getUser();
  if (authError || !authData.user) return reply(401, { error: "Your session is invalid. Please sign in again." });

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("id,role,active").eq("id", authData.user.id).maybeSingle();
  if (profileError || profile?.role !== "super_admin" || profile?.active !== true)
    return reply(403, { error: "Only an active Super Admin can register schools and school administrators." });

  let input: any;
  try { input = await req.json(); } catch { return reply(400, { error: "Invalid request body." }); }
  const school = input?.school || {};
  const name = String(school.name || "").trim();
  const schoolCode = String(school.school_code || "").trim().toUpperCase();
  const email = String(input?.admin_email || "").trim().toLowerCase();
  const password = String(input?.admin_password || "");
  const allowedCurricula = ["CBC", "8-4-4", "Cambridge", "British", "IB", "American", "Other"];
  const curriculum = String(school.curriculum || "");
  if (!name || !schoolCode || !allowedCurricula.includes(curriculum) || !email || password.length < 8 || password.length > 72)
    return reply(400, { error: "Provide the school name, code, a supported curriculum, administrator email, and a password between 8 and 72 characters." });

  const { data: createdSchool, error: schoolError } = await admin.from("schools").insert({
    name, school_code: schoolCode, curriculum,
    county: school.county || null, town: school.town || null,
    address: school.address || null, phone: school.phone || null,
    email: school.email || null, status: "pending"
  }).select("id,name,school_code,curriculum").single();
  if (schoolError) return reply(400, { error: schoolError.message });

  const { data: newUser, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { full_name: name + " Administrator", school_name: name }
  });
  if (createError || !newUser.user) {
    await admin.from("schools").delete().eq("id", createdSchool.id);
    return reply(400, { error: createError?.message || "Could not create the school administrator account." });
  }

  const { error: profileUpdateError } = await admin.from("profiles").upsert({
    id: newUser.user.id, school_id: createdSchool.id, role: "school_admin",
    full_name: name + " Administrator", active: true
  }, { onConflict: "id" });
  if (profileUpdateError) {
    await admin.auth.admin.deleteUser(newUser.user.id);
    await admin.from("schools").delete().eq("id", createdSchool.id);
    return reply(500, { error: "Account setup failed; the incomplete school and account were rolled back. " + profileUpdateError.message });
  }

  return reply(200, {
    success: true,
    school: createdSchool,
    administrator: { email, role: "school_admin" }
  });
});