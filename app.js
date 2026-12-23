const $ = (id) => document.getElementById(id);
const supabaseClient = window.supabase?.createClient(
  window.LETSCHAT_SUPABASE?.url,
  window.LETSCHAT_SUPABASE?.publishableKey
);
window.letsChatSupabase = supabaseClient || null;

const palette = ["linear-gradient(140deg,#4ad5ca,#6377d8)","linear-gradient(140deg,#f1b47d,#e56f8b)","linear-gradient(140deg,#8f83ed,#4bbed0)","linear-gradient(140deg,#e9c56c,#8bbf83)"];
let currentUser = null;
let currentProfile = null;
let chats = [];
let activeId = null;
let realtimeChannel = null;
let authAction = "signin";

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2800);
}
function authNotice(message, error = false) {
  $("authMessage").textContent = message;
  $("authMessage").className = "auth-message" + (error ? " error" : "");
}
function usernameEmail(username) {
  return username.trim().toLowerCase() + "@accounts.letschat.app";
}
function validUsername(username) {
  return /^[a-z0-9_]{3,24}$/.test(username);
}
function activeChat() {
  return chats.find(chat => chat.id === activeId) || null;
}
function initials(name) {
  return (name || "?").trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
}
function formatTime(value) {
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function renderList() {
  const query = $("searchInput").value.trim().toLowerCase();
  const host = $("chatList");
  host.innerHTML = "";
  const visible = chats.filter(chat => (chat.title + " " + chat.preview).toLowerCase().includes(query));
  if (!visible.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = query ? "No matching conversations." : "Your conversations will appear here. Start a new chat to say hello.";
    host.appendChild(empty);
    return;
  }
  visible.forEach((chat, index) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "chat-item" + (chat.id === activeId ? " active" : "");
    item.style.width = "100%";
    const avatar = document.createElement("span");
    avatar.className = "chat-avatar";
    avatar.style.background = palette[index % palette.length];
    avatar.textContent = initials(chat.title);
    const meta = document.createElement("span");
    meta.className = "chat-meta";
    const top = document.createElement("span");
    top.className = "chat-meta-top";
    const title = document.createElement("strong");
    title.textContent = chat.title;
    const time = document.createElement("small");
    time.textContent = chat.lastMessage ? formatTime(chat.lastMessage.created_at) : "";
    top.append(title, time);
    const bottom = document.createElement("span");
    bottom.className = "chat-meta-bottom";
    const preview = document.createElement("span");
    preview.className = "chat-preview";
    preview.textContent = chat.preview || "Start a conversation";
    bottom.appendChild(preview);
    meta.append(top, bottom);
    item.append(avatar, meta);
    item.addEventListener("click", () => selectChat(chat.id));
    host.appendChild(item);
  });
}
function renderMessages() {
  const host = $("messages");
  host.innerHTML = '<div class="day-divider"><span>MESSAGES</span></div>';
  const chat = activeChat();
  if (!chat) {
    const empty = document.createElement("div");
    empty.className = "empty-state message-empty";
    empty.textContent = "Choose a conversation or start a new one.";
    host.appendChild(empty);
    return;
  }
  if (!chat.messages.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state message-empty";
    empty.textContent = "This is the beginning of your conversation. Send a message.";
    host.appendChild(empty);
  }
  chat.messages.forEach(message => {
    const mine = message.sender_id === currentUser.id;
    const row = document.createElement("div");
    row.className = "message" + (mine ? " mine" : "");
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = message.deleted_at ? "This message was deleted" : message.body;
    const meta = document.createElement("div");
    meta.className = "message-meta";
    meta.textContent = formatTime(message.created_at) + (mine ? "  ✓" : "");
    row.append(bubble, meta);
    host.appendChild(row);
  });
  host.scrollTop = host.scrollHeight;
}
function renderHeader() {
  const chat = activeChat();
  if (!chat) {
    $("headerName").textContent = "Your conversations";
    $("headerAvatar").textContent = "✦";
    $("headerPresence").textContent = "Private messaging";
    $("detailName").textContent = "NOVA";
    $("detailStatus").textContent = "Your space";
    return;
  }
  $("headerName").textContent = chat.title;
  $("headerAvatar").textContent = initials(chat.title);
  $("detailAvatar").textContent = initials(chat.title);
  $("detailName").textContent = chat.title;
  $("headerPresence").textContent = chat.is_group ? "Group conversation" : "LetsChat member";
  $("detailStatus").textContent = chat.is_group ? "Group conversation" : "Private conversation";
}
function renderAll() {
  renderList();
  renderHeader();
  renderMessages();
}
function selectChat(id) {
  activeId = id;
  renderAll();
  document.querySelector(".app-shell").classList.add("mobile-chat");
}
async function loadChats() {
  const { data: memberships, error } = await supabaseClient
    .from("conversation_members")
    .select("conversation_id, conversations(id,is_group,title,created_at)")
    .eq("user_id", currentUser.id);
  if (error) throw error;
  const next = [];
  for (const membership of memberships || []) {
    const conversation = membership.conversations;
    if (!conversation) continue;
    const [{ data: members, error: membersError }, { data: messages, error: messagesError }] = await Promise.all([
      supabaseClient.from("conversation_members").select("user_id").eq("conversation_id", conversation.id),
      supabaseClient.from("messages").select("id,conversation_id,sender_id,body,message_type,created_at,deleted_at").eq("conversation_id", conversation.id).order("created_at", { ascending: true }).limit(300)
    ]);
    if (membersError) throw membersError;
    if (messagesError) throw messagesError;
    const memberIds = (members || []).map(member => member.user_id);
    const otherIds = memberIds.filter(id => id !== currentUser.id);
    const { data: otherProfiles, error: profilesError } = otherIds.length
      ? await supabaseClient.from("profiles").select("id,username,display_name,public_id").in("id", otherIds)
      : { data: [], error: null };
    if (profilesError) throw profilesError;
    const other = otherProfiles || [];
    const title = conversation.is_group
      ? (conversation.title || "Group conversation")
      : (other[0]?.display_name || other[0]?.username || "New conversation");
    const ordered = messages || [];
    const last = ordered[ordered.length - 1] || null;
    next.push({ id: conversation.id, title, is_group: conversation.is_group, memberIds, created_at: conversation.created_at, messages: ordered, lastMessage: last, preview: last?.body || "Start a conversation" });
  }
  next.sort((a, b) => new Date(b.lastMessage?.created_at || b.created_at || 0) - new Date(a.lastMessage?.created_at || a.created_at || 0));
  chats = next;
  if (!chats.some(chat => chat.id === activeId)) activeId = chats[0]?.id || null;
  renderAll();
}
async function startChat() {
  const handle = prompt("Enter the exact username of the person you want to message:");
  if (!handle) return;
  const username = handle.trim().replace(/^@/, "").toLowerCase();
  if (!validUsername(username)) {
    toast("Use a username with 3–24 letters, numbers or underscores.");
    return;
  }
  const { data: person, error } = await supabaseClient.from("profiles")
    .select("id,username,display_name")
    .eq("username", username)
    .maybeSingle();
  if (error) return toast(error.message);
  if (!person) return toast("That username was not found.");
  if (person.id === currentUser.id) return toast("You cannot start a chat with yourself.");
  const existing = chats.find(chat => !chat.is_group && chat.memberIds?.includes(person.id));
  if (existing) return selectChat(existing.id);
  const { data: conversationId, error: createError } = await supabaseClient.rpc("create_conversation", { member_ids: [person.id], group_title: null });
  if (createError) return toast(createError.message);
  await loadChats();
  selectChat(conversationId);
}
async function sendMessage(event) {
  event.preventDefault();
  const body = $("messageInput").value.trim();
  const chat = activeChat();
  if (!body || !chat) return;
  $("sendButton").disabled = true;
  const { error } = await supabaseClient.from("messages").insert({
    conversation_id: chat.id,
    sender_id: currentUser.id,
    body,
    message_type: "text"
  });
  $("sendButton").disabled = false;
  if (error) return toast(error.message);
  $("messageInput").value = "";
  await loadChats();
}
function subscribeRealtime() {
  if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
  realtimeChannel = supabaseClient.channel("letschat-live-" + currentUser.id)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, payload => {
      if (chats.some(chat => chat.id === payload.new.conversation_id)) loadChats().catch(error => toast(error.message));
    })
    .subscribe();
}
async function showSignedIn(user) {
  currentUser = user;
  const { data: profile, error } = await supabaseClient.from("profiles")
    .select("id,public_id,username,display_name,avatar_url")
    .eq("id", user.id).single();
  if (error) {
    authNotice("Your account profile is still being prepared. Please refresh in a moment.", true);
    return;
  }
  currentProfile = profile;
  $("authGate").hidden = true;
  document.querySelector(".app-shell").hidden = false;
  const display = profile.display_name || profile.username;
  $("userAvatar").textContent = initials(display);
  $("userIdentity").textContent = "@" + profile.username + " · ID " + String(profile.public_id).padStart(6, "0");
  $("sidebarStatus").textContent = "Connected to NOVA";
  try {
    await loadChats();
    subscribeRealtime();
  } catch (error) {
    toast("Chat loading failed: " + error.message);
  }
}
async function signOut() {
  if (realtimeChannel) await supabaseClient.removeChannel(realtimeChannel);
  await supabaseClient.auth.signOut();
}
function bindEvents() {
  $("authToggle").addEventListener("click", () => {
    authAction = authAction === "signin" ? "signup" : "signin";
    $("authTitle").textContent = authAction === "signup" ? "Create your account" : "Welcome back";
    $("authSubtitle").textContent = authAction === "signup" ? "Choose a username and secure your NOVA account." : "Sign in to continue your conversations.";
    $("displayNameLabel").hidden = authAction !== "signup";
    $("authToggle").textContent = authAction === "signup" ? "Already have an account? Sign in" : "Create a new account";
    $("authSubmit").textContent = authAction === "signup" ? "Create account" : "Sign in";
    authNotice("");
  });
  $("authForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (!supabaseClient) return authNotice("Supabase could not load. Check your connection.", true);
    const username = $("authUsername").value.trim().toLowerCase();
    const password = $("authPassword").value;
    const displayName = $("displayName").value.trim();
    if (!validUsername(username)) return authNotice("Username must be 3–24 characters: letters, numbers and underscores.", true);
    if (password.length < 8) return authNotice("Use a password with at least 8 characters.", true);
    if (username === "admin001") return authNotice("This username is reserved. Owner access must be provisioned privately.", true);
    const button = $("authSubmit");
    button.disabled = true;
    try {
      const email = usernameEmail(username);
      if (authAction === "signup") {
        const { data, error } = await supabaseClient.auth.signUp({
          email,
          password,
          options: { data: { username, display_name: displayName || username } }
        });
        if (error) throw error;
        if (!data.session) {
          authNotice("Account request received. Ask the project owner to disable email confirmations for username-only sign-up, then sign in.");
        } else {
          authNotice("Account created. Loading your NOVA space…");
        }
      } else {
        const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (error) {
      authNotice(error.message || "Authentication failed.", true);
    } finally {
      button.disabled = false;
    }
  });
  $("messageForm").addEventListener("submit", sendMessage);
  $("searchInput").addEventListener("input", renderList);
  $("newChatBtn").addEventListener("click", startChat);
  $("signOutBtn").addEventListener("click", signOut);
  $("attachBtn").addEventListener("click", () => toast("Secure file uploads will be enabled after Storage policies are installed."));
  $("emojiBtn").addEventListener("click", () => { $("messageInput").value += " 😊"; $("messageInput").focus(); });
  ["voiceBtn","videoBtn","callsBtn","contactsBtn","chatSearchBtn","moreBtn","profileCallBtn"].forEach(id => $(id).addEventListener("click", () => toast("Calling and advanced tools are not enabled yet.")));
  $("profileMessageBtn").addEventListener("click", () => $("messageInput").focus());
  $("userAvatar").addEventListener("click", () => toast("Account: @" + currentProfile.username + " · Public ID " + String(currentProfile.public_id).padStart(6, "0")));
}
async function init() {
  bindEvents();
  if (!supabaseClient) return authNotice("Supabase could not load. Check your connection.", true);
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session) await showSignedIn(session.user);
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    if (session) {
      setTimeout(() => showSignedIn(session.user).catch(error => toast(error.message)), 0);
    } else {
      currentUser = null;
      currentProfile = null;
      chats = [];
      activeId = null;
      $("authGate").hidden = false;
      document.querySelector(".app-shell").hidden = true;
      if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
    }
  });
}
init().catch(error => authNotice(error.message, true));
