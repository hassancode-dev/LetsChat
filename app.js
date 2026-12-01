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
