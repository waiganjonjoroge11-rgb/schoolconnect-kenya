import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"https://schoolconnect-kenya.web.app","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service)return reply(500,{error:"Server configuration is incomplete."});
  const authHeader=req.headers.get("Authorization")||"";
  if(!authHeader.startsWith("Bearer "))return reply(401,{error:"Please sign in as school management."});
  const caller=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
  const {data:auth,error:authErr}=await caller.auth.getUser();
  if(authErr||!auth.user)return reply(401,{error:"Your session is invalid. Please sign in again."});
  const admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:manager,error:managerErr}=await admin.from("profiles").select("id,role,school_id,active").eq("id",auth.user.id).maybeSingle();
  if(managerErr||!manager||manager.active!==true||!["school_admin","super_admin"].includes(manager.role))return reply(403,{error:"Only active school management can delete parent registrations."});
  const input=await req.json().catch(()=>null);
  const schoolId=String(input?.school_id||""),email=String(input?.email||"").trim().toLowerCase();
  if(!schoolId||!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return reply(400,{error:"A valid school and parent email are required."});
  if(manager.role==="school_admin"&&manager.school_id!==schoolId)return reply(403,{error:"You can only manage parents for your own school."});
  if(manager.role==="super_admin"&&manager.school_id&&manager.school_id!==schoolId)return reply(403,{error:"You can only manage the school assigned to your account."});
  const {data:school,error:schoolErr}=await admin.from("schools").select("id").eq("id",schoolId).maybeSingle();
  if(schoolErr||!school)return reply(404,{error:"School not found."});
  const {data:links,error:linksErr}=await admin.from("student_guardian_invites").select("id").eq("school_id",schoolId).ilike("parent_email",email);
  if(linksErr)return reply(400,{error:"Could not load this parent's student links: "+linksErr.message});
  if(!links?.length)return reply(404,{error:"No parent registration was found for this school."});
  const {error:deleteLinksErr}=await admin.from("student_guardian_invites").delete().eq("school_id",schoolId).ilike("parent_email",email);
  if(deleteLinksErr)return reply(400,{error:"Could not remove parent student links: "+deleteLinksErr.message});
  const {data:remaining,error:remainingErr}=await admin.from("student_guardian_invites").select("id").ilike("parent_email",email).limit(1);
  if(remainingErr)return reply(500,{error:"Parent links were removed from this school, but account cleanup could not be checked: "+remainingErr.message});
  if(remaining?.length)return reply(200,{success:true,account_deleted:false,removed_links:links.length});
  const {data:profile,error:profileErr}=await admin.from("profiles").select("id,role").ilike("email",email).maybeSingle();
  if(profileErr)return reply(500,{error:"Parent links were removed, but the account could not be checked: "+profileErr.message});
  if(profile?.role==="parent"){
   const {error:profileDeleteErr}=await admin.from("profiles").delete().eq("id",profile.id);
   if(profileDeleteErr)return reply(500,{error:"Parent links were removed, but the profile could not be deleted: "+profileDeleteErr.message});
   const {error:authDeleteErr}=await admin.auth.admin.deleteUser(profile.id);
   if(authDeleteErr)return reply(500,{error:"Parent links were removed, but the login account could not be deleted: "+authDeleteErr.message});
   return reply(200,{success:true,account_deleted:true,removed_links:links.length});
  }
  return reply(200,{success:true,account_deleted:false,removed_links:links.length});
 }catch(err){console.error("parent-account-delete failed:",err);return reply(500,{error:err instanceof Error?err.message:"Parent deletion failed unexpectedly."});}
});