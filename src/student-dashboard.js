export function initStudentDashboard({db,getProfile}){
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 let students=[],classes=[],resources=[];
 $("studentAccountForm")?.addEventListener("submit",createAccount);
 $("studentLibraryForm")?.addEventListener("submit",uploadBook);
 $("studentLibraryContent")?.addEventListener("click",deleteBook);
 $("studentDashboardRefresh")?.addEventListener("click",loadStudent);
 const grade3Ebooks=$("grade3EbookSubjects");
 grade3Ebooks?.addEventListener("click",e=>{
  const b=e.target.closest("[data-grade3-ebook]");if(!b)return;
  grade3Ebooks.querySelectorAll("[data-grade3-ebook]").forEach(x=>{x.classList.toggle("btn-primary",x===b);x.classList.toggle("btn-quiet",x!==b);});
  const url=b.dataset.grade3Ebook,title=b.dataset.bookTitle||"Grade 3 e-book";
  $("grade3EbookHeading").textContent=title;
  const source=$("grade3EbookOpenSource");
  source.href=url;
  source.textContent="Open official KEC book ↗";
  source.target="_blank";
  source.rel="noopener noreferrer";
 });
 const grade3Subjects=$("studentGrade3YouTube");
 grade3Subjects?.addEventListener("click",e=>{
  const b=e.target.closest("[data-grade3-query]");if(!b)return;
  grade3Subjects.querySelectorAll("[data-grade3-query]").forEach(x=>{x.classList.toggle("btn-primary",x===b);x.classList.toggle("btn-quiet",x!==b);});
  const query=b.dataset.grade3Query;
  $("grade3VideoHeading").textContent=query.replace("Kenya CBC ","").replace(" lesson","");
  // YouTube does not support arbitrary search queries as an embeddable playlist.
  // Use KICD's official EduChannel uploads playlist so lessons play reliably in-page.
  $("grade3YouTubePlayer").src="https://www.youtube-nocookie.com/embed/videoseries?list=UUByj0XrDmb0UDUui63EOnhA&rel=0";
 });
 async function load(){
  const p=getProfile(),manager=["school_admin","super_admin"].includes(p?.role)&&!!p.school_id;
  $("studentAccountTools")?.classList.toggle("hidden",!manager);
  $("studentLibraryTools")?.classList.toggle("hidden",!manager);
  $("studentPortal")?.classList.toggle("hidden",p?.role!=="student");
  if(manager)await loadManager();else if(p?.role==="student")await loadStudent();
 }
 async function loadManager(){
  const p=getProfile();
  const [s,c,r]=await Promise.all([
   db.from("students").select("id,full_name,admission_no,class_id,active").eq("school_id",p.school_id).eq("active",true).order("full_name"),
   db.from("classes").select("id,name").eq("school_id",p.school_id).order("name"),
   db.from("learning_resources").select("id,title,subject,file_name,class_id,file_path").eq("school_id",p.school_id).order("created_at",{ascending:false})
  ]);
  if(s.error)throw s.error;if(c.error)throw c.error;if(r.error)throw r.error;
  students=s.data||[];classes=c.data||[];resources=r.data||[];
  $("studentAccountStudent").innerHTML='<option value="">Choose student</option>'+students.map(x=>'<option value="'+x.id+'">'+esc(x.full_name)+' · '+esc(x.admission_no)+'</option>').join("");
  $("studentLibraryClass").innerHTML='<option value="">All classes</option>'+classes.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("");
  $("studentAccountList").innerHTML=students.length?'<table><thead><tr><th>Student</th><th>Admission</th><th>Class</th></tr></thead><tbody>'+students.map(x=>'<tr><td>'+esc(x.full_name)+'</td><td>'+esc(x.admission_no)+'</td><td>'+esc(classes.find(c=>c.id===x.class_id)?.name||"—")+'</td></tr>').join("")+'</tbody></table>':'<p class="empty">Register students first.</p>';
  $("studentLibraryContent").innerHTML=resources.length?'<table><thead><tr><th>PDF book</th><th>Subject</th><th>File</th><th></th></tr></thead><tbody>'+resources.map(x=>'<tr><td>'+esc(x.title)+'</td><td>'+esc(x.subject||"General")+'</td><td>'+esc(x.file_name)+'</td><td><button class="btn btn-quiet" data-library-delete="'+x.id+'">Remove</button></td></tr>').join("")+'</tbody></table>':'<p class="empty">No PDF books uploaded yet.</p>';
 }
 async function createAccount(e){
  e.preventDefault();const p=getProfile(),msg=$("studentAccountMessage"),btn=$("studentAccountBtn");
  const student_id=$("studentAccountStudent").value,email=$("studentAccountEmail").value.trim().toLowerCase(),password=$("studentAccountPassword").value;
  if(!student_id||!(email.includes("@")&&email.split("@")[1]?.includes("."))||password.length<8){msg.textContent="Choose a student and enter a valid email and password of at least 8 characters.";return;}
  btn.disabled=true;msg.textContent="Creating student login…";
  try{const {data,error}=await db.functions.invoke("student-account-create",{body:{school_id:p.school_id,student_id,email,password}});if(error)throw error;if(data?.error)throw new Error(data.error);msg.textContent="Student account created. Give the student the email and password to sign in.";e.target.reset();}
  catch(err){msg.textContent=err.message||"Could not create student account.";}finally{btn.disabled=false;}
 }
 async function uploadBook(e){
  e.preventDefault();const p=getProfile(),msg=$("studentLibraryMessage"),btn=$("studentLibraryBtn"),file=$("studentBookPdf").files?.[0];
  if(!file||file.type!=="application/pdf"||file.size>50*1024*1024){msg.textContent="Choose a PDF file no larger than 50 MB.";return;}
  btn.disabled=true;msg.textContent="Uploading PDF…";let path="";
  try{
   if(!$("studentBookTitle").value.trim())throw new Error("Enter a book title.");
   path=p.school_id+"/"+crypto.randomUUID()+".pdf";
   const {error:up}=await db.storage.from("school-library").upload(path,file,{contentType:"application/pdf"});if(up)throw up;
   const {error}=await db.from("learning_resources").insert({school_id:p.school_id,title:$("studentBookTitle").value.trim(),subject:$("studentBookSubject").value.trim()||null,class_id:$("studentLibraryClass").value||null,description:$("studentBookDescription").value.trim()||null,file_path:path,file_name:file.name,uploaded_by:p.id});
   if(error)throw error;msg.textContent="PDF book added to the student library.";e.target.reset();await loadManager();
  }catch(err){if(path)await db.storage.from("school-library").remove([path]);msg.textContent=err.message||"PDF upload failed.";}finally{btn.disabled=false;}
 }
 async function deleteBook(e){
  const b=e.target.closest("[data-library-delete]");if(!b)return;const item=resources.find(x=>x.id===b.dataset.libraryDelete);if(!item||!confirm("Remove this PDF book?"))return;
  const {error}=await db.from("learning_resources").delete().eq("id",item.id);if(error){alert(error.message);return;}await db.storage.from("school-library").remove([item.file_path]);await loadManager();
 }
 async function loadStudent(){
  const p=getProfile(),host=$("studentBooksContent");if(!p?.student_id)return;
  $("studentHomeworkContent").innerHTML='<p class="empty">Loading homework…</p>';$("studentAssignmentsContent").innerHTML='<p class="empty">Loading assignments…</p>';host.innerHTML='<p class="empty">Loading PDF library…</p>';
  const {data:s,error}=await db.from("students").select("id,full_name,class_id,school_id,active").eq("id",p.student_id).maybeSingle();
  if(error||!s?.active){host.innerHTML='<p class="empty">Student record unavailable. Contact your school.</p>';return;}
  $("studentWelcome").textContent=s.full_name;
  const {data:cl}=s.class_id?await db.from("classes").select("name").eq("id",s.class_id).maybeSingle():{data:null};$("studentClassLabel").textContent=cl?.name||"Class not assigned";
  
  const {data:school,error:schoolError}=await db.from("schools").select("curriculum").eq("id",s.school_id).maybeSingle();
  if(schoolError)throw schoolError;
  const curriculum=school?.curriculum||"CBC";
  const isCbc=curriculum==="CBC";
  $("studentFeaturedEbook")?.classList.toggle("hidden",!isCbc);
  document.querySelector('[data-cbc-hub="student-cbc"]')?.classList.toggle("hidden",!isCbc);
  let curriculumNotice=document.getElementById("studentCurriculumNotice");
  if(!curriculumNotice){curriculumNotice=document.createElement("p");curriculumNotice.id="studentCurriculumNotice";curriculumNotice.className="muted form-help";const booksHost=$("studentBooksContent");booksHost?.parentNode?.insertBefore(curriculumNotice,booksHost);}
  if(curriculumNotice)curriculumNotice.textContent="Your school curriculum: "+({"CBC":"Kenya CBC / CBE","8-4-4":"Kenya 8-4-4","Cambridge":"Cambridge International","British":"British Curriculum","IB":"International Baccalaureate (IB)","American":"American Curriculum","Other":"Other curriculum"}[curriculum]||curriculum)+". Only books and videos published by your school are shown in your learning library.";
  const [w,r,v]=await Promise.all([
   db.from("homework").select("id,title,subject,instructions,due_date,work_type").eq("school_id",s.school_id).eq("class_id",s.class_id).eq("status","published").order("due_date"),
   db.from("learning_resources").select("id,title,subject,description,file_path,file_name").eq("school_id",s.school_id).order("created_at",{ascending:false}),
   db.from("learning_videos").select("id,title,subject,description,file_path,file_name").eq("school_id",s.school_id).eq("class_id",s.class_id).eq("status","published").order("created_at",{ascending:false})
  ]);
  if(w.error)throw w.error;if(r.error)throw r.error;if(v.error)throw v.error;
  const work=w.data||[],render=items=>items.length?items.map(x=>'<article class="feed-item"><b>'+esc(x.title)+'</b><p><b>'+esc(x.subject)+'</b></p><p>'+esc(x.instructions)+'</p><small>Due: '+esc(x.due_date)+'</small></article>').join(""):'<p class="empty">Nothing published yet.</p>';
  $("studentHomeworkContent").innerHTML=render(work.filter(x=>(x.work_type||"homework")==="homework"));
  $("studentAssignmentsContent").innerHTML=render(work.filter(x=>x.work_type==="assignment"));
  const videoHost=$("studentVideosContent"),videos=v.data||[];
  videoHost.innerHTML=videos.length?videos.map(x=>'<article class="student-book"><div><b>'+esc(x.title)+'</b><small>'+esc(x.subject||"General")+'</small><p>'+esc(x.description||"")+'</p></div><button type="button" class="btn btn-primary" data-video-play="'+esc(x.id)+'">Play lesson</button></article>').join(""):'<p class="empty">Your teachers have not published videos for this class yet.</p>';
  videoHost.onclick=async e=>{
    const b=e.target.closest("[data-video-play]");if(!b)return;
    const item=videos.find(x=>String(x.id)===b.dataset.videoPlay);if(!item)return;
    const player=$("studentVideoPlayer"),viewer=$("studentVideoViewer");
    b.disabled=true;b.textContent="Loading video…";
    try{
      if(!item.file_path)throw new Error("This lesson has no video file attached. Ask your teacher to upload it again.");
      const {data,error}=await db.storage.from("teacher-videos").createSignedUrl(item.file_path,3600);
      if(error)throw error;
      if(!data?.signedUrl)throw new Error("Could not create a secure video link. Please refresh and try again.");
      $("studentVideoTitle").textContent=item.title;
      player.pause();player.removeAttribute("src");player.load();
      player.src=data.signedUrl;
      viewer.classList.remove("hidden");
      viewer.scrollIntoView({behavior:"smooth",block:"start"});
      player.load();
      try{await player.play();}catch(playError){
        if(playError?.name!=="NotAllowedError")throw playError;
      }
    }catch(err){alert(err.message||"Could not play this lesson video.");}
    finally{b.disabled=false;b.textContent="Play lesson";}
  };
  resources=(r.data||[]).filter(x=>!x.class_id||x.class_id===s.class_id);
  host.innerHTML=resources.length?resources.map(x=>'<article class="student-book"><div><b>'+esc(x.title)+'</b><small>'+esc(x.subject||"General")+' · '+esc(x.file_name)+'</small><p>'+esc(x.description||"")+'</p></div><button class="btn btn-primary" data-book-read="'+x.id+'">Read PDF</button> <button class="btn btn-quiet" data-book-download="'+x.id+'">Download</button></article>').join(""):'<p class="empty">Your school has not uploaded PDF books yet.</p>';
  host.onclick=async e=>{const read=e.target.closest("[data-book-read]"),download=e.target.closest("[data-book-download]"),book=resources.find(x=>x.id===(read?.dataset.bookRead||download?.dataset.bookDownload));if(!book)return;const {data,error}=await db.storage.from("school-library").createSignedUrl(book.file_path,3600,{download:!!download});if(error){alert(error.message);return;}if(read){$("studentPdfTitle").textContent=book.title;$("studentPdfFrame").src=data.signedUrl;$("studentPdfViewer").classList.remove("hidden");$("studentPdfViewer").scrollIntoView({behavior:"smooth"});}else{const a=document.createElement("a");a.href=data.signedUrl;a.download=book.file_name;a.click();}};
 }
 $("studentVideoClose")?.addEventListener("click",()=>{$("studentVideoPlayer").pause();$("studentVideoPlayer").removeAttribute("src");$("studentVideoPlayer").load();$("studentVideoViewer").classList.add("hidden");});
 $("studentPdfClose")?.addEventListener("click",()=>{$("studentPdfFrame").src="";$("studentPdfViewer").classList.add("hidden");});
 return {load};
}