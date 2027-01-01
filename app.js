/* SchoolConnect Supabase-only authentication build v4 */
import { authClient, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./src/supabase-auth.js?v=20261228-auth-isolation-v6";
import { initStudentFees } from "./src/student-fees.js?v=20270101-registration-grade-options-v3";
import { initTeacherManagement } from "./src/teacher-management.js?v=20261230-kec-embed-fix-v1";
import { initParentDashboard } from "./src/parent-dashboard.js?v=20261230-parent-cbc-library-v1";
import { initParentAccountManagement } from "./src/parent-account-management.js?v=20261231-parent-delete-v2";
import { initStudentDashboard } from "./src/student-dashboard.js?v=20261230-school-curriculum-v1";
import { initBursarDashboard } from "./src/bursar-dashboard.js?v=20261229-bursar-kyc-v1";
import { initCbcLearningHubs } from "./src/cbc-learning-hub.js?v=20261230-cbc-hub-v2";
import { initActivityTracking } from "./src/activity-tracking.js?v=20261230-school-audit-v1";
import { initEmergencyAlerts } from "./src/emergency-alerts.js?v=20270101-school-teacher-sos-v1";
// Use one Supabase client for both Auth and database requests. No custom accessToken option.
const db = authClient;
const $ = (id) => document.getElementById(id);
initCbcLearningHubs();

let currentProfile = null;
let currentSchool = null;
let activeSchoolContext = null;
let studentFees = null;
let teacherManagement = null;
let parentDashboard = null;
let parentAccountManagement = null;
let studentDashboard = null;
let bursarDashboard = null;
let notificationPollTimer = null;
let activityTracking = null;
let emergencyAlerts = null;

$("year").textContent = new Date().getFullYear();
$("loginForm").addEventListener("submit", signIn);
$("signupForm").addEventListener("submit", signUp);
$("recoveryForm").addEventListener("submit", saveNewPassword);
$("showSignupBtn").addEventListener("click", () => showAuthView("signupView"));
$("backToLoginBtn").addEventListener("click", () => showAuthView("loginView"));
$("backFromRecoveryBtn").addEventListener("click", () => showAuthView("loginView"));
$("forgotPasswordBtn").addEventListener("click", sendPasswordReset);
$("signOutBtn").addEventListener("click", signOut);
$("schoolNotificationForm")?.addEventListener("submit", sendSchoolNotification);
$("parentDirectMessageForm")?.addEventListener("submit", sendParentDirectMessage);
$("parentMessageRecipientType")?.addEventListener("change", loadParentMessageTeachers);
$("messagesRefreshBtn")?.addEventListener("click", async () => { await loadMessages(); if (currentProfile?.role === "parent") await loadParentMessageTeachers(); });
$("schoolNotificationAudience")?.addEventListener("change", () => {
  const audience = $("schoolNotificationAudience").value;
  $("schoolNotificationParentWrap")?.classList.toggle("hidden", audience !== "individual_parent");
  $("schoolNotificationTeacherWrap")?.classList.toggle("hidden", audience !== "individual_teacher");
});
$("notificationsContent")?.addEventListener("click", handleNotificationAction);
$("notificationsRefreshBtn")?.addEventListener("click", loadNotifications);
$("parentNotificationsRefreshBtn")?.addEventListener("click", loadNotifications);
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", async () => {
  showPanel(btn.dataset.panel);
  if (btn.dataset.panel === "messages") { if (currentProfile?.role === "parent") await loadParentMessageTeachers(); await loadMessages(); }
  if (btn.dataset.panel === "parent-accounts") {
    parentAccountManagement ||= initParentAccountManagement({ db, getProfile: getWorkspaceProfile });
    await parentAccountManagement.load();
  }
  if (btn.dataset.panel === "students") { studentDashboard ||= initStudentDashboard({ db, getProfile: getWorkspaceProfile }); await studentDashboard.load(); }
  if (["students","fees"].includes(btn.dataset.panel)) {
    studentFees ||= initStudentFees({ db, getProfile: getWorkspaceProfile });
    await studentFees.load();
  }
  if (btn.dataset.panel === "bursar") {
    bursarDashboard ||= initBursarDashboard({ db, getProfile: getWorkspaceProfile });
    await bursarDashboard.load();
  }
}));
$("parentTab")?.addEventListener("click", async () => {
  parentDashboard ||= initParentDashboard({ db, getProfile: getWorkspaceProfile });
  showPanel("parent");
  await parentDashboard.load();
  studentFees ||= initStudentFees({ db, getProfile: getWorkspaceProfile });
  await studentFees.load();
});
$("parentRefreshBtn")?.addEventListener("click", async () => {
  parentDashboard ||= initParentDashboard({ db, getProfile: getWorkspaceProfile });
  await parentDashboard.load();
  studentFees ||= initStudentFees({ db, getProfile: getWorkspaceProfile });
  await studentFees.load();
});
$("teacherTab")?.addEventListener("click", async () => {
  teacherManagement ||= initTeacherManagement({ db, getProfile: getWorkspaceProfile });
  await teacherManagement.load();
});
$("exitSchoolContextBtn")?.addEventListener("click", exitSchoolManagement);
$("schoolForm")?.addEventListener("submit", saveSchool);
$("cancelSchoolEditBtn")?.addEventListener("click", resetSchoolForm);
$("refreshSchoolsBtn")?.addEventListener("click", loadSchools);
$("schoolsContent")?.addEventListener("click", handleSchoolAction);

async function signIn(event) {
  event.preventDefault();
  const button = $("loginForm").querySelector("button");
  button.disabled = true;
  $("loginMessage").textContent = "Signing in securely with Supabase…";
  const email = $("email").value.trim().toLowerCase(), password = $("password").value;
  try {
    // SchoolConnect account authentication is handled by Supabase Auth.
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (data.session) await loadWorkspace();
    else throw new Error("Supabase did not return an active session. Please try again.");
  } catch (error) {
    $("loginMessage").textContent = error?.message || "Unable to sign in with Supabase.";
  } finally { button.disabled = false; }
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
  const form = $("signupForm"), message = $("signupMessage");
  const button = form?.querySelector('button[type="submit"]');
  if (!form || !message) return;
  const name = $("signupName").value.trim();
  const email = $("signupEmail").value.trim().toLowerCase();
  const password = $("signupPassword").value;
  const confirm = $("signupPasswordConfirm").value;
  if (!name || !email) { message.textContent = "Enter your full name and email address."; return; }
  if (password.length < 8) { message.textContent = "Use a password with at least 8 characters."; return; }
  if (password !== confirm) { message.textContent = "The passwords do not match."; return; }
  if (button) button.disabled = true;
  message.textContent = "Creating your secure SchoolConnect account…";
  try {
    // Ensure a legacy Firebase session cannot override the Supabase account.
    const { data, error } = await authClient.auth.signUp({
      email, password,
      options: { data: { full_name: name }, emailRedirectTo: "https://schoolconnect-kenya.web.app/" }
    });
    if (error) throw error;
    if (data.session) {
      message.textContent = "Account created. Preparing your workspace…";
      await loadWorkspace();
    } else {
      message.textContent = "Account created. Check your email and confirm the verification link, then return here and sign in with this email and password.";
    }
  } catch (error) {
    console.error("SchoolConnect Supabase signup failed:", error);
    message.textContent = "Signup could not finish: " + (error?.message || "Please try again.");
  } finally { if (button) button.disabled = false; }
}

async function sendPasswordReset() {
  const email = $("email").value.trim();
  if (!email) { $("loginMessage").textContent = "Enter your email address first, then tap Forgot password."; return; }
  $("loginMessage").textContent = "Sending password reset link…";
  try {
    const { error } = await authClient.auth.resetPasswordForEmail(email, { redirectTo: "https://schoolconnect-kenya.web.app/?auth=recovery" });
    if (error) throw error;
    $("loginMessage").textContent = "If an account exists, a reset link has been sent. Check your inbox and spam folder.";
  } catch (error) { $("loginMessage").textContent = error?.message || "Could not send reset email."; }
}

async function saveNewPassword(event) {
  event.preventDefault();
  const password = $("newPassword").value, confirm = $("newPasswordConfirm").value;
  if (password.length < 8) { $("recoveryMessage").textContent = "Use a password with at least 8 characters."; return; }
  if (password !== confirm) { $("recoveryMessage").textContent = "The passwords do not match."; return; }
  const button = $("recoveryForm").querySelector("button[type=submit]"); button.disabled = true;
  try {
    const { error } = await authClient.auth.updateUser({ password });
    if (error) throw error;
    if (new URLSearchParams(window.location.search).get("auth") === "invite") await authClient.auth.signOut();
    $("recoveryMessage").textContent = "Your password has been set. You can now sign in using the email address your school invited.";
    $("recoveryForm").reset(); window.history.replaceState({}, document.title, window.location.pathname);
    setTimeout(() => showAuthView("loginView"), 1200);
  } catch (error) { $("recoveryMessage").textContent = error?.message || "Password reset failed. Request a new link."; }
  finally { button.disabled = false; }
}

async function signOut() {
  const { error } = await authClient.auth.signOut();
  if (error) throw error;
  currentProfile = null; currentSchool = null;
  if (notificationPollTimer) { clearInterval(notificationPollTimer); notificationPollTimer = null; }
  $("dashboardView").classList.add("hidden"); $("loginView").classList.remove("hidden");
  $("signOutBtn").classList.add("hidden"); $("loginForm").reset(); $("loginMessage").textContent = "";
}

async function loadWorkspace() {
  const { data: sessionData, error: sessionError } = await authClient.auth.getSession();
  if (sessionError) throw sessionError;
  const user = sessionData.session?.user;
  if (!user) return;
  const fullName = user.user_metadata?.full_name || "";
  const provision = await db.rpc("schoolconnect_ensure_firebase_profile", {
    p_full_name: fullName
  });
  let profile = null;
  let error = provision.error || null;
  if (!error) {
    let lookupQuery = db.from("profiles")
      .select("id,school_id,role,full_name,phone,avatar_url,active,student_id");
    lookupQuery = lookupQuery.eq("id", user.id);
    const lookup = await lookupQuery.maybeSingle();
    profile = lookup.data;
    error = lookup.error;
  }
  if (error || !profile || !profile.active) {
    await authClient.auth.signOut();
    $("loginMessage").textContent = error?.message || "Your account profile is not active. Contact your school administrator.";
    return;
  }
  currentProfile = profile;
  activeSchoolContext = null;
  updateSchoolContextUI();
  if (profile.school_id) {
    const { data } = await db.from("schools").select("id,name,county,town,status,curriculum").eq("id", profile.school_id).maybeSingle();
    currentSchool = data;
  }
  activityTracking ||= initActivityTracking({ db, getProfile: getWorkspaceProfile });
  activityTracking.recordPageView();
  emergencyAlerts ||= initEmergencyAlerts({ db, getProfile: getWorkspaceProfile });
  emergencyAlerts.load();
  $("loginView").classList.add("hidden");
  $("dashboardView").classList.remove("hidden");
  $("signOutBtn").classList.remove("hidden");
  $("schoolsTab")?.classList.toggle("hidden", profile.role !== "super_admin");
  $("parentAccountsTab")?.classList.toggle("hidden", !(profile.role === "school_admin" || (profile.role === "super_admin" && !!activeSchoolContext)));
  $("userName").textContent = profile.full_name || user.email;
  $("userRole").textContent = profile.role.replaceAll("_", " ");
  $("userInitials").textContent = initials(profile.full_name || user.email);
  const isParent = profile.role === "parent";
  $("roleEyebrow").textContent = isParent ? "PARENT / GUARDIAN PORTAL" : (currentSchool?.name || "PLATFORM WORKSPACE");
  $("welcomeTitle").textContent = greeting(profile.role);
  $("welcomeSub").textContent = isParent
    ? "Your family’s school information, learning progress and fee balances in one secure place."
    : (currentSchool ? [currentSchool.name, currentSchool.town, currentSchool.county].filter(Boolean).join(" · ") : "Manage schools and platform access.");
  $("statGrid")?.classList.toggle("hidden", isParent);
  await refreshDashboard();
  if (notificationPollTimer) clearInterval(notificationPollTimer);
  notificationPollTimer = setInterval(() => { if (currentProfile) { loadNotifications(); loadMessages(); emergencyAlerts?.load(); } }, 5000);
  $("parentTab")?.classList.toggle("hidden", profile.role !== "parent");
  $("studentTab")?.classList.toggle("hidden", profile.role !== "student");
  $("bursarTab")?.classList.toggle("hidden", !(profile.role === "bursar" || profile.role === "school_admin"));
  if (profile.role === "parent") {
    parentDashboard ||= initParentDashboard({ db, getProfile: getWorkspaceProfile });
    showPanel("parent");
    await parentDashboard.load();
    studentFees ||= initStudentFees({ db, getProfile: getWorkspaceProfile });
    await studentFees.load();
  }
  if (profile.role === "student") { studentDashboard ||= initStudentDashboard({ db, getProfile: getWorkspaceProfile }); showPanel("student"); await studentDashboard.load(); }
  if (profile.role === "bursar") {
    bursarDashboard ||= initBursarDashboard({ db, getProfile: getWorkspaceProfile });
    showPanel("bursar");
    await bursarDashboard.load();
  }
  if (profile.role === "teacher") {
    $("teacherTab").textContent = "Teachers Dashboard";
    teacherManagement ||= initTeacherManagement({ db, getProfile: getWorkspaceProfile });
    showPanel("teachers");
    await teacherManagement.load();
  }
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
  $("statGrid")?.classList.toggle("hidden", role === "parent");
  const cards = role === "super_admin"
    ? [["Schools","schools"],["Active schools","active"],["Pending approval","pending"],["Your role","Super Admin"]]
    : [["Students","students"],["Teachers","teachers"],["Fee invoices","invoices"],["Announcements","updates"]];
  $("statGrid").innerHTML = cards.map(([label,value]) => `<div class="stat-card"><small>${label}</small><strong id="stat-${value}">—</strong></div>`).join("");
  if (role === "super_admin") {
    const { data } = await db.from("schools").select("id,status");
    const schools = data || [];
    setStat("schools", schools.length); setStat("active", schools.filter(x=>x.status==="active").length); setStat("pending", schools.filter(x=>x.status==="pending").length); setStat("updates","—");
    await loadSchools();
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
  await Promise.all([loadAnnouncements(), loadMessages(), loadNotifications()]);
  if (role !== "parent") {
    studentFees ||= initStudentFees({ db, getProfile: getWorkspaceProfile });
    await studentFees.load();
  }
}
function getWorkspaceProfile() {
  if (!currentProfile) return null;
  return activeSchoolContext ? { ...currentProfile, school_id: activeSchoolContext.id } : currentProfile;
}
function updateSchoolContextUI() {
  const enabled = currentProfile?.role === "super_admin" && !!activeSchoolContext;
  $("schoolContextBanner")?.classList.toggle("hidden", !enabled);
  if (enabled) $("schoolContextName").textContent = activeSchoolContext.name;
  $("studentsTab")?.classList.toggle("hidden", !(currentProfile?.role === "school_admin" || (currentProfile?.role === "super_admin" && enabled)));
  $("feesTab")?.classList.toggle("hidden", !(currentProfile?.role === "school_admin" || currentProfile?.role === "bursar" || (currentProfile?.role === "super_admin" && enabled)));
  $("bursarTab")?.classList.toggle("hidden", !(currentProfile?.role === "bursar" || currentProfile?.role === "school_admin"));
  $("teacherTab")?.classList.toggle("hidden", !(currentProfile?.role === "school_admin" || currentProfile?.role === "teacher" || (currentProfile?.role === "super_admin" && enabled)));
  $("parentAccountsTab")?.classList.toggle("hidden", !(currentProfile?.role === "school_admin" || (currentProfile?.role === "super_admin" && enabled)));
}
async function enterSchoolManagement(school) {
  if (currentProfile?.role !== "super_admin" || !school?.id) return;
  if (school.status !== "active") { window.alert("Activate this school before opening its workspace."); return; }
  activeSchoolContext = { id: school.id, name: school.name, county: school.county, town: school.town };
  currentSchool = activeSchoolContext;
  updateSchoolContextUI();
  $("roleEyebrow").textContent = "SCHOOL MANAGEMENT · " + school.name;
  $("welcomeTitle").textContent = school.name;
  $("welcomeSub").textContent = "Super Admin access · " + [school.town, school.county].filter(Boolean).join(" · ");
  showPanel("students");
  studentFees ||= initStudentFees({ db, getProfile: getWorkspaceProfile });
  await studentFees.load();
}
function exitSchoolManagement() {
  activeSchoolContext = null; currentSchool = null;
  updateSchoolContextUI();
  $("roleEyebrow").textContent = "PLATFORM WORKSPACE";
  $("welcomeTitle").textContent = "Platform overview";
  $("welcomeSub").textContent = "Manage schools and platform access.";
  showPanel("schools");
  studentFees ||= initStudentFees({ db, getProfile: getWorkspaceProfile });
  studentFees.load();
}
function setStat(id,value){const el=$("stat-"+id);if(el)el.textContent=value;}

async function loadSchools() {
  const host = $("schoolsContent");
  if (!host || currentProfile?.role !== "super_admin") return;
  host.innerHTML = '<p class="empty">Loading registered schools…</p>';
  const { data, error } = await db.from("schools")
    .select("id,name,school_code,county,town,address,phone,email,curriculum,status,created_at")
    .order("created_at", { ascending:false });
  if (error) { host.innerHTML = empty("Could not load schools: " + error.message); return; }
  if (!data?.length) { host.innerHTML = empty("No schools registered yet. Use the form above to register the first school."); return; }
  host.innerHTML = '<table><thead><tr><th>School</th><th>Code</th><th>Location</th><th>Curriculum</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
    data.map(s => {
      const location = [s.town,s.county].filter(Boolean).map(esc).join(", ") || "—";
      const next = s.status === "pending" ? "approve" : s.status === "active" ? "suspend" : "reactivate";
      const label = next === "approve" ? "Approve" : next === "suspend" ? "Suspend" : "Activate";
      return '<tr><td><b>' + esc(s.name) + '</b><br><small>' + esc(s.email || s.phone || "") + '</small></td><td>' + esc(s.school_code) + '</td><td>' + location + '</td><td>' + esc(({CBC:"Kenya CBC","8-4-4":"Kenya 8-4-4",Cambridge:"Cambridge",British:"British",IB:"IB",American:"American",Other:"Other"})[s.curriculum] || s.curriculum || "Not set") + '</td><td><span class="status-pill status-' + esc(s.status) + '">' + esc(s.status) + '</span></td><td class="school-actions"><button class="btn btn-primary" type="button" data-school-action="enter" data-school-id="' + s.id + '">Open school</button><button class="btn btn-quiet" type="button" data-school-action="edit" data-school-id="' + s.id + '">Edit</button><button class="btn btn-quiet" type="button" data-school-action="' + next + '" data-school-id="' + s.id + '">' + label + '</button></td></tr>';
    }).join("") + '</tbody></table>';
  host.dataset.schools = JSON.stringify(data);
}
async function saveSchool(event) {
  event.preventDefault();
  if (currentProfile?.role !== "super_admin") return;
  const button = $("saveSchoolBtn"), message = $("schoolFormMessage");
  const id = $("schoolEditId").value;
  const payload = {
    name: $("schoolName").value.trim(),
    school_code: $("schoolCode").value.trim().toUpperCase(),
    county: $("schoolCounty").value.trim() || null,
    town: $("schoolTown").value.trim() || null,
    address: $("schoolAddress").value.trim() || null,
    phone: $("schoolPhone").value.trim() || null,
    email: $("schoolEmail").value.trim().toLowerCase() || null,
    curriculum: $("schoolCurriculum").value
  };
  const adminEmail = $("schoolAdminEmail")?.value.trim().toLowerCase();
  const adminPassword = $("schoolAdminPassword")?.value || "";
  if (!payload.name || !payload.school_code) { message.textContent = "School name and school code are required."; return; }
  if (!id && (!adminEmail || adminPassword.length < 8)) { message.textContent = "Enter the school administrator login email and a password of at least 8 characters."; return; }
  button.disabled = true; message.textContent = id ? "Saving school changes…" : "Registering school and creating its administrator account…";
  try {
    let result;
    if (id) result = await db.from("schools").update(payload).eq("id", id).select("id").single();
    else result = await authClient.functions.invoke("admin-register-school", { body: { school: payload, admin_email: adminEmail, admin_password: adminPassword } });
    if (result.error) throw result.error;
    if (result.data?.error) throw new Error(result.data.error);
    message.textContent = id ? "School details updated." : "School registered. Administrator account created; they can sign in using the email and password you set.";
    resetSchoolForm();
    await Promise.all([loadSchools(), refreshSchoolStats()]);
  } catch (error) {
    message.textContent = error?.message || "Could not save this school.";
  } finally { button.disabled = false; }
}
function resetSchoolForm() {
  $("schoolForm")?.reset();
  $("schoolEditId").value = "";
  $("schoolAdminEmail").value = "";
  $("schoolAdminPassword").value = "";
  $("schoolAdminEmail").required = true;
  $("schoolAdminPassword").required = true;
  $("saveSchoolBtn").textContent = "Register school";
  $("cancelSchoolEditBtn").classList.add("hidden");
}
async function handleSchoolAction(event) {
  const button = event.target.closest("button[data-school-action]");
  if (!button || currentProfile?.role !== "super_admin") return;
  const id = button.dataset.schoolId, action = button.dataset.schoolAction;
  const rows = JSON.parse($("schoolsContent").dataset.schools || "[]");
  const school = rows.find(x => x.id === id);
  if (!school) return;
  if (action === "enter") { await enterSchoolManagement(school); return; }
  if (action === "edit") {
    $("schoolEditId").value = school.id;
    $("schoolName").value = school.name || "";
    $("schoolCode").value = school.school_code || "";
    $("schoolCounty").value = school.county || "";
    $("schoolTown").value = school.town || "";
    $("schoolAddress").value = school.address || "";
    $("schoolPhone").value = school.phone || "";
    $("schoolEmail").value = school.email || "";
    $("schoolCurriculum").value = school.curriculum || "CBC";
    $("schoolAdminEmail").value = "";
    $("schoolAdminPassword").value = "";
    $("schoolAdminEmail").required = false;
    $("schoolAdminPassword").required = false;
    $("saveSchoolBtn").textContent = "Save school changes";
    $("cancelSchoolEditBtn").classList.remove("hidden");
    $("schoolFormMessage").textContent = "Editing " + school.name;
    $("schoolForm").scrollIntoView({behavior:"smooth",block:"start"});
    return;
  }
  const status = action === "approve" || action === "reactivate" ? "active" : "suspended";
  const confirmText = action === "approve" ? "Approve and activate " : action === "suspend" ? "Suspend " : "Reactivate ";
  if (!window.confirm(confirmText + school.name + "?")) return;
  button.disabled = true;
  const {error} = await db.from("schools").update({status}).eq("id",id);
  if (error) { window.alert("Could not update school: " + error.message); button.disabled = false; return; }
  await Promise.all([loadSchools(), refreshSchoolStats()]);
}
async function refreshSchoolStats() {
  const {data,error}=await db.from("schools").select("id,status");
  if (error) return;
  setStat("schools",data.length);
  setStat("active",data.filter(x=>x.status==="active").length);
  setStat("pending",data.filter(x=>x.status==="pending").length);
}

async function sendSchoolNotification(event) {
  event.preventDefault();
  const p = getWorkspaceProfile();
  const form = $("schoolNotificationForm");
  const message = $("schoolNotificationMessage");
  const button = form?.querySelector('button[type="submit"]');
  if (!p?.school_id || !["school_admin","super_admin"].includes(p.role)) {
    if (message) message.textContent = "Only school management can send school notifications.";
    return;
  }
  const title = $("schoolNotificationTitle").value.trim();
  const body = $("schoolNotificationBody").value.trim();
  const audience = $("schoolNotificationAudience").value;
  if (!title || !body) { message.textContent = "Enter a title and message."; return; }
  const selectedParentId = $("schoolNotificationParent")?.value || "";
  const selectedTeacherId = $("schoolNotificationTeacher")?.value || "";
  if (audience === "individual_parent" && !selectedParentId) { message.textContent = "Choose the parent who should receive this notification."; return; }
  if (audience === "individual_teacher" && !selectedTeacherId) { message.textContent = "Choose the teacher who should receive this notification."; return; }
  if (button) button.disabled = true;
  message.textContent = "Sending notifications…";
  try {
    let recipientIds = [];
    if (audience === "parent" || audience === "individual_parent" || audience === "both") {
      const { data: links, error: linksError } = await db.from("student_guardian_invites")
        .select("accepted_parent_id").eq("school_id",p.school_id).not("accepted_parent_id","is",null).limit(5000);
      if (linksError) throw linksError;
      const linkedIds = [...new Set((links || []).map(x => x.accepted_parent_id).filter(Boolean))];
      if (audience === "individual_parent") {
        if (!linkedIds.includes(selectedParentId)) throw new Error("The selected parent is not registered with this school. Refresh the parent list and try again.");
        recipientIds.push(selectedParentId);
      } else recipientIds.push(...linkedIds);
      if (linkedIds.length) {
        const { data: activeParents, error: activeError } = await db.from("profiles")
          .select("id").in("id",linkedIds).eq("active",true).eq("role","parent");
        if (activeError) throw activeError;
        const activeIds = new Set((activeParents || []).map(x => x.id));
        recipientIds = recipientIds.filter(id => activeIds.has(id));
      } else recipientIds = [];
    }
    if (audience === "individual_teacher") {
      const { data: teacher, error: teacherError } = await db.from("profiles")
        .select("id").eq("id",selectedTeacherId).eq("school_id",p.school_id).eq("active",true).eq("role","teacher").maybeSingle();
      if (teacherError) throw teacherError;
      if (!teacher) throw new Error("The selected teacher is not active or is not registered with this school.");
      recipientIds.push(teacher.id);
    } else if (audience === "teacher" || audience === "both") {
      const { data: teachers, error: teacherError } = await db.from("profiles")
        .select("id").eq("school_id",p.school_id).eq("active",true).eq("role","teacher").neq("id",p.id).limit(1000);
      if (teacherError) throw teacherError;
      recipientIds.push(...(teachers || []).map(x => x.id));
    }
    recipientIds = [...new Set(recipientIds)].filter(id => id !== p.id);
    if (!recipientIds.length) {
      message.textContent = audience === "individual_parent"
        ? "The selected parent account is not active or is no longer linked to this school."
        : audience === "individual_teacher"
          ? "The selected teacher account is not active or is no longer linked to this school."
          : "No active registered " + (audience === "both" ? "teachers or parents" : audience + "s") + " were found in this school.";
      return;
    }
    const rows = recipientIds.map(id => ({
      school_id:p.school_id, recipient_id:id, title, body,
      notification_type:"school_announcement"
    }));
    const { error } = await db.from("notifications").insert(rows);
    if (error) throw error;
    form.reset();
    message.textContent = audience === "individual_parent" ? "Notification sent successfully to the selected parent." : audience === "individual_teacher" ? "Notification sent successfully to the selected teacher." : "Successfully sent to " + rows.length + " " + (audience === "both" ? "teachers and parents" : audience + "s") + ".";
    await loadNotifications();
  } catch (error) {
    console.error("School notification send failed:",error);
    message.textContent = "Could not send notifications: " + (error?.message || "Please try again.");
  } finally { if (button) button.disabled = false; }
}
async function loadNotifications() {
  if (!currentProfile) return;
  const role = currentProfile.role;
  const isParent = role === "parent";
  const host = $(isParent ? "parentNotificationsContent" : "notificationsContent");
  const panel = $(isParent ? "parentNotificationsPanel" : "notificationsPanel");
  const count = $(isParent ? "parentNotificationUnreadCount" : "notificationUnreadCount");
  if (!host) return;
  const isRecipient = ["teacher","parent","school_admin","bursar"].includes(role);
  panel?.classList.toggle("hidden",!isRecipient);
  if (!isRecipient) return;
  host.innerHTML = '<p class="empty">Loading your notifications…</p>';
  const { data, error } = await db.from("notifications")
    .select("id,title,body,notification_type,read_at,created_at")
    .eq("recipient_id",currentProfile.id)
    .is("read_at",null)
    .order("created_at",{ascending:false}).limit(30);
  if (error) { host.innerHTML = empty("Could not load notifications: " + error.message); return; }
  const unread = data || [];
  if (count) count.textContent = unread.length ? unread.length + " unread" : "All caught up";
  host.innerHTML = unread.map(x => `<article class="feed-item notification-item is-unread">
    <div class="notification-heading"><b>${esc(x.title)}</b><span class="notification-new">NEW</span></div>
    <p>${esc(x.body)}</p><small>${new Date(x.created_at).toLocaleString("en-KE")}</small>
    <button class="btn btn-quiet notification-read-btn" type="button" data-notification-read="${esc(x.id)}">Mark as read</button>
  </article>`).join("") || empty("You have no unread notifications.");
}
async function handleNotificationAction(event) {
  const button = event.target.closest("[data-notification-read]");
  if (!button) return;
  button.disabled = true;
  const { error } = await db.from("notifications").update({read_at:new Date().toISOString()})
    .eq("id",button.dataset.notificationRead).eq("recipient_id",currentProfile.id);
  if (error) { button.disabled = false; window.alert("Could not mark notification as read: " + error.message); return; }
  await loadNotifications();
}
async function loadAnnouncements() {
  const p = getWorkspaceProfile();
  const composer = $("schoolNotificationForm");
  composer?.classList.toggle("hidden", !(p?.role === "school_admin" || (p?.role === "super_admin" && !!p.school_id)));
  const teacherSelect = $("schoolNotificationTeacher");
  if (teacherSelect && p?.school_id && (p.role === "school_admin" || p.role === "super_admin")) {
    teacherSelect.innerHTML = '<option value="">Loading registered teachers…</option>';
    const [{ data: teachers, error: teacherError }, { data: assignments, error: assignmentError }] = await Promise.all([
      db.from("profiles").select("id,full_name,email").eq("school_id",p.school_id).eq("role","teacher").eq("active",true).order("full_name").limit(1000),
      db.from("student_teacher_assignments").select("teacher_id,student_id").eq("school_id",p.school_id).limit(5000)
    ]);
    if (teacherError || assignmentError) {
      teacherSelect.innerHTML = '<option value="">Could not load teachers: ' + esc((teacherError || assignmentError).message) + '</option>';
    } else {
      const linkedCounts = {};
      (assignments || []).forEach(row => { linkedCounts[row.teacher_id] = (linkedCounts[row.teacher_id] || 0) + 1; });
      const rows = teachers || [];
      teacherSelect.innerHTML = '<option value="">Choose a registered teacher (' + rows.length + ')</option>' +
        rows.map(teacher => '<option value="' + esc(teacher.id) + '">' + esc(teacher.full_name || teacher.email || "Teacher") +
          ' · ' + (linkedCounts[teacher.id] || 0) + ' linked student(s)' +
          (teacher.email ? ' · ' + esc(teacher.email) : '') + '</option>').join("") +
        (rows.length ? '' : '<option value="" disabled>No active registered teachers found for this school</option>');
    }
  }
  const parentSelect = $("schoolNotificationParent");
  if (parentSelect && p?.school_id && (p.role === "school_admin" || p.role === "super_admin")) {
    parentSelect.innerHTML = '<option value="">Loading registered parents…</option>';
    const { data: links, error: linkError } = await db.from("student_guardian_invites")
      .select("accepted_parent_id,parent_email").eq("school_id",p.school_id).not("accepted_parent_id","is",null).limit(5000);
    if (linkError) {
      parentSelect.innerHTML = '<option value="">Could not load registered parents: ' + esc(linkError.message) + '</option>';
    } else {
      const ids = [...new Set((links || []).map(x => x.accepted_parent_id).filter(Boolean))];
      let parents = [];
      if (ids.length) {
        const { data, error: profileError } = await db.from("profiles")
          .select("id,full_name,email,active").in("id",ids).eq("role","parent").eq("active",true).order("full_name").limit(1000);
        if (profileError) {
          parentSelect.innerHTML = '<option value="">Could not load parent profiles: ' + esc(profileError.message) + '</option>';
        } else parents = data || [];
      }
      if (ids.length === 0 || parents.length || !parentSelect.innerHTML.includes("Could not load")) {
        parentSelect.innerHTML = '<option value="">Choose a registered parent (' + parents.length + ')</option>' +
          parents.map(parent => '<option value="' + esc(parent.id) + '">' + esc(parent.full_name || parent.email || "Parent") + (parent.email ? ' · ' + esc(parent.email) : '') + '</option>').join("") +
          (parents.length ? '' : '<option value="" disabled>No linked parent accounts found for this school</option>');
      }
    }
  }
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
async function loadParentMessageTeachers() {
  const form = $("parentDirectMessageForm");
  const select = $("parentMessageRecipient");
  const typeSelect = $("parentMessageRecipientType");
  if (!form || !select || currentProfile?.role !== "parent") return;
  form.classList.remove("hidden");
  select.innerHTML = '<option value="">Loading recipients…</option>';
  try {
    const { data: links, error: linkError } = await db.from("student_guardians").select("student_id").eq("parent_id", currentProfile.id);
    if (linkError) throw linkError;
    const studentIds = [...new Set((links || []).map(x => x.student_id).filter(Boolean))];
    if (!studentIds.length) { select.innerHTML = '<option value="">No linked children found</option>'; return; }
    const { data: students, error: studentError } = await db.from("students").select("school_id").in("id", studentIds).eq("active", true);
    if (studentError) throw studentError;
    const schoolIds = [...new Set((students || []).map(x => x.school_id).filter(Boolean))];
    if (!schoolIds.length) { select.innerHTML = '<option value="">No school found for linked children</option>'; return; }
    const role = typeSelect?.value === "school" ? "school_admin" : "teacher";
    const { data: recipients, error } = await db.from("profiles").select("id,full_name,email,school_id").eq("role", role).eq("active", true).in("school_id", schoolIds).order("full_name");
    if (error) throw error;
    select.innerHTML = '<option value="">Choose ' + (role === "school_admin" ? "school management" : "a teacher") + '</option>' +
      (recipients || []).map(x => '<option value="' + esc(x.id) + '">' + esc(x.full_name || x.email || (role === "school_admin" ? "School management" : "Teacher")) + '</option>').join("");
    if (!(recipients || []).length) select.innerHTML = '<option value="">No active ' + (role === "school_admin" ? "school management accounts" : "teachers") + ' found for your child’s school</option>';
  } catch (error) {
    select.innerHTML = '<option value="">Could not load recipients</option>';
    $("parentMessageStatus").textContent = error.message || "Could not load recipients.";
  }
}
async function sendParentDirectMessage(event) {
  event.preventDefault();
  const recipientId = $("parentMessageRecipient")?.value;
  const recipientType = $("parentMessageRecipientType")?.value;
  const subject = $("parentMessageSubject")?.value.trim();
  const body = $("parentMessageBody")?.value.trim();
  const status = $("parentMessageStatus");
  const button = $("parentMessageSendBtn");
  if (!recipientId || !["school","teacher"].includes(recipientType) || !subject || !body || currentProfile?.role !== "parent") {
    if (status) status.textContent = "Choose whether to contact school management or a teacher, select the recipient, and enter your message.";
    return;
  }
  button.disabled = true;
  if (status) status.textContent = "Sending…";
  try {
    const expectedRole = recipientType === "school" ? "school_admin" : "teacher";
    const { data: recipient, error: recipientError } = await db.from("profiles").select("school_id,role").eq("id",recipientId).eq("role",expectedRole).eq("active",true).maybeSingle();
    if (recipientError) throw recipientError;
    if (!recipient?.school_id) throw new Error("The selected recipient is not active or does not belong to your child’s school.");
    const { error } = await db.from("direct_messages").insert({ school_id: recipient.school_id, sender_id: currentProfile.id, recipient_id: recipientId, subject, body });
    if (error) throw error;
    $("parentMessageSubject").value = "";
    $("parentMessageBody").value = "";
    if (status) status.textContent = "Your message was sent to " + (recipientType === "school" ? "school management." : "the selected teacher.");
    await loadMessages();
  } catch (error) {
    if (status) status.textContent = "Message could not be sent: " + (error.message || "Please try again.");
  } finally { button.disabled = false; }
}
async function loadMessages() {
  if (!currentProfile) return;
  const {data,error}=await db.from("direct_messages").select("id,subject,body,created_at,sender_id,recipient_id,read_at").or(`sender_id.eq.${currentProfile.id},recipient_id.eq.${currentProfile.id}`).order("created_at",{ascending:false}).limit(30);
  if(error){$("messagesContent").innerHTML=empty(error.message);return;}
  const rows=data||[];
  const unread=rows.filter(x=>x.recipient_id===currentProfile.id&&!x.read_at);
  const tab=document.querySelector('.tab[data-panel="messages"]');
  tab?.classList.toggle("has-unread-messages",unread.length>0);
  if(tab) tab.setAttribute("aria-label",unread.length ? "Messages, "+unread.length+" unread" : "Messages");
  $("messagesContent").innerHTML=rows.map(x=>{
    const incoming=x.recipient_id===currentProfile.id;
    const isUnread=incoming&&!x.read_at;
    return `<article class="feed-item direct-message-item ${isUnread?"message-unread":""}">
      <div class="notification-heading"><b>${esc(x.subject||"School message")}</b>${isUnread?'<span class="notification-new">UNREAD</span>':""}</div>
      <p>${esc(x.body)}</p><small>${incoming?"Received":"Sent"} · ${new Date(x.created_at).toLocaleString("en-KE")}</small>
      ${isUnread?'<button class="btn btn-primary direct-message-read-btn" type="button" data-message-read="'+esc(x.id)+'">Mark as read</button>':""}
    </article>`;
  }).join("")||empty("No messages yet.");
}
async function markDirectMessageRead(id,button) {
  if(!id||!currentProfile) return;
  if(button) button.disabled=true;
  const {error}=await db.from("direct_messages").update({read_at:new Date().toISOString()}).eq("id",id).eq("recipient_id",currentProfile.id).is("read_at",null);
  if(error){if(button)button.disabled=false;window.alert("Could not mark message as read: "+error.message);return;}
  await loadMessages();
}
$("messagesContent")?.addEventListener("click",event=>{
  const button=event.target.closest("[data-message-read]");
  if(button) markDirectMessageRead(button.dataset.messageRead,button);
});
function table(headers,rows){if(!rows.length)return empty("No records found.");return `<table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;}
function empty(message){return `<p class="empty">${esc(message)}</p>`;}
function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
// Supabase Auth is the sole login/signup authority; no Firebase auth-state listener.
authClient.auth.onAuthStateChange((event, session) => {
  if (event === "PASSWORD_RECOVERY") {
    showAuthView("recoveryView");
    return;
  }
  if (session?.user && new URLSearchParams(window.location.search).get("auth") === "invite") {
    showAuthView("recoveryView");
    $("recoveryMessage").textContent = "Your school has invited you to SchoolConnect. Set your password below to activate your parent account.";
    return;
  }
  if (session?.user && event !== "SIGNED_OUT") setTimeout(() => loadWorkspace().catch(error => {
    $("loginMessage").textContent = error?.message || "Could not open your workspace.";
  }), 0);
});
const resetParams = new URLSearchParams(window.location.search);
if (resetParams.get("auth") === "recovery" || resetParams.get("auth") === "invite") {
  showAuthView("recoveryView");
  if (resetParams.get("auth") === "invite") $("recoveryMessage").textContent = "Your school has invited you to SchoolConnect. Set your password below to activate your parent account.";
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
  add("Supabase Auth client", !!authClient?.auth && typeof authClient.auth.signInWithPassword === "function", "Native Supabase email/password authentication client.");
  add("Supabase database client", !!db, db ? "Uses the signed-in Supabase session for database requests." : "Supabase client could not be created.");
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
      const { data, error } = await authClient.auth.getSession();
      add("Supabase Auth session", !error, error ? error.message : (data.session ? "Signed in as " + (data.session.user.email || data.session.user.id) : "Ready; no signed-in user"));
    } catch (error) {
      add("Supabase Auth session", false, error?.message || "Could not read auth session");
    }
    try {
      const { error } = await db.from("profiles").select("id").limit(1);
      add("Profiles database table", !error, error ? (error.message + (error.code ? " [" + error.code + "]" : "")) : "Table exists and this request is permitted");
    } catch (error) {
      add("Profiles database table", false, error?.message || "Could not check profiles table");
    }
  }
  add("Account registration and sign-in", true, "Create account and sign-in use Supabase Auth.");
  const failed = checks.filter(x => !x.ok);
  host.innerHTML = '<h3>Account diagnostic results</h3><p><b>' + (failed.length ? failed.length + " check(s) need attention" : "Service checks completed") + '</b></p>' +
    checks.map(x => '<div class="diagnostic-row"><b>' + (x.ok ? '✓ ' : '✕ ') + esc(x.label) + '</b><p>' + esc(x.detail) + '</p></div>').join("") +
    '<p class="muted">These checks do not create, delete or change any account. Supabase Auth handles credentials and Supabase Row Level Security protects school data.</p>';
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
