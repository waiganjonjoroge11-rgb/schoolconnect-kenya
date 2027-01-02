import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const allowedOrigins=new Set([
 "https://schoolconnect-kenya.web.app",
 "https://schoolconnect-kenya.firebaseapp.com",
 "https://localhost",
 "http://localhost",
 "capacitor://localhost",
 "http://localhost:5173",
 "http://127.0.0.1:5173"
]);
const corsFor=(origin:string)=>({
 "Access-Control-Allow-Origin":allowedOrigins.has(origin)?origin:"https://schoolconnect-kenya.web.app",
 "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
 "Access-Control-Allow-Methods":"POST, OPTIONS",
 "Access-Control-Max-Age":"86400",
 "Content-Type":"application/json",
 "Vary":"Origin"
});
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin")||"";
 const cors=corsFor(origin);
 const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:cors});
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service)return reply(500,{error:"Server configuration is incomplete."});
  const authHeader=req.headers.get("Authorization")||"";if(!authHeader.startsWith("Bearer "))return reply(401,{error:"Please sign in as school management."});
  const caller=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
  const {data:auth,error:authErr}=await caller.auth.getUser();if(authErr||!auth.user)return reply(401,{error:"Your session is invalid. Please sign in again."});
  const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:manager,error:managerErr}=await admin.from("profiles").select("id,role,school_id,active").eq("id",auth.user.id).maybeSingle();
  if(managerErr||!manager||manager.active!==true||!["school_admin","super_admin"].includes(manager.role))return reply(403,{error:"Only active school management can create parent accounts."});
  const input=await req.json().catch(()=>null);if(!input||typeof input!=="object")return reply(400,{error:"Invalid request body."});
  const schoolId=String(input.school_id||""),name=String(input.full_name||"").trim(),email=String(input.email||"").trim().toLowerCase(),password=String(input.password||""),relationship=String(input.relationship||"Parent").trim();
  const studentIds=[...new Set(Array.isArray(input.student_ids)?input.student_ids.map(String):[])];
  if(!schoolId||!name||name.length>180||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length>128||studentIds.length<1||studentIds.length>50)return reply(400,{error:"Enter the parent name, valid email, and select between 1 and 50 existing children."});
  if(manager.role==="school_admin"&&manager.school_id!==schoolId)return reply(403,{error:"You can only register parents for your own school."});
  if(manager.role==="super_admin"&&manager.school_id&&manager.school_id!==schoolId)return reply(403,{error:"You can only manage the school assigned to your account."});
  const {data:school,error:schoolErr}=await admin.from("schools").select("id").eq("id",schoolId).maybeSingle();if(schoolErr||!school)return reply(404,{error:"School not found."});
  const {data:children,error:childrenErr}=await admin.from("students").select("id").eq("school_id",schoolId).in("id",studentIds);
  if(childrenErr)return reply(400,{error:childrenErr.message});if(!children||children.length!==studentIds.length)return reply(400,{error:"One or more selected children do not belong to this school."});
  const {data:users,error:usersErr}=await admin.auth.admin.listUsers({page:1,perPage:1000});if(usersErr)return reply(500,{error:"Could not check existing parent accounts: "+usersErr.message});
  const existingUser=users.users.find(u=>u.email?.toLowerCase()===email);
  const {data:profile,error:profileErr}=await admin.from("profiles").select("id,role,email").ilike("email",email).maybeSingle();
  if(profileErr)return reply(400,{error:profileErr.message});
  if(profile&&profile.role!=="parent")return reply(409,{error:"This email already belongs to a "+profile.role.replaceAll("_"," ")+" account. Use a different parent email."});
  if(existingUser&&profile&&profile.id!==existingUser.id)return reply(409,{error:"This email belongs to an older account record that needs administrator review."});
  let parentId=existingUser?.id||"";
  if(existingUser){
   if(!profile||profile.role!=="parent")return reply(409,{error:"This email already belongs to an account that is not registered as a parent."});
   // Existing parent credentials are never changed by this workflow.
   const {error:updateMetaErr}=await admin.auth.admin.updateUserById(existingUser.id,{email_confirm:true,user_metadata:{...existingUser.user_metadata,full_name:name,role:"parent"}});
   if(updateMetaErr)return reply(400,{error:"Could not update parent details: "+updateMetaErr.message});
  }else{
   if(password.length<8)return reply(400,{error:"A new parent account requires a password of at least 8 characters."});
   const {data:created,error:createErr}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:name,role:"parent"}});
   if(createErr||!created.user)return reply(400,{error:"Could not create the parent login account: "+(createErr?.message||"No account was created.")});
   parentId=created.user.id;
  }
  const {error:upsertErr}=await admin.from("profiles").upsert({id:parentId,email,role:"parent",school_id:schoolId,full_name:name,active:true},{onConflict:"id"});
  if(upsertErr)return reply(500,{error:"The parent account could not be prepared: "+upsertErr.message});
  // Keep the invitation record and the live parent dashboard relationship in sync.
  // The parent portal reads student_guardians; an invitation alone does not grant child access.
  const now=new Date().toISOString();
  for(const studentId of studentIds){
   const {data:prior,error:priorErr}=await admin.from("student_guardian_invites").select("id").eq("school_id",schoolId).eq("student_id",studentId).ilike("parent_email",email).maybeSingle();
   if(priorErr)return reply(400,{error:priorErr.message});
   const inviteRow={school_id:schoolId,student_id:studentId,parent_email:email,relationship,created_by:manager.id,accepted_parent_id:parentId,accepted_at:now};
   const inviteResult=prior?await admin.from("student_guardian_invites").update(inviteRow).eq("id",prior.id):await admin.from("student_guardian_invites").insert(inviteRow);
   if(inviteResult.error)return reply(400,{error:"Parent account was prepared, but the parent invitation could not be saved: "+inviteResult.error.message});
   const {error:guardianErr}=await admin.from("student_guardians").upsert({
    school_id:schoolId,student_id:studentId,parent_id:parentId,relationship,is_primary:false
   },{onConflict:"student_id,parent_id"});
   if(guardianErr)return reply(400,{error:"Parent account was prepared, but the live student-to-parent link could not be saved: "+guardianErr.message});
  }
  // When editing a parent, remove only this school's links that were unticked.
  const {error:removeLinksErr}=await admin.from("student_guardians").delete()
   .eq("school_id",schoolId).eq("parent_id",parentId).not("student_id","in","("+studentIds.join(",")+")");
  if(removeLinksErr)return reply(400,{error:"Selected child links were saved, but old links could not be updated: "+removeLinksErr.message});
  const {error:removeInvitesErr}=await admin.from("student_guardian_invites").delete()
   .eq("school_id",schoolId).ilike("parent_email",email).not("student_id","in","("+studentIds.join(",")+")");
  if(removeInvitesErr)return reply(400,{error:"Selected child links were saved, but the parent directory could not be refreshed: "+removeInvitesErr.message});
  const {error:syncErr}=await admin.from("profiles").update({email,role:"parent",school_id:schoolId,active:true,full_name:name}).eq("id",parentId);
  if(syncErr)return reply(500,{error:"Parent account was created, but child linking could not be refreshed: "+syncErr.message});
  return reply(200,{success:true,email,parent_id:parentId,account_created:!existingUser,linked_children:studentIds.length});
 }catch(err){console.error("parent-account-invite failed:",err);return reply(500,{error:err instanceof Error?err.message:"Parent invitation failed unexpectedly."});}
});