export function initParentDashboard({ db, getProfile }) {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
  let parentCbcBooks = [];
  const parentBooksHost = $("parentCbcBooksContent");
  parentBooksHost?.addEventListener("click", async event => {
    const read = event.target.closest("[data-parent-cbc-read]");
    const download = event.target.closest("[data-parent-cbc-download]");
    const book = parentCbcBooks.find(item => item.id === (read?.dataset.parentCbcRead || download?.dataset.parentCbcDownload));
    if (!book) return;
    try {
      const { data, error } = await db.storage.from("school-library").createSignedUrl(book.file_path, 3600, { download: !!download });
      if (error) throw error;
      if (!data?.signedUrl) throw new Error("Could not create a secure book link. Please try again.");
      if (read) {
        $("parentCbcBookTitle").textContent = book.title;
        $("parentCbcBookFrame").src = data.signedUrl;
        $("parentCbcBookReader").classList.remove("hidden");
        $("parentCbcBookReader").scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        const link = document.createElement("a");
        link.href = data.signedUrl;
        link.download = book.file_name || "school-book.pdf";
        link.click();
      }
    } catch (error) {
      window.alert(error.message || "Could not open this e-book.");
    }
  });
  $("parentCbcBookClose")?.addEventListener("click", () => {
    $("parentCbcBookFrame").src = "";
    $("parentCbcBookReader").classList.add("hidden");
  });


  async function load() {
    const profile = getProfile();
    const childrenHost = $("parentChildrenContent");
    const resultsHost = $("parentAssessmentContent");
    const summaryHost = $("parentSummaryCards");
    const invoicesHost = $("parentInvoicesContent");
    if (!profile || profile.role !== "parent") return;
    if (summaryHost) summaryHost.innerHTML = '<div class="stat-card"><small>Linked children</small><strong>…</strong></div><div class="stat-card"><small>Assessments</small><strong>…</strong></div><div class="stat-card"><small>Total fee balance</small><strong>…</strong></div>';
    childrenHost.innerHTML = '<p class="empty">Loading your linked children…</p>';
    resultsHost.innerHTML = '<p class="empty">Loading assessment results…</p>';
    if (invoicesHost) invoicesHost.innerHTML = '<p class="empty">Loading your children’s invoices…</p>';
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
        if (parentBooksHost) parentBooksHost.innerHTML = '<p class="empty">Link a child to your account to access their school e-books.</p>';
        resultsHost.innerHTML = '<p class="empty">Assessment results will appear here after the school links your child and the teacher records results.</p>';
        if (invoicesHost) invoicesHost.innerHTML = '<p class="empty">No child invoices are available until the school links a child to your account.</p>';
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
        if (parentBooksHost) parentBooksHost.innerHTML = '<p class="empty">No active linked children are available for school e-book access.</p>';
        resultsHost.innerHTML = '<p class="empty">No assessment results available.</p>';
        if (invoicesHost) invoicesHost.innerHTML = '<p class="empty">No active linked children to show invoices for.</p>';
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
      if (parentBooksHost) {
        parentBooksHost.innerHTML = '<p class="empty">Loading school e-books…</p>';
        const schoolIds = [...new Set(learners.map(student => student.school_id).filter(Boolean))];
        const childClassIds = new Set(learners.map(student => student.class_id).filter(Boolean));
        const { data: schoolBooks, error: schoolBooksError } = schoolIds.length
          ? await db.from("learning_resources").select("id,school_id,title,subject,description,file_path,file_name,class_id,created_at").in("school_id", schoolIds).order("created_at", { ascending: false }).limit(500)
          : { data: [], error: null };
        if (schoolBooksError) {
          parentBooksHost.innerHTML = '<p class="empty">School e-books are unavailable right now: ' + esc(schoolBooksError.message) + '</p>';
        } else {
          parentCbcBooks = (schoolBooks || []).filter(book => !book.class_id || childClassIds.has(book.class_id));
          parentBooksHost.innerHTML = parentCbcBooks.length
            ? parentCbcBooks.map(book => '<article class="student-book"><div><b>' + esc(book.title) + '</b><small>' + esc(book.subject || "General") + ' · ' + esc(book.file_name || "PDF book") + '</small>' + (book.description ? '<p>' + esc(book.description) + '</p>' : '') + '</div><button type="button" class="btn btn-primary" data-parent-cbc-read="' + esc(book.id) + '">Read here</button> <button type="button" class="btn btn-quiet" data-parent-cbc-download="' + esc(book.id) + '">Download</button></article>').join("")
            : '<p class="empty">No school PDF books have been shared with your children’s classes yet.</p>';
        }
      }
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

      const paymentHost=$("parentSchoolPaymentInfo");
      if(paymentHost){
        const {data:schoolRows,error:schoolError}=await db.rpc("schoolconnect_parent_payment_details");
        if(schoolError) paymentHost.innerHTML='<p class="empty">School payment information is currently unavailable.</p>';
        else paymentHost.innerHTML=(schoolRows||[]).length?(schoolRows||[]).map(school=>
          '<article class="feed-item"><h4>'+esc(school.name||"School")+'</h4>'+
          (school.payment_method?'<p><b>Method:</b> '+esc(school.payment_method)+'</p>':'<p class="empty">The school has not set a payment method yet.</p>')+
          (school.payment_account_name?'<p><b>Account name:</b> '+esc(school.payment_account_name)+'</p>':'')+
          (school.payment_account_number?'<p><b>'+(school.payment_method==="M-Pesa PayBill"?"PayBill number":school.payment_method==="M-Pesa Till Number"?"Till number":"Payment number")+'</b> '+esc(school.payment_account_number)+'</p>':'')+
          (school.payment_method==="M-Pesa PayBill"&&school.payment_account_reference?'<p><b>PayBill account number / reference:</b> '+esc(school.payment_account_reference)+'</p>':'')+
          (school.payment_instructions?'<p><b>Instructions:</b><br>'+esc(school.payment_instructions).replace(/\\n/g,"<br>")+'</p>':'')+
          '</article>'
        ).join(""):'<p class="empty">No school payment details are available yet.</p>';
      }

      const { data: invoices, error: invoiceError } = await db.from("fee_invoices")
        .select("id,student_id,invoice_number,term,academic_year,amount_due,due_date,description").in("student_id", learners.map(student => student.id)).order("created_at", { ascending: false });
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
      const money = value => "KSh " + Number(value || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (invoicesHost) {
        invoicesHost.innerHTML = invoiceRows.length
          ? '<table><thead><tr><th>Invoice</th><th>Child</th><th>Term / year</th><th>Amount due</th><th>Paid</th><th>Balance</th><th>Due date</th><th>Status</th></tr></thead><tbody>' +
            invoiceRows.map(invoice => {
              const student = learners.find(item => item.id === invoice.student_id);
              const due = Number(invoice.amount_due || 0);
              const paid = Number(paidByInvoice[invoice.id] || 0);
              const outstanding = Math.max(0, due - paid);
              const status = outstanding <= 0 ? '<span class="fee-balance-cleared">Cleared</span>' : paid > 0 ? '<span class="fee-balance-outstanding">Part-paid</span>' : '<span class="fee-balance-outstanding">Outstanding</span>';
              return '<tr><td><b>' + esc(invoice.invoice_number || "Invoice") + '</b>' + (invoice.description ? '<br><small>' + esc(invoice.description) + '</small>' : '') + '</td><td>' + esc(student?.full_name || "Child") + '</td><td>' + esc(invoice.term || "—") + ' ' + esc(invoice.academic_year || "") + '</td><td>' + money(due) + '</td><td>' + money(paid) + '</td><td><b class="' + (outstanding > 0 ? 'fee-balance-outstanding' : 'fee-balance-cleared') + '">' + money(outstanding) + '</b></td><td>' + esc(invoice.due_date || "—") + '</td><td>' + status + '</td></tr>';
            }).join("") + '</tbody></table><p class="muted form-help">Only verified payments reduce the displayed balance. Pending payments are not counted until the school verifies them.</p>'
          : '<p class="empty">The school has not issued any invoices for your linked children yet.</p>';
      }
      

      const classIdsForHomework=[...new Set(learners.map(student=>student.class_id).filter(Boolean))];
      const homeworkHost=$("parentHomeworkContent");
      let homeworkRows=[];
      if(classIdsForHomework.length){
        const {data:homework,error:homeworkError}=await db.from("homework").select("id,title,subject,instructions,due_date,class_id,teacher_id").in("class_id",classIdsForHomework).eq("school_id",learners[0].school_id).eq("status","published").order("due_date",{ascending:true}).limit(200);
        if(homeworkError)throw homeworkError;
        homeworkRows=homework||[];
      }
      if(homeworkHost){
        homeworkHost.innerHTML=homeworkRows.length?learners.map(student=>{
          const rows=homeworkRows.filter(x=>x.class_id===student.class_id);
          return '<section class="homework-child"><h4>'+esc(student.full_name)+' · '+esc(classMap[student.class_id]||"Class")+'</h4>'+
            (rows.length?rows.map(x=>'<article class="feed-item"><b>'+esc(x.title)+'</b><p><b>Subject:</b> '+esc(x.subject)+'</p><p>'+esc(x.instructions)+'</p><small>Due: '+esc(x.due_date)+'</small></article>').join(""):'<p class="empty">No published homework for this class.</p>')+'</section>';
        }).join(""):'<p class="empty">No published homework has been assigned to your children yet.</p>';
      }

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
