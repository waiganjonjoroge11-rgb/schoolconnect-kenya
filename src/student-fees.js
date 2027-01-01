export function initStudentFees({db,getProfile}) {
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const kes=v=>Number(v||0).toLocaleString("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:2});
 let students=[], invoices=[], parentInvoices=[], photoPreviewUrl=null, classes=[];
 $("studentForm")?.addEventListener("submit",saveStudent);
 $("classForm")?.addEventListener("submit",saveClass);
 $("addGrades1To12Btn")?.addEventListener("click",addGrades1To12);
 $("studentPhoto")?.addEventListener("change",previewSelectedPhoto);
 $("studentCancelBtn")?.addEventListener("click",resetStudent);
 $("studentRefreshBtn")?.addEventListener("click",loadStudents);
 $("studentsContent")?.addEventListener("click",editStudent);
 $("feeInvoiceForm")?.addEventListener("submit",createInvoice);
 $("generateInvoiceTextBtn")?.addEventListener("click",generateInvoiceText);
 $("feesContent")?.addEventListener("click",editInvoiceText);
 $("feePaymentForm")?.addEventListener("submit",recordPayment);
 $("parentPaymentForm")?.addEventListener("submit",submitParentPayment);
 $("schoolPaymentSettingsForm")?.addEventListener("submit",saveSchoolPaymentSettings);
 $("schoolPaymentMethod")?.addEventListener("change",togglePaymentReferenceField);

 async function load(){
  const p=getProfile();if(!p)return;
  const staff=["school_admin","bursar"].includes(p.role)||(p.role==="super_admin"&&!!p.school_id),parent=p.role==="parent";
  ["studentAdminTools","feeAdminTools"].forEach(id=>$(id)?.classList.toggle("hidden",!staff));
  $("studentForm")?.classList.toggle("hidden",!staff);
  $("classAdminTools")?.classList.toggle("hidden",!(p.role==="school_admin"||(p.role==="super_admin"&&!!p.school_id)));
  $("feeInvoiceForm")?.classList.toggle("hidden",!staff);
  $("feePaymentForm")?.classList.toggle("hidden",!staff);
  $("parentPaymentForm")?.classList.toggle("hidden",!parent);
  $("schoolPaymentSettings")?.classList.toggle("hidden",!(p.role==="school_admin"||(p.role==="super_admin"&&!!p.school_id)));
  if(p.school_id) await loadSchoolPaymentSettings();
  if(parent){ await loadFees(); return; }
  await loadStudents();
  await loadFees();
 }
 async function loadSchoolPaymentSettings(){
  const p=getProfile();if(!p?.school_id)return;
  const {data,error}=await db.from("schools").select("payment_method,payment_account_name,payment_account_number,payment_account_reference,payment_instructions").eq("id",p.school_id).maybeSingle();
  if(error){$("schoolPaymentSettingsMessage").textContent="Could not load payment settings: "+error.message;return;}
  $("schoolPaymentMethod").value=data?.payment_method||"";
  $("schoolPaymentAccountName").value=data?.payment_account_name||"";
  $("schoolPaymentAccountNumber").value=data?.payment_account_number||"";
  $("schoolPaymentAccountReference").value=data?.payment_account_reference||"";
  togglePaymentReferenceField();
  $("schoolPaymentInstructions").value=data?.payment_instructions||"";
 }
 function togglePaymentReferenceField(){
  const isPaybill=$("schoolPaymentMethod")?.value==="M-Pesa PayBill";
  $("schoolPaymentReferenceField")?.classList.toggle("hidden",!isPaybill);
  $("schoolPaymentAccountReference").required=isPaybill;
  $("schoolPaymentNumberLabel").textContent=isPaybill?"M-Pesa PayBill number":"Till / bank number";
  $("schoolPaymentAccountNumber").placeholder=isPaybill?"Enter the school PayBill number":"Enter payment number";
 }
 async function saveSchoolPaymentSettings(e){
  e.preventDefault();const p=getProfile(),btn=$("saveSchoolPaymentSettingsBtn"),msg=$("schoolPaymentSettingsMessage");
  if(!p?.school_id||!(p.role==="school_admin"||(p.role==="super_admin"&&!!p.school_id))){msg.textContent="Only school management can change payment instructions.";return;}
  const method=$("schoolPaymentMethod").value;
  const accountNumber=$("schoolPaymentAccountNumber").value.trim();
  const accountReference=$("schoolPaymentAccountReference").value.trim();
  if(!method){msg.textContent="Choose the school's payment method.";return;}
  if(method==="M-Pesa PayBill"&&(!accountNumber||!accountReference)){msg.textContent="Enter both the PayBill number and account number/reference.";return;}
  btn.disabled=true;msg.textContent="Saving payment method…";
  try{
   const payload={
    p_school_id:p.school_id,
    p_payment_method:method,
    p_payment_account_name:$("schoolPaymentAccountName").value.trim()||null,
    p_payment_account_number:accountNumber||null,
    p_payment_account_reference:method==="M-Pesa PayBill"?accountReference||null:null,
    p_payment_instructions:$("schoolPaymentInstructions").value.trim()||null
   };
   const {data,error}=await db.rpc("schoolconnect_save_school_payment_settings",payload);
   if(error)throw error;
   const saved=Array.isArray(data)?data[0]:data;
   if(!saved?.id||saved.id!==p.school_id||saved.payment_method!==method)throw new Error("The database did not confirm that these payment settings were saved. Please try again.");
   await loadSchoolPaymentSettings();
   msg.textContent="Payment method saved successfully. The saved details have been reloaded and will appear on parents' dashboards.";
  }catch(err){msg.textContent=err?.message||"Could not save school payment method.";}
  finally{btn.disabled=false;}
 }
 async function loadClasses(){
  const p=getProfile();if(!p?.school_id)return;
  const {data,error}=await db.from("classes").select("id,name,academic_year").eq("school_id",p.school_id).order("name");
  if(error)throw error;
  classes=data||[];
  const gradeNames=Array.from({length:12},(_,i)=>"Grade "+(i+1));
  const registeredGrades=new Set(classes.map(c=>String(c.name||"").trim().toLowerCase()));
  const gradeOptions=gradeNames.filter(name=>!registeredGrades.has(name.toLowerCase())).map(name=>'<option value="__grade__'+name+'">'+name+'</option>').join("");
  $("studentClass").innerHTML='<option value="">Select class (optional)</option>'+gradeOptions+classes.map(c=>'<option value="'+c.id+'">'+esc(c.name)+' · '+c.academic_year+'</option>').join("");
  const list=$("classesContent");
  if(list)list.innerHTML=classes.length?'<table><thead><tr><th>Class / grade</th><th>Academic year</th></tr></thead><tbody>'+classes.map(c=>'<tr><td>'+esc(c.name)+'</td><td>'+c.academic_year+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">No classes registered yet. Add your first class above.</p>';
 }
 async function saveClass(e){
  e.preventDefault();
  const p=getProfile(),form=$("classForm"),msg=$("classFormMessage"),btn=$("saveClassBtn");
  if(!p?.school_id||!(p.role==="school_admin"||(p.role==="super_admin"&&!!p.school_id))){msg.textContent="Only the school administrator can register classes.";return;}
  const name=$("className").value.trim(),year=Number($("classAcademicYear").value);
  if(!name||!Number.isInteger(year)||year<2020||year>2100){msg.textContent="Enter a class name and a valid academic year.";return;}
  btn.disabled=true;msg.textContent="Registering class…";
  try{
   const {error}=await db.from("classes").insert({school_id:p.school_id,name,academic_year:year});
   if(error){if(error.code==="23505")throw new Error("This class is already registered for that academic year.");throw error;}
   form.reset();$("classAcademicYear").value=String(new Date().getFullYear());
   msg.textContent="Class registered successfully.";
   await loadClasses();
  }catch(err){msg.textContent=err?.message||"Could not register class.";}
  finally{btn.disabled=false;}
 }
 async function addGrades1To12(){
  const p=getProfile(),btn=$("addGrades1To12Btn"),msg=$("classFormMessage"),year=Number($("classAcademicYear").value);
  if(!p?.school_id||!(p.role==="school_admin"||(p.role==="super_admin"&&!!p.school_id))){msg.textContent="Only school management can add grades.";return;}
  if(!Number.isInteger(year)||year<2020||year>2100){msg.textContent="Enter a valid academic year first.";return;}
  btn.disabled=true;msg.textContent="Checking existing grades…";
  try{
   const names=Array.from({length:12},(_,i)=>"Grade "+(i+1));
   const {data:existing,error:readError}=await db.from("classes").select("name").eq("school_id",p.school_id).eq("academic_year",year);
   if(readError)throw readError;
   const present=new Set((existing||[]).map(row=>String(row.name||"").trim().toLowerCase()));
   const missing=names.filter(name=>!present.has(name.toLowerCase()));
   if(missing.length){
    const {error}=await db.from("classes").insert(missing.map(name=>({school_id:p.school_id,name,academic_year:year})));
    if(error)throw error;
   }
   await loadClasses();
   msg.textContent=missing.length?"Grade 1–12 added for "+year+". Existing grades were preserved.":"Grade 1–12 already exist for "+year+". No duplicates were created.";
  }catch(err){msg.textContent=err?.message||"Could not add Grade 1–12.";}
  finally{btn.disabled=false;}
 }
 async function loadStudents(){
  const p=getProfile(),host=$("studentsContent");if(!p||!host)return;
  if(p.role==="super_admin"&&!p.school_id){students=[];host.innerHTML='<p class="empty">Choose Open school from the Schools directory to manage student records.</p>';return;}
  host.innerHTML='<p class="empty">Loading students…</p>';
  let q=db.from("students").select("id,school_id,admission_no,full_name,date_of_birth,photo_url,class_id,active").order("full_name").limit(300);
  if(p.school_id)q=q.eq("school_id",p.school_id);
  const {data,error}=await q;if(error){host.innerHTML='<p class="empty">Could not load students: '+esc(error.message)+'</p>';return;}
  students=data||[];await loadClasses().catch(()=>{});
  const ids=[...new Set(students.map(s=>s.class_id).filter(Boolean))];let classes={};
  if(ids.length){const {data:rows}=await db.from("classes").select("id,name").in("id",ids);(rows||[]).forEach(x=>classes[x.id]=x.name);}
  const studentIds=students.map(s=>s.id);let feeTotals={};
  if(studentIds.length){
   const {data:feeRows}=await db.from("fee_invoices").select("id,student_id,amount_due").in("student_id",studentIds);
   const feeInvoices=feeRows||[],invoiceIds=feeInvoices.map(x=>x.id),paidByInvoice={};
   if(invoiceIds.length){const {data:payments}=await db.from("fee_payments").select("invoice_id,amount").in("invoice_id",invoiceIds).eq("status","verified");(payments||[]).forEach(x=>{paidByInvoice[x.invoice_id]=(paidByInvoice[x.invoice_id]||0)+Number(x.amount||0);});}
   feeInvoices.forEach(inv=>{const total=feeTotals[inv.student_id]||(feeTotals[inv.student_id]={due:0,paid:0});total.due+=Number(inv.amount_due||0);total.paid+=Number(paidByInvoice[inv.id]||0);});
  }
  const photos=await Promise.all(students.map(async s=>{if(!s.photo_url)return "";const {data:d}=await db.storage.from("student-photos").createSignedUrl(s.photo_url,3600);return d?.signedUrl||"";}));
  const staff=["school_admin","bursar"].includes(p.role)||(p.role==="super_admin"&&!!p.school_id);
  host.innerHTML=students.length?'<table><thead><tr><th>Photo</th><th>Admission</th><th>Student</th><th>Class</th><th>Fee balance</th><th>Status</th>'+(staff?'<th></th>':'')+'</tr></thead><tbody>'+
   students.map((s,i)=>{const fees=feeTotals[s.id];const balance=fees?Math.max(0,fees.due-fees.paid):null;const feeCell=balance===null?'<span class="fee-balance-none">No invoice</span>':balance>0?'<span class="fee-balance-outstanding">Outstanding · '+kes(balance)+'</span>':'<span class="fee-balance-cleared">Cleared · KSh 0.00</span>';return '<tr><td>'+(photos[i]?'<img class="student-thumb" src="'+esc(photos[i])+'" alt="Student photo">':'—')+'</td><td>'+esc(s.admission_no)+'</td><td><b>'+esc(s.full_name)+'</b><br><small>'+esc(s.date_of_birth||"DOB not set")+'</small></td><td>'+esc(classes[s.class_id]||"—")+'</td><td>'+feeCell+'</td><td>'+(s.active?"Active":"Inactive")+'</td>'+(staff?'<td><button class="btn btn-quiet" type="button" data-student-edit="'+s.id+'">Edit</button></td>':'')+'</tr>';}).join("")+
   '</tbody></table>':'<p class="empty">No students registered yet. Use the form above to register a student.</p>';
  const options='<option value="">Choose student</option>'+students.map(s=>'<option value="'+s.id+'">'+esc(s.full_name)+' · '+esc(s.admission_no)+'</option>').join("");
  ["invoiceStudent","paymentStudent"].forEach(id=>{if($(id))$(id).innerHTML=options;});
 }
 async function saveStudent(e){
  e.preventDefault();const p=getProfile();if(!p?.school_id||!["school_admin","bursar","super_admin"].includes(p.role))return;
  const btn=$("saveStudentBtn"),msg=$("studentFormMessage"),edit=$("studentEditId").value;
  const admission=$("studentAdmission").value.trim(),name=$("studentName").value.trim(),file=$("studentPhoto").files?.[0];
  if(!admission||!name){msg.textContent="Admission number and student name are required.";return;}
  if(file&&(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>30*1024*1024)){msg.textContent="Use a JPG, PNG or WEBP photo up to 30 MB.";return;}
  // Admission numbers must be unique within each school. Check before writing
  // so staff receive a clear correction instead of a raw database constraint error.
  const duplicateQuery=db.from("students").select("id").eq("school_id",p.school_id).ilike("admission_no",admission).limit(1);
  const {data:duplicateRows,error:duplicateError}=edit?await duplicateQuery.neq("id",edit):await duplicateQuery;
  if(duplicateError){msg.textContent="Could not verify this admission number: "+duplicateError.message;return;}
  if(duplicateRows?.length){msg.textContent="This admission number is already registered in your school. Check the existing student record or enter a different admission number."; $("studentAdmission").focus(); return;}
  if(!edit&&![$("parentEmail1").value,$("parentEmail2").value].some(x=>x.trim())){msg.textContent="Enter at least one parent or guardian email so the student can be linked.";return;}
  btn.disabled=true;msg.textContent="Saving student…";
  try{
   let selectedClass=$("studentClass").value||null;
   if(selectedClass?.startsWith("__grade__")){
    const gradeName=selectedClass.slice("__grade__".length),year=Number($("classAcademicYear")?.value)||new Date().getFullYear();
    const {data:found,error:findError}=await db.from("classes").select("id").eq("school_id",p.school_id).eq("name",gradeName).eq("academic_year",year).maybeSingle();
    if(findError)throw findError;
    if(found?.id)selectedClass=found.id;
    else{
     const {data:created,error:createError}=await db.from("classes").insert({school_id:p.school_id,name:gradeName,academic_year:year}).select("id").single();
     if(createError)throw createError;
     selectedClass=created.id;
    }
   }
   const row={school_id:p.school_id,admission_no:admission,full_name:name,date_of_birth:$("studentDob").value||null,class_id:selectedClass,active:$("studentActive").checked};
   let sid=edit;
   if(edit){const {error}=await db.from("students").update(row).eq("id",edit).eq("school_id",p.school_id);if(error)throw error;}
   else{const {data,error}=await db.from("students").insert(row).select("id").single();if(error)throw error;sid=data.id;}
   if(file){
    const oldPath=edit?students.find(s=>s.id===edit)?.photo_url:null;
    const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg",path=p.school_id+"/"+sid+"/"+crypto.randomUUID()+"."+ext;
    const {error:up}=await db.storage.from("student-photos").upload(path,file,{upsert:false,contentType:file.type});if(up)throw up;
    const {error:ph}=await db.from("students").update({photo_url:path}).eq("id",sid).eq("school_id",p.school_id);if(ph)throw ph;
    if(oldPath)await db.storage.from("student-photos").remove([oldPath]);
   }
   if(!edit){const emails=[$("parentEmail1").value,$("parentEmail2").value].map(x=>x.trim().toLowerCase()).filter(Boolean);
    for(const email of [...new Set(emails)])await inviteParent(p,sid,email,$("parentRelationship").value);}
   msg.textContent=edit?"Student details updated.":"Student registered. Parent invitations saved; matching parent accounts are linked automatically at sign-in.";
   resetStudent();await loadStudents();
  }catch(err){
   const duplicate=err?.code==="23505"||String(err?.message||"").includes("students_school_id_admission_no_key");
   msg.textContent=duplicate?"This admission number is already registered in your school. Check the existing student record or enter a different admission number.":(err?.message||"Could not save student.");
  }finally{btn.disabled=false;}
 }
 async function inviteParent(p,sid,email,relationship){
  const {data:old,error}=await db.from("student_guardian_invites").select("id").eq("school_id",p.school_id).eq("student_id",sid).ilike("parent_email",email).maybeSingle();if(error)throw error;
  const row={school_id:p.school_id,student_id:sid,parent_email:email,relationship:relationship||null,created_by:p.id};
  const result=old?await db.from("student_guardian_invites").update(row).eq("id",old.id):await db.from("student_guardian_invites").insert(row);if(result.error)throw result.error;
 }
 function clearPhotoPreview(){
  if(photoPreviewUrl&&photoPreviewUrl.startsWith("blob:"))URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl=null;
 }
 function setPhotoPreview(url,caption){
  const wrap=$("studentPhotoPreview"),img=$("studentPhotoPreviewImage"),note=$("studentPhotoPreviewNote");
  if(!wrap||!img)return;
  img.src=url||"";img.classList.toggle("hidden",!url);wrap.classList.toggle("hidden",!url);
  if(note)note.textContent=caption||"Student photo preview";
 }
 function previewSelectedPhoto(){
  const file=$("studentPhoto").files?.[0];
  clearPhotoPreview();
  if(!file){setPhotoPreview("","");return;}
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>30*1024*1024){
   $("studentFormMessage").textContent="Choose a JPG, PNG or WEBP image up to 30 MB.";
   $("studentPhoto").value="";setPhotoPreview("","");return;
  }
  photoPreviewUrl=URL.createObjectURL(file);setPhotoPreview(photoPreviewUrl,"New photo selected — it will be saved with this student.");
  $("studentFormMessage").textContent="";
 }
 async function showCurrentPhoto(path){
  clearPhotoPreview();setPhotoPreview("","");
  if(!path)return;
  const {data,error}=await db.storage.from("student-photos").createSignedUrl(path,3600);
  if(!error&&data?.signedUrl)setPhotoPreview(data.signedUrl,"Current saved photo. Choose another image to replace it.");
 }
 function resetStudent(){
  $("studentForm")?.reset();$("studentEditId").value="";$("studentActive").checked=true;
  $("saveStudentBtn").textContent="Register student";$("parentLinkFields").classList.remove("hidden");
  clearPhotoPreview();setPhotoPreview("","");$("studentFormMessage").textContent="";
 }
 async function editStudent(e){
  const b=e.target.closest("[data-student-edit]");if(!b)return;const s=students.find(x=>x.id===b.dataset.studentEdit);if(!s)return;
  $("studentEditId").value=s.id;$("studentAdmission").value=s.admission_no||"";$("studentName").value=s.full_name||"";$("studentDob").value=s.date_of_birth||"";$("studentClass").value=s.class_id||"";$("studentActive").checked=!!s.active;
  $("parentLinkFields").classList.add("hidden");$("saveStudentBtn").textContent="Save student changes";
  await showCurrentPhoto(s.photo_url);$("studentForm").scrollIntoView({behavior:"smooth"});
 }
 async function loadFees(){
  const p=getProfile();if(!p)return;if(p.role==="parent")return loadParentFees();
  if(p.role==="super_admin"&&!p.school_id){$("feesContent").innerHTML='<p class="empty">Choose a school from the Schools directory to view fees and balances.</p>';return;}
  const host=$("feesContent");if(!host)return;host.innerHTML='<p class="empty">Loading fee statements…</p>';
  let q=db.from("fee_invoices").select("id,school_id,invoice_number,term,academic_year,amount_due,due_date,student_id,description").order("created_at",{ascending:false}).limit(300);if(p.school_id)q=q.eq("school_id",p.school_id);
  const {data,error}=await q;if(error){host.innerHTML='<p class="empty">Could not load invoices: '+esc(error.message)+'</p>';return;}invoices=data||[];
  const ids=[...new Set(invoices.map(i=>i.student_id))];let paid={};
  let staffPayments=[];
  if(ids.length){const {data:ps}=await db.from("fee_payments").select("id,invoice_id,student_id,amount,payment_method,transaction_reference,receipt_url,status,created_at").in("student_id",ids).order("created_at",{ascending:false});staffPayments=ps||[];staffPayments.filter(x=>x.status==="verified").forEach(x=>{if(x.invoice_id)paid[x.invoice_id]=(paid[x.invoice_id]||0)+Number(x.amount);});}
  const smap=Object.fromEntries(students.map(s=>[s.id,s]));
  host.innerHTML=invoices.length?'<table><thead><tr><th>Invoice</th><th>Student</th><th>Term/year</th><th>Due</th><th>Paid</th><th>Balance</th><th>Text</th></tr></thead><tbody>'+
   invoices.map(i=>{const v=Number(paid[i.id]||0);return '<tr><td>'+esc(i.invoice_number)+'</td><td>'+esc(smap[i.student_id]?.full_name||i.student_id)+'</td><td>'+esc(i.term)+' '+i.academic_year+'</td><td>'+kes(i.amount_due)+'</td><td>'+kes(v)+'</td><td><b>'+kes(Math.max(0,Number(i.amount_due)-v))+'</b></td><td><button class="btn btn-quiet" type="button" data-invoice-edit="'+i.id+'">Edit text</button></td></tr>';}).join("")+'</tbody></table>':'<p class="empty">No fee invoices have been created yet.</p>';
  $("paymentInvoice").innerHTML='<option value="">Choose invoice</option>'+invoices.map(i=>'<option value="'+i.id+'">'+esc(i.invoice_number)+' · '+kes(i.amount_due)+'</option>').join("");
  if(staffPayments.length){const rows=await Promise.all(staffPayments.map(async x=>{let url="";if(x.receipt_url){const {data:u}=await db.storage.from("parent-payment-receipts").createSignedUrl(x.receipt_url,3600);url=u?.signedUrl||"";}const student=smap[x.student_id]?.full_name||students.find(s=>s.id===x.student_id)?.full_name||"Student";return '<tr><td>'+esc(student)+'</td><td>'+kes(x.amount)+'</td><td>'+esc(x.payment_method)+'</td><td>'+esc(x.transaction_reference||"—")+'</td><td>'+esc(x.status==="submitted"?"Awaiting verification":x.status)+'</td><td>'+(url?'<a href="'+esc(url)+'" target="_blank" rel="noopener">View receipt</a>':"—")+'</td><td>'+new Date(x.created_at).toLocaleDateString("en-KE")+'</td></tr>';}));host.insertAdjacentHTML("beforeend",'<h3>Parent payment submissions</h3><div class="table-wrap"><table><thead><tr><th>Student</th><th>Amount</th><th>Method</th><th>Reference</th><th>Status</th><th>Receipt</th><th>Date</th></tr></thead><tbody>'+rows.join("")+'</tbody></table></div>');}
 }
 function generateInvoiceText(){
  const sid=$("invoiceStudent").value,student=students.find(s=>s.id===sid);
  if(!student){$("feeInvoiceMessage").textContent="Choose a student first.";return;}
  const className=classes.find(c=>c.id===student.class_id)?.name||"Not specified";
  const number=$("invoiceNumber").value.trim()||"SC-"+Date.now();
  const term=$("invoiceTerm").value.trim()||"Term";
  const year=$("invoiceYear").value||new Date().getFullYear();
  const amount=Number($("invoiceAmount").value||0);
  const due=$("invoiceDueDate").value||"As advised by the school";
  $("invoiceDescription").value=[
   "SCHOOL FEE INVOICE",
   "Invoice number: "+number,
   "Student name: "+student.full_name,
   "Admission number: "+student.admission_no,
   "Class / grade: "+className,
   "Academic term: "+term,
   "Academic year: "+year,
   "",
   "FEES DETAILS",
   "School fees and charges: KSh "+amount.toLocaleString("en-KE"),
   "TOTAL AMOUNT DUE: KSh "+amount.toLocaleString("en-KE"),
   "Payment due date: "+due,
   "",
   "PAYMENT INFORMATION",
   "Please use the school's approved payment method and include the student's admission number as the payment reference.",
   "",
   "Thank you.",
   "This invoice was issued by the school. Contact the school office if you need clarification."
  ].join("\\n");
  $("invoiceNumber").value=number;
  $("feeInvoiceMessage").textContent="Editable invoice text generated. Review or change the wording before creating the invoice.";
 }
 async function editInvoiceText(e){
  const b=e.target.closest("[data-invoice-edit]");
  if(!b)return;
  const inv=invoices.find(x=>x.id===b.dataset.invoiceEdit);
  if(!inv)return;
  const updated=window.prompt("Edit the complete invoice text below:",inv.description||"");
  if(updated===null)return;
  const {error}=await db.from("fee_invoices").update({description:updated}).eq("id",inv.id).eq("school_id",getProfile().school_id);
  if(error){window.alert("Could not save invoice text: "+error.message);return;}
  inv.description=updated;
  window.alert("Invoice text updated.");
 }
 async function createInvoice(e){
  e.preventDefault();const p=getProfile(),btn=$("createInvoiceBtn");if(!p?.school_id)return;btn.disabled=true;
  try{const sid=$("invoiceStudent").value,amount=Number($("invoiceAmount").value);if(!sid||!Number.isFinite(amount)||amount<=0)throw new Error("Choose a student and enter a fee amount.");
   const {error}=await db.from("fee_invoices").insert({school_id:p.school_id,student_id:sid,invoice_number:$("invoiceNumber").value.trim()||"SC-"+Date.now(),term:$("invoiceTerm").value.trim(),academic_year:Number($("invoiceYear").value),description:$("invoiceDescription").value.trim()||null,amount_due:amount,due_date:$("invoiceDueDate").value||null});
   if(error)throw error;$("feeInvoiceForm").reset();$("invoiceYear").value=new Date().getFullYear();$("feeInvoiceMessage").textContent="Fee invoice created.";await loadFees();
  }catch(err){$("feeInvoiceMessage").textContent=err?.message||"Could not create invoice.";}finally{btn.disabled=false;}
 }
 async function recordPayment(e){
  e.preventDefault();const p=getProfile(),btn=$("recordPaymentBtn");if(!p?.school_id)return;btn.disabled=true;
  try{const sid=$("paymentStudent").value,iid=$("paymentInvoice").value,amount=Number($("paymentAmount").value);if(!sid||!iid||!Number.isFinite(amount)||amount<=0)throw new Error("Choose a student, invoice and payment amount.");
   const {error}=await db.from("fee_payments").insert({school_id:p.school_id,student_id:sid,invoice_id:iid,amount,currency:"KES",payment_method:$("paymentMethod").value,transaction_reference:$("paymentReference").value.trim()||null,receipt_url:$("paymentReceiptUrl").value.trim()||null,status:"verified",verified_by:p.id,verified_at:new Date().toISOString()});
   if(error)throw error;$("feePaymentForm").reset();$("feePaymentMessage").textContent="Payment recorded and verified. Balances recalculated.";await loadFees();
  }catch(err){$("feePaymentMessage").textContent=err?.message||"Could not record payment.";}finally{btn.disabled=false;}
 }
 async function loadParentFees(){
  const p=getProfile(),host=$("feesContent");host.innerHTML='<p class="empty">Loading your children’s fee statements…</p>';
  const {data:links,error:le}=await db.from("student_guardians").select("student_id").eq("parent_id",p.id);
  if(le){host.innerHTML='<p class="empty">Could not load linked children: '+esc(le.message)+'</p>';return;}
  const ids=[...new Set((links||[]).map(x=>x.student_id))];if(!ids.length){host.innerHTML='<p class="empty">No children linked yet. Ask the school to invite your account email.</p>';parentInvoices=[];return;}
  const {data:rows,error}=await db.from("fee_invoices").select("id,school_id,student_id,invoice_number,term,academic_year,amount_due").in("student_id",ids).order("created_at",{ascending:false});
  if(error){host.innerHTML='<p class="empty">Could not load fee statements: '+esc(error.message)+'</p>';return;}parentInvoices=rows||[];
  const {data:ps}=await db.from("fee_payments").select("id,invoice_id,student_id,amount,status,receipt_url,transaction_reference,created_at").in("student_id",ids).order("created_at",{ascending:false});const paid={};(ps||[]).filter(x=>x.status==="verified").forEach(x=>{if(x.invoice_id)paid[x.invoice_id]=(paid[x.invoice_id]||0)+Number(x.amount);});
  const parentPaymentRows=await Promise.all((ps||[]).map(async x=>{let receipt="";if(x.receipt_url){const {data:u}=await db.storage.from("parent-payment-receipts").createSignedUrl(x.receipt_url,3600);receipt=u?.signedUrl||"";}return {...x,receipt};}));
  const {data:children}=await db.from("students").select("id,full_name,admission_no").in("id",ids);const smap=Object.fromEntries((children||[]).map(s=>[s.id,s]));
  const paymentsByInvoice={};
  parentPaymentRows.forEach(x=>{(paymentsByInvoice[x.invoice_id]||(paymentsByInvoice[x.invoice_id]=[])).push(x);});
  host.innerHTML=parentInvoices.length?'<div class="table-wrap"><table><thead><tr><th>Child / invoice</th><th>Term</th><th>Invoice amount</th><th>Verified paid</th><th>Remaining balance</th><th>Payment receipts & status</th></tr></thead><tbody>'+
   parentInvoices.map(i=>{const v=Number(paid[i.id]||0),balance=Math.max(0,Number(i.amount_due)-v),receipts=paymentsByInvoice[i.id]||[];const receiptList=receipts.length?receipts.map(x=>'<div class="payment-receipt-entry"><b>'+kes(x.amount)+'</b> · '+esc(x.status==="verified"?"Verified":x.status==="submitted"?"Awaiting verification":x.status)+' · '+new Date(x.created_at).toLocaleDateString("en-KE")+(x.receipt? ' · <a href="'+esc(x.receipt)+'" target="_blank" rel="noopener">View receipt</a>':"")+'</div>').join(""):'<span class="muted">No receipts submitted</span>';return '<tr><td><b>'+esc(smap[i.student_id]?.full_name||"Student")+'</b><br>'+esc(i.invoice_number)+'</td><td>'+esc(i.term)+' '+i.academic_year+'</td><td>'+kes(i.amount_due)+'</td><td>'+kes(v)+'</td><td><b>'+kes(balance)+'</b></td><td>'+receiptList+'</td></tr>';}).join("")+'</tbody></table></div>':'<p class="empty">No fee invoices have been issued for your linked children.</p>';
  $("parentPaymentInvoice").innerHTML='<option value="">Choose invoice</option>'+parentInvoices.map(i=>{const v=Number(paid[i.id]||0),bal=Math.max(0,Number(i.amount_due)-v);return '<option value="'+i.id+'">'+esc(smap[i.student_id]?.full_name||"Student")+' · '+esc(i.invoice_number)+' · Balance '+kes(bal)+'</option>';}).join("");
 }
 async function submitParentPayment(e){
  e.preventDefault();const p=getProfile(),btn=$("submitParentPaymentBtn"),msg=$("parentPaymentMessage"),file=$("parentPaymentReceiptFile")?.files?.[0];if(p?.role!=="parent")return;btn.disabled=true;let uploadedPath=null;
  try{
   const iid=$("parentPaymentInvoice").value,inv=parentInvoices.find(x=>x.id===iid),amount=Number($("parentPaymentAmount").value);
   if(!inv||!Number.isFinite(amount)||amount<=0)throw new Error("Choose an invoice and enter the amount paid.");
   if(file&&(!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)||file.size>10*1024*1024))throw new Error("Upload a JPG, PNG, WEBP or PDF receipt up to 10 MB.");
   let receiptPath=null;
   if(file){msg.textContent="Uploading payment receipt…";const ext=file.type==="application/pdf"?"pdf":file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";uploadedPath=inv.school_id+"/"+inv.student_id+"/"+crypto.randomUUID()+"."+ext;const {error:up}=await db.storage.from("parent-payment-receipts").upload(uploadedPath,file,{upsert:false,contentType:file.type});if(up)throw up;receiptPath=uploadedPath;}
   msg.textContent="Submitting payment for school verification…";
   const {error}=await db.from("fee_payments").insert({school_id:inv.school_id,student_id:inv.student_id,invoice_id:inv.id,amount,currency:"KES",payment_method:$("parentPaymentMethod").value,transaction_reference:$("parentPaymentReference").value.trim()||null,receipt_url:receiptPath,status:"submitted",submitted_by:p.id});
   if(error)throw error;$("parentPaymentForm").reset();msg.textContent="Payment submitted. School management and the bursar have been notified. Your balance updates after verification.";await loadParentFees();
  }catch(err){if(uploadedPath)await db.storage.from("parent-payment-receipts").remove([uploadedPath]);msg.textContent=err?.message||"Could not submit payment.";}finally{btn.disabled=false;}
 }
 return {load};
}