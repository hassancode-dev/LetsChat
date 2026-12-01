const $ = (id) => document.getElementById(id);

// Supabase browser client. The publishable key is public by design; RLS protects data.
const supabaseClient = window.supabase?.createClient(
  window.LETSCHAT_SUPABASE?.url,
  window.LETSCHAT_SUPABASE?.publishableKey
);
window.letsChatSupabase = supabaseClient || null;

const palette = ["linear-gradient(140deg,#4ad5ca,#6377d8)","linear-gradient(140deg,#f1b47d,#e56f8b)","linear-gradient(140deg,#8f83ed,#4bbed0)","linear-gradient(140deg,#e9c56c,#8bbf83)"];
let chats = [
 {id:1,name:"Ayesha Khan",initial:"A",color:palette[0],time:"Now",preview:"That sounds like a great idea ✨",online:true,group:false,unread:0,messages:[["them","Hey! Have you seen the new design?","10:42"],["mine","Just opened it. The 3D details look amazing.","10:43"],["them","That sounds like a great idea ✨","10:44"]]},
 {id:2,name:"Creative Minds",initial:"✦",color:palette[2],time:"10:32",preview:"Hamza: shared the moodboard",online:true,group:true,unread:2,messages:[["them","Hamza","10:30"],["them","I shared the moodboard in the group.","10:32"]]},
 {id:3,name:"Hamza Ali",initial:"H",color:palette[1],time:"Yesterday",preview:"Catch you later!",online:false,group:false,unread:0,messages:[["them","Catch you later!","Yesterday"]]},
 {id:4,name:"Design Team",initial:"D",color:palette[3],time:"Mon",preview:"You: Let's review the prototype",online:false,group:true,unread:0,messages:[["mine","Let's review the prototype","Mon"]]}
];
let activeId=1, filter="all";
const saved = localStorage.getItem("letschat-demo");
if(saved){try{const parsed=JSON.parse(saved);if(Array.isArray(parsed)&&parsed.length)chats=parsed;}catch(e){}}
function persist(){localStorage.setItem("letschat-demo",JSON.stringify(chats));}
function active(){return chats.find(c=>c.id===activeId)||chats[0];}
function renderList(){
 const q=$("searchInput").value.toLowerCase();
 $("chatList").innerHTML="";
 chats.filter(c=>(filter==="all"||(filter==="unread"&&c.unread)||(filter==="groups"&&c.group))&&(`${c.name} ${c.preview}`.toLowerCase().includes(q))).forEach(c=>{
  const el=document.createElement("div");el.className="chat-item"+(c.id===activeId?" active":"");
  el.innerHTML=`<div class="chat-avatar" style="background:${c.color}">${c.initial}</div><div class="chat-meta"><div class="chat-meta-top"><strong></strong><small></small></div><div class="chat-meta-bottom"><p></p>${c.unread?`<span class="unread">${c.unread}</span>`:""}</div></div>`;
  el.querySelector("strong").textContent=c.name;el.querySelector("small").textContent=c.time;el.querySelector("p").textContent=c.preview;
  el.onclick=()=>selectChat(c.id);$("chatList").appendChild(el);
 });
}
function renderMessages(){
 const c=active();$("messages").innerHTML='<div class="day-divider"><span>TODAY</span></div>';
 c.messages.forEach(m=>{const node=document.createElement("div");node.className="message "+(m[0]==="mine"?"mine":"");const bubble=document.createElement("div");bubble.className="bubble";bubble.textContent=m[1];const meta=document.createElement("div");meta.className="message-meta";meta.textContent=m[2]+(m[0]==="mine"?"  ✓✓":"");node.append(bubble,meta);$("messages").appendChild(node);});
 $("messages").scrollTop=$("messages").scrollHeight;
}
function renderHeader(){const c=active();$("headerAvatar").textContent=c.initial;$("headerAvatar").style.background=c.color;$("headerName").textContent=c.name;$("headerPresence").innerHTML=c.online?"<i></i> Online":"Last seen recently";$("detailAvatar").textContent=c.initial;$("detailAvatar").style.background=c.color;$("detailName").textContent=c.name;$("detailStatus").textContent=c.online?"Online · available":"Last seen recently";}
function selectChat(id){activeId=id;const c=active();c.unread=0;renderAll();document.querySelector(".app-shell").classList.add("mobile-chat");}
function renderAll(){renderList();renderHeader();renderMessages();persist();}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove("show"),2600);}
$("messageForm").addEventListener("submit",e=>{e.preventDefault();const value=$("messageInput").value.trim();if(!value)return;const c=active();const now=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});c.messages.push(["mine",value,now]);c.preview=value;c.time="Now";$("messageInput").value="";renderAll();});
$("searchInput").addEventListener("input",renderList);
document.querySelectorAll(".filter").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".filter").forEach(x=>x.classList.remove("active"));b.classList.add("active");filter=b.dataset.filter;renderList();}));
$("newChatBtn").onclick=()=>{const name=prompt("Enter a display name for the new demo chat:");if(!name||!name.trim())return;const id=Math.max(...chats.map(c=>c.id))+1;chats.unshift({id,name:name.trim(),initial:name.trim()[0].toUpperCase(),color:palette[id%palette.length],time:"Now",preview:"Start a conversation",online:false,group:false,unread:0,messages:[]});selectChat(id);};
$("attachBtn").onclick=()=>$("fileInput").click();
$("fileInput").onchange=e=>{const f=e.target.files[0];if(f)toast(`"${f.name}" selected — file uploads need a backend.`);e.target.value="";};
$("emojiBtn").onclick=()=>{$("messageInput").value+=" 😊";$("messageInput").focus();};
["voiceBtn","videoBtn","callsBtn","contactsBtn","chatSearchBtn","moreBtn","profileCallBtn"].forEach(id=>$(id).onclick=()=>toast("This feature needs the live backend to be connected."));
$("profileMessageBtn").onclick=()=>$("messageInput").focus();
document.querySelector(".avatar.tiny").onclick=()=>toast("Profile and account settings are not enabled in demo mode.");
renderAll();

// --- Supabase authentication gate ---
let authMode = "email";
let authAction = "signin";
let phoneOtpPending = false;
const authGate = document.getElementById("authGate");
const appShell = document.querySelector(".app-shell");
const authMessage = document.getElementById("authMessage");
function authNotice(message, isError=false){authMessage.textContent=message;authMessage.className="auth-message"+(isError?" error":"");}
function setAuthMode(mode){
 authMode=mode;phoneOtpPending=false;
 document.querySelectorAll("[data-auth-mode]").forEach(b=>b.classList.toggle("active",b.dataset.authMode===mode));
 document.getElementById("authEmailLabel").hidden=mode!=="email";
 document.getElementById("authPhoneLabel").hidden=mode!=="phone";
 document.getElementById("authPasswordLabel").hidden=mode!=="email";
 document.getElementById("authOtpLabel").hidden=!(mode==="phone"&&phoneOtpPending);
 document.getElementById("authSubmit").textContent=mode==="phone"?(phoneOtpPending?"Verify code":"Send SMS code"):(authAction==="signup"?"Create account":"Sign in");
 authNotice("");
}
function showSignedIn(user){
 authGate.hidden=true;appShell.hidden=false;
 const name=user?.user_metadata?.name||user?.user_metadata?.full_name||user?.email||user?.phone||"Your account";
 const avatar=document.querySelector(".avatar.tiny");if(avatar)avatar.textContent=name[0].toUpperCase();
 const foot=document.querySelector(".sidebar-footer");if(foot)foot.innerHTML='<span class="status-pip"></span> Signed in <button id="signOutBtn" class="auth-signout">Sign out</button>';
 document.getElementById("signOutBtn")?.addEventListener("click",async()=>{await supabaseClient.auth.signOut();});
}
document.querySelectorAll("[data-auth-mode]").forEach(b=>b.addEventListener("click",()=>setAuthMode(b.dataset.authMode)));
document.getElementById("authToggle").addEventListener("click",()=>{
 authAction=authAction==="signin"?"signup":"signin";
 document.getElementById("authTitle").textContent=authAction==="signup"?"Create your LetsChat account":"Welcome to LetsChat";
 document.getElementById("authToggle").textContent=authAction==="signup"?"Already have an account? Sign in":"Create a new account";
 document.getElementById("authSubmit").textContent=authAction==="signup"?"Create account":"Sign in";
 authNotice("");
});
document.getElementById("authForm").addEventListener("submit",async e=>{
 e.preventDefault();
 if(!supabaseClient){authNotice("Supabase client could not load. Check your internet connection and configuration.",true);return;}
 const submit=document.getElementById("authSubmit");submit.disabled=true;
 try{
  if(authMode==="email"){
   const email=document.getElementById("authEmail").value.trim(),password=document.getElementById("authPassword").value;
   if(!email||password.length<8)throw new Error("Enter a valid email and a password of at least 8 characters.");
   if(authAction==="signup"){
    const {data,error}=await supabaseClient.auth.signUp({email,password,options:{emailRedirectTo:location.origin}});
    if(error)throw error;
    if(data.session)showSignedIn(data.user);else authNotice("Account created. Check your email for the confirmation link, then return here to sign in.");
   }else{
    const {data,error}=await supabaseClient.auth.signInWithPassword({email,password});
    if(error)throw error;showSignedIn(data.user);
   }
  }else{
   const phone=document.getElementById("authPhone").value.trim();
   if(!phone.startsWith("+")||phone.length<8)throw new Error("Enter your phone number with country code, e.g. +923001234567.");
   if(!phoneOtpPending){
    const {error}=await supabaseClient.auth.signInWithOtp({phone});if(error)throw error;
    phoneOtpPending=true;document.getElementById("authOtpLabel").hidden=false;submit.textContent="Verify code";authNotice("SMS code requested. Enter the code sent to your phone.");
   }else{
    const token=document.getElementById("authOtp").value.trim();
    const {data,error}=await supabaseClient.auth.verifyOtp({phone,token,type:"sms"});if(error)throw error;
    showSignedIn(data.user);
   }
  }
 }catch(error){authNotice(error.message||"Authentication failed.",true);}
 finally{submit.disabled=false;}
});
document.getElementById("googleAuth").addEventListener("click",async()=>{
 if(!supabaseClient){authNotice("Supabase client is unavailable.",true);return;}
 const {error}=await supabaseClient.auth.signInWithOAuth({provider:"google",options:{redirectTo:location.origin}});
 if(error)authNotice(error.message,true);
});
(async()=>{
 if(!supabaseClient){authNotice("Unable to connect to Supabase. Check your connection.",true);return;}
 const {data:{session}}=await supabaseClient.auth.getSession();
 if(session)showSignedIn(session.user);
 supabaseClient.auth.onAuthStateChange((_event,session)=>{if(session)showSignedIn(session.user);else{authGate.hidden=false;appShell.hidden=true;}});
 setAuthMode("email");
})();
