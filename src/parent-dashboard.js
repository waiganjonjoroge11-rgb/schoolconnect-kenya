export function initParentDashboard({ db, getProfile }) {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));

  async function load() {
    const profile = getProfile();
    const childrenHost = $("parentChildrenContent");
    const resultsHost = $("parentAssessmentContent");
    const summaryHost = $("parentSummaryCards");
    if (!profile || profile.role !== "parent") return;
    if (summaryHost) summaryHost.innerHTML = '<div class="stat-card"><small>Linked children</small><strong>…</strong></div><div class="stat-card"><small>Assessments</small><strong>…</strong></div><div class="stat-card"><small>Total fee balance</small><strong>…</strong></div>';
    childrenHost.innerHTML = '<p class="empty">Loading your linked children…</p>';
    resultsHost.innerHTML = '<p class="empty">Loading assessment results…</p>';
    try {
      const { data: links, error: linkError } = await db
        .from("student_guardians")
        .select("student_id,relationship,is_primary")
        .eq("parent_id", profile.id);
      if (linkError) throw linkError;
      const studentIds = [...new Set((links || []).map(link => link.student_id).filter(Boolean))];
      if (!studentIds.length) {
        if (summaryHost) summaryHost.innerHTML = '<div class="stat-card"><small>Linked children</small><strong>0</strong></div><div class="stat-card"><small>Assessments</small><strong>0</strong></div><div class="stat-card"><small>Total fee balance</small><strong>—</strong></div>';
        childrenHost.innerHTML = '<p class="empty">No children are linked to this parent account yet. Ask the school to register this email as a parent or guardian.</p>';
        resultsHost.innerHTML = '<p class="empty">Assessment results will appear here after the school links your child and the teacher records results.</p>';
        return;
      }
      const { data: children, error: childError } = await db
        .from("students")
        .select("id,full_name,admission_no,class_id,school_id,active,photo_url")
        .in("id", studentIds)
        .eq("active", true)
        .order("full_name");
      if (childError) throw childError;
      const learners = children || [];
      if (!learners.length) {
        if (summaryHost) summaryHost.innerHTML = '<div class="stat-card"><small>Linked children</small><strong>0</strong></div><div class="stat-card"><small>Assessments</small><strong>0</strong></div><div class="stat-card"><small>Total fee balance</small><strong>—</strong></div>';
        childrenHost.innerHTML = '<p class="empty">Your linked children do not currently have active student records.</p>';
        resultsHost.innerHTML = '<p class="empty">No assessment results available.</p>';
        return;
      }
      const classIds = [...new Set(learners.map(student => student.class_id).filter(Boolean))];
      let classMap = {};
      if (classIds.length) {
        const { data: classes, error } = await db.from("classes").select("id,name").in("id", classIds);
        if (error) throw error;
        classMap = Object.fromEntries((classes || []).map(item => [item.id, item.name]));
      }
      const relationshipMap = Object.fromEntries((links || []).map(link => [link.student_id, link.relationship]));
      const photoUrls = await Promise.all(learners.map(async student => {
        if (!student.photo_url) return "";
        const { data } = await db.storage.from("student-photos").createSignedUrl(student.photo_url, 3600);
        return data?.signedUrl || "";
      }));
      childrenHost.innerHTML = learners.map((student, index) =>
        '<article class="teacher-learner">' +
        (photoUrls[index] ? '<img class="student-thumb" src="' + esc(photoUrls[index]) + '" alt="' + esc(student.full_name) + '">' : '<span class="student-thumb student-placeholder">SC</span>') +
        '<div><strong>' + esc(student.full_name) + '</strong><small>Admission: ' + esc(student.admission_no || "—") +
        ' · Class: ' + esc(classMap[student.class_id] || "Not assigned") +
        (relationshipMap[student.id] ? ' · ' + esc(relationshipMap[student.id]) : '') +
        '</small></div></article>'
      ).join("");

      const { data: invoices, error: invoiceError } = await db.from("fee_invoices")
        .select("id,student_id,amount_due").in("student_id", learners.map(student => student.id));
      if (invoiceError) throw invoiceError;
      const invoiceRows = invoices || [];
      const invoiceIds = invoiceRows.map(invoice => invoice.id);
      let paidByInvoice = {};
      if (invoiceIds.length) {
        const { data: payments, error: paymentError } = await db.from("fee_payments")
          .select("invoice_id,amount").in("invoice_id", invoiceIds).eq("status", "verified");
        if (paymentError) throw paymentError;
        (payments || []).forEach(payment => {
          paidByInvoice[payment.invoice_id] = (paidByInvoice[payment.invoice_id] || 0) + Number(payment.amount || 0);
        });
      }
      const totalDue = invoiceRows.reduce((sum, invoice) => sum + Number(invoice.amount_due || 0), 0);
      const totalPaid = invoiceRows.reduce((sum, invoice) => sum + Number(paidByInvoice[invoice.id] || 0), 0);
      const balance = Math.max(0, totalDue - totalPaid);
      
      const { data: results, error: resultError } = await db
        .from("assessment_results")
        .select("id,student_id,subject_id,assessment_name,score,max_score,assessment_date")
        .in("student_id", learners.map(student => student.id))
        .order("assessment_date", { ascending: false })
        .limit(500);
      if (resultError) throw resultError;
      const rows = results || [];
      const subjectIds = [...new Set(rows.map(row => row.subject_id).filter(Boolean))];
      let subjectMap = {};
      if (subjectIds.length) {
        const { data: subjects, error } = await db.from("subjects").select("id,name").in("id", subjectIds);
        if (error) throw error;
        subjectMap = Object.fromEntries((subjects || []).map(subject => [subject.id, subject.name]));
      }
      const studentMap = Object.fromEntries(learners.map(student => [student.id, student]));
      if (summaryHost) summaryHost.innerHTML = '<div class="stat-card"><small>Linked children</small><strong>' + learners.length + '</strong></div><div class="stat-card"><small>Assessments</small><strong>' + rows.length + '</strong></div><div class="stat-card"><small>Total fee balance</small><strong class="' + (balance > 0 ? 'fee-balance-outstanding' : 'fee-balance-cleared') + '">KSh ' + balance.toLocaleString("en-KE", { maximumFractionDigits: 2 }) + '</strong></div>';
      resultsHost.innerHTML = rows.length
        ? '<table><thead><tr><th>Date</th><th>Child</th><th>Assessment</th><th>Subject</th><th>Score</th><th>Percentage</th></tr></thead><tbody>' +
          rows.map(row => {
            const student = studentMap[row.student_id];
            const percentage = row.max_score > 0 ? (Number(row.score) / Number(row.max_score) * 100) : 0;
            return '<tr><td>' + esc(row.assessment_date) + '</td><td><b>' + esc(student?.full_name || "Child") +
              '</b></td><td>' + esc(row.assessment_name) + '</td><td>' + esc(subjectMap[row.subject_id] || "General") +
              '</td><td>' + esc(row.score) + ' / ' + esc(row.max_score) + '</td><td>' + percentage.toFixed(1) + '%</td></tr>';
          }).join("") + '</tbody></table><p class="muted form-help">Showing ' + rows.length + ' assessment result(s) for your linked children.</p>'
        : '<p class="empty">No assessment results have been recorded for your linked children yet.</p>';
    } catch (error) {
      if (summaryHost) summaryHost.innerHTML = '<div class="stat-card"><small>Parent dashboard</small><strong>Unable to load</strong></div>';
      childrenHost.innerHTML = '<p class="empty">Could not load linked children: ' + esc(error.message) + '</p>';
      resultsHost.innerHTML = '<p class="empty">Could not load assessment results: ' + esc(error.message) + '</p>';
    }
  }
  return { load };
}
