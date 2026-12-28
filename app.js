/* SchoolConnect Kenya
   Supabase project: zbgefxsshxcaqnemijfq
   Only a publishable/anon key belongs in this browser file. Never add service-role keys here.
*/
const SUPABASE_URL = "https://zbgefxsshxcaqnemijfq.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_lH8PGmgmhcoG-2s20wTPyw_zOrp3WIV";
let db = null;
try {
  if (window.supabase?.createClient) db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
} catch (error) {
  console.error("Supabase initialization failed:", error);
}
const $ = (id) => document.getElementById(id);
let currentProfile = null;
let currentSchool = null;

$("year").textContent = new Date().getFullYear();
$("loginForm").addEventListener("submit", signIn);
$("signupForm").addEventListener("submit", signUp);
$("recoveryForm").addEventListener("submit", saveNewPassword);
$("showSignupBtn").addEventListener("click", () => showAuthView("signupView"));
$("backToLoginBtn").addEventListener("click", () => showAuthView("loginView"));
$("backFromRecoveryBtn").addEventListener("click", () => showAuthView("loginView"));
$("forgotPasswordBtn").addEventListener("click", sendPasswordReset);
$("signOutBtn").addEventListener("click", signOut);
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => showPanel(btn.dataset.panel)));

async function signIn(event) {
  event.preventDefault();
  if (!db) { $("loginMessage").textContent = "Account service is temporarily unavailable. Please check your connection and reload."; return; }
  const button = $("loginForm").querySelector("button");
  button.disabled = true;
  $("loginMessage").textContent = "Signing in…";
  const { error } = await db.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  button.disabled = false;
  if (error) {
    $("loginMessage").textContent = error.message;
    return;
  }
  await loadWorkspace();
}

function showAuthView(viewId) {
  ["loginView","signupView","recoveryView"].forEach(id => {
    const view = $(id);
    if (view) view.classList.toggle("hidden", id !== viewId);
  });
  if (viewId === "signupView") {
    const message = $("signupMessage");
    if (message) message.textContent = "";
    $("signupName")?.focus();
  }
}
window.showAuthView = showAuthView;

async function signUp(event) {
  event?.preventDefault();
  const form = $("signupForm");
  const message = $("signupMessage");
  const button = form?.querySelector('button[type="submit"]');
  try {
    if (!db) { message.textContent = "Account service is temporarily unavailable. Please check your connection and reload."; return; }
    const name = $("signupName").value.trim();
    const email = $("signupEmail").value.trim().toLowerCase();
    const password = $("signupPassword").value;
    const confirm = $("signupPasswordConfirm").value;
    if (!name || !email) { message.textContent = "Enter your full name and email address."; return; }
    if (password.length < 8) { message.textContent = "Use a password with at least 8 characters."; return; }
    if (password !== confirm) { message.textContent = "The passwords do not match."; return; }
    if (button) button.disabled = true;
    message.textContent = "Connecting securely…";
    const { data, error } = await db.auth.signUp({
      email,
      password,
      options: { data: { full_name: name }, emailRedirectTo: window.location.origin + window.location.pathname }
    });
    if (error) throw error;
    if (data?.user) {
      if (data.session) {
        message.textContent = "Account created. Opening your workspace…";
        await loadWorkspace();
      } else {
        message.textContent = "Account created. Check your email (including spam) and confirm your address, then sign in. If confirmation is enabled, you must confirm before entering. The first account becomes platform administrator; later accounts await approval.";
      }
    } else {
      message.textContent = "Supabase did not return an account. Please try again.";
    }
  } catch (error) {
    console.error("SchoolConnect signup failed:", error);
    message.textContent = "Account creation failed" + (error?.code ? " [" + error.code + "]" : "") + ": " + (error?.message || "Check your internet connection and try again.");
  } finally {
    if (button) button.disabled = false;
  }
}

async function sendPasswordReset() {
  if (!db) { $("loginMessage").textContent = "Account service is temporarily unavailable. Please check your connection and reload."; return; }
  const email = $("email").value.trim();
  if (!email) { $("loginMessage").textContent = "Enter your email address first, then tap Forgot password."; return; }
  $("loginMessage").textContent = "Sending password setup link…";
  const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  $("loginMessage").textContent = error ? error.message : "If an account exists for this email, a password reset link has been sent. Check your inbox and spam folder.";
}

async function saveNewPassword(event) {
  event.preventDefault();
  if (!db) { $("recoveryMessage").textContent = "Account service is temporarily unavailable. Please check your connection and reload."; return; }
  const password = $("newPassword").value;
  const confirm = $("newPasswordConfirm").value;
  if (password.length < 8) { $("recoveryMessage").textContent = "Use a password with at least 8 characters."; return; }
  if (password !== confirm) { $("recoveryMessage").textContent = "The passwords do not match."; return; }
  const button = $("recoveryForm").querySelector("button[type=submit]");
  button.disabled = true;
  const { error } = await db.auth.updateUser({ password });
  button.disabled = false;
  $("recoveryMessage").textContent = error ? error.message : "Your password has been set. You can now sign in.";
  if (!error) {
    await db.auth.signOut();
    $("recoveryForm").reset();
    setTimeout(() => showAuthView("loginView"), 1200);
  }
}

async function signOut() {
  await db.auth.signOut();
  currentProfile = null;
  currentSchool = null;
  $("dashboardView").classList.add("hidden");
  $("loginView").classList.remove("hidden");
  $("signOutBtn").classList.add("hidden");
  $("loginForm").reset();
  $("loginMessage").textContent = "";
}

async function loadWorkspace() {
  const { data: { user } } = await db.auth.getUser();
  if (!user) return;
  const { data: profile, error } = await db.from("profiles")
    .select("id,school_id,role,full_name,phone,avatar_url,active")
    .eq("id", user.id).maybeSingle();
  if (error || !profile || !profile.active) {
    await db.auth.signOut();
    $("loginMessage").textContent = error?.message || "Your account profile is not active. Contact your school administrator.";
    return;
  }
  currentProfile = profile;
  if (profile.school_id) {
    const { data } = await db.from("schools").select("id,name,county,town,status").eq("id", profile.school_id).maybeSingle();
    currentSchool = data;
  }
  $("loginView").classList.add("hidden");
  $("dashboardView").classList.remove("hidden");
  $("signOutBtn").classList.remove("hidden");
  $("userName").textContent = profile.full_name || user.email;
  $("userRole").textContent = profile.role.replaceAll("_", " ");
  $("userInitials").textContent = initials(profile.full_name || user.email);
  $("roleEyebrow").textContent = currentSchool?.name || "PLATFORM WORKSPACE";
  $("welcomeTitle").textContent = greeting(profile.role);
  $("welcomeSub").textContent = currentSchool ? [currentSchool.name, currentSchool.town, currentSchool.county].filter(Boolean).join(" · ") : "Manage schools and platform access.";
  await refreshDashboard();
}

function initials(name) {
  return name.split(/[\s@._-]+/).filter(Boolean).slice(0,2).map(x => x[0].toUpperCase()).join("");
}
function greeting(role) {
  return ({super_admin:"Platform overview",school_admin:"School dashboard",teacher:"Teacher workspace",parent:"Parent portal",bursar:"Fees & accounts"})[role] || "Dashboard";
}
function showPanel(name) {
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.panel === name));
  document.querySelectorAll(".panel").forEach(p => p.classList.toggle("hidden", p.id !== "panel-" + name));
}
async function refreshDashboard() {
  const role = currentProfile.role;
  const cards = role === "super_admin"
    ? [["Schools","schools"],["Active schools","active"],["Pending approval","pending"],["Your role","Super Admin"]]
    : [["Students","students"],["Teachers","teachers"],["Fee invoices","invoices"],["Announcements","updates"]];
  $("statGrid").innerHTML = cards.map(([label,value]) => `<div class="stat-card"><small>${label}</small><strong id="stat-${value}">—</strong></div>`).join("");
  if (role === "super_admin") {
    const { data } = await db.from("schools").select("id,status");
    const schools = data || [];
    setStat("schools", schools.length); setStat("active", schools.filter(x=>x.status==="active").length); setStat("pending", schools.filter(x=>x.status==="pending").length); setStat("updates","—");
  } else {
    const schoolId = currentProfile.school_id;
    if (schoolId) {
      const [s,t,i,a] = await Promise.all([
        db.from("students").select("id",{count:"exact",head:true}).eq("school_id",schoolId).eq("active",true),
        db.from("profiles").select("id",{count:"exact",head:true}).eq("school_id",schoolId).eq("role","teacher").eq("active",true),
        db.from("fee_invoices").select("id",{count:"exact",head:true}).eq("school_id",schoolId),
        db.from("announcements").select("id",{count:"exact",head:true}).eq("school_id",schoolId)
      ]);
      setStat("students",s.count ?? "—");setStat("teachers",t.count ?? "—");setStat("invoices",i.count ?? "—");setStat("updates",a.count ?? "—");
    } else { ["students","teachers","invoices","updates"].forEach(k=>setStat(k,"—")); }
  }
  await Promise.all([loadAnnouncements(), loadStudents(), loadFees(), loadMessages()]);
}
function setStat(id,value){const el=$("stat-"+id);if(el)el.textContent=value;}
async function loadAnnouncements() {
  let q = db.from("announcements").select("id,title,body,priority,published_at").order("published_at",{ascending:false}).limit(8);
  if (currentProfile.school_id) q=q.eq("school_id",currentProfile.school_id);
  const {data,error}=await q;
  if(error){$("overviewFeed").innerHTML=empty(error.message);$("announcementsContent").innerHTML=empty(error.message);return;}
  const html=(data||[]).map(x=>`<article class="feed-item"><b>${esc(x.title)} ${x.priority==="urgent"?"⚠":""}</b><p>${esc(x.body)}</p><small>${new Date(x.published_at).toLocaleString("en-KE")}</small></article>`).join("")||empty("No announcements have been published yet.");
  $("overviewFeed").innerHTML=html;$("announcementsContent").innerHTML=html;
}
async function loadStudents() {
  const q=db.from("students").select("admission_no,full_name,photo_url,class_id,active").order("full_name").limit(100);
  const {data,error}=await q;
  if(error){$("studentsContent").innerHTML=empty(error.message);return;}
  $("studentsContent").innerHTML=table(["Admission no.","Student","Status"],(data||[]).map(x=>[esc(x.admission_no),esc(x.full_name),x.active?"Active":"Inactive"]));
}
async function loadFees() {
  const {data,error}=await db.from("fee_invoices").select("invoice_number,term,academic_year,amount_due,student_id,due_date").order("created_at",{ascending:false}).limit(100);
  if(error){$("feesContent").innerHTML=empty(error.message);return;}
  $("feesContent").innerHTML=table(["Invoice","Term","Year","Amount (KES)"],(data||[]).map(x=>[esc(x.invoice_number),esc(x.term),x.academic_year,Number(x.amount_due).toLocaleString("en-KE",{minimumFractionDigits:2})]));
}
async function loadMessages() {
  const {data,error}=await db.from("direct_messages").select("id,subject,body,created_at,sender_id,recipient_id").or(`sender_id.eq.${currentProfile.id},recipient_id.eq.${currentProfile.id}`).order("created_at",{ascending:false}).limit(10);
  if(error){$("messagesContent").innerHTML=empty(error.message);return;}
  $("messagesContent").innerHTML=(data||[]).map(x=>`<article class="feed-item"><b>${esc(x.subject||"School message")}</b><p>${esc(x.body)}</p><small>${new Date(x.created_at).toLocaleString("en-KE")}</small></article>`).join("")||empty("No messages yet.");
}
function table(headers,rows){if(!rows.length)return empty("No records found.");return `<table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;}
function empty(message){return `<p class="empty">${esc(message)}</p>`;}
function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
if (db) {
  db.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN") loadWorkspace();
    if (event === "PASSWORD_RECOVERY") showAuthView("recoveryView");
  });
  (async()=>{const {data:{session}}=await db.auth.getSession();if(session)await loadWorkspace();})();
} else {
  const status = $("firebaseStatus");
  if (status) status.textContent = "Account service unavailable. Refresh the page or check your internet connection.";
}


// Account diagnostics: read-only checks; never creates a test user.
async function runAccountDiagnostics() {
  const host = document.getElementById("accountDiagnostics");
  const button = document.getElementById("runAccountDiagnosticsBtn");
  if (!host) return;
  host.hidden = false;
  host.innerHTML = '<p class="muted">Checking account services…</p>';
  if (button) button.disabled = true;
  const checks = [];
  const add = (label, ok, detail) => checks.push({label, ok, detail});
  add("Supabase browser SDK", !!window.supabase?.createClient, window.supabase?.createClient ? "Loaded" : "CDN script did not load; check internet or content blocker.");
  add("Supabase client", !!db, db ? "Client created" : "Client could not be created. Check the SDK and public project configuration.");
  if (db) {
    try {
      const response = await fetch(SUPABASE_URL + "/auth/v1/health", {
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
        cache: "no-store"
      });
      add("Supabase Auth server", response.ok, response.ok ? "Server responded successfully" : "HTTP " + response.status + " " + response.statusText);
    } catch (error) {
      add("Supabase Auth server", false, error?.message || "Network request failed");
    }
    try {
      const { data, error } = await db.auth.getSession();
      add("Authentication client", !error, error ? (error.message + (error.code ? " [" + error.code + "]" : "")) : (data?.session ? "A signed-in session exists" : "Client responds; no signed-in session"));
    } catch (error) {
      add("Authentication client", false, error?.message || "Could not read auth session");
    }
    try {
      const { error } = await db.from("profiles").select("id").limit(1);
      add("Profiles database table", !error, error ? (error.message + (error.code ? " [" + error.code + "]" : "")) : "Table exists and this request is permitted");
    } catch (error) {
      add("Profiles database table", false, error?.message || "Could not check profiles table");
    }
  }
  add("Firebase account registration", false, "Important: the current Create account code uses Supabase Auth, not Firebase Auth. The Firebase SDK status message only confirms Firebase SDK initialization; it does not confirm that account registration works.");
  const failed = checks.filter(x => !x.ok);
  host.innerHTML = '<h3>Account diagnostic results</h3><p><b>' + (failed.length ? failed.length + " check(s) need attention" : "Service checks completed") + '</b></p>' +
    checks.map(x => '<div class="diagnostic-row"><b>' + (x.ok ? '✓ ' : '✕ ') + esc(x.label) + '</b><p>' + esc(x.detail) + '</p></div>').join("") +
    '<p class="muted">These checks do not create, delete or change any account. If the server checks pass but signup still fails, submit Create account once and the exact provider error will appear above this report.</p>';
  if (button) button.disabled = false;
}

document.addEventListener("DOMContentLoaded", () => {
  const signup = document.getElementById("signupForm");
  if (signup && !document.getElementById("runAccountDiagnosticsBtn")) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = "runAccountDiagnosticsBtn";
    button.className = "btn btn-outline full";
    button.textContent = "Check why account creation fails";
    button.addEventListener("click", runAccountDiagnostics);
    const panel = document.createElement("div");
    panel.id = "accountDiagnostics";
    panel.className = "diagnostic-panel";
    panel.hidden = true;
    const message = document.getElementById("signupMessage");
    if (message) message.insertAdjacentElement("afterend", button);
    button.insertAdjacentElement("afterend", panel);
  }
});
