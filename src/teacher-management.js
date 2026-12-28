export function initTeacherManagement({ db, getProfile }) {
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let teachers = [], students = [], assignments = [], invites = [];

  $("teacherRegisterForm")?.addEventListener("submit", registerTeacher);
  $("teacherAssignForm")?.addEventListener("submit", assignStudent);
  $("teacherRefreshBtn")?.addEventListener("click", load);
  $("teacherAssignmentsContent")?.addEventListener("click", handleAssignmentAction);

  async function load() {
    const p = getProfile();
    if (!p) return;
    const manager = p.role === "school_admin" || (p.role === "super_admin" && !!p.school_id);
    const teacher = p.role === "teacher";
    $("teacherRegisterForm")?.classList.toggle("hidden", !manager);
    $("teacherAssignForm")?.classList.toggle("hidden", !manager);
    $("teacherManagementTools")?.classList.toggle("hidden", !manager);
    $("teacherMyStudentsTitle").textContent = manager ? "Student-teacher links" : "My assigned students";
    if (!p.school_id) {
      $("teacherAssignmentsContent").innerHTML = '<p class="empty">Open a school from the Schools directory to manage its teachers.</p>';
      return;
    }
    $("teacherAssignmentsContent").innerHTML = '<p class="empty">Loading teachers and student assignments…</p>';
    try {
      const [studentResult, assignmentResult] = await Promise.all([
        db.from("students").select("id,full_name,admission_no,class_id,active").eq("school_id", p.school_id).eq("active", true).order("full_name").limit(500),
        db.from("student_teacher_assignments").select("id,student_id,teacher_id,created_at").eq("school_id", p.school_id).order("created_at", { ascending: false }).limit(1000)
      ]);
      if (studentResult.error) throw studentResult.error;
      if (assignmentResult.error) throw assignmentResult.error;
      students = studentResult.data || [];
      assignments = assignmentResult.data || [];
      if (manager) {
        const [teacherResult, inviteResult] = await Promise.all([
          db.from("profiles").select("id,full_name,email,phone,active").eq("school_id", p.school_id).eq("role", "teacher").order("full_name"),
          db.from("teacher_invites").select("id,email,full_name,phone,accepted_teacher_id,accepted_at").eq("school_id", p.school_id).order("created_at", { ascending: false })
        ]);
        if (teacherResult.error) throw teacherResult.error;
        if (inviteResult.error) throw inviteResult.error;
        teachers = teacherResult.data || [];
        invites = inviteResult.data || [];
        renderTeacherOptions();
        renderTeacherDirectory();
      } else if (teacher) {
        teachers = [];
        assignments = assignments.filter(a => a.teacher_id === p.id);
      }
      renderAssignments(manager, p);
    } catch (error) {
      $("teacherAssignmentsContent").innerHTML = '<p class="empty">Could not load teacher records: ' + esc(error.message) + '</p>';
      $("teacherDirectoryContent").innerHTML = "";
    }
  }

  async function registerTeacher(e) {
    e.preventDefault();
    const p = getProfile(), msg = $("teacherRegisterMessage"), btn = $("teacherRegisterBtn");
    if (!p?.school_id || !(p.role === "school_admin" || p.role === "super_admin")) return;
    const full_name = $("teacherFullName").value.trim();
    const email = $("teacherEmail").value.trim().toLowerCase();
    const phone = $("teacherPhone").value.trim();
    if (!full_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      msg.textContent = "Enter the teacher’s full name and a valid email address.";
      return;
    }
    btn.disabled = true; msg.textContent = "Registering teacher…";
    try {
      const { data: existing, error: findError } = await db.from("teacher_invites").select("id").eq("school_id", p.school_id).ilike("email", email).maybeSingle();
      if (findError) throw findError;
      const row = { school_id: p.school_id, email, full_name, phone: phone || null, created_by: p.id, accepted_teacher_id: null, accepted_at: null };
      const result = existing
        ? await db.from("teacher_invites").update(row).eq("id", existing.id)
        : await db.from("teacher_invites").insert(row);
      if (result.error) throw result.error;
      $("teacherRegisterForm").reset();
      msg.textContent = "Teacher registered. Ask them to create a SchoolConnect account using this exact email address; their teacher access will activate automatically.";
      await load();
    } catch (error) {
      msg.textContent = error.message || "Could not register teacher.";
    } finally { btn.disabled = false; }
  }

  async function assignStudent(e) {
    e.preventDefault();
    const p = getProfile(), msg = $("teacherAssignMessage"), btn = $("teacherAssignBtn");
    if (!p?.school_id || !(p.role === "school_admin" || p.role === "super_admin")) return;
    const teacher_id = $("assignmentTeacher").value, student_id = $("assignmentStudent").value;
    if (!teacher_id || !student_id) { msg.textContent = "Choose both a teacher and a student."; return; }
    btn.disabled = true; msg.textContent = "Linking student to teacher…";
    try {
      const { error } = await db.from("student_teacher_assignments").insert({ school_id: p.school_id, teacher_id, student_id, created_by: p.id });
      if (error?.code === "23505") throw new Error("This student is already linked to that teacher.");
      if (error) throw error;
      msg.textContent = "Student successfully linked to teacher.";
      $("assignmentStudent").value = "";
      await load();
    } catch (error) { msg.textContent = error.message || "Could not link student."; }
    finally { btn.disabled = false; }
  }

  function renderTeacherOptions() {
    $("assignmentTeacher").innerHTML = '<option value="">Choose teacher</option>' +
      teachers.filter(t => t.active).map(t => '<option value="' + t.id + '">' + esc(t.full_name) + (t.email ? ' · ' + esc(t.email) : '') + '</option>').join("");
    $("assignmentStudent").innerHTML = '<option value="">Choose student</option>' +
      students.map(s => '<option value="' + s.id + '">' + esc(s.full_name) + ' · ' + esc(s.admission_no) + '</option>').join("");
  }

  function renderTeacherDirectory() {
    const host = $("teacherDirectoryContent");
    const teacherRows = teachers.map(t => '<tr><td><b>' + esc(t.full_name) + '</b></td><td>' + esc(t.email || "—") + '</td><td>' + esc(t.phone || "—") + '</td><td>' + (t.active ? 'Active' : 'Inactive') + '</td><td>' + assignments.filter(a => a.teacher_id === t.id).length + '</td></tr>').join("");
    const pending = invites.filter(i => !i.accepted_teacher_id).map(i => '<tr><td><b>' + esc(i.full_name) + '</b></td><td>' + esc(i.email) + '</td><td>' + esc(i.phone || "—") + '</td><td colspan="2">Awaiting teacher account signup</td></tr>').join("");
    host.innerHTML = teacherRows || pending
      ? '<table><thead><tr><th>Teacher</th><th>Email</th><th>Phone</th><th>Account status</th><th>Students linked</th></tr></thead><tbody>' + teacherRows + pending + '</tbody></table>'
      : '<p class="empty">No teachers registered yet. Use the form above to register your first teacher.</p>';
  }

  function renderAssignments(manager, p) {
    const studentMap = Object.fromEntries(students.map(s => [s.id, s]));
    const teacherMap = Object.fromEntries(teachers.map(t => [t.id, t]));
    const rows = assignments.filter(a => studentMap[a.student_id]).map(a => {
      const s = studentMap[a.student_id], t = teacherMap[a.teacher_id];
      return '<tr><td><b>' + esc(s.full_name) + '</b><br><small>' + esc(s.admission_no) + '</small></td><td>' + esc(t?.full_name || (a.teacher_id === p.id ? p.full_name : "Teacher")) + '</td><td>' + (manager ? '<button class="btn btn-quiet" type="button" data-assignment-remove="' + a.id + '">Unlink</button>' : 'Assigned') + '</td></tr>';
    }).join("");
    $("teacherAssignmentsContent").innerHTML = rows
      ? '<table><thead><tr><th>Student</th><th>Teacher</th><th>Link</th></tr></thead><tbody>' + rows + '</tbody></table>'
      : '<p class="empty">' + (manager ? 'No student-teacher links yet. Use the assignment form above.' : 'No students have been assigned to your teacher account yet.') + '</p>';
  }

  async function handleAssignmentAction(e) {
    const btn = e.target.closest("[data-assignment-remove]");
    if (!btn) return;
    const p = getProfile();
    if (!p?.school_id || !(p.role === "school_admin" || p.role === "super_admin")) return;
    if (!window.confirm("Unlink this student from the teacher?")) return;
    btn.disabled = true;
    const { error } = await db.from("student_teacher_assignments").delete().eq("id", btn.dataset.assignmentRemove).eq("school_id", p.school_id);
    if (error) { window.alert("Could not unlink student: " + error.message); btn.disabled = false; return; }
    await load();
  }

  return { load };
}
