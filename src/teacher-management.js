import { Upload } from "tus-js-client";

export function initTeacherManagement({ db, getProfile }) {
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let teachers = [], students = [], assignments = [], invites = [], teacherPhotoPreviewUrl = null, editingTeacherId = null, editingInviteId = null;

  $("teacherRegisterForm")?.addEventListener("submit", registerTeacher);
  $("teacherPhoto")?.addEventListener("change", previewTeacherPhoto);
  $("teacherAssignForm")?.addEventListener("submit", assignStudent);
  $("assignmentStudent")?.addEventListener("change", renderAssignedTeacherChecklist);
  $("teacherRefreshBtn")?.addEventListener("click", load);
  $("teacherVideoForm")?.addEventListener("submit", uploadTeacherVideo);
  $("teacherEbookLibrary")?.addEventListener("click", handleTeacherEbookAction);
  $("teacherGrade3EbookSubjects")?.addEventListener("click", handleTeacherGrade3EbookAction);
  $("teacherVideoContent")?.addEventListener("click", deleteTeacherVideo);
  $("teacherAssignmentsContent")?.addEventListener("click", handleAssignmentAction);
  $("teacherDirectoryContent")?.addEventListener("click", handleTeacherApprovalAction);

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
          db.from("teacher_invites").select("id,email,full_name,phone,photo_url,accepted_teacher_id,accepted_at").eq("school_id", p.school_id).order("created_at", { ascending: false })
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
      $("teacherActivityMonitor")?.classList.toggle("hidden", !manager);
      if (manager) await loadTeacherActivity(p);
      await loadDashboard(p);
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
    const password = $("teacherPassword").value;
    const file = $("teacherPhoto")?.files?.[0] || null;
    const creatingLogin = !editingTeacherId;
    if (!full_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      msg.textContent = "Enter the teacher’s full name and a valid email address.";
      return;
    }
    if (creatingLogin && password.length < 8) {
      msg.textContent = "Set an initial teacher password of at least 8 characters. Give these credentials to the teacher.";
      return;
    }
    if (password && (password.length < 8 || password.length > 72)) {
      msg.textContent = "Teacher password must be between 8 and 72 characters.";
      return;
    }
    if (file && (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024)) {
      msg.textContent = "Choose a JPG, PNG or WEBP photo no larger than 10 MB.";
      return;
    }
    btn.disabled = true; msg.textContent = creatingLogin ? "Creating teacher login and school registration…" : "Saving teacher changes…";
    let uploadedPath = null;
    try {
      let photo_url = null;
      if (file) {
        const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        uploadedPath = p.school_id + "/" + (editingTeacherId || crypto.randomUUID()) + "/" + crypto.randomUUID() + "." + ext;
        const { error: uploadError } = await db.storage.from("teacher-photos").upload(uploadedPath, file, { upsert: false, contentType: file.type });
        if (uploadError) throw uploadError;
        photo_url = uploadedPath;
      } else if (editingTeacherId) {
        const currentInvite = invites.find(i => i.accepted_teacher_id === editingTeacherId);
        photo_url = currentInvite?.photo_url || null;
      }
      const { data, error } = await db.functions.invoke("school-register-teacher", {
        body: {
          school_id: p.school_id, full_name, email, phone: phone || null,
          password: password || undefined, teacher_id: editingTeacherId || undefined,
          invite_id: editingInviteId || undefined, photo_url: photo_url || undefined
        }
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      clearTeacherPhotoPreview();
      $("teacherRegisterForm").reset();
      $("teacherEmail").readOnly = false;
      editingTeacherId = null;
      editingInviteId = null;
      $("teacherRegisterBtn").textContent = "Register teacher";
      msg.textContent = creatingLogin
        ? "Teacher account created. Give the teacher the saved email and password. The teacher can now sign in immediately using the school-issued email and password."
        : "Teacher details updated. The teacher account remains available for sign-in.";
      await load();
    } catch (error) {
      if (uploadedPath) await db.storage.from("teacher-photos").remove([uploadedPath]);
      msg.textContent = error.message || "Could not save teacher registration.";
    } finally { btn.disabled = false; }
  }

  async function assignStudent(e) {
    e.preventDefault();
    const p = getProfile(), msg = $("teacherAssignMessage"), btn = $("teacherAssignBtn");
    if (!p?.school_id || !(p.role === "school_admin" || p.role === "super_admin")) return;
    const student_id = $("assignmentStudent").value;
    const selectedTeacherIds = [...$("assignmentTeachersList").querySelectorAll('input[name="assignedTeacher"]:checked')].map(input => input.value);
    if (!student_id) { msg.textContent = "Choose a student first."; return; }
    if (!selectedTeacherIds.length) { msg.textContent = "Choose at least one teacher to assign to this student."; return; }
    btn.disabled = true; msg.textContent = "Saving assigned teachers…";
    try {
      const existingForStudent = assignments.filter(a => a.student_id === student_id);
      const existingIds = existingForStudent.map(a => a.teacher_id);
      const addIds = selectedTeacherIds.filter(id => !existingIds.includes(id));
      const removeRows = existingForStudent.filter(a => !selectedTeacherIds.includes(a.teacher_id));
      if (addIds.length) {
        const { error } = await db.from("student_teacher_assignments").insert(addIds.map(teacher_id => ({ school_id: p.school_id, teacher_id, student_id, created_by: p.id })));
        if (error) throw error;
      }
      if (removeRows.length) {
        const { error } = await db.from("student_teacher_assignments").delete().in("id", removeRows.map(a => a.id)).eq("school_id", p.school_id);
        if (error) throw error;
      }
      msg.textContent = "Assigned teachers saved successfully.";
      await load();
      $("assignmentStudent").value = "";
      renderAssignedTeacherChecklist();
    } catch (error) { msg.textContent = error.message || "Could not save assigned teachers."; }
    finally { btn.disabled = false; }
  }

  function renderTeacherOptions() {
    $("assignmentStudent").innerHTML = '<option value="">Choose student</option>' +
      students.map(s => '<option value="' + s.id + '">' + esc(s.full_name) + ' · ' + esc(s.admission_no) + '</option>').join("");
    renderAssignedTeacherChecklist();
  }

  function renderAssignedTeacherChecklist() {
    const host = $("assignmentTeachersList");
    if (!host) return;
    const studentId = $("assignmentStudent")?.value;
    if (!studentId) {
      host.innerHTML = '<p class="empty">Choose a student to see registered teachers.</p>';
      return;
    }
    const activeTeachers = teachers.filter(t => t.active);
    if (!activeTeachers.length) {
      host.innerHTML = '<p class="empty">No active teachers are registered yet. Register teachers first.</p>';
      return;
    }
    const assignedIds = new Set(assignments.filter(a => a.student_id === studentId).map(a => a.teacher_id));
    host.innerHTML = activeTeachers.map(t =>
      '<label class="assignment-teacher-option"><input type="checkbox" name="assignedTeacher" value="' + t.id + '"' + (assignedIds.has(t.id) ? ' checked' : '') + '><span><b>' + esc(t.full_name) + '</b><small>' + esc(t.email || t.phone || 'Registered teacher') + '</small></span></label>'
    ).join("");
  }

  async function renderTeacherDirectory() {
    const host = $("teacherDirectoryContent");
    const allPhotos = await Promise.all(invites.map(async i => {
      if (!i.photo_url) return "";
      const { data } = await db.storage.from("teacher-photos").createSignedUrl(i.photo_url, 3600);
      return data?.signedUrl || "";
    }));
    const inviteByTeacher = Object.fromEntries(invites.map((i, n) => [i.accepted_teacher_id, { invite: i, photo: allPhotos[n] }]).filter(([teacherId]) => !!teacherId));
    const teacherRows = teachers.map(t => {
      const linked = inviteByTeacher[t.id], photo = linked?.photo;
      return '<tr><td>' + (photo ? '<img class="teacher-photo-thumb" src="' + esc(photo) + '" alt="Teacher photo">' : '<span class="teacher-photo-placeholder">T</span>') + '</td><td><b>' + esc(t.full_name) + '</b></td><td>' + esc(t.email || "—") + '</td><td>' + esc(t.phone || "—") + '</td><td><span class="status-pill ' + (t.active ? 'status-active' : 'status-pending') + '">' + (t.active ? 'Active' : 'Inactive') + '</span></td><td>' + assignments.filter(a => a.teacher_id === t.id).length + '</td><td class="teacher-actions"><button class="btn btn-quiet" type="button" data-teacher-edit="' + t.id + '">Edit</button><button class="btn ' + (t.active ? 'btn-quiet' : 'btn-primary') + '" type="button" data-teacher-activation="' + t.id + '" data-active="' + (t.active ? 'true' : 'false') + '">' + (t.active ? 'Deactivate' : 'Activate') + '</button></td></tr>';
    }).join("");
    const pending = invites.filter(i => !i.accepted_teacher_id).map(i => {
      const n = invites.indexOf(i), photo = allPhotos[n];
      return '<tr><td>' + (photo ? '<img class="teacher-photo-thumb" src="' + esc(photo) + '" alt="Teacher photo">' : '<span class="teacher-photo-placeholder">T</span>') + '</td><td><b>' + esc(i.full_name) + '</b></td><td>' + esc(i.email) + '</td><td>' + esc(i.phone || "—") + '</td><td colspan="2">School registration not yet completed</td><td><button class="btn btn-quiet" type="button" data-invite-edit="' + i.id + '">Edit</button></td></tr>';
    }).join("");
    host.innerHTML = teacherRows || pending
      ? '<table><thead><tr><th>Photo</th><th>Teacher</th><th>Email</th><th>Phone</th><th>Account status</th><th>Students linked</th><th>School action</th></tr></thead><tbody>' + teacherRows + pending + '</tbody></table>'
      : '<p class="empty">No teachers registered yet. Use the form above to register your first teacher.</p>';
  }

  function previewTeacherPhoto() {
    const file = $("teacherPhoto")?.files?.[0], msg = $("teacherRegisterMessage");
    clearTeacherPhotoPreview();
    if (!file) return;
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      msg.textContent = "Choose a JPG, PNG or WEBP photo no larger than 10 MB.";
      $("teacherPhoto").value = "";
      return;
    }
    teacherPhotoPreviewUrl = URL.createObjectURL(file);
    $("teacherPhotoPreviewImage").src = teacherPhotoPreviewUrl;
    $("teacherPhotoPreview").classList.remove("hidden");
    $("teacherPhotoPreviewNote").textContent = file.name + " · " + (file.size / 1024 / 1024).toFixed(1) + " MB";
    msg.textContent = "";
  }
  function clearTeacherPhotoPreview() {
    if (teacherPhotoPreviewUrl) URL.revokeObjectURL(teacherPhotoPreviewUrl);
    teacherPhotoPreviewUrl = null;
    $("teacherPhotoPreview")?.classList.add("hidden");
    if ($("teacherPhotoPreviewImage")) $("teacherPhotoPreviewImage").removeAttribute("src");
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

  async function handleTeacherApprovalAction(e) {
    const editTeacher = e.target.closest("[data-teacher-edit]");
    const editInvite = e.target.closest("[data-invite-edit]");
    const p = getProfile();
    if (editTeacher) {
      const teacher = teachers.find(x => x.id === editTeacher.dataset.teacherEdit);
      if (!teacher) return;
      editingTeacherId = teacher.id;
      $("teacherFullName").value = teacher.full_name || "";
      $("teacherEmail").value = teacher.email || "";
      $("teacherEmail").readOnly = true;
      $("teacherPhone").value = teacher.phone || "";
      $("teacherRegisterBtn").textContent = "Save teacher changes";
      $("teacherRegisterMessage").textContent = "Editing " + teacher.full_name + ". Email is locked to protect the teacher login."; 
      $("teacherRegisterForm").scrollIntoView({behavior:"smooth",block:"start"});
      return;
    }
    if (editInvite) {
      const invite = invites.find(x => x.id === editInvite.dataset.inviteEdit);
      if (!invite) return;
      editingTeacherId = null;
      editingInviteId = invite.id;
      $("teacherFullName").value = invite.full_name || "";
      $("teacherEmail").value = invite.email || "";
      $("teacherEmail").readOnly = false;
      $("teacherPhone").value = invite.phone || "";
      $("teacherRegisterBtn").textContent = "Save teacher changes";
      $("teacherRegisterMessage").textContent = "Editing the school-created teacher registration. The teacher signs in with the email and password issued by the school."; 
      $("teacherRegisterForm").scrollIntoView({behavior:"smooth",block:"start"});
      return;
    }
    const btn = e.target.closest("[data-teacher-activation]");
    if (!btn) return;
    if (!p?.school_id || !(p.role === "school_admin" || p.role === "super_admin")) return;
    const activate = btn.dataset.active !== "true";
    btn.disabled = true;
    try {
      const { error } = await db.rpc("schoolconnect_set_teacher_active", {
        target_teacher_id: btn.dataset.teacherActivation,
        make_active: activate
      });
      if (error) throw error;
      await load();
    } catch (error) {
      window.alert("Could not " + (activate ? "approve" : "deactivate") + " teacher: " + error.message);
      btn.disabled = false;
    }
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


  $("teacherEbookReaderClose")?.addEventListener("click", () => { $("teacherEbookReaderFrame").src = ""; $("teacherEbookReader").classList.add("hidden"); });
  $("teacherAttendanceForm")?.addEventListener("submit", saveAttendance);
  $("teacherAssessmentForm")?.addEventListener("submit", saveAssessment);
  $("teacherLessonPlanForm")?.addEventListener("submit", saveLessonPlan);
  $("teacherLessonPlanCancelBtn")?.addEventListener("click", resetLessonPlanForm);
  $("teacherScheduleContent")?.addEventListener("click", handleLessonPlanAction);
  $("teacherHomeworkForm")?.addEventListener("submit", saveHomework);
  $("teacherHomeworkContent")?.addEventListener("click", handleHomeworkAction);
  $("teacherHomeworkCancelBtn")?.addEventListener("click", resetHomeworkForm);
  $("addTeacherAssessmentRow")?.addEventListener("click", () => {
    const host = $("teacherAssessmentRows");
    const row = document.createElement("div");
    row.className = "teacher-assessment-row";
    row.innerHTML = '<div class="school-form-actions"><strong>Additional assessment</strong><button class="btn btn-quiet" type="button" data-remove-assessment>Remove</button></div><label>Assessment name *</label><input class="teacher-assessment-name" required maxlength="120" placeholder="e.g. CAT 2 English"><div class="school-form-grid"><div><label>Score *</label><input class="teacher-assessment-score" type="number" min="0" step="0.01" required></div><div><label>Out of *</label><input class="teacher-assessment-max" type="number" min="0.01" step="0.01" required></div></div><label>Assessment date *</label><input class="teacher-assessment-date" type="date" required>';
    host.appendChild(row);
    row.querySelector(".teacher-assessment-date").value = new Date().toISOString().slice(0,10);
  });
  $("teacherAssessmentRows")?.addEventListener("click", e => {
    const remove = e.target.closest("[data-remove-assessment]");
    if (remove) remove.closest(".teacher-assessment-row")?.remove();
  });
  let dashboardStudents=[], dashboardSubjects=[], dashboardClasses=[], dashboardTeacherAssignments=[], editingLessonPlanId=null;
  async function loadDashboard(p){
    const host=$("teacherDashboard"); if(!host)return;
    host.classList.toggle("hidden",p.role!=="teacher"); if(p.role!=="teacher")return;
    $("teacherDashboardMessage").textContent="Loading your classroom…";
    try{
      const [cr,sr,lr]=await Promise.all([
        db.from("classes").select("id,name,academic_year").eq("school_id",p.school_id).order("name"),
        db.from("subjects").select("id,name").eq("school_id",p.school_id).order("name"),
        db.from("teacher_assignments").select("class_id,subject_id").eq("school_id",p.school_id).eq("teacher_id",p.id)
      ]);
      if(cr.error)throw cr.error;if(sr.error)throw sr.error;if(lr.error)throw lr.error;
      dashboardClasses=cr.data||[];dashboardSubjects=sr.data||[];dashboardTeacherAssignments=lr.data||[];
      const classIds=[...new Set(dashboardTeacherAssignments.map(x=>x.class_id).filter(Boolean))];
      let classStudents=[],directStudents=[];
      if(classIds.length){const r=await db.from("students").select("id,full_name,admission_no,class_id,photo_url,active").eq("school_id",p.school_id).eq("active",true).in("class_id",classIds).order("full_name");if(r.error)throw r.error;classStudents=r.data||[];}
      const directIds=assignments.filter(x=>x.teacher_id===p.id).map(x=>x.student_id);
      if(directIds.length){const r=await db.from("students").select("id,full_name,admission_no,class_id,photo_url,active").eq("school_id",p.school_id).in("id",directIds).eq("active",true);if(r.error)throw r.error;directStudents=r.data||[];}
      // Teachers may be linked to individual learners rather than whole classes.
      // Only expose classes assigned directly or represented by an active linked learner.
      const directlyLinkedClassIds=directStudents.map(s=>s.class_id).filter(Boolean);
      const permittedClassIds=new Set([...classIds,...directlyLinkedClassIds]);
      dashboardClasses=dashboardClasses.filter(c=>permittedClassIds.has(c.id));
      const map=new Map([...classStudents,...directStudents].map(s=>[s.id,s]));dashboardStudents=[...map.values()];
      const ids=dashboardStudents.map(s=>s.id);let attendance=[],results=[];
      if(ids.length){const [ar,rr]=await Promise.all([
        db.from("attendance_records").select("id,student_id,attendance_date,status,notes").eq("school_id",p.school_id).in("student_id",ids).order("attendance_date",{ascending:false}).limit(150),
        db.from("assessment_results").select("id,student_id,subject_id,assessment_name,score,max_score,assessment_date").eq("school_id",p.school_id).in("student_id",ids).order("assessment_date",{ascending:false}).limit(150)
      ]);if(ar.error)throw ar.error;if(rr.error)throw rr.error;attendance=ar.data||[];results=rr.data||[];}
      const today=new Date().toISOString().slice(0,10),todayRows=attendance.filter(x=>x.attendance_date===today);
      $("teacherDashboardMessage").textContent=dashboardStudents.length?"Your classroom overview is ready.":"No learners are linked yet. Ask the school administrator to assign students or classes.";
      $("teacherDashboardStats").innerHTML=[["Assigned learners",dashboardStudents.length],["Classes",new Set(dashboardStudents.map(s=>s.class_id).filter(Boolean)).size],["Present / late today",todayRows.filter(x=>["present","late"].includes(x.status)).length],["Attendance recorded today",todayRows.length]].map(([l,v])=>'<div class="teacher-stat"><span>'+esc(l)+'</span><strong>'+v+'</strong></div>').join("");
      const classMap=Object.fromEntries(dashboardClasses.map(x=>[x.id,x.name]));
      $("teacherLearnerCards").innerHTML=dashboardStudents.length?dashboardStudents.map(s=>'<article class="teacher-learner">'+(s.photo_url?'<img src="'+esc(s.photo_url)+'" alt="">':'<span class="student-thumb student-placeholder">SC</span>')+'<div><strong>'+esc(s.full_name)+'</strong><small>'+esc(s.admission_no)+' · '+esc(classMap[s.class_id]||"No class")+'</small></div></article>').join(""):'<p class="empty">Your assigned learners will appear here.</p>';
      const opts='<option value="">Choose learner</option>'+dashboardStudents.map(s=>'<option value="'+s.id+'">'+esc(s.full_name)+' · '+esc(s.admission_no)+'</option>').join("");
      $("teacherAttendanceStudent").innerHTML=opts;$("teacherAssessmentStudent").innerHTML=opts;
      $("teacherAssessmentSubject").innerHTML='<option value="">General assessment</option>'+dashboardSubjects.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join("");
      renderLessonPlanOptions();
      $("teacherVideoClass").innerHTML=dashboardClasses.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join("");
      await loadTeacherVideos(p);
      await loadTeacherEbooks(p);
      await loadLessonPlans(p);
      renderHomeworkClassOptions();
      await loadTeacherHomework(p);
      $("teacherAttendanceDate").value=today;
      const learnerList=$("teacherLearnerList");
      if(learnerList) learnerList.innerHTML=dashboardStudents.length?'<table><thead><tr><th>#</th><th>Student name</th><th>Admission no.</th><th>Class / grade</th><th>Link</th></tr></thead><tbody>'+dashboardStudents.slice().sort((a,b)=>String(a.full_name||"").localeCompare(String(b.full_name||""))).map((s,i)=>'<tr><td>'+(i+1)+'</td><td><b>'+esc(s.full_name)+'</b></td><td>'+esc(s.admission_no||"—")+'</td><td>'+esc(classMap[s.class_id]||"No class")+'</td><td>Linked to you</td></tr>').join("")+'</tbody></table><p class="muted form-help">Showing '+dashboardStudents.length+' linked student(s).</p>':'<p class="empty">No students are linked to your account yet.</p>';
      $("teacherAttendanceRecords").innerHTML=attendance.length?'<table><thead><tr><th>Date</th><th>Student</th><th>Status</th><th>Note</th></tr></thead><tbody>'+attendance.slice(0,30).map(x=>'<tr><td>'+esc(x.attendance_date)+'</td><td>'+esc(map.get(x.student_id)?.full_name||"Student")+'</td><td>'+esc(x.status)+'</td><td>'+esc(x.notes||"—")+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">No attendance recorded yet.</p>';
      $("teacherAssessmentRecords").innerHTML=results.length?'<table><thead><tr><th>Date</th><th>Student</th><th>Assessment</th><th>Score</th></tr></thead><tbody>'+results.slice(0,30).map(x=>'<tr><td>'+esc(x.assessment_date)+'</td><td>'+esc(map.get(x.student_id)?.full_name||"Student")+'</td><td>'+esc(x.assessment_name)+'</td><td>'+x.score+' / '+x.max_score+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">No academic results recorded yet.</p>';
    }catch(err){$("teacherDashboardMessage").textContent="Could not load dashboard: "+err.message;}
  }

  function renderLessonPlanOptions(){
    $("teacherLessonClass").innerHTML='<option value="">No specific class</option>'+dashboardClasses.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("");
    const dateInput=$("teacherLessonDate");if(dateInput){dateInput.min=localDateString();if(!dateInput.value)dateInput.value=localDateString();}
    const hint=$("teacherLessonPlannerHint");if(hint)hint.textContent="Enter the subject you will teach. Select a class if the lesson is for a specific class.";
  }
  async function loadLessonPlans(p=getProfile()){
    if(!p?.school_id||p.role!=="teacher")return;
    const today=localDateString();
    const {data,error}=await db.from("teacher_lesson_plans")
      .select("id,lesson_date,start_time,end_time,topic,notes,class_id,subject_id,subject_name")
      .eq("school_id",p.school_id).eq("teacher_id",p.id)
      .gte("lesson_date",today).order("lesson_date",{ascending:true}).order("start_time",{ascending:true}).limit(100);
    if(error){$("teacherScheduleContent").innerHTML='<p class="empty">Could not load planned lessons: '+esc(error.message)+'</p>';return;}
    const classMap=Object.fromEntries(dashboardClasses.map(x=>[x.id,x.name]));
    const rows=data||[];
    $("teacherScheduleContent").innerHTML=rows.length
      ? '<table><thead><tr><th>Day & date</th><th>Time</th><th>Class</th><th>Subject</th><th>Topic</th><th>Actions</th></tr></thead><tbody>'+rows.map(x=>'<tr><td><b>'+esc(new Date(x.lesson_date+"T00:00:00").toLocaleDateString("en-KE",{weekday:"long"}))+'</b><br><small>'+esc(x.lesson_date)+'</small></td><td>'+esc(String(x.start_time).slice(0,5))+' – '+esc(String(x.end_time).slice(0,5))+'</td><td>'+esc(classMap[x.class_id]||"Class")+'</td><td>'+esc(x.subject_name||"Subject")+'</td><td>'+esc(x.topic||"—")+(x.notes?'<br><small>'+esc(x.notes)+'</small>':'')+'</td><td class="teacher-actions"><button class="btn btn-quiet" type="button" data-lesson-edit="'+x.id+'">Edit</button><button class="btn btn-quiet" type="button" data-lesson-delete="'+x.id+'">Delete</button></td></tr>').join("")+'</tbody></table>'
      : '<p class="empty">No upcoming lessons planned. Use the form above to schedule your next subject.</p>';
  }

  let editingHomeworkId=null;
  function renderHomeworkClassOptions(){
    const el=$("teacherHomeworkClass");if(!el)return;
    el.innerHTML='<option value="">Choose class</option>'+dashboardClasses.map(c=>'<option value="'+c.id+'">'+esc(c.name)+'</option>').join("");
    const due=$("teacherHomeworkDueDate");if(due)due.min=localDateString();
  }
  async function loadTeacherHomework(p=getProfile()){
    if(!p?.school_id||p.role!=="teacher")return;
    const {data,error}=await db.from("homework").select("id,title,subject,instructions,due_date,status,class_id,work_type,created_at").eq("school_id",p.school_id).eq("teacher_id",p.id).order("created_at",{ascending:false}).limit(100);
    const host=$("teacherHomeworkContent");if(error){host.innerHTML='<p class="empty">Could not load homework: '+esc(error.message)+'</p>';return;}
    const classMap=Object.fromEntries(dashboardClasses.map(c=>[c.id,c.name]));
    host.innerHTML=data?.length?'<table><thead><tr><th>Homework</th><th>Class</th><th>Due date</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+data.map(x=>'<tr><td><b>'+esc(x.title)+'</b><br><small>'+esc(x.subject)+'</small><p>'+esc(x.instructions)+'</p></td><td>'+esc(classMap[x.class_id]||"Class")+'</td><td>'+esc(x.due_date)+'</td><td>'+esc(x.status)+'</td><td><button class="btn btn-quiet" type="button" data-homework-edit="'+x.id+'">Edit</button> <button class="btn btn-quiet" type="button" data-homework-delete="'+x.id+'">Delete</button></td></tr>').join("")+'</tbody></table>':'<p class="empty">You have not created homework yet.</p>';
  }
  async function saveHomework(e){
    e.preventDefault();const p=getProfile(),msg=$("teacherHomeworkMessage"),btn=$("teacherHomeworkBtn");
    if(!p?.school_id||p.role!=="teacher")return;
    const work_type=$("teacherHomeworkType")?.value||"homework",title=$("teacherHomeworkTitle").value.trim(),subject=$("teacherHomeworkSubject").value.trim(),class_id=$("teacherHomeworkClass").value,instructions=$("teacherHomeworkInstructions").value.trim(),due_date=$("teacherHomeworkDueDate").value,status=$("teacherHomeworkStatus").value;
    if(!title||!subject||!class_id||!instructions||!due_date){msg.textContent="Complete the title, subject, class, instructions and due date.";return;}
    if(due_date<localDateString()){msg.textContent="The due date cannot be in the past.";return;}
    const payload={school_id:p.school_id,teacher_id:p.id,class_id,title,subject,instructions,due_date,status,work_type};
    btn.disabled=true;msg.textContent=editingHomeworkId?"Updating homework…":"Saving homework…";
    try{
      const result=editingHomeworkId?await db.from("homework").update(payload).eq("id",editingHomeworkId).eq("teacher_id",p.id).eq("school_id",p.school_id):await db.from("homework").insert(payload);
      if(result.error)throw result.error;
      msg.textContent=status==="published"?"Homework published for students.":"Homework saved as a draft.";
      resetHomeworkForm();await loadTeacherHomework(p);
    }catch(err){msg.textContent=err.message||"Could not save homework.";}
    finally{btn.disabled=false;}
  }
  function resetHomeworkForm(){
    editingHomeworkId=null;$("teacherHomeworkForm")?.reset();
    $("teacherHomeworkBtn").textContent="Save homework";
    $("teacherHomeworkCancelBtn")?.classList.add("hidden");
    $("teacherHomeworkMessage").textContent="";
    if($("teacherHomeworkDueDate"))$("teacherHomeworkDueDate").min=localDateString();
  }
  async function handleHomeworkAction(e){
    const edit=e.target.closest("[data-homework-edit]"),del=e.target.closest("[data-homework-delete]");
    if(!edit&&!del)return;const p=getProfile();if(!p?.school_id||p.role!=="teacher")return;
    const id=edit?.dataset.homeworkEdit||del?.dataset.homeworkDelete;
    if(del){
      if(!window.confirm("Delete this homework?"))return;
      del.disabled=true;const {error}=await db.from("homework").delete().eq("id",id).eq("teacher_id",p.id).eq("school_id",p.school_id);
      if(error){window.alert("Could not delete homework: "+error.message);del.disabled=false;return;}
      await loadTeacherHomework(p);return;
    }
    const {data,error}=await db.from("homework").select("id,title,subject,instructions,due_date,status,class_id,work_type").eq("id",id).eq("teacher_id",p.id).eq("school_id",p.school_id).maybeSingle();
    if(error||!data){window.alert(error?.message||"Homework not found.");return;}
    editingHomeworkId=data.id;$("teacherHomeworkTitle").value=data.title;$("teacherHomeworkSubject").value=data.subject;
    $("teacherHomeworkClass").value=data.class_id;$("teacherHomeworkInstructions").value=data.instructions;$("teacherHomeworkType").value=data.work_type||"homework";
    $("teacherHomeworkDueDate").value=data.due_date;$("teacherHomeworkStatus").value=data.status;
    $("teacherHomeworkBtn").textContent="Update homework";$("teacherHomeworkCancelBtn").classList.remove("hidden");
    $("teacherHomeworkMessage").textContent="Editing homework."; $("teacherHomeworkForm").scrollIntoView({behavior:"smooth",block:"start"});
  }

  async function saveLessonPlan(e){
    e.preventDefault();
    const p=getProfile(),msg=$("teacherLessonPlanMessage"),btn=$("teacherLessonPlanBtn");
    if(!p?.school_id||p.role!=="teacher")return;
    const lesson_date=$("teacherLessonDate").value,start_time=$("teacherLessonStart").value,end_time=$("teacherLessonEnd").value;
    const class_id=$("teacherLessonClass").value||null,subject_name=$("teacherLessonSubject").value.trim();
    if(!lesson_date||!start_time||!end_time||!subject_name){msg.textContent="Enter the subject, teaching day and both lesson times.";return;}
    if(end_time<=start_time){msg.textContent="Lesson finishing time must be later than the starting time.";return;}
    const payload={school_id:p.school_id,teacher_id:p.id,class_id,subject_id:null,subject_name,lesson_date,start_time,end_time,topic:$("teacherLessonTopic").value.trim()||null,notes:$("teacherLessonNotes").value.trim()||null};
    btn.disabled=true;msg.textContent=editingLessonPlanId?"Updating lesson plan…":"Saving lesson plan…";
    try{
      const result=editingLessonPlanId
        ? await db.from("teacher_lesson_plans").update(payload).eq("id",editingLessonPlanId).eq("teacher_id",p.id).eq("school_id",p.school_id)
        : await db.from("teacher_lesson_plans").insert(payload);
      if(result.error)throw result.error;
      msg.textContent=editingLessonPlanId?"Lesson plan updated.":"Next lesson saved successfully.";
      resetLessonPlanForm();
      await loadLessonPlans(p);
    }catch(err){msg.textContent=err.message||"Could not save this lesson plan.";}
    finally{btn.disabled=false;}
  }
  function resetLessonPlanForm(){
    editingLessonPlanId=null;
    $("teacherLessonPlanForm")?.reset();
    $("teacherLessonPlanBtn").textContent="Save next lesson";
    $("teacherLessonPlanCancelBtn")?.classList.add("hidden");
    $("teacherLessonPlanMessage").textContent="";
    if($("teacherLessonDate")){$("teacherLessonDate").min=localDateString();$("teacherLessonDate").value=localDateString();}
  }
  async function handleLessonPlanAction(e){
    const edit=e.target.closest("[data-lesson-edit]"),del=e.target.closest("[data-lesson-delete]");
    if(!edit&&!del)return;
    const p=getProfile();if(!p?.school_id||p.role!=="teacher")return;
    const id=(edit||del).dataset.lessonEdit||(del?.dataset.lessonDelete);
    if(del){
      if(!window.confirm("Delete this planned lesson?"))return;
      del.disabled=true;
      const {error}=await db.from("teacher_lesson_plans").delete().eq("id",id).eq("teacher_id",p.id).eq("school_id",p.school_id);
      if(error){window.alert("Could not delete lesson: "+error.message);del.disabled=false;return;}
      await loadLessonPlans(p);return;
    }
    const {data,error}=await db.from("teacher_lesson_plans").select("id,lesson_date,start_time,end_time,topic,notes,class_id,subject_id,subject_name").eq("id",id).eq("teacher_id",p.id).eq("school_id",p.school_id).maybeSingle();
    if(error||!data){window.alert(error?.message||"Lesson not found.");return;}
    editingLessonPlanId=data.id;
    $("teacherLessonDate").value=data.lesson_date;
    $("teacherLessonStart").value=String(data.start_time).slice(0,5);
    $("teacherLessonEnd").value=String(data.end_time).slice(0,5);
    $("teacherLessonClass").value=data.class_id;
    $("teacherLessonSubject").value=data.subject_name||dashboardSubjects.find(x=>x.id===data.subject_id)?.name||"";
    $("teacherLessonTopic").value=data.topic||"";
    $("teacherLessonNotes").value=data.notes||"";
    $("teacherLessonPlanBtn").textContent="Update lesson";
    $("teacherLessonPlanCancelBtn").classList.remove("hidden");
    $("teacherLessonPlanMessage").textContent="Editing planned lesson.";
    $("teacherLessonPlanForm").scrollIntoView({behavior:"smooth",block:"start"});
  }
  function localDateString(){
    const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  }

  async function saveAttendance(e){
    e.preventDefault();const p=getProfile(),msg=$("teacherAttendanceMessage"),btn=$("teacherAttendanceBtn"),student_id=$("teacherAttendanceStudent").value;
    if(!student_id){msg.textContent="Choose a learner.";return;}btn.disabled=true;msg.textContent="Saving attendance…";
    const {error}=await db.from("attendance_records").upsert({school_id:p.school_id,student_id,attendance_date:$("teacherAttendanceDate").value,status:$("teacherAttendanceStatus").value,notes:$("teacherAttendanceNote").value.trim()||null,recorded_by:p.id},{onConflict:"student_id,attendance_date"});
    btn.disabled=false;if(error){msg.textContent=error.message;return;}msg.textContent="Attendance saved."; $("teacherAttendanceNote").value="";await loadDashboard(p);
  }
  async function saveAssessment(e){
    e.preventDefault();
    const p=getProfile(),msg=$("teacherAssessmentMessage"),btn=$("teacherAssessmentBtn"),student_id=$("teacherAssessmentStudent").value;
    const rows=[...$("teacherAssessmentRows").querySelectorAll(".teacher-assessment-row")].map(row=>({
      assessment_name:row.querySelector(".teacher-assessment-name").value.trim(),
      score:Number(row.querySelector(".teacher-assessment-score").value),
      max_score:Number(row.querySelector(".teacher-assessment-max").value),
      assessment_date:row.querySelector(".teacher-assessment-date").value
    }));
    if(!student_id||!rows.length||rows.some(x=>!x.assessment_name||!x.assessment_date||!(x.max_score>0)||!Number.isFinite(x.score)||x.score<0||x.score>x.max_score)){
      msg.textContent="Enter a learner and complete every assessment with a valid name, date and score.";return;
    }
    btn.disabled=true;msg.textContent="Saving "+rows.length+" assessment(s)…";
    const payload=rows.map(x=>({...x,school_id:p.school_id,student_id,subject_id:$("teacherAssessmentSubject").value||null,entered_by:p.id}));
    const {error}=await db.from("assessment_results").insert(payload);
    btn.disabled=false;
    if(error){msg.textContent=error.message;return;}
    msg.textContent=rows.length+" assessment(s) saved successfully.";
    $("teacherAssessmentForm").reset();
    $("teacherAssessmentRows").innerHTML='<div class="teacher-assessment-row"><label>Assessment name *</label><input class="teacher-assessment-name" required maxlength="120" placeholder="e.g. Term 1 Mathematics"><div class="school-form-grid"><div><label>Score *</label><input class="teacher-assessment-score" type="number" min="0" step="0.01" required></div><div><label>Out of *</label><input class="teacher-assessment-max" type="number" min="0.01" step="0.01" required></div></div><label>Assessment date *</label><input class="teacher-assessment-date" type="date" required></div>';
    $("teacherAssessmentRows").querySelector(".teacher-assessment-date").value=new Date().toISOString().slice(0,10);
    await loadDashboard(p);
  }


  let teacherVideos=[];
  async function loadTeacherVideos(p=getProfile()){
    const host=$("teacherVideoContent");if(!host||p?.role!=="teacher")return;
    const {data,error}=await db.from("learning_videos").select("id,title,subject,class_id,file_name,created_at").eq("school_id",p.school_id).eq("teacher_id",p.id).order("created_at",{ascending:false});
    if(error){host.innerHTML='<p class="empty">'+esc(error.message)+'</p>';return;}
    teacherVideos=data||[];const names=Object.fromEntries(dashboardClasses.map(x=>[x.id,x.name]));
    host.innerHTML=teacherVideos.length?'<table><thead><tr><th>Video</th><th>Subject</th><th>Class</th><th></th></tr></thead><tbody>'+teacherVideos.map(v=>'<tr><td>'+esc(v.title)+'</td><td>'+esc(v.subject)+'</td><td>'+esc(names[v.class_id]||"Class")+'</td><td><button type="button" class="btn btn-quiet" data-video-delete="'+v.id+'">Remove</button></td></tr>').join("")+'</tbody></table>':'<p class="empty">No videos uploaded yet.</p>';
  }
  let teacherEbooks=[];
  async function loadTeacherEbooks(p=getProfile()){
    const host=$("teacherEbookLibrary");
    if(!host||p?.role!=="teacher")return;
    host.innerHTML='<p class="empty">Loading all school e-books…</p>';
    const {data,error}=await db.from("learning_resources").select("id,title,subject,description,file_path,file_name,class_id,created_at").eq("school_id",p.school_id).order("created_at",{ascending:false}).limit(500);
    if(error){host.innerHTML='<p class="empty">Could not load the school e-book library: '+esc(error.message)+'</p>';return;}
    teacherEbooks=data||[];
    const classNames=Object.fromEntries(dashboardClasses.map(c=>[c.id,c.name]));
    host.innerHTML=teacherEbooks.length?teacherEbooks.map(book=>'<article class="student-book"><div><b>'+esc(book.title)+'</b><small>'+esc(book.subject||"General")+' · '+esc(book.class_id?(classNames[book.class_id]||"Assigned class"):"All classes")+' · '+esc(book.file_name||"PDF book")+'</small>'+(book.description?'<p>'+esc(book.description)+'</p>':"")+'</div><button type="button" class="btn btn-primary" data-teacher-ebook-read="'+esc(book.id)+'">Read here</button></article>').join(""):'<p class="empty">No school PDF e-books have been uploaded yet. Ask school management to add books in the Digital Library.</p>';
  }
  async function handleTeacherEbookAction(e){
    const b=e.target.closest("[data-teacher-ebook-read]");if(!b)return;
    const book=teacherEbooks.find(x=>String(x.id)===b.dataset.teacherEbookRead);if(!book)return;
    b.disabled=true;b.textContent="Opening…";
    try{
      if(!book.file_path)throw new Error("This e-book has no PDF file attached.");
      const {data,error}=await db.storage.from("school-library").createSignedUrl(book.file_path,3600);
      if(error)throw error;
      if(!data?.signedUrl)throw new Error("Could not create a secure reading link. Refresh and try again.");
      $("teacherEbookReaderTitle").textContent=book.title;
      $("teacherEbookReaderFrame").src=data.signedUrl;
      $("teacherEbookReader").classList.remove("hidden");
      $("teacherEbookReader").scrollIntoView({behavior:"smooth",block:"start"});
    }catch(err){window.alert(err.message||"Could not open this e-book.");}
    finally{b.disabled=false;b.textContent="Read here";}
  }
  function handleTeacherGrade3EbookAction(e){
    const b=e.target.closest("[data-teacher-grade3-ebook]");if(!b)return;
    const url=b.dataset.teacherGrade3Ebook;
    $("teacherGrade3EbookHeading").textContent=b.dataset.bookTitle||"Grade 3 e-book";
    const source=$("teacherGrade3EbookSource");
    source.href=url;
    source.textContent="Open official KEC book ↗";
    source.target="_blank";
    source.rel="noopener noreferrer";
    $("teacherGrade3EbookSubjects").querySelectorAll("[data-teacher-grade3-ebook]").forEach(x=>{x.classList.toggle("btn-primary",x===b);x.classList.toggle("btn-quiet",x!==b);});
  }

  async function uploadTeacherVideo(e){
    e.preventDefault();
    const p=getProfile(),msg=$("teacherVideoMessage"),btn=$("teacherVideoBtn"),file=$("teacherVideoFile").files?.[0],classId=$("teacherVideoClass").value;
    if(!file||(!["video/mp4","application/mp4"].includes(file.type)&&!file.name.toLowerCase().endsWith(".mp4"))||file.size>200*1024*1024){msg.textContent="Choose an MP4 video no larger than 200 MB.";return;}
    if(!dashboardClasses.some(x=>x.id===classId)){msg.textContent="Choose one of your assigned classes.";return;}
    
    btn.disabled=true;btn.textContent="Uploading…";let path="",uploaded=false;
    const startedAt=Date.now();
    try{
      path=p.school_id+"/"+p.id+"/"+crypto.randomUUID()+".mp4";
      const {data:sessionData,error:sessionError}=await db.auth.getSession();
      if(sessionError)throw sessionError;
      const token=sessionData?.session?.access_token;
      if(!token)throw new Error("Your session has expired. Sign in again.");
      const upload=new Upload(file,{
        endpoint:"https://zbgefxsshxcaqnemijfq.supabase.co/storage/v1/upload/resumable",
        retryDelays:[0,1000,3000,5000,10000,20000],
        chunkSize:8*1024*1024,
        headers:{authorization:"Bearer "+token,apikey:"sb_publishable_lH8PGmgmhcoG-2s20wTPyw_zOrp3WIV"},
        metadata:{bucketName:"teacher-videos",objectName:path,contentType:"video/mp4",cacheControl:"3600"},
        uploadDataDuringCreation:true,
        removeFingerprintOnSuccess:true,
        onError(error){msg.textContent="Upload paused: "+(error.message||"network issue")+". Retrying may resume automatically.";},
        onProgress(bytesUploaded,bytesTotal){
          const percent=Math.min(100,Math.round(bytesUploaded/bytesTotal*100));
          const seconds=Math.max(1,(Date.now()-startedAt)/1000);
          const speed=(bytesUploaded/1024/1024/seconds).toFixed(1);
          msg.textContent="Uploading "+percent+"% · "+speed+" MB/s · "+(bytesUploaded/1024/1024).toFixed(1)+" of "+(bytesTotal/1024/1024).toFixed(1)+" MB";
        },
        onSuccess(){uploaded=true;}
      });
      const previous=await upload.findPreviousUploads();
      if(previous.length)upload.resumeFromPreviousUpload(previous[0]);
      await new Promise((resolve,reject)=>{upload.options.onSuccess=resolve;upload.options.onError=reject;upload.start();});
      const {error}=await db.from("learning_videos").insert({school_id:p.school_id,teacher_id:p.id,class_id:classId,title:$("teacherVideoTitle").value.trim(),subject:$("teacherVideoSubject").value.trim(),description:$("teacherVideoDescription").value.trim()||null,file_path:path,file_name:file.name,status:"published"});
      if(error)throw error;
      msg.textContent="Upload complete. Video published to the selected class.";e.target.reset();await loadTeacherVideos(p);
    }catch(err){
      if(path&&!uploaded)await db.storage.from("teacher-videos").remove([path]);
      msg.textContent=err.message||"Video upload failed. Check your connection and try again.";
    }finally{btn.disabled=false;btn.textContent="Upload and publish video";}
  }
  async function deleteTeacherVideo(e){
    const b=e.target.closest("[data-video-delete]");if(!b)return;const v=teacherVideos.find(x=>x.id===b.dataset.videoDelete);if(!v||!confirm("Remove this video lesson?"))return;
    const {error}=await db.from("learning_videos").delete().eq("id",v.id);if(error){alert(error.message);return;}await loadTeacherVideos();
  }


  async function loadTeacherActivity(p) {
    const host=$("teacherActivityContent"); if(!host)return;
    host.innerHTML='<p class="empty">Loading teacher activity…</p>';
    try {
      const [tr,cr,vr,hr,lr,ar,activityResult]=await Promise.all([
        db.from("profiles").select("id,full_name").eq("school_id",p.school_id).eq("role","teacher"),
        db.from("classes").select("id,name").eq("school_id",p.school_id),
        db.from("learning_videos").select("id,teacher_id,class_id,title,subject,file_name,file_path,status,created_at").eq("school_id",p.school_id).order("created_at",{ascending:false}).limit(200),
        db.from("homework").select("id,teacher_id,class_id,title,subject,due_date,status,created_at").eq("school_id",p.school_id).order("created_at",{ascending:false}).limit(200),
        db.from("teacher_lesson_plans").select("id,teacher_id,class_id,lesson_date,start_time,end_time,topic,notes,created_at").eq("school_id",p.school_id).order("created_at",{ascending:false}).limit(200),
        db.from("assessment_results").select("id,student_id,assessment_name,score,max_score,assessment_date,created_at,entered_by").eq("school_id",p.school_id).order("assessment_date",{ascending:false}).limit(200),
        db.from("school_activity_logs").select("id,actor_id,actor_role,action,target_type,target_label,occurred_at").eq("school_id",p.school_id).order("occurred_at",{ascending:false}).limit(250)
      ]);
      for(const r of [tr,cr,vr,hr,lr,ar,activityResult])if(r.error)throw r.error;
      const tm=Object.fromEntries((tr.data||[]).map(x=>[x.id,x.full_name]));
      const cm=Object.fromEntries((cr.data||[]).map(x=>[x.id,x.name]));
      const teachers=tr.data||[],videos=vr.data||[],homework=hr.data||[],lessons=lr.data||[],assessments=ar.data||[];
      const fmt=v=>v?new Date(v).toLocaleString():"—";
      const card=(type,title,tid,cid,date,detail,link="")=>'<article class="teacher-activity-item"><div class="teacher-activity-top"><span class="teacher-activity-kind">'+esc(type)+'</span><small>'+esc(fmt(date))+'</small></div><strong>'+esc(title||"Untitled")+'</strong><p><b>'+esc(tm[tid]||"Teacher")+'</b> · '+esc(cm[cid]||"Class not specified")+'</p><p>'+esc(detail||"")+'</p>'+(link?'<a href="'+esc(link)+'" target="_blank" rel="noopener">Open uploaded video</a>':"")+'</article>';
      const vhtml=await Promise.all(videos.map(async v=>{let url="";if(v.file_path){const r=await db.storage.from("teacher-videos").createSignedUrl(v.file_path,3600);url=r.data?.signedUrl||"";}return card("VIDEO UPLOAD",v.title,v.teacher_id,v.class_id,v.created_at,(v.subject||"")+(v.file_name?" · "+v.file_name:"")+" · "+(v.status||""),url);}));
      const hhtml=homework.map(v=>card("HOMEWORK / ASSIGNMENT",v.title,v.teacher_id,v.class_id,v.created_at,(v.subject||"")+" · "+(v.status==="published"?"Published to students":"Draft")+" · Due "+(v.due_date||"—"))).join("");
      const lhtml=lessons.map(v=>card("LESSON PLAN",v.topic||"Planned lesson",v.teacher_id,v.class_id,v.created_at,(v.lesson_date||"")+" · "+(v.start_time||"").slice(0,5)+"–"+(v.end_time||"").slice(0,5)+" · "+(v.notes||""))).join("");
      const ahtml=assessments.map(v=>card("ASSESSMENT RESULT",v.assessment_name,v.entered_by,null,v.created_at,"Score "+v.score+" / "+v.max_score+" · "+(v.assessment_date||""))).join("");
      $("teacherActivityStats").innerHTML=[["Teachers",teachers.length],["Videos uploaded",videos.length],["Homework / assignments",homework.length],["Assessments",assessments.length]].map(([a,b])=>'<div class="teacher-stat"><span>'+a+'</span><strong>'+b+'</strong></div>').join("");
      const total=videos.length+homework.length+lessons.length+assessments.length;
      $("teacherActivityCount").textContent=total+" recorded items";
      host.innerHTML=[["Videos uploaded to students",vhtml.join("")],["Homework and assignments",hhtml],["Lesson plans",lhtml],["Assessment activity",ahtml]].map(([t,html])=>'<section class="teacher-activity-section"><h3>'+t+'</h3>'+(html?'<div class="teacher-activity-list">'+html+'</div>':'<p class="empty">No records yet.</p>')+'</section>').join("");
      const people=Object.fromEntries((tr.data||[]).map(x=>[x.id,{name:x.full_name,role:"Teacher"}]));
      const studentsResult=await db.from("profiles").select("id,full_name").eq("school_id",p.school_id).eq("role","student");
      if(studentsResult.error)throw studentsResult.error;
      for(const s of studentsResult.data||[])people[s.id]={name:s.full_name,role:"Student"};
      const logs=activityResult.data||[];
      const logHost=$("schoolActivityLogContent");
      if(logHost)logHost.innerHTML=logs.length?'<table><thead><tr><th>Time</th><th>Person</th><th>Role</th><th>Activity</th><th>Item</th></tr></thead><tbody>'+logs.map(x=>{const person=people[x.actor_id]||{};return '<tr><td>'+esc(fmt(x.occurred_at))+'</td><td>'+esc(person.name||"School user")+'</td><td>'+esc(x.actor_role)+'</td><td>'+esc(x.action.replaceAll("_"," "))+'</td><td>'+esc(x.target_label)+'</td></tr>';}).join("")+'</tbody></table>':'<p class="empty">No student or teacher activity has been recorded yet. New activity will appear here as users open resources and interact with their dashboards.</p>';
      const studentCount=logs.filter(x=>x.actor_role==="student").length,teacherCount=logs.filter(x=>x.actor_role==="teacher").length;
      $("teacherActivityStats").innerHTML += '<div class="teacher-stat"><span>Student actions logged</span><strong>'+studentCount+'</strong></div><div class="teacher-stat"><span>Teacher actions logged</span><strong>'+teacherCount+'</strong></div>';
      $("teacherActivityCount").textContent=(total+logs.length)+" content and activity records";
    } catch(e){host.innerHTML='<p class="empty">Could not load teacher activity: '+esc(e.message||"Please try again.")+'</p>';}
  }

  return { load };
}
