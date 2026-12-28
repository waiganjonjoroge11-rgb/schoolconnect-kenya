export function initParentAccountManagement({ db, getProfile }) {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let students = [];
  $("parentAccountForm")?.addEventListener("submit", sendInvitation);
  $("parentAccountsRefreshBtn")?.addEventListener("click", load);
  async function load() {
    const p=getProfile(), form=$("parentAccountForm"), host=$("parentAccountsContent"), choices=$("parentAccountStudentChoices");
    if(!p?.school_id||!["school_admin","super_admin"].includes(p.role)){form?.classList.add("hidden");if(host)host.innerHTML='<p class="empty">Open a school workspace to manage parent accounts.</p>';return;}
    form?.classList.remove("hidden");
    if(choices)choices.innerHTML='<p class="empty">Loading existing students…</p>';
    if(host)host.innerHTML='<p class="empty">Loading parent accounts…</p>';
    const [sr,ir]=await Promise.all([
      db.from("students").select("id,full_name,admission_no").eq("school_id",p.school_id).eq("active",true).order("full_name").limit(500),
      db.from("student_guardian_invites").select("id,student_id,parent_email,accepted_parent_id,created_at").eq("school_id",p.school_id).order("created_at",{ascending:false}).limit(1000)
    ]);
    if(sr.error){if(choices)choices.innerHTML='<p class="empty">Could not load students: '+esc(sr.error.message)+'</p>';return;}
    if(ir.error){if(host)host.innerHTML='<p class="empty">Could not load parent invitations: '+esc(ir.error.message)+'</p>';return;}
    students=sr.data||[];
    if(choices)choices.innerHTML=students.length?students.map(s=>'<label class="check-row"><input type="checkbox" name="parentAccountStudent" value="'+esc(s.id)+'"><span><b>'+esc(s.full_name)+'</b><small> · '+esc(s.admission_no)+'</small></span></label>').join(""):'<p class="empty">Register students first. Parent accounts must link to existing student records.</p>';
    await renderInvitations(ir.data||[]);
  }
  async function renderInvitations(invites){
    const host=$("parentAccountsContent");if(!host)return;
    if(!invites.length){host.innerHTML='<p class="empty">No parent invitations have been saved for this school yet.</p>';return;}
    const ids=[...new Set(invites.map(x=>x.accepted_parent_id).filter(Boolean))],names={};
    if(ids.length){const {data}=await db.from("profiles").select("id,full_name").in("id",ids);(data||[]).forEach(p=>names[p.id]=p.full_name);}
    const smap=Object.fromEntries(students.map(s=>[s.id,s])),groups=new Map();
    invites.forEach(i=>{const key=i.parent_email.toLowerCase();if(!groups.has(key))groups.set(key,{email:i.parent_email,children:new Set(),status:"Invitation saved",name:""});
      const g=groups.get(key),s=smap[i.student_id];if(s)g.children.add(s.full_name+" · "+s.admission_no);
      if(i.accepted_parent_id){g.status="Linked to parent account";g.name=names[i.accepted_parent_id]||"";}});
    host.innerHTML='<table><thead><tr><th>Parent</th><th>Email</th><th>Linked children</th><th>Status</th></tr></thead><tbody>'+
      [...groups.values()].map(g=>'<tr><td><b>'+esc(g.name||"Parent / guardian")+'</b></td><td>'+esc(g.email)+'</td><td>'+esc([...g.children].join(", ")||"—")+'</td><td><span class="status-pill '+(g.status==="Linked to parent account"?"status-active":"status-pending")+'">'+esc(g.status)+'</span></td></tr>').join("")+'</tbody></table>';
  }
  async function sendInvitation(e){
    e.preventDefault();const p=getProfile(),btn=$("sendParentInvitationBtn"),msg=$("parentAccountMessage");
    if(!p?.school_id||!["school_admin","super_admin"].includes(p.role)){msg.textContent="Only school management can send parent invitations.";return;}
    const full_name=$("parentAccountName").value.trim(),email=$("parentAccountEmail").value.trim().toLowerCase(),password=$("parentAccountPassword").value,relationship=$("parentAccountRelationship").value;
    const student_ids=[...document.querySelectorAll('input[name="parentAccountStudent"]:checked')].map(x=>x.value);
    if(!full_name||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){msg.textContent="Enter the parent’s full name and a valid email address.";return;}
    if(password.length<8){msg.textContent="Set a parent password with at least 8 characters.";return;}
    if(!student_ids.length){msg.textContent="Select at least one existing child to link to this parent.";return;}
    btn.disabled=true;msg.textContent="Creating the parent login account and linking the selected children…";
    try{
      const {data,error}=await db.functions.invoke("parent-account-invite",{body:{school_id:p.school_id,full_name,email,password,student_ids,relationship}});
      if(error)throw error;if(data?.error)throw new Error(data.error);
      msg.textContent="Parent account created successfully for "+email+". Share the email and password securely with the parent so they can sign in.";
      $("parentAccountForm").reset();await load();
    }catch(err){msg.textContent=err?.message||"Could not send the parent invitation.";}
    finally{btn.disabled=false;}
  }
  return {load};
}
