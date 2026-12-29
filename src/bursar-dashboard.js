export function initBursarDashboard({ db, getProfile }) {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const kes = value => Number(value || 0).toLocaleString("en-KE", { style:"currency", currency:"KES", maximumFractionDigits:2 });
  const date = value => value ? new Date(value).toLocaleString("en-KE", { dateStyle:"medium", timeStyle:"short" }) : "—";
  let busy = false;

  $("bursarRefreshBtn")?.addEventListener("click", load);
  $("bursarCreateInvoiceBtn")?.addEventListener("click", () => openFeeWorkspace("invoice"));
  $("bursarRecordPaymentBtn")?.addEventListener("click", () => openFeeWorkspace("payment"));
  $("bursarPendingPayments")?.addEventListener("click", handlePaymentAction);
  $("bursarAccountForm")?.addEventListener("submit", createBursarAccount);
  $("bursarAccountsRefreshBtn")?.addEventListener("click", loadBursarAccounts);

  function openFeeWorkspace(section) {
    const profile = getProfile();
    if (!["bursar","school_admin"].includes(profile?.role)) return;
    const feesTab = document.querySelector('[data-panel="fees"]');
    feesTab?.click();
    const target = section === "payment" ? $("feePaymentForm") : $("feeInvoiceForm");
    target?.scrollIntoView({ behavior:"smooth", block:"start" });
  }

  async function load() {
    const profile = getProfile();
    if (!profile || !["bursar","school_admin"].includes(profile.role) || !profile.school_id) return;
    if (busy) return;
    busy = true;
    $("bursarMessage").textContent = "";
    const canManageAccounts = profile.role === "school_admin" || (profile.role === "super_admin" && !!profile.school_id);
    $("bursarAccountTools")?.classList.toggle("hidden", !canManageAccounts);
    if (canManageAccounts) await loadBursarAccounts();
    $("bursarPendingPayments").innerHTML = '<p class="empty">Loading submitted payments…</p>';
    $("bursarRecentPayments").innerHTML = '<p class="empty">Loading payment records…</p>';
    $("bursarOutstanding").innerHTML = '<p class="empty">Calculating balances…</p>';
    try {
      const [invoiceResult, paymentResult, studentResult] = await Promise.all([
        db.from("fee_invoices").select("id,student_id,invoice_number,term,academic_year,amount_due,due_date,created_at").eq("school_id", profile.school_id).order("created_at", { ascending:false }).limit(1000),
        db.from("fee_payments").select("id,student_id,invoice_id,amount,payment_method,transaction_reference,receipt_url,status,created_at,verified_at").eq("school_id", profile.school_id).order("created_at", { ascending:false }).limit(1000),
        db.from("students").select("id,full_name,admission_no,class_id").eq("school_id", profile.school_id).eq("active", true).order("full_name").limit(1000)
      ]);
      if (invoiceResult.error) throw invoiceResult.error;
      if (paymentResult.error) throw paymentResult.error;
      if (studentResult.error) throw studentResult.error;
      const invoices = invoiceResult.data || [], payments = paymentResult.data || [], students = studentResult.data || [];
      const studentMap = Object.fromEntries(students.map(s => [s.id, s]));
      const invoiceMap = Object.fromEntries(invoices.map(i => [i.id, i]));
      const paidByInvoice = {};
      for (const payment of payments) {
        if (payment.status === "verified" && payment.invoice_id) paidByInvoice[payment.invoice_id] = (paidByInvoice[payment.invoice_id] || 0) + Number(payment.amount || 0);
      }
      const invoiced = invoices.reduce((sum, i) => sum + Number(i.amount_due || 0), 0);
      const collected = payments.filter(p => p.status === "verified").reduce((sum, p) => sum + Number(p.amount || 0), 0);
      const outstanding = invoices.reduce((sum, i) => sum + Math.max(0, Number(i.amount_due || 0) - Number(paidByInvoice[i.id] || 0)), 0);
      const pending = payments.filter(p => p.status === "submitted");
      $("bursarSummaryCards").innerHTML = [
        ["Total invoiced", kes(invoiced)],
        ["Payments received", kes(collected)],
        ["Outstanding balance", kes(outstanding)],
        ["Awaiting verification", String(pending.length)]
      ].map(([label, value]) => '<div class="stat-card"><small>'+label+'</small><strong>'+esc(value)+'</strong></div>').join("");

      $("bursarPendingPayments").innerHTML = pending.length ? '<table><thead><tr><th>Student</th><th>Invoice</th><th>Amount</th><th>Method / reference</th><th>Submitted</th><th>Receipt</th><th>Action</th></tr></thead><tbody>' +
        pending.map(p => {
          const s = studentMap[p.student_id], inv = invoiceMap[p.invoice_id];
          return '<tr><td><b>'+esc(s?.full_name || "Student")+'</b><br><small>'+esc(s?.admission_no || "")+'</small></td><td>'+esc(inv?.invoice_number || "—")+'</td><td><b>'+kes(p.amount)+'</b></td><td>'+esc(p.payment_method || "—")+'<br><small>'+esc(p.transaction_reference || "No reference")+'</small></td><td>'+date(p.created_at)+'</td><td>'+(p.receipt_url?'<a class="bursar-receipt" href="'+esc(p.receipt_url)+'" target="_blank" rel="noopener noreferrer">View receipt</a>':"—")+'</td><td><div class="bursar-actions"><button class="btn btn-primary" type="button" data-payment-action="verify" data-payment-id="'+esc(p.id)+'">Verify</button><button class="btn btn-quiet" type="button" data-payment-action="reject" data-payment-id="'+esc(p.id)+'">Reject</button></div></td></tr>';
        }).join("") + '</tbody></table>' : '<p class="empty">No parent-submitted payments are waiting for verification.</p>';

      $("bursarRecentPayments").innerHTML = payments.length ? '<table><thead><tr><th>Date</th><th>Student</th><th>Invoice</th><th>Method</th><th>Reference</th><th>Amount</th><th>Status</th></tr></thead><tbody>' +
        payments.slice(0,100).map(p => {
          const s = studentMap[p.student_id], inv = invoiceMap[p.invoice_id];
          return '<tr><td>'+date(p.created_at)+'</td><td>'+esc(s?.full_name || "Student")+'</td><td>'+esc(inv?.invoice_number || "—")+'</td><td>'+esc(p.payment_method || "—")+'</td><td>'+esc(p.transaction_reference || "—")+'</td><td>'+kes(p.amount)+'</td><td><span class="bursar-status '+esc(p.status)+'">'+esc(p.status)+'</span></td></tr>';
        }).join("") + '</tbody></table>' : '<p class="empty">No payment records have been recorded yet.</p>';

      const invoiceBalances = invoices.map(inv => {
        const student = studentMap[inv.student_id];
        const due = Number(inv.amount_due || 0);
        const paid = Number(paidByInvoice[inv.id] || 0);
        const balance = Math.max(0, due-paid);
        const status = balance <= 0 ? "PAID" : paid > 0 ? "PART PAID" : "UNPAID";
        return { invoice:inv, student, due, paid, balance, status };
      }).sort((a,b) => b.balance-a.balance || String(b.invoice.created_at || "").localeCompare(String(a.invoice.created_at || "")));
      $("bursarOutstanding").innerHTML = invoiceBalances.length ? '<table><thead><tr><th>Student</th><th>Admission no.</th><th>Invoice</th><th>Due</th><th>Paid</th><th>Balance</th><th>Payment status</th></tr></thead><tbody>' +
        invoiceBalances.slice(0,500).map(x => '<tr><td><b>'+esc(x.student?.full_name || "Student")+'</b></td><td>'+esc(x.student?.admission_no || "—")+'</td><td>'+esc(x.invoice.invoice_number || "—")+'</td><td>'+kes(x.due)+'</td><td>'+kes(x.paid)+'</td><td><b>'+kes(x.balance)+'</b></td><td><span class="bursar-status '+(x.status === "PAID" ? "verified" : x.status === "PART PAID" ? "submitted" : "rejected")+'">'+x.status+'</span></td></tr>').join("") + '</tbody></table>' : '<p class="empty">No invoices have been issued yet. Use Create invoice to add a student invoice.</p>';
    } catch (error) {
      $("bursarMessage").textContent = "Could not load bursar records: " + (error?.message || "Please try again.");
      $("bursarPendingPayments").innerHTML = '<p class="empty">Finance records could not be loaded. Check your school access and refresh.</p>';
      console.error("Bursar dashboard load failed:", error);
    } finally {
      busy = false;
    }
  }

  async function loadBursarAccounts() {
    const profile = getProfile(), host = $("bursarAccountsContent");
    if (!host || !profile?.school_id || !(profile.role === "school_admin" || (profile.role === "super_admin" && !!profile.school_id))) return;
    host.innerHTML = '<p class="empty">Loading registered bursars…</p>';
    const { data, error } = await db.from("profiles").select("id,full_name,email,phone,active,created_at").eq("school_id", profile.school_id).eq("role", "bursar").order("full_name");
    if (error) { host.innerHTML = '<p class="empty">Could not load bursar accounts: '+esc(error.message)+'</p>'; return; }
    const rows = data || [];
    if (!rows.length) { host.innerHTML = '<p class="empty">No bursar accounts have been created for this school yet.</p>'; return; }
    const {data:details,error:detailsError}=await db.from("bursar_private_details").select("bursar_id,home_address,next_of_kin_name,next_of_kin_relationship,next_of_kin_phone,photo_path,id_front_path,id_back_path").eq("school_id",profile.school_id).in("bursar_id",rows.map(x=>x.id));
    if(detailsError){host.innerHTML='<p class="empty">Bursar accounts loaded, but confidential staff details could not be opened: '+esc(detailsError.message)+'</p>';return;}
    const detailMap=Object.fromEntries((details||[]).map(x=>[x.bursar_id,x]));
    const signed=async path=>{if(!path)return "";const {data,error}=await db.storage.from("bursar-private-documents").createSignedUrl(path,60);return error?"":data?.signedUrl||"";};
    const htmlRows=await Promise.all(rows.map(async x=>{
      const d=detailMap[x.id]||{};
      const [photo,front,back]=await Promise.all([signed(d.photo_path),signed(d.id_front_path),signed(d.id_back_path)]);
      return '<tr><td><b>'+esc(x.full_name||"Bursar")+'</b>'+(photo?'<br><a href="'+esc(photo)+'" target="_blank" rel="noopener noreferrer">View photo</a>':'')+'</td><td>'+esc(x.email||"—")+'</td><td>'+esc(x.phone||"—")+'</td><td>'+esc(d.home_address||"—")+'</td><td>'+esc(d.next_of_kin_name||"—")+'<br><small>'+esc(d.next_of_kin_relationship||"")+' · '+esc(d.next_of_kin_phone||"")+'</small></td><td>'+(front?'<a href="'+esc(front)+'" target="_blank" rel="noopener noreferrer">ID front</a>':"—")+' · '+(back?'<a href="'+esc(back)+'" target="_blank" rel="noopener noreferrer">ID back</a>':"—")+'</td><td><span class="bursar-status '+(x.active?"verified":"rejected")+'">'+(x.active?"Active":"Inactive")+'</span></td></tr>';
    }));
    host.innerHTML='<table><thead><tr><th>Bursar / photo</th><th>Email</th><th>Phone</th><th>Home address</th><th>Next of kin</th><th>National ID</th><th>Account</th></tr></thead><tbody>'+htmlRows.join("")+'</tbody></table>';
  }

  async function createBursarAccount(event) {
    event.preventDefault();
    const profile = getProfile(), form = $("bursarAccountForm"), button = $("createBursarAccountBtn"), msg = $("bursarAccountMessage");
    if (!profile?.school_id || !(profile.role === "school_admin" || (profile.role === "super_admin" && !!profile.school_id))) {
      msg.textContent = "Only school management can create bursar accounts."; return;
    }
    const full_name = $("bursarAccountName").value.trim();
    const email = $("bursarAccountEmail").value.trim().toLowerCase();
    const password = $("bursarAccountPassword").value;
    const phone = $("bursarAccountPhone").value.trim();
    const home_address = $("bursarHomeAddress").value.trim();
    const next_of_kin_name = $("bursarNextOfKinName").value.trim();
    const next_of_kin_relationship = $("bursarNextOfKinRelationship").value.trim();
    const next_of_kin_phone = $("bursarNextOfKinPhone").value.trim();
    const photo = $("bursarAccountPhoto").files?.[0];
    const idFront = $("bursarIdFront").files?.[0];
    const idBack = $("bursarIdBack").files?.[0];
    const allowed = ["image/jpeg","image/png","image/webp","application/pdf"];
    const validFile = file => !!file && file.size <= 10*1024*1024 && allowed.includes(file.type);
    if (!full_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || password.length > 72) {
      msg.textContent = "Enter a full name, valid email and password of at least 8 characters."; return;
    }
    if (!home_address || !next_of_kin_name || !next_of_kin_relationship || !next_of_kin_phone || !validFile(photo) || !photo.type.startsWith("image/") || !validFile(idFront) || !validFile(idBack)) {
      msg.textContent = "Complete the home and next-of-kin details and upload a clear photo plus both ID sides (max 10 MB each)."; return;
    }
    button.disabled = true; msg.textContent = "Uploading bursar photo and ID documents securely…";
    const uploaded = [];
    try {
      const folder = profile.school_id + "/" + crypto.randomUUID();
      const uploadPrivate = async (file, label) => {
        const ext = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
        const path = folder + "/" + label + "." + ext;
        const { error } = await db.storage.from("bursar-private-documents").upload(path,file,{upsert:false,contentType:file.type});
        if (error) throw error;
        uploaded.push(path);
        return path;
      };
      const [photo_path,id_front_path,id_back_path] = await Promise.all([
        uploadPrivate(photo,"passport-photo"),
        uploadPrivate(idFront,"national-id-front"),
        uploadPrivate(idBack,"national-id-back")
      ]);
      msg.textContent = "Saving bursar login and confidential staff details…";
      const { data, error } = await db.functions.invoke("school-create-bursar", {
        body: { school_id:profile.school_id, full_name, email, password, phone, home_address, next_of_kin_name, next_of_kin_relationship, next_of_kin_phone, photo_path, id_front_path, id_back_path }
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      form.reset();
      msg.textContent = "Bursar account created. Photo, both ID sides, home address and next-of-kin details were saved securely.";
      await loadBursarAccounts();
    } catch (error) {
      if (uploaded.length) await db.storage.from("bursar-private-documents").remove(uploaded).catch(()=>{});
      msg.textContent = error?.message || "Could not create bursar account.";
    } finally { button.disabled = false; }
  }

  async function handlePaymentAction(event) {
    const button = event.target.closest("[data-payment-action]");
    if (!button) return;
    const profile = getProfile();
    if (!["bursar","school_admin"].includes(profile?.role) || !profile.school_id) return;
    const action = button.dataset.paymentAction;
    const id = button.dataset.paymentId;
    if (!id || !["verify","reject"].includes(action)) return;
    if (action === "reject" && !window.confirm("Reject this submitted payment? The parent will need to contact the school if they believe this is incorrect.")) return;
    button.disabled = true;
    $("bursarMessage").textContent = action === "verify" ? "Verifying payment…" : "Rejecting payment…";
    const update = {
      status: action === "verify" ? "verified" : "rejected",
      verified_by: profile.id,
      verified_at: new Date().toISOString()
    };
    const { error } = await db.from("fee_payments").update(update).eq("id", id).eq("school_id", profile.school_id).eq("status", "submitted");
    if (error) {
      button.disabled = false;
      $("bursarMessage").textContent = "Could not update payment: " + error.message;
      return;
    }
    $("bursarMessage").textContent = action === "verify" ? "Payment verified. Student balance has been recalculated." : "Payment rejected.";
    await load();
  }

  return { load };
}
