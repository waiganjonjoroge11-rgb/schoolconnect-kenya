import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"https://schoolconnect-kenya.web.app","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Method not allowed"});
 let admin:any=null,createdId="";
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!anon||!service)return reply(500,{error:"Server configuration is incomplete."});
  const authHeader=req.headers.get("Authorization")||"";
  if(!authHeader.startsWith("Bearer "))return reply(401,{error:"Please sign in as school management."});
  const caller=createClient(url,anon,{global:{headers:{Authorization:authHeader}}});
  const {data:auth,error:authErr}=await caller.auth.getUser();
  if(authErr||!auth.user)return reply(401,{error:"Your session is invalid. Please sign in again."});
  admin=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:manager,error:managerErr}=await admin.from("profiles").select("id,role,school_id,active").eq("id",auth.user.id).maybeSingle();
  if(managerErr||!manager||manager.active!==true||!["school_admin","super_admin"].includes(manager.role))return reply(403,{error:"Only active school management can create bursar accounts."});
  const input=await req.json().catch(()=>null);
  if(!input||typeof input!=="object")return reply(400,{error:"Invalid request body."});
  const schoolId=String(input.school_id||""),name=String(input.full_name||"").trim(),email=String(input.email||"").trim().toLowerCase(),password=String(input.password||""),phone=String(input.phone||"").trim();
  const homeAddress=String(input.home_address||"").trim(),nextKinName=String(input.next_of_kin_name||"").trim(),nextKinRelationship=String(input.next_of_kin_relationship||"").trim(),nextKinPhone=String(input.next_of_kin_phone||"").trim();
  const photoPath=String(input.photo_path||""),idFrontPath=String(input.id_front_path||""),idBackPath=String(input.id_back_path||"");
  const safePath=(path:string)=>path.startsWith(schoolId+"/")&&!path.includes("..")&&path.length<500;
  if(!schoolId||!name||name.length>180||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8||password.length>72||phone.length>40||!homeAddress||homeAddress.length>500||!nextKinName||nextKinName.length>180||!nextKinRelationship||nextKinRelationship.length>80||!nextKinPhone||nextKinPhone.length>40||!safePath(photoPath)||!safePath(idFrontPath)||!safePath(idBackPath))return reply(400,{error:"Complete the bursar’s contact, home address, next-of-kin details and secure document uploads."});
  if(manager.role==="school_admin"&&manager.school_id!==schoolId)return reply(403,{error:"You can only create bursar accounts for your own school."});
  if(manager.role==="super_admin"&&manager.school_id&&manager.school_id!==schoolId)return reply(403,{error:"You can only manage the school assigned to your account."});
  const {data:school,error:schoolErr}=await admin.from("schools").select("id").eq("id",schoolId).maybeSingle();
  if(schoolErr||!school)return reply(404,{error:"School not found."});
  const {data:existing,error:existingErr}=await admin.from("profiles").select("id,role").ilike("email",email).maybeSingle();
  if(existingErr)return reply(400,{error:existingErr.message});
  if(existing)return reply(409,{error:"This email is already registered to a SchoolConnect account. Use another email address."});
  const {data:created,error:createErr}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:name,role:"bursar",school_id:schoolId}});
  if(createErr||!created.user)return reply(400,{error:"Could not create bursar login: "+(createErr?.message||"No account was created.")});
  createdId=created.user.id;
  const {error:profileErr}=await admin.from("profiles").upsert({id:createdId,email,role:"bursar",full_name:name,phone:phone||null,school_id:schoolId,active:true},{onConflict:"id"});
  if(profileErr){
   await admin.auth.admin.deleteUser(createdId);
   return reply(500,{error:"Bursar login was created but the school profile could not be saved: "+profileErr.message});
  }
  const {error:detailsErr}=await admin.from("bursar_private_details").insert({bursar_id:createdId,school_id:schoolId,home_address:homeAddress,next_of_kin_name:nextKinName,next_of_kin_relationship:nextKinRelationship,next_of_kin_phone:nextKinPhone,photo_path:photoPath,id_front_path:idFrontPath,id_back_path:idBackPath});
  if(detailsErr){
   await admin.auth.admin.deleteUser(createdId);
   return reply(500,{error:"Bursar login was created but confidential staff details could not be saved: "+detailsErr.message});
  }
  return reply(200,{success:true,email,full_name:name,school_id:schoolId,bursar_id:createdId});
 }catch(err){
  if(admin&&createdId)await admin.auth.admin.deleteUser(createdId).catch(()=>{});
  console.error("school-create-bursar failed:",err);
  return reply(500,{error:err instanceof Error?err.message:"Bursar account creation failed unexpectedly."});
 }
});
