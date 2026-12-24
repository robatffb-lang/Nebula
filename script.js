// ==========================================================================
// CONFIGURATION & STATE
// ==========================================================================
const API_ENDPOINT = "https://nebula-backend.vercel.app/api/chat";
const TYPING_SPEED_MS = 20;
const COOLDOWN_DURATION_MS = 60 * 60 * 1000;

const MODEL_LIMITS = {
  "mini-x": Infinity,
  flash: 1000,
  pro: 1000,
};

let currentAbortController = null;
let conversationHistory = [];
let isUserLoggedIn = false;
let currentAccountId = null;
let allSavedChats = [];
let currentChatId = null;
let imageGenerationMode = false;
let attachedFiles = [];
let currentModel = "mini-x";
let activeModifiers = new Set();
let messageCount = Number.parseInt(localStorage.getItem("chat_msg_count") || "0", 10) || 0;
let cooldownTimer = null;
let isOtpSent = false;

const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const loaderBadge = document.getElementById("loader-badge");
const userInput = document.getElementById("user-input");
const sendBtn = document.getElementById("send-btn");
const welcomeScreen = document.getElementById("welcome-screen");
const welcomeSubtext = document.getElementById("welcome-subtext");
const messagesList = document.getElementById("messages-list");
const newChatBtn = document.getElementById("new-chat-btn");
const historyList = document.getElementById("history-list");

const translations = {
  en: {
    welcomeSub: "Your personal, professional AI assistant.",
    inputPlaceholder: "Message Nebula...",
    newChat: "New chat",
    chatHistory: "Chat History",
    signUp: "Sign Up",
    disclaimer: "Nebula is an AI assistant, its reply may not be fully correct.",
    loadingEngine: "Loading AI Engine...",
    startingLoad: "Engine Ready",
    card1Title: "Write code",
    card1Desc: "Sort an array of objects in JS",
    card2Title: "Explain concepts",
    card2Desc: "Quantum computing for beginners",
    card3Title: "Creative writing",
    card3Desc: "Brainstorm a sci-fi storyline",
  },
  zh: {
    welcomeSub: "你的个人且专业的AI助手。",
    inputPlaceholder: "给 Nebula 发送消息...",
    newChat: "新建对话",
    chatHistory: "历史对话",
    signUp: "注册 / 登录",
    disclaimer: "Nebula 是一个 AI 助手，其回复可能不完全准确。",
    loadingEngine: "AI 引擎准备好了",
    startingLoad: "AI 引擎准备好了",
    card1Title: "编写代码",
    card1Desc: "在 JS 中对对象数组进行排序",
    card2Title: "解释概念",
    card2Desc: "适合初学者的量子计算",
    card3Title: "创意写作",
    card3Desc: "构思科幻故事构架",
  },
  es: {
    welcomeSub: "Tu asistente de IA personal y profesional.",
    inputPlaceholder: "Enviar mensaje a Nebula...",
    newChat: "Nuevo chat",
    chatHistory: "Historial de chat",
    signUp: "Registrarse",
    disclaimer: "Nebula es un asistente de IA, sus respuestas pueden no ser del todo correctas.",
    loadingEngine: "Motor listo",
    startingLoad: "Motor listo",
    card1Title: "Escribir código",
    card1Desc: "Ordenar un arreglo de objetos en JS",
    card2Title: "Explicar conceptos",
    card2Desc: "Computación cuántica para principiantes",
    card3Title: "Escritura creativa",
    card3Desc: "Lluvia de ideas para una historia sci-fi",
  },
  ms: {
    welcomeSub: "Pembantu AI peribadi dan profesional anda.",
    inputPlaceholder: "Mesej Nebula...",
    newChat: "Sembang Baharu",
    chatHistory: "Sejarah Sembang",
    signUp: "Daftar",
    disclaimer: "Nebula ialah pembantu AI, jawapannya mungkin tidak tepat sepenuhnya.",
    loadingEngine: "Sedia Enjin",
    startingLoad: "Sedia Enjin",
    card1Title: "Tulis kod",
    card1Desc: "Susun tatasusunan objek dalam JS",
    card2Title: "Terangkan konsep",
    card2Desc: "Pengkomputeran kuantum untuk pemula",
    card3Title: "Penulisan kreatif",
    card3Desc: "Sumbang saran cerita rekaan sains",
  },
};

// ==========================================================================
// COOLDOWN & MODEL LIMITS
// ==========================================================================
function checkCooldownStatus() {
  const endTime = Number.parseInt(localStorage.getItem("cooldown_end_time") || "0", 10);
  if (!endTime) return false;
  const remaining = endTime - Date.now();
  if (remaining > 0) {
    startCooldownTimer(remaining);
    return true;
  }
  resetCooldown();
  return false;
}

function triggerCooldown() {
  const endTime = Date.now() + COOLDOWN_DURATION_MS;
  localStorage.setItem("cooldown_end_time", String(endTime));
  startCooldownTimer(COOLDOWN_DURATION_MS);
}

function startCooldownTimer(durationMs) {
  if (userInput) userInput.disabled = true;
  if (sendBtn) sendBtn.disabled = true;
  updateTimerUI(durationMs);

  if (cooldownTimer) clearInterval(cooldownTimer);
  cooldownTimer = setInterval(() => {
    const endTime = Number.parseInt(localStorage.getItem("cooldown_end_time") || "0", 10);
    const remaining = endTime - Date.now();
    if (remaining <= 0) {
      clearInterval(cooldownTimer);
      resetCooldown();
    } else {
      updateTimerUI(remaining);
    }
  }, 1000);
}

function resetCooldown() {
  localStorage.removeItem("cooldown_end_time");
  localStorage.removeItem("chat_msg_count");
  messageCount = 0;
  if (userInput) {
    userInput.disabled = false;
    userInput.placeholder = "Message Nebula...";
  }
  if (sendBtn) sendBtn.disabled = !userInput || userInput.value.trim() === "";
  document.getElementById("cooldown-banner")?.classList.add("hidden");
}

function updateTimerUI(remainingMs) {
  const minutes = Math.floor(remainingMs / 60000);
  const seconds = Math.floor((remainingMs % 60000) / 1000);
  const timeString = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  if (userInput) userInput.placeholder = `Limit reached. Cooldown active: ${timeString}`;
  const banner = document.getElementById("cooldown-banner");
  if (banner) {
    banner.classList.remove("hidden");
    banner.textContent = `You've reached your limit! Please wait ${timeString} before sending more messages.`;
  }
}

function getModelUsage() {
  try {
    const saved = localStorage.getItem("nebula_model_usage");
    return saved ? JSON.parse(saved) : { flash: 0, pro: 0 };
  } catch {
    return { flash: 0, pro: 0 };
  }
}

function saveModelUsage(usage) {
  localStorage.setItem("nebula_model_usage", JSON.stringify(usage));
}

function selectModel(modelKey) {
  currentModel = modelKey;
  const badge = document.getElementById("active-model-badge");
  if (badge) {
    badge.className = `model-badge ${modelKey}`;
    badge.textContent = modelKey === "mini-x" ? "Mini-X" : modelKey.toUpperCase();
  }
  document.querySelectorAll(".dropdown-option[data-model]").forEach((opt) => {
    opt.classList.toggle("selected", opt.dataset.model === modelKey);
  });
}

function updateLimitsUI() {
  const usage = getModelUsage();
  for (const key of ["flash", "pro"]) {
    const used = Number(usage[key]) || 0;
    const remaining = Math.max(0, MODEL_LIMITS[key] - used);
    const badge = document.getElementById(`${key}-count-badge`);
    const opt = document.getElementById(`opt-${key}`);
    if (badge) badge.textContent = `${remaining} / ${MODEL_LIMITS[key]} left`;
    if (opt) opt.classList.toggle("disabled", remaining <= 0);
  }

  const flashRem = Math.max(0, MODEL_LIMITS.flash - (Number(usage.flash) || 0));
  const proRem = Math.max(0, MODEL_LIMITS.pro - (Number(usage.pro) || 0));
  if ((currentModel === "flash" && flashRem <= 0) || (currentModel === "pro" && proRem <= 0)) {
    selectModel("mini-x");
  }
}

window.consumeModelUsage = function consumeModelUsage(modelKey) {
  if (modelKey === "mini-x") return true;
  const usage = getModelUsage();
  const current = Number(usage[modelKey]) || 0;
  if (current >= MODEL_LIMITS[modelKey]) {
    updateLimitsUI();
    return false;
  }
  usage[modelKey] = current + 1;
  saveModelUsage(usage);
  updateLimitsUI();
  return true;
};

function updateTriggerModsIndicator() {
  const indicator = document.getElementById("active-mods-indicator");
  if (!indicator) return;
  if (activeModifiers.size > 0) {
    indicator.textContent = `+${activeModifiers.size}`;
    indicator.classList.remove("hidden");
  } else {
    indicator.classList.add("hidden");
  }
}

// ==========================================================================
// STORAGE & PROFILE HELPERS
// ==========================================================================
function safeParseArray(raw) {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveUserData(accountId, displayName, pfpUrl) {
  if (!accountId) return;
  localStorage.setItem(`nebula_displayname_${accountId}`, displayName);
  if (pfpUrl) localStorage.setItem(`nebula_pfp_${accountId}`, pfpUrl);
}

function loadUserData(accountId) {
  if (!accountId) return { displayName: "ME", pfpUrl: null };
  return {
    displayName: localStorage.getItem(`nebula_displayname_${accountId}`) || accountId,
    pfpUrl: localStorage.getItem(`nebula_pfp_${accountId}`) || null,
  };
}

function saveUserChats() {
  if (!currentAccountId) return;
  localStorage.setItem(`nebula_chats_${currentAccountId}`, JSON.stringify(allSavedChats));
}

function loadUserChats() {
  if (!currentAccountId) return [];
  return safeParseArray(localStorage.getItem(`nebula_chats_${currentAccountId}`));
}

function getRegisteredUsernames() {
  return safeParseArray(localStorage.getItem("nebula_registered_usernames"));
}

function registerUsername(username) {
  const registered = getRegisteredUsernames();
  const clean = username.toLowerCase().trim();
  if (!registered.includes(clean)) {
    registered.push(clean);
    localStorage.setItem("nebula_registered_usernames", JSON.stringify(registered));
  }
}

function isUsernameTaken(username) {
  return getRegisteredUsernames().includes(username.toLowerCase().trim());
}

// ==========================================================================
// UI LANGUAGE & ENGINE INIT
// ==========================================================================
function updateUILanguage(lang) {
  const dict = translations[lang] || translations.en;
  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText("loading-label", dict.loadingEngine);
  setText("status-text", dict.startingLoad);
  setText("welcome-subtext", dict.welcomeSub);

  const newChatSpan = newChatBtn?.querySelector("span");
  if (newChatSpan) newChatSpan.textContent = dict.newChat;

  const historyLabel = document.querySelector(".history-label");
  if (historyLabel) historyLabel.textContent = dict.chatHistory;

  const userLabel = document.getElementById("user-display-label");
  if (userLabel && !isUserLoggedIn) userLabel.textContent = dict.signUp;

  const cards = document.querySelectorAll(".suggestions-grid .card");
  if (cards.length >= 3) {
    cards[0].querySelector("h4").textContent = dict.card1Title;
    cards[0].querySelector("p").textContent = dict.card1Desc;
    cards[1].querySelector("h4").textContent = dict.card2Title;
    cards[1].querySelector("p").textContent = dict.card2Desc;
    cards[2].querySelector("h4").textContent = dict.card3Title;
    cards[2].querySelector("p").textContent = dict.card3Desc;
  }

  if (userInput && !imageGenerationMode) userInput.placeholder = dict.inputPlaceholder;
  const disclaimer = document.querySelector(".disclaimer");
  if (disclaimer) disclaimer.textContent = dict.disclaimer;
}

window.usePrompt = function usePrompt(text) {
  if (!userInput || currentAbortController || userInput.disabled) return;
  userInput.value = text;
  userInput.dispatchEvent(new Event("input"));
  userInput.focus();
};

function initializeEngine() {
  if (statusDot) statusDot.className = "status-dot ready";
  if (statusText) statusText.textContent = "Engine Ready";
  if (loaderBadge) loaderBadge.style.display = "none";
  if (checkCooldownStatus()) return;

  if (userInput) {
    userInput.disabled = false;
    userInput.placeholder = "Message Nebula...";
  }
  if (sendBtn) sendBtn.disabled = !userInput || userInput.value.trim() === "";
  if (welcomeSubtext) welcomeSubtext.textContent = translations.en.welcomeSub;
}

// ==========================================================================
// AUTH & SETTINGS MODALS
// ==========================================================================
const signupSidebarBtn = document.getElementById("signup-sidebar-btn");
const signupModal = document.getElementById("signup-modal");
const modalCloseBtn = document.getElementById("modal-close-btn");
const mainSignupView = document.getElementById("main-signup-view");
const phoneSignupView = document.getElementById("phone-signup-view");

function renderUserProfile(displayName, photoUrl = null) {
  isUserLoggedIn = true;
  if (!signupSidebarBtn) return;

  const initial = (displayName || "U").charAt(0).toUpperCase();
  const avatarHtml = photoUrl
    ? `<img src="${photoUrl}" alt="PFP" class="user-pfp-img" />`
    : `<div class="user-avatar-badge">${initial}</div>`;

  signupSidebarBtn.innerHTML = `
    <div class="user-profile-card">
      ${avatarHtml}
      <span class="user-display-name" id="user-display-label">${displayName}</span>
      <button class="logout-btn" id="logout-btn" type="button" title="Log Out" aria-label="Log Out">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
          <polyline points="16 17 21 12 16 7"></polyline>
          <line x1="21" y1="12" x2="9" y2="12"></line>
        </svg>
      </button>
    </div>
  `;

  document.getElementById("logout-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    handleLogout();
  });
}

function completeSignUp(accountId, defaultDisplayName, pfpUrl = null) {
  currentAccountId = accountId;
  localStorage.setItem("nebula_active_account", accountId);

  const userData = loadUserData(accountId);
  const displayName = userData.displayName !== accountId ? userData.displayName : defaultDisplayName;
  const finalPfp = userData.pfpUrl || pfpUrl;

  saveUserData(accountId, displayName, finalPfp);
  renderUserProfile(displayName, finalPfp);
  allSavedChats = loadUserChats();
  renderSidebarHistory();
  closeSignupModal();
}

function handleLogout() {
  saveUserChats();
  isUserLoggedIn = false;
  currentAccountId = null;
  localStorage.removeItem("nebula_active_account");

  messagesList.innerHTML = "";
  conversationHistory = [];
  currentChatId = null;
  allSavedChats = [];
  if (historyList) historyList.innerHTML = "";
  if (welcomeScreen) welcomeScreen.classList.remove("hidden");

  if (signupSidebarBtn) {
    signupSidebarBtn.innerHTML = `
      <span class="user-avatar-badge">+</span>
      <span id="user-display-label">Sign Up</span>
    `;
  }
}

function resetSignupModalViews() {
  mainSignupView?.classList.remove("hidden");
  phoneSignupView?.classList.add("hidden");
  const signupError = document.getElementById("signup-error");
  const phoneError = document.getElementById("phone-error");
  if (signupError) signupError.textContent = "";
  if (phoneError) phoneError.textContent = "";
  document.getElementById("otp-group")?.classList.add("hidden");
  const phoneSubmitBtn = document.getElementById("phone-submit-btn");
  if (phoneSubmitBtn) phoneSubmitBtn.textContent = "Send Code";
  isOtpSent = false;
  document.getElementById("signup-form")?.reset();
  document.getElementById("phone-form")?.reset();
}

function closeSignupModal() {
  signupModal?.classList.add("hidden");
  resetSignupModalViews();
}

// ==========================================================================
// FORMATTING, STREAMING & CHAT
// ==========================================================================
function removeThinkingBlocks(text) {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*/gi, "")
    .trim();
}

function fileToBase64(file, maxWidth = 1024, maxHeight = 1024, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    if (!file.type.startsWith("image/")) {
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function parseMarkdown(text) {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return escaped
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.*?)__/g, "<strong>$1</strong>")
    .replace(/\*(.*?)\*/g, "<em>$1</em>")
    .replace(/_(.*?)_/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code class='inline-code'>$1</code>")
    .replace(/\n/g, "<br>");
}

function renderFormattedText(container, text) {
  container.innerHTML = "";
  const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;
  let match;

  while ((match = codeBlockRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const span = document.createElement("span");
      span.innerHTML = parseMarkdown(text.slice(lastIndex, match.index));
      container.appendChild(span);
    }

    const rawLang = (match[1] || "code").trim();
    const codeContent = match[2];
    const hljsLang = rawLang.toLowerCase() === "luau" ? "lua" : rawLang.toLowerCase();

    const codeBox = document.createElement("div");
    codeBox.className = "code-box";

    const header = document.createElement("div");
    header.className = "code-box-header";

    const langLabel = document.createElement("span");
    langLabel.textContent = rawLang.toUpperCase();

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "copy-btn";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", () => {
      navigator.clipboard?.writeText(codeContent);
      copyBtn.textContent = "Copied!";
      setTimeout(() => {
        copyBtn.textContent = "Copy";
      }, 1800);
    });

    header.append(langLabel, copyBtn);

    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.className = `language-${hljsLang}`;
    code.textContent = codeContent;

    pre.appendChild(code);
    codeBox.append(header, pre);
    container.appendChild(codeBox);

    if (window.hljs) window.hljs.highlightElement(code);
    lastIndex = codeBlockRegex.lastIndex;
    if (match.index === codeBlockRegex.lastIndex) codeBlockRegex.lastIndex++;
  }

  if (lastIndex < text.length) {
    const tail = document.createElement("span");
    tail.innerHTML = parseMarkdown(text.slice(lastIndex));
    container.appendChild(tail);
  }
}

async function typeWriterRender(container, fullText, signal) {
  const stepMs = Math.max(8, TYPING_SPEED_MS || 20);
  // 文本太长时自动加大每次吐出的字数，避免等太久
  const chunkSize = fullText.length > 600 ? 6 : fullText.length > 200 ? 3 : 1;

  for (let i = chunkSize; i < fullText.length; i += chunkSize) {
    if (signal?.aborted) {
      renderFormattedText(container, fullText.slice(0, i));
      return fullText.slice(0, i);
    }
    renderFormattedText(container, fullText.slice(0, i));
    messagesList.scrollTop = messagesList.scrollHeight;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }

  renderFormattedText(container, fullText);
  messagesList.scrollTop = messagesList.scrollHeight;
  return fullText;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInlineMarkdown(text) {
  return String(text || "")
    .replace(/`([^`\n]+)`/g, (_, code) => `<code>${escapeHtml(code)}</code>`)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
}

function renderMarkdownTables(markdown) {
  const lines = String(markdown || "").split("\n");
  const out = [];
  let i = 0;

  const isRow = (line) => /^\s*\|.*\|\s*$/.test(line);
  const isSep = (line) =>
    /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
  const splitCells = (line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());

  while (i < lines.length) {
    if (i + 1 < lines.length && isRow(lines[i]) && isSep(lines[i + 1])) {
      const headers = splitCells(lines[i]);
      i += 2;

      const bodyRows = [];
      while (i < lines.length && isRow(lines[i])) {
        bodyRows.push(splitCells(lines[i]));
        i++;
      }

      const thead =
        "<thead><tr>" +
        headers.map((h) => `<th>${renderInlineMarkdown(h)}</th>`).join("") +
        "</tr></thead>";

      const tbody =
        "<tbody>" +
        bodyRows
          .map(
            (row) =>
              "<tr>" +
              headers
                .map((_, idx) => `<td>${renderInlineMarkdown(row[idx] ?? "")}</td>`)
                .join("") +
              "</tr>"
          )
          .join("") +
        "</tbody>";

      out.push(`<div class="table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    out.push(lines[i]);
    i++;
  }

  return out.join("\n");
}

function parseMarkdown(raw) {
  let text = String(raw || "").replace(/\r\n?/g, "\n");

  // 1. 先抽代码块，避免里面的 |、*、空行破坏表格和段落
  const codeBlocks = [];
  text = text.replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    const cls = lang ? ` class="language-${escapeHtml(lang)}"` : "";
    codeBlocks.push(`<pre><code${cls}>${escapeHtml(code.trim())}</code></pre>`);
    return `@@CODEBLOCK_${idx}@@`;
  });

  // 2. 渲染表格
  text = renderMarkdownTables(text);

  // 3. 按块切分（标题、列表、表格、代码块、普通段落）
  const blocks = text.split(/\n{2,}/).map((block) => {
    const trimmed = block.trim();
    if (!trimmed) return "";

    if (/^@@CODEBLOCK_\d+@@$/.test(trimmed)) {
      return trimmed;
    }

    if (trimmed.startsWith('<div class="table-wrap">')) {
      return trimmed;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch && !trimmed.includes("\n")) {
      const level = headingMatch[1].length;
      return `<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`;
    }

    const lines = trimmed.split("\n");
    if (lines.every((l) => /^\s*[-*+]\s+/.test(l))) {
      const items = lines
        .map((l) => `<li>${renderInlineMarkdown(l.replace(/^\s*[-*+]\s+/, ""))}</li>`)
        .join("");
      return `<ul>${items}</ul>`;
    }

    return `<p>${lines.map((l) => renderInlineMarkdown(l)).join("<br>")}</p>`;
  });

  let html = blocks.filter(Boolean).join("");

  // 4. 还原代码块
  html = html.replace(/@@CODEBLOCK_(\d+)@@/g, (_, i) => codeBlocks[Number(i)] || "");
  return html;
}

// 渲染聊天消息时直接调这个函数（把 messageEl 换成你的气泡 DOM 元素）
function renderMessageContent(messageEl, markdownText) {
  if (!messageEl) return;
  messageEl.innerHTML = parseMarkdown(markdownText);
}

function appendMessage(sender, text, files = []) {
  const row = document.createElement("div");
  row.className = `message-row ${sender}-row`;

  const avatar = document.createElement("div");
  avatar.className = "message-avatar";

  if (sender === "user") {
    const userData = loadUserData(currentAccountId);
    if (userData.pfpUrl) {
      avatar.innerHTML = `<img src="${userData.pfpUrl}" alt="User" style="width:100%;height:100%;border-radius:50%;object-fit:cover;" />`;
    } else {
      avatar.textContent = (userData.displayName || "ME").charAt(0).toUpperCase();
    }
  } else {
    avatar.innerHTML = `<img src="./logo1.jpg" alt="Nebula" style="width:100%;height:100%;border-radius:50%;object-fit:cover;" />`;
  }

  const bubble = document.createElement("div");
  bubble.className = "message-bubble";

  if (sender === "user" && files.length > 0) {
    const grid = document.createElement("div");
    grid.className = "attached-media-grid";
    for (const file of files) {
      if (file.type.startsWith("image/")) {
        const img = document.createElement("img");
        img.className = "chat-attached-image";
        img.src = URL.createObjectURL(file);
        grid.appendChild(img);
      } else if (file.type.startsWith("video/")) {
        const video = document.createElement("video");
        video.className = "chat-attached-video";
        video.controls = true;
        video.src = URL.createObjectURL(file);
        grid.appendChild(video);
      } else {
        const card = document.createElement("div");
        card.className = "chat-attached-file";
        card.textContent = `📄 ${file.name}`;
        grid.appendChild(card);
      }
    }
    bubble.appendChild(grid);
  }

  if (text) {
    if (sender === "user") {
      const p = document.createElement("p");
      p.textContent = text;
      p.style.margin = "0";
      bubble.appendChild(p);
    } else {
      renderFormattedText(bubble, text);
    }
  }

  row.append(avatar, bubble);
  messagesList.appendChild(row);
  messagesList.scrollTop = messagesList.scrollHeight;
  return bubble;
}

function setGeneratingState(isGenerating) {
  if (!userInput || !sendBtn) return;
  userInput.disabled = isGenerating;
  sendBtn.classList.toggle("is-generating", isGenerating);
  sendBtn.title = isGenerating ? "Stop generating" : "Send message";
  sendBtn.disabled = !isGenerating && userInput.value.trim() === "" && attachedFiles.length === 0;
  if (!isGenerating) userInput.focus();
}

function saveCurrentChat() {
  if (!currentAccountId) return;

  if (!currentChatId && conversationHistory.length >= 2) {
    const firstUser = conversationHistory.find((m) => m.role === "user");
    let title = "New Chat";
    if (typeof firstUser?.content === "string") title = firstUser.content;
    else if (Array.isArray(firstUser?.content)) {
      title = firstUser.content.find((c) => c.type === "text")?.text || "Image Analysis Chat";
    }

    currentChatId = `chat_${Date.now()}`;
    allSavedChats.push({ id: currentChatId, title, history: [...conversationHistory] });
    renderSidebarHistory();
  } else if (currentChatId) {
    const chat = allSavedChats.find((c) => c.id === currentChatId);
    if (chat) chat.history = [...conversationHistory];
  }

  saveUserChats();
}

function createHistoryListItem(id, title) {
  const li = document.createElement("li");
  li.dataset.chatId = id;
  if (id === currentChatId) li.classList.add("active");

  const shortTitle = title.length > 18 ? `${title.slice(0, 18)}...` : title;
  li.innerHTML = `
    <div class="chat-item-title">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
      </svg>
      <span class="title-text">${shortTitle}</span>
    </div>
    <div class="chat-actions">
      <button class="chat-action-btn rename-btn" type="button" title="Rename Chat">✎</button>
      <button class="chat-action-btn delete-btn" type="button" title="Delete Chat">✕</button>
    </div>
  `;
  return li;
}

function renderSidebarHistory() {
  if (!historyList) return;
  historyList.innerHTML = "";
  for (const chat of allSavedChats) {
    historyList.appendChild(createHistoryListItem(chat.id, chat.title));
  }
}

async function generateImagePrompt(prompt) {
  welcomeScreen?.classList.add("hidden");
  appendMessage("user", prompt, []);
  userInput.value = "";
  userInput.style.height = "auto";
  imageGenerationMode = false;
  userInput.placeholder = "Message Nebula...";
  setGeneratingState(true);

  const bubble = appendMessage("nebula", "🎨 Generating your image...");
  const imageUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true`;

  const img = new Image();
  img.className = "generated-ai-image";
  img.alt = prompt;
  img.onload = () => {
    bubble.innerHTML = "";
    const card = document.createElement("div");
    card.className = "generated-image-card";

    const controls = document.createElement("div");
    controls.className = "generated-image-controls";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "generated-image-btn";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", () => window.open(imageUrl, "_blank", "noopener"));

    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.className = "generated-image-btn";
    dlBtn.textContent = "Download";
    dlBtn.addEventListener("click", async () => {
      try {
        const res = await fetch(imageUrl);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "nebula-generated-image.png";
        a.click();
        URL.revokeObjectURL(url);
      } catch {
        window.open(imageUrl, "_blank", "noopener");
      }
    });

    controls.append(openBtn, dlBtn);
    card.append(img, controls);
    bubble.appendChild(card);
    setGeneratingState(false);
  };
  img.onerror = () => {
    bubble.textContent = "❌ I couldn't generate that image. Please try another prompt.";
    setGeneratingState(false);
  };
  img.src = imageUrl;
}

async function sendMessage() {
  const prompt = (userInput?.value || "").trim();
  if (!prompt && attachedFiles.length === 0) return;

  if (imageGenerationMode) {
    if (!prompt) return;
    await generateImagePrompt(prompt);
    return;
  }

  if (currentModel !== "mini-x" && checkCooldownStatus()) {
    alert("You are currently on a 1-hour cooldown for Flash/Pro models.");
    return;
  }

  if (!window.consumeModelUsage(currentModel)) {
    alert(`Limit reached for ${currentModel.toUpperCase()}. Defaulting to Mini-X.`);
    selectModel("mini-x");
    return;
  }

  welcomeScreen?.classList.add("hidden");

  const activeModel = currentModel;
  const currentFiles = [...attachedFiles];
  appendMessage("user", prompt, currentFiles);

  const contentParts = [];
  for (const file of currentFiles) {
    if (file.type.startsWith("image/")) {
      const base64 = await fileToBase64(file);
      contentParts.push({ type: "image_url", image_url: { url: base64 } });
    }
  }
  if (prompt) contentParts.push({ type: "text", text: prompt });

  const payloadContent =
    contentParts.length === 1 && contentParts[0].type === "text" ? contentParts[0].text : contentParts;

  conversationHistory.push({ role: "user", content: payloadContent });

  userInput.value = "";
  userInput.style.height = "auto";
  clearAttachedFiles();

  currentAbortController = new AbortController();
  setGeneratingState(true);
  const aiBubble = appendMessage("nebula", "");
aiBubble.innerHTML = `<div class="typing-indicator"><span></span><span></span><span></span></div>`;

  const hasImage = conversationHistory.some(
    (m) => Array.isArray(m.content) && m.content.some((p) => p?.type === "image_url")
  );

  try {
    const response = await fetch(API_ENDPOINT, {
      method: "POST",
      signal: currentAbortController.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [
          {
            role: "system",
            content:
              "You are Nebula, a helpful AI assistant capable of analyzing text and images directly. Answer accurately and concisely.",
          },
          ...conversationHistory,
        ],
        model: hasImage ? "vision" : activeModel,
        modifiers: Array.from(activeModifiers),
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      let errMsg = `HTTP ${response.status}`;
      try {
        const errJson = JSON.parse(errText);
        errMsg = errJson.error?.message || errJson.error || errMsg;
      } catch {
        if (errText) errMsg = `${errMsg}: ${errText.slice(0, 200)}`;
      }
      throw new Error(errMsg);
    }

    const contentType = response.headers.get("content-type") || "";
    let fullText = "";

    if (contentType.includes("application/json")) {
      const data = await response.json();
      fullText =
        data.text ??
        data.response ??
        data.content ??
        data.message ??
        data.choices?.[0]?.message?.content ??
        data.error ??
        "";
    } else {
      fullText = await response.text();
    }

    const cleanFinal = removeThinkingBlocks(fullText);
    if (!cleanFinal) throw new Error("AI returned an empty response.");

    const shownText = await typeWriterRender(
      aiBubble,
      cleanFinal,
      currentAbortController.signal
    );

    conversationHistory.push({ role: "assistant", content: shownText });
    saveCurrentChat();

    if (activeModel !== "mini-x") {
      messageCount += 1;
      localStorage.setItem("chat_msg_count", String(messageCount));
      if (messageCount >= MODEL_LIMITS[activeModel]) triggerCooldown();
    }
  } catch (error) {
    if (error.name === "AbortError") {
      aiBubble.textContent = "Generation stopped.";
    } else {
      console.error(error);
      aiBubble.textContent = `❌ ${error.message || "Sorry, something went wrong."}`;
    }
  } finally {
    currentAbortController = null;
    setGeneratingState(false);
  }
}

// ==========================================================================
// FILE ATTACHMENTS & EVENT WIRING
// ==========================================================================
function handleFileSelection(files) {
  const container = document.getElementById("file-previews");
  if (!container) return;

  for (const file of Array.from(files)) {
    attachedFiles.push(file);
    const chip = document.createElement("div");
    chip.className = "file-chip";

    if (file.type.startsWith("image/")) {
      const img = document.createElement("img");
      img.className = "file-chip-thumbnail";
      img.src = URL.createObjectURL(file);
      chip.appendChild(img);
    } else {
      const icon = document.createElement("span");
      icon.textContent = "📎";
      chip.appendChild(icon);
    }

    const name = document.createElement("span");
    name.textContent = file.name;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "file-chip-remove";
    removeBtn.innerHTML = "&times;";
    removeBtn.addEventListener("click", () => {
      attachedFiles = attachedFiles.filter((f) => f !== file);
      chip.remove();
      if (attachedFiles.length === 0) container.classList.add("hidden");
    });

    chip.append(name, removeBtn);
    container.appendChild(chip);
  }
  container.classList.remove("hidden");
}

function clearAttachedFiles() {
  attachedFiles = [];
  const container = document.getElementById("file-previews");
  if (container) {
    container.innerHTML = "";
    container.classList.add("hidden");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initializeEngine();
  updateLimitsUI();

  const savedLang = localStorage.getItem("nebula_language") || "en";
  updateUILanguage(savedLang);

  const activeAccount = localStorage.getItem("nebula_active_account");
  if (activeAccount) {
    currentAccountId = activeAccount;
    const userData = loadUserData(activeAccount);
    renderUserProfile(userData.displayName, userData.pfpUrl);
    allSavedChats = loadUserChats();
    renderSidebarHistory();
  }

  // Suggestion cards
  document.querySelectorAll(".suggestions-grid .card[data-prompt]").forEach((card) => {
    card.addEventListener("click", () => window.usePrompt(card.dataset.prompt || ""));
  });

  // Input auto-resize
  userInput?.addEventListener("input", () => {
    userInput.style.height = "auto";
    userInput.style.height = `${Math.min(userInput.scrollHeight, 180)}px`;
    if (!currentAbortController && !userInput.disabled) {
      sendBtn.disabled = userInput.value.trim() === "" && attachedFiles.length === 0;
    }
  });

  // Single Enter-to-send handler
  userInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!currentAbortController) sendMessage();
    }
  });

  // Send / Stop button
  sendBtn?.addEventListener("click", () => {
    if (currentAbortController) {
      currentAbortController.abort();
      return;
    }
    sendMessage();
  });

  // Model & action dropdowns
  const chooser = document.getElementById("unified-chooser");
  const actionDropdown = document.getElementById("action-dropdown");

  document.getElementById("chooser-trigger")?.addEventListener("click", (e) => {
    e.stopPropagation();
    actionDropdown?.classList.remove("open");
    chooser?.classList.toggle("open");
  });

  document.getElementById("action-trigger")?.addEventListener("click", (e) => {
    e.stopPropagation();
    chooser?.classList.remove("open");
    actionDropdown?.classList.toggle("open");
  });

  chooser?.querySelectorAll(".dropdown-option[data-model]").forEach((opt) => {
    opt.addEventListener("click", () => {
      selectModel(opt.dataset.model);
      chooser.classList.remove("open");
    });
  });

  chooser?.querySelectorAll(".dropdown-option[data-mod]").forEach((opt) => {
    opt.addEventListener("click", (e) => {
      e.stopPropagation();
      const mod = opt.dataset.mod;
      if (activeModifiers.has(mod)) {
        activeModifiers.delete(mod);
        opt.classList.remove("selected");
      } else {
        activeModifiers.add(mod);
        opt.classList.add("selected");
      }
      updateTriggerModsIndicator();
    });
  });

  document.getElementById("opt-generate-image")?.addEventListener("click", () => {
    imageGenerationMode = true;
    actionDropdown?.classList.remove("open");
    if (userInput) {
      userInput.placeholder = "Describe the image you want to generate...";
      userInput.focus();
    }
  });

  const fileMap = [
    ["opt-upload-file", "file-input-document"],
    ["opt-upload-photos", "file-input-photo"],
    ["opt-upload-videos", "file-input-video"],
    ["opt-take-photo", "camera-input-photo"],
    ["opt-take-video", "camera-input-video"],
  ];

  for (const [btnId, inputId] of fileMap) {
    document.getElementById(btnId)?.addEventListener("click", () => {
      actionDropdown?.classList.remove("open");
      document.getElementById(inputId)?.click();
    });
    document.getElementById(inputId)?.addEventListener("change", (e) => {
      if (e.target.files?.length) {
        handleFileSelection(e.target.files);
        e.target.value = "";
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (chooser && !chooser.contains(e.target)) chooser.classList.remove("open");
    if (actionDropdown && !actionDropdown.contains(e.target)) actionDropdown.classList.remove("open");
  });

  // New chat
  newChatBtn?.addEventListener("click", () => {
    if (currentAbortController) currentAbortController.abort();
    saveCurrentChat();
    conversationHistory = [];
    currentChatId = null;
    messagesList.innerHTML = "";
    welcomeScreen?.classList.remove("hidden");
    renderSidebarHistory();
    userInput?.focus();
  });

  // History actions
  historyList?.addEventListener("click", (e) => {
    const li = e.target.closest("li");
    if (!li) return;
    const chatId = li.dataset.chatId;

    if (e.target.closest(".delete-btn")) {
      allSavedChats = allSavedChats.filter((c) => c.id !== chatId);
      saveUserChats();
      if (currentChatId === chatId) {
        currentChatId = null;
        conversationHistory = [];
        messagesList.innerHTML = "";
        welcomeScreen?.classList.remove("hidden");
      }
      renderSidebarHistory();
      return;
    }

    if (e.target.closest(".rename-btn")) {
      const chat = allSavedChats.find((c) => c.id === chatId);
      const next = prompt("Rename chat:", chat?.title || "New Chat");
      if (next && chat) {
        chat.title = next.trim();
        saveUserChats();
        renderSidebarHistory();
      }
      return;
    }

    const chat = allSavedChats.find((c) => c.id === chatId);
    if (!chat) return;
    currentChatId = chat.id;
    conversationHistory = [...chat.history];
    messagesList.innerHTML = "";
    welcomeScreen?.classList.add("hidden");
    renderSidebarHistory();

    for (const msg of conversationHistory) {
      const bubble = appendMessage(msg.role === "user" ? "user" : "nebula", "");
      if (msg.role === "user") {
        bubble.textContent =
          typeof msg.content === "string"
            ? msg.content
            : msg.content?.find((c) => c.type === "text")?.text || "";
      } else {
        renderFormattedText(bubble, msg.content || "");
      }
    }
  });

  // Sign up modal
  signupSidebarBtn?.addEventListener("click", () => {
    if (!isUserLoggedIn) {
      signupModal?.classList.remove("hidden");
      resetSignupModalViews();
    }
  });
  modalCloseBtn?.addEventListener("click", closeSignupModal);
  signupModal?.addEventListener("click", (e) => {
    if (e.target === signupModal) closeSignupModal();
  });

  document.getElementById("phone-signup-btn")?.addEventListener("click", () => {
    mainSignupView?.classList.add("hidden");
    phoneSignupView?.classList.remove("hidden");
  });
  document.getElementById("phone-back-btn")?.addEventListener("click", () => {
    phoneSignupView?.classList.add("hidden");
    mainSignupView?.classList.remove("hidden");
  });

  document.getElementById("signup-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const username = document.getElementById("signup-username").value.trim();
    const pw = document.getElementById("signup-password").value;
    const confirm = document.getElementById("signup-confirm-password").value;
    const errEl = document.getElementById("signup-error");

    if (pw.length < 6) {
      errEl.textContent = "Password must be at least 6 characters.";
      return;
    }
    if (pw !== confirm) {
      errEl.textContent = "Passwords do not match.";
      return;
    }
    const clean = username.toLowerCase();
    if (isUsernameTaken(clean)) {
      errEl.textContent = `Username "${username}" is already taken.`;
      return;
    }
    registerUsername(clean);
    completeSignUp(clean, username);
  });

  // Settings modal
  const settingsModal = document.getElementById("settings-modal");
  const langSelect = document.getElementById("custom-lang-select");
  const hiddenLang = document.getElementById("settings-language");

  document.getElementById("settings-btn")?.addEventListener("click", () => {
    const curLang = localStorage.getItem("nebula_language") || "en";
    if (hiddenLang) hiddenLang.value = curLang;
    if (currentAccountId) {
      const data = loadUserData(currentAccountId);
      const uEl = document.getElementById("settings-username");
      const dEl = document.getElementById("settings-displayname");
      if (uEl) uEl.value = currentAccountId;
      if (dEl) dEl.value = data.displayName || "";
    }
    settingsModal?.classList.remove("hidden");
  });

  document.getElementById("settings-close-btn")?.addEventListener("click", () => {
    settingsModal?.classList.add("hidden");
  });
  settingsModal?.addEventListener("click", (e) => {
    if (e.target === settingsModal) settingsModal.classList.add("hidden");
  });

  langSelect?.querySelector(".custom-select-trigger")?.addEventListener("click", (e) => {
    e.stopPropagation();
    langSelect.classList.toggle("open");
  });

  langSelect?.querySelectorAll(".custom-option").forEach((opt) => {
    opt.addEventListener("click", () => {
      const val = opt.dataset.value || "en";
      if (hiddenLang) hiddenLang.value = val;
      langSelect.querySelectorAll(".custom-option").forEach((o) => o.classList.remove("selected"));
      opt.classList.add("selected");
      const triggerText = langSelect.querySelector(".selected-option-text");
      if (triggerText) triggerText.innerHTML = opt.innerHTML;
      langSelect.classList.remove("open");
      updateUILanguage(val);
    });
  });

  document.getElementById("settings-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const lang = hiddenLang?.value || "en";
    localStorage.setItem("nebula_language", lang);
    updateUILanguage(lang);

    if (currentAccountId) {
      const displayName = document.getElementById("settings-displayname")?.value.trim() || currentAccountId;
      const fileInput = document.getElementById("settings-pfp-input");
      const urlInput = document.getElementById("settings-pfp-url");

      let pfp = localStorage.getItem(`nebula_pfp_${currentAccountId}`);
      if (fileInput?.files?.length) {
        pfp = await fileToBase64(fileInput.files[0], 256, 256, 0.8);
      } else if (urlInput?.value.trim()) {
        pfp = urlInput.value.trim();
      }

      saveUserData(currentAccountId, displayName, pfp);
      renderUserProfile(displayName, pfp);
    }

    settingsModal?.classList.add("hidden");
  });
});
