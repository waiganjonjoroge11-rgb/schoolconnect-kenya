export function initParentAccountManagement({ db, getProfile }) {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let students = [], editingEmail = "";
  $("parentAccountForm")?.addEventListener("submit", saveParent);
  $("parentAccountsRefreshBtn")?.addEventListener("click", load);
  $("parentAccountCancelEditBtn")?.addEventListener("click", resetEdit);
  async function load() {
    const p=getProfile(), form=$("parentAccountForm"), host=$("parentAccountsContent"), choices=$("parentAccountStudentChoices");
    if(!p?.school_id||!["school_admin","super_admin"].includes(p.role)){form?.classList.add("hidden");if(host)host.innerHTML='<p class="empty">Open a school workspace to manage parent accounts.</p>';return;}
    form?.classList.remove("hidden");
    if(choices)choices.innerHTML='<p class="empty">Loading existing students…</p>';
    if(host)host.innerHTML='<p class="empty">Loading parent accounts…</p>';
    const [sr,ir]=await Promise.all([
      db.from("students").select("id,full_name,admission_no").eq("school_id",p.school_id).eq("active",true).order("full_name").limit(500),
      db.from("student_guardian_invites").select("id,student_id,parent_email,accepted_parent_id,relationship,created_at").eq("school_id",p.school_id).order("created_at",{ascending:false}).limit(1000)
    ]);
    if(sr.error){if(choices)choices.innerHTML='<p class="empty">Could not load students: '+esc(sr.error.message)+'</p>';return;}
    if(ir.error){if(host)host.innerHTML='<p class="empty">Could not load parent accounts: '+esc(ir.error.message)+'</p>';return;}
    students=sr.data||[];
    await renderInvitations(ir.data||[]);
    renderStudentChoices([]);
  }
  function renderStudentChoices(selected) {
    const choices=$("parentAccountStudentChoices");if(!choices)return;
    const ids=new Set(selected);
    choices.innerHTML=students.length?students.map(s=>'<label class="check-row"><input type="checkbox" name="parentAccountStudent" value="'+esc(s.id)+'" '+(ids.has(s.id)?"checked":"")+'><span><b>'+esc(s.full_name)+'</b><small> · '+esc(s.admission_no)+'</small></span></label>').join(""):'<p class="empty">Register students first. Parent accounts must link to existing student records.</p>';
  }
  async function renderInvitations(invites){
    const host=$("parentAccountsContent");if(!host)return;
    if(!invites.length){host.innerHTML='<p class="empty">No parent accounts have been saved for this school yet.</p>';return;}
    const ids=[...new Set(invites.map(x=>x.accepted_parent_id).filter(Boolean))],names={};
    if(ids.length){const {data}=await db.from("profiles").select("id,full_name").in("id",ids);(data||[]).forEach(p=>names[p.id]=p.full_name);}
    const smap=Object.fromEntries(students.map(s=>[s.id,s])),groups=new Map();
    invites.forEach(i=>{const key=i.parent_email.toLowerCase();if(!groups.has(key))groups.set(key,{email:i.parent_email,children:[],status:"Account created",name:names[i.accepted_parent_id]||"",relationship:i.relationship||"Parent"});
      const g=groups.get(key),s=smap[i.student_id];if(s&&!g.children.some(x=>x.id===s.id))g.children.push({id:s.id,label:s.full_name+" · "+s.admission_no});
      if(i.accepted_parent_id){g.status="Linked to parent account";g.name=names[i.accepted_parent_id]||g.name;}});
    host.innerHTML='<table><thead><tr><th>Parent</th><th>Email</th><th>Linked children</th><th>Status</th><th>Action</th></tr></thead><tbody>'+
      [...groups.values()].map(g=>'<tr><td><b>'+esc(g.name||"Parent / guardian")+'</b></td><td>'+esc(g.email)+'</td><td>'+esc(g.children.map(x=>x.label).join(", ")||"—")+'</td><td><span class="status-pill '+(g.status==="Linked to parent account"?"status-active":"status-pending")+'">'+esc(g.status)+'</span></td><td><button type="button" class="btn btn-quiet parent-edit-btn" data-email="'+esc(g.email)+'" data-name="'+esc(g.name)+'" data-relationship="'+esc(g.relationship)+'" data-students="'+esc(g.children.map(x=>x.id).join(","))+'">Edit</button> <button type="button" class="btn btn-danger parent-delete-btn" data-email="'+esc(g.email)+'">Delete</button></td></tr>').join("")+'</tbody></table>';
    host.querySelectorAll(".parent-edit-btn").forEach(btn=>btn.addEventListener("click",()=>startEdit(btn)));
    host.querySelectorAll(".parent-delete-btn").forEach(btn=>btn.addEventListener("click",()=>deleteParent(btn)));
  }

  async function deleteParent(btn){
    const p=getProfile(),email=btn.dataset.email||"";
    if(!p?.school_id||!["school_admin","super_admin"].includes(p.role)||!email)return;
    if(!window.confirm("Delete the parent registration for "+email+" from this school? Their links to this school's children will be removed. If they have no other school links, their parent login account will also be deleted."))return;
    btn.disabled=true;const host=$("parentAccountsContent");
    try{
      const {data,error}=await db.functions.invoke("parent-account-delete",{body:{school_id:p.school_id,email}});
      if(error)throw error;if(data?.error)throw new Error(data.error);
      const msg=$("parentAccountMessage");if(msg)msg.textContent=data?.account_deleted?"Parent registration and unused login account deleted.":"Parent registration removed from this school. Other school links and login were retained.";
      if(editingEmail.toLowerCase()===email.toLowerCase())resetEdit();
      await load();
    }catch(err){btn.disabled=false;const msg=$("parentAccountMessage");if(msg)msg.textContent=err?.message||"Could not delete this parent registration.";}
  }
  function startEdit(btn){
    editingEmail=btn.dataset.email||"";
    $("parentAccountName").value=btn.dataset.name||"";
    $("parentAccountEmail").value=editingEmail;
    $("parentAccountEmail").readOnly=true;
    $("parentAccountPassword").required=false;
    $("parentAccountPassword").value="";
    $("parentAccountPassword").placeholder="Password is kept unchanged while editing";
    $("parentAccountPassword").disabled=true;
    $("parentAccountRelationship").value=btn.dataset.relationship||"Parent";
    renderStudentChoices((btn.dataset.students||"").split(",").filter(Boolean));
    $("sendParentInvitationBtn").textContent="Save parent changes";
    $("parentAccountCancelEditBtn")?.classList.remove("hidden");
    $("parentAccountMessage").textContent="Editing "+editingEmail+". Select the children to link. The existing password cannot be changed here.";
    $("parentAccountForm").scrollIntoView({behavior:"smooth",block:"start"});
  }
  function resetEdit(){
    editingEmail="";$("parentAccountForm").reset();$("parentAccountEmail").readOnly=false;
    $("parentAccountPassword").required=true;$("parentAccountPassword").disabled=false;$("parentAccountPassword").placeholder="At least 8 characters";
    $("sendParentInvitationBtn").textContent="Create parent account";
    $("parentAccountCancelEditBtn")?.classList.add("hidden");
    $("parentAccountMessage").textContent="";renderStudentChoices([]);
  }
  async function saveParent(e){
    e.preventDefault();const p=getProfile(),btn=$("sendParentInvitationBtn"),msg=$("parentAccountMessage");
    if(!p?.school_id||!["school_admin","super_admin"].includes(p.role)){msg.textContent="Only school management can manage parent accounts.";return;}
    const full_name=$("parentAccountName").value.trim(),email=$("parentAccountEmail").value.trim().toLowerCase(),password=editingEmail?"":$("parentAccountPassword").value,relationship=$("parentAccountRelationship").value;
    const student_ids=[...document.querySelectorAll('input[name="parentAccountStudent"]:checked')].map(x=>x.value);
    if(!full_name||!/^\S+@\S+\.\S+$/.test(email)){msg.textContent="Enter the parent’s full name and a valid email address.";return;}
    if(!editingEmail&&password.length<8){msg.textContent="Set a parent password with at least 8 characters.";return;}
    if(!student_ids.length){msg.textContent="Select at least one existing child to link to this parent.";return;}
    btn.disabled=true;msg.textContent=editingEmail?"Saving parent details and student links…":"Creating parent login and linking children…";
    try{
      const {data,error}=await db.functions.invoke("parent-account-invite",{body:{school_id:p.school_id,full_name,email,password,student_ids,relationship}});
      if(error)throw error;if(data?.error)throw new Error(data.error);
      msg.textContent=editingEmail?"Parent details and selected child links updated.":"Parent account created successfully for "+email+".";
      resetEdit();await load();
    }catch(err){msg.textContent=err?.message||"Could not save the parent account.";}
    finally{btn.disabled=false;}
  }
  return {load};
}
