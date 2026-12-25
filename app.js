const $ = (id) => document.getElementById(id);
const supabaseClient = window.supabase?.createClient(window.LETSCHAT_SUPABASE?.url, window.LETSCHAT_SUPABASE?.publishableKey);
let currentUser = null, currentProfile = null, currentRole = null, activeConversationId = null, chats = [], messageChannel = null;
const isAdminRoute = () => window.location.pathname.replace(/\\/+$/, "") === "/admin";
function leaveAdminRoute() { if (isAdminRoute()) window.history.replaceState({}, "", "/"); }

function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove("show"), 2600);
}
function authNotice(message, error) {
  const el = $("authMessage"); el.textContent = message;
  el.className = "auth-message" + (error ? " error" : "");
}
function usernameEmail(username) { return username.trim().toLowerCase() + "@login.letschat.invalid"; }
function showAuth() { $("authGate").hidden = false; $("appShell").hidden = true; $("adminPanel").hidden = true; }
function showApp() { $("authGate").hidden = true; $("appShell").hidden = false; $("appShell").classList.remove("mobile-chat"); $("adminPanel").hidden = true; }
function escapeText(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

$("authToggle").addEventListener("click", () => {
  const signup = $("authTitle").dataset.mode !== "signup";
  $("authTitle").dataset.mode = signup ? "signup" : "signin";
  $("authTitle").textContent = signup ? "Create your LetsChat account" : "Welcome to LetsChat";
  $("authSubtitle").textContent = signup ? "Choose a username and password to get started." : "Sign in with your username and password.";
  $("authSubmit").textContent = signup ? "Create account" : "Sign in";
  $("authToggle").textContent = signup ? "Already registered? Sign in" : "Create a new account";
  authNotice("");
});
$("authForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!supabaseClient) return authNotice("Supabase configuration could not load.", true);
  const username = $("authUsername").value.trim().toLowerCase();
  const password = $("authPassword").value;
  if (!/^[a-z0-9_]{3,24}$/.test(username)) return authNotice("Username must be 3–24 characters: letters, numbers or underscore.", true);
  if (password.length < 8) return authNotice("Use a password with at least 8 characters.", true);
  const submit = $("authSubmit"); submit.disabled = true;
  try {
    if ($("authTitle").dataset.mode === "signup") {
      if (username === "admin") throw new Error("That username is reserved.");
      const { data, error } = await supabaseClient.auth.signUp({
        email: usernameEmail(username), password,
        options: { data: { username, name: username } }
      });
      if (error) throw error;
      if (data.session) await enterApp(data.user);
      else authNotice("Account created. If email confirmation is enabled, disable it in Supabase for username-only accounts, then sign in.");
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email: usernameEmail(username), password });
      if (error) throw error;
      await enterApp(data.user);
    }
  } catch (error) { authNotice(error.message || "Could not authenticate.", true); }
  finally { submit.disabled = false; }
});

async function enterApp(user) {
  currentUser = user;
  const [profileResult, roleResult] = await Promise.all([
    supabaseClient.from("profiles").select("username,display_name,public_uid").eq("id", user.id).single(),
    supabaseClient.from("user_roles").select("role").eq("user_id", user.id).maybeSingle()
  ]);
  if (profileResult.error) throw profileResult.error;
  currentProfile = profileResult.data;
  currentRole = roleResult.data?.role || null;
  showApp();
  $("welcomeName").textContent = currentProfile.display_name || currentProfile.username;
  $("myUsername").textContent = "@" + currentProfile.username;
  $("myUid").textContent = currentProfile.public_uid ? "Private UID · " + currentProfile.public_uid : "Admin account · private ID";
  if ($("profileName")) $("profileName").textContent = currentProfile.display_name || currentProfile.username;
  if ($("profileUsername")) $("profileUsername").textContent = "@" + currentProfile.username;
  $("adminNav").hidden = currentRole !== "admin";
  $("signOutBtn").onclick = async () => { await supabaseClient.auth.signOut(); };
  await loadChats();
  if (isAdminRoute()) {
    if (currentRole === "admin") await openAdmin();
    else { leaveAdminRoute(); toast("Admin access denied."); }
  }
}

async function loadChats() {
  const { data, error } = await supabaseClient.rpc("list_my_chats");
  if (error) { toast(error.message); return; }
  chats = data || []; renderChatList();
  if (activeConversationId && chats.some(c => c.conversation_id === activeConversationId)) await openChat(activeConversationId);
  else if (chats.length) await openChat(chats[0].conversation_id);
  else showEmptyChat();
}
function renderChatList() {
  const list = $("chatList"); list.innerHTML = "";
  const query = $("searchInput").value.toLowerCase();
  chats.filter(c => (c.other_display_name + " " + c.other_username).toLowerCase().includes(query)).forEach(c => {
    const item = document.createElement("button"); item.type = "button";
    item.className = "chat-item" + (c.conversation_id === activeConversationId ? " active" : "");
    item.innerHTML = '<span class="chat-avatar">' + escapeText((c.other_display_name || c.other_username || "?").slice(0,1).toUpperCase()) + '</span><span class="chat-meta"><span class="chat-meta-top"><strong>' + escapeText(c.other_display_name || c.other_username) + '</strong><small>' + escapeText(c.last_message_at ? new Date(c.last_message_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) : "") + '</small></span><span class="chat-meta-bottom"><p>' + escapeText(c.last_message || "Start a conversation") + '</p></span></span>';
    item.onclick = () => openChat(c.conversation_id); list.appendChild(item);
  });
}
function showEmptyChat() {
  activeConversationId = null;
  $("headerName").textContent = "Your conversations";
  $("headerPresence").textContent = "Start a private chat by username";
  $("messages").innerHTML = '<div class="empty-state">No conversations yet.<br>Use <b>＋</b> to start a chat by username.</div>';
  $("messageInput").disabled = true; $("sendMessageBtn").disabled = true;
}
async function openChat(conversationId) {
  activeConversationId = conversationId;
  const chat = chats.find(c => c.conversation_id === conversationId);
  $("headerName").textContent = chat?.other_display_name || chat?.other_username || "Conversation";
  $("headerPresence").textContent = "@" + (chat?.other_username || "");
  $("messageInput").disabled = false; $("sendMessageBtn").disabled = false;
  $("appShell").classList.add("mobile-chat");
  renderChatList();
  const { data, error } = await supabaseClient.from("messages").select("id,sender_id,body,created_at").eq("conversation_id", conversationId).is("deleted_at", null).order("created_at", {ascending:true}).limit(300);
  if (error) return toast(error.message);
  renderMessages(data || []);
  if (messageChannel) await supabaseClient.removeChannel(messageChannel);
  messageChannel = supabaseClient.channel("chat-" + conversationId)
    .on("postgres_changes", {event:"INSERT",schema:"public",table:"messages",filter:"conversation_id=eq." + conversationId}, payload => {
      const node = payload.new; if ($("messages").querySelector('[data-message-id="' + node.id + '"]')) return;
      appendMessage(node); loadChats();
    }).subscribe();
}
function appendMessage(message) {
  const wrap = document.createElement("div");
  wrap.className = "message" + (message.sender_id === currentUser.id ? " mine" : "");
  wrap.dataset.messageId = message.id;
  const bubble = document.createElement("div"); bubble.className = "bubble"; bubble.textContent = message.body;
  const meta = document.createElement("div"); meta.className = "message-meta";
  meta.textContent = new Date(message.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) + (message.sender_id === currentUser.id ? "  ✓" : "");
  wrap.append(bubble, meta);
  if (message.sender_id !== currentUser.id) {
    const report = document.createElement("button"); report.className = "report-link"; report.textContent = "Report";
    report.onclick = async () => {
      const reason = prompt("Why are you reporting this message?");
      if (!reason || reason.trim().length < 3) return;
      const {error} = await supabaseClient.rpc("report_message", {target_message_id:message.id, report_reason:reason.trim()});
      toast(error ? error.message : "Report submitted for moderation.");
    };
    wrap.append(report);
  }
  $("messages").appendChild(wrap); $("messages").scrollTop = $("messages").scrollHeight;
}
function renderMessages(messages) {
  $("messages").innerHTML = '<div class="day-divider"><span>MESSAGES</span></div>';
  messages.forEach(appendMessage);
}
$("messageForm").addEventListener("submit", async event => {
  event.preventDefault();
  const body = $("messageInput").value.trim(); if (!body || !activeConversationId) return;
  $("sendMessageBtn").disabled = true;
  const {error} = await supabaseClient.from("messages").insert({conversation_id:activeConversationId,sender_id:currentUser.id,body});
  $("sendMessageBtn").disabled = false;
  if (error) toast(error.message); else { $("messageInput").value = ""; await loadChats(); }
});
$("newChatBtn").onclick = async () => {
  const username = prompt("Enter the exact LetsChat username:");
  if (!username) return;
  const {data,error} = await supabaseClient.rpc("start_direct_chat", {target_username:username.trim().toLowerCase()});
  if (error) return toast(error.message);
  await loadChats(); await openChat(data);
};
$("searchInput").addEventListener("input", renderChatList);
$("backToChats").onclick = () => $("appShell").classList.remove("mobile-chat");
$("adminNav").onclick = openAdmin;
async function openAdmin() {
  if (!currentUser || currentRole !== "admin") {
    $("adminPanel").hidden = true;
    leaveAdminRoute();
    toast("Admin access denied.");
    return;
  }
  if (!isAdminRoute()) window.history.pushState({}, "", "/admin");
  $("adminPanel").hidden = false;
  const {data,error} = await supabaseClient.rpc("admin_get_reports");
  const list = $("adminReports"); list.innerHTML = "";
  if (error) { list.textContent = error.message; return; }
  if (!data?.length) { list.textContent = "No open reports. Reported messages will appear here."; return; }
  data.forEach(report => {
    const card = document.createElement("article"); card.className = "report-card";
    const h = document.createElement("h3"); h.textContent = "Message reported · @" + report.sender_username;
    const body = document.createElement("p"); body.textContent = report.message_body;
    const reason = document.createElement("p"); reason.textContent = "Reason: " + report.reason;
    const reporter = document.createElement("small"); reporter.textContent = "Reported by @" + report.reporter_username + " · " + new Date(report.reported_at).toLocaleString();
    const actions = document.createElement("div"); actions.className = "report-actions";
    ["reviewed","dismissed"].forEach(status => {
      const b = document.createElement("button"); b.textContent = status === "reviewed" ? "Mark reviewed" : "Dismiss";
      b.onclick = async () => { const {error:err} = await supabaseClient.rpc("admin_set_report_status",{target_report_id:report.report_id,new_status:status}); if(err)toast(err.message);else openAdmin(); };
      actions.appendChild(b);
    });
    card.append(h,body,reason,reporter,actions); list.appendChild(card);
  });
}
$("closeAdmin").onclick = () => { $("adminPanel").hidden = true; leaveAdminRoute(); };
window.addEventListener("popstate", () => {
  if (isAdminRoute()) openAdmin();
  else $("adminPanel").hidden = true;
});
$("profileMenuBtn").onclick = () => toast("Signed in as @" + currentProfile.username + (currentProfile.public_uid ? " · private UID " + currentProfile.public_uid : " · administrator"));
$("emojiBtn").onclick = () => { $("messageInput").value += " 😊"; $("messageInput").focus(); };
$("attachBtn").onclick = () => toast("Media uploads are not enabled in this build yet.");
$("callsBtn").onclick = () => toast("Voice and video calling are not enabled yet.");
$("contactsBtn").onclick = () => $("newChatBtn").click();

(async function init() {
  if (!supabaseClient) { authNotice("Supabase client failed to load. Check config.js.", true); return; }
  const {data:{session}} = await supabaseClient.auth.getSession();
  if (session) { try { await enterApp(session.user); } catch(error) { authNotice(error.message,true); } }
  else showAuth();
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    if (!session) { currentUser=null; currentProfile=null; currentRole=null; if(messageChannel)supabaseClient.removeChannel(messageChannel); showAuth(); leaveAdminRoute(); }
  });
})();
