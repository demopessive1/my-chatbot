/* Ember — personal Gemini chat. Everything is stored in this browser only. */
(() => {
  "use strict";

  // ---------- Storage ----------
  const K = {
    chats: "ember.chats", settings: "ember.settings", pass: "ember.pass",
    active: "ember.active", auth: "ember.auth", models: "ember.models",
  };
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // Free models, best first. Used when a model is busy and as the default list.
  const FALLBACK = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
  const DEFAULTS = { apiKey: "", model: FALLBACK[0], sys: "", name: "Ember", temp: 1, autoSwitch: true, smartBoxes: true };

  const BASE_RULES = [
    "Formatting rules:",
    "- Whenever the user asks you to write, draft, rewrite, improve or translate a piece of text they will copy and use somewhere else (a message, email, post, caption, letter, bio, prompt, poem, script, description, etc.), put ONLY that ready-to-use text inside a fenced block that starts with ```draft followed by a short title on the same line. Example:",
    "```draft Email to manager",
    "Hi Sarah, ...",
    "```",
    "- Keep any explanation or notes outside that block. If you give several options, use one draft block per option.",
    "- For code, use normal fenced code blocks with the language name.",
    "- Use Markdown (headings, lists, bold, tables) when it helps readability. Keep casual replies short and natural.",
  ].join("\n");

  const PRESET_HINTS = {
    "0.2": "Precise — exact, consistent answers. Best for code, math, translation.",
    "0.5": "Focused — clear and factual. Best for learning and explanations.",
    "1": "Balanced — natural conversation. Good for everyday chat.",
    "1.4": "Creative — more varied ideas. Best for stories, names, brainstorming.",
  };

  let settings = { ...DEFAULTS, ...load(K.settings, {}) };
  if (/^gemini-(1|2)\./.test(settings.model)) settings.model = DEFAULTS.model; // retired models
  let modelCache = load(K.models, []);
  let chats = load(K.chats, []);
  let activeId = load(K.active, null);
  let controller = null;

  const $ = (id) => document.getElementById(id);
  const el = {
    logo: $("logo"), sidebar: $("sidebar"), scrim: $("scrim"),
    openSidebar: $("openSidebar"), closeSidebar: $("closeSidebar"),
    newChat: $("newChat"), chatSearch: $("chatSearch"), chatList: $("chatList"),
    chatTitle: $("chatTitle"), modelPill: $("modelPill"),
    messages: $("messages"), thread: $("thread"), empty: $("empty"), greeting: $("greeting"),
    composer: $("composer"), input: $("input"), send: $("send"), hint: $("hint"), scrollBtn: $("scrollBtn"),
    loginOverlay: $("loginOverlay"), loginForm: $("loginForm"), loginTitle: $("loginTitle"), loginSub: $("loginSub"),
    loginPass: $("loginPass"), loginPass2: $("loginPass2"), loginError: $("loginError"), loginBtn: $("loginBtn"),
    adminOverlay: $("adminOverlay"), adminForm: $("adminForm"),
    apiKey: $("apiKey"), toggleKey: $("toggleKey"),
    modelSelect: $("modelSelect"), modelCustom: $("modelCustom"), refreshModels: $("refreshModels"), modelInfo: $("modelInfo"),
    autoSwitch: $("autoSwitch"), smartBoxes: $("smartBoxes"), sysPrompt: $("sysPrompt"),
    presets: $("presets"), temperature: $("temperature"), tempVal: $("tempVal"), tempHint: $("tempHint"),
    botName: $("botName"), savedMsg: $("savedMsg"),
    clearAll: $("clearAll"), changePass: $("changePass"), logout: $("logout"),
    confirmOverlay: $("confirmOverlay"), confirmTitle: $("confirmTitle"), confirmText: $("confirmText"),
    confirmYes: $("confirmYes"), confirmNo: $("confirmNo"), toast: $("toast"),
  };

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const activeChat = () => chats.find((c) => c.id === activeId) || null;
  const persist = () => { save(K.chats, chats); save(K.active, activeId); };
  const sleep = (ms, signal) => new Promise((res, rej) => {
    const t = setTimeout(res, ms);
    if (signal) signal.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("Aborted", "AbortError")); }, { once: true });
  });

  const ICON = {
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
    retry: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5"/></svg>',
    send: '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg>',
  };

  // ---------- Toast & confirm ----------
  let toastTimer;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("show"), 1800);
  }

  function confirmBox(title, text, yesLabel = "Delete") {
    return new Promise((resolve) => {
      el.confirmTitle.textContent = title;
      el.confirmText.textContent = text;
      el.confirmYes.textContent = yesLabel;
      el.confirmOverlay.hidden = false;
      const done = (v) => { el.confirmOverlay.hidden = true; el.confirmYes.onclick = el.confirmNo.onclick = null; resolve(v); };
      el.confirmYes.onclick = () => done(true);
      el.confirmNo.onclick = () => done(false);
    });
  }

  // ---------- Markdown (small, safe) ----------
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function inline(s) {
    return s
      .replace(/`([^`\n]+)`/g, (_, c) => `<code>${c}</code>`)
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  const copyBtn = (label = "Copy") => `<button class="copy-btn" type="button" data-copy title="Copy">${ICON.copy}<span>${label}</span></button>`;

  function markdown(src) {
    const blocks = [];
    const text = esc(src).replace(/```([^\n`]*)\n?([\s\S]*?)(```|$)/g, (_, info, code) => {
      const parts = info.trim().split(/\s+/);
      blocks.push({ lang: parts[0] || "", title: parts.slice(1).join(" "), code: code.replace(/\n$/, "") });
      return `\n\u0000${blocks.length - 1}\u0000\n`;
    });

    const lines = text.split("\n");
    let html = "", list = null, para = [];
    const flushPara = () => { if (para.length) { html += `<p>${inline(para.join("<br>"))}</p>`; para = []; } };
    const flushList = () => { if (list) { html += `</${list}>`; list = null; } };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let m;
      if ((m = line.match(/^\u0000(\d+)\u0000$/))) {
        flushPara(); flushList();
        const b = blocks[+m[1]];
        if (b.lang.toLowerCase() === "draft") {
          html += `<div class="draft"><div class="draft-head"><span class="draft-title">${ICON.doc}${b.title || "Draft"}</span>${copyBtn()}</div><div class="draft-body">${b.code}</div></div>`;
        } else {
          html += `<pre><div class="code-head"><span>${b.lang || "code"}</span>${copyBtn()}</div><code>${b.code}</code></pre>`;
        }
      } else if ((m = line.match(/^(#{1,3})\s+(.*)/))) {
        flushPara(); flushList();
        html += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
      } else if ((m = line.match(/^\s*[-*+]\s+(.*)/))) {
        flushPara();
        if (list !== "ul") { flushList(); html += "<ul>"; list = "ul"; }
        html += `<li>${inline(m[1])}</li>`;
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) {
        flushPara();
        if (list !== "ol") { flushList(); html += "<ol>"; list = "ol"; }
        html += `<li>${inline(m[1])}</li>`;
      } else if ((m = line.match(/^&gt;\s?(.*)/))) {
        flushPara(); flushList();
        html += `<blockquote>${inline(m[1])}</blockquote>`;
      } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
        flushPara(); flushList(); html += "<hr>";
      } else if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")) {
        flushPara(); flushList();
        const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
        html += "<table><thead><tr>" + cells(line).map((c) => `<th>${c}</th>`).join("") + "</tr></thead><tbody>";
        i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
          html += "<tr>" + cells(lines[i]).map((c) => `<td>${c}</td>`).join("") + "</tr>";
          i++;
        }
        i--;
        html += "</tbody></table>";
      } else if (!line.trim()) {
        flushPara(); flushList();
      } else {
        flushList(); para.push(line);
      }
    }
    flushPara(); flushList();
    return html;
  }

  // ---------- Copy ----------
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t);
      t.select(); const ok = document.execCommand("copy"); t.remove(); return ok;
    }
  }

  function flashCopied(btn) {
    const old = btn.innerHTML;
    const label = btn.querySelector("span");
    btn.classList.add("done");
    btn.innerHTML = ICON.check + (label ? "<span>Copied</span>" : "");
    setTimeout(() => { btn.innerHTML = old; btn.classList.remove("done"); }, 1300);
  }

  // Copy buttons inside code / draft boxes
  el.thread.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    const box = b.closest(".draft, pre");
    const body = box && box.querySelector(".draft-body, code");
    if (!body) return;
    await copyText(body.textContent);
    flashCopied(b);
  });

  // ---------- Sidebar ----------
  function renderList() {
    el.chatList.innerHTML = "";
    const q = el.chatSearch.value.trim().toLowerCase();
    const list = [...chats]
      .filter((c) => !q || c.title.toLowerCase().includes(q) || c.messages.some((m) => m.text.toLowerCase().includes(q)))
      .sort((a, b) => b.updated - a.updated);
    if (!list.length) {
      el.chatList.innerHTML = `<div class="list-empty">${q ? "No matches" : "No chats yet"}</div>`;
      return;
    }
    list.forEach((c) => {
      const item = document.createElement("div");
      item.className = "chat-item" + (c.id === activeId ? " active" : "");
      item.innerHTML = `<button class="name" type="button"></button>
        <div class="tools">
          <button type="button" class="ren" title="Rename">${ICON.edit}</button>
          <button type="button" class="del" title="Delete">${ICON.trash}</button>
        </div>`;
      const name = item.querySelector(".name");
      name.textContent = c.title;
      name.onclick = () => { openChat(c.id); closeSidebar(); };
      name.ondblclick = () => startRename(item, c);
      item.querySelector(".ren").onclick = (e) => { e.stopPropagation(); startRename(item, c); };
      item.querySelector(".del").onclick = async (e) => {
        e.stopPropagation();
        if (await confirmBox("Delete chat?", `"${c.title}" will be permanently deleted.`)) deleteChat(c.id);
      };
      el.chatList.appendChild(item);
    });
  }
  el.chatSearch.addEventListener("input", renderList);

  function startRename(item, chat) {
    const input = document.createElement("input");
    input.className = "rename";
    input.value = chat.title;
    item.innerHTML = "";
    item.appendChild(input);
    input.focus(); input.select();
    let finished = false;
    const finish = (commit) => {
      if (finished) return; finished = true;
      const v = input.value.trim();
      if (commit && v) { chat.title = v.slice(0, 80); persist(); }
      renderList(); renderHeader();
    };
    input.onkeydown = (e) => { if (e.key === "Enter") finish(true); if (e.key === "Escape") finish(false); };
    input.onblur = () => finish(true);
  }

  function deleteChat(id) {
    chats = chats.filter((c) => c.id !== id);
    if (activeId === id) activeId = null;
    persist(); renderAll(); toast("Chat deleted");
  }

  function openChat(id) {
    if (controller) controller.abort();
    activeId = id; persist(); renderAll();
  }

  function newChat() {
    if (controller) controller.abort();
    activeId = null; persist(); renderAll(); closeSidebar(); el.input.focus();
  }

  const openSidebar = () => { el.sidebar.classList.add("open"); el.scrim.classList.add("show"); };
  const closeSidebar = () => { el.sidebar.classList.remove("open"); el.scrim.classList.remove("show"); };

  // ---------- Thread ----------
  function renderHeader() {
    const c = activeChat();
    const name = settings.name || "Ember";
    el.chatTitle.textContent = c ? c.title : "New chat";
    el.modelPill.textContent = settings.model || "";
    document.title = name;
    el.input.placeholder = `Message ${name}…`;
    el.logo.querySelector("span").textContent = name;
  }

  function greeting() {
    if (!settings.apiKey) return "Add your API key to get started";
    const h = new Date().getHours();
    return h < 5 ? "Up late?" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  }

  function renderThread() {
    const c = activeChat();
    el.thread.innerHTML = "";
    const has = c && c.messages.length;
    el.empty.hidden = !!has;
    el.greeting.textContent = greeting();
    if (has) {
      c.messages.forEach((m, i) => el.thread.appendChild(msgNode(m, i, i === c.messages.length - 1)));
      scrollDown(true);
    }
    updateScrollBtn();
  }

  function actBtn(cls, title, icon) {
    return `<button type="button" class="act ${cls}" title="${title}" aria-label="${title}">${icon}</button>`;
  }

  function msgNode(m, idx, isLast) {
    const row = document.createElement("div");
    row.className = "msg " + (m.role === "user" ? "user" : "bot") + (m.error ? " error" : "");
    if (m.role === "user") {
      row.innerHTML = `<div class="user-wrap"><div class="bubble"></div>
        <div class="msg-actions">${actBtn("cp", "Copy", ICON.copy)}${actBtn("ed", "Edit", ICON.edit)}</div></div>`;
      row.querySelector(".bubble").textContent = m.text;
      row.querySelector(".cp").onclick = async (e) => { await copyText(m.text); flashCopied(e.currentTarget); };
      row.querySelector(".ed").onclick = () => startEdit(row, idx);
    } else {
      row.innerHTML = `<div class="bot-wrap"><div class="bubble"></div><div class="msg-actions"></div></div>`;
      const b = row.querySelector(".bubble");
      const actions = row.querySelector(".msg-actions");
      if (m.error) b.textContent = m.text; else b.innerHTML = markdown(m.text);
      if (!m.error) {
        actions.insertAdjacentHTML("beforeend", actBtn("cp", "Copy response", ICON.copy));
        actions.querySelector(".cp").onclick = async (e) => { await copyText(m.text); flashCopied(e.currentTarget); };
      }
      if (isLast) {
        actions.insertAdjacentHTML("beforeend", actBtn("rt", m.error ? "Try again" : "Regenerate", ICON.retry));
        actions.querySelector(".rt").onclick = retry;
      }
      if (m.model) actions.insertAdjacentHTML("beforeend", `<span class="via">via ${esc(m.model)}</span>`);
    }
    return row;
  }

  function startEdit(row, idx) {
    if (controller) return;
    const chat = activeChat();
    if (!chat) return;
    const wrap = row.querySelector(".user-wrap");
    wrap.classList.add("editing");
    wrap.innerHTML = `<div class="edit-box"><textarea rows="1"></textarea>
      <div class="edit-actions"><button type="button" class="btn ghost sm" data-a="cancel">Cancel</button>
      <button type="button" class="btn primary sm" data-a="send">Send</button></div></div>`;
    const ta = wrap.querySelector("textarea");
    ta.value = chat.messages[idx].text;
    const size = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 300) + "px"; };
    ta.addEventListener("input", size);
    size(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    const send = () => {
      const text = ta.value.trim();
      if (!text) return;
      chat.messages = chat.messages.slice(0, idx);
      chat.messages.push({ role: "user", text });
      chat.updated = Date.now();
      persist(); renderAll(); ask(chat);
    };
    wrap.querySelector('[data-a="cancel"]').onclick = renderThread;
    wrap.querySelector('[data-a="send"]').onclick = send;
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
      if (e.key === "Escape") { e.stopPropagation(); renderThread(); }
    });
  }

  const nearBottom = () => el.messages.scrollHeight - el.messages.scrollTop - el.messages.clientHeight < 160;
  function scrollDown(force) { if (force || nearBottom()) el.messages.scrollTop = el.messages.scrollHeight; }
  function updateScrollBtn() { el.scrollBtn.hidden = nearBottom(); }
  el.messages.addEventListener("scroll", updateScrollBtn);
  el.scrollBtn.onclick = () => el.messages.scrollTo({ top: el.messages.scrollHeight, behavior: "smooth" });

  function renderAll() { renderList(); renderHeader(); renderThread(); }

  // ---------- Gemini ----------
  const API = "https://generativelanguage.googleapis.com/v1beta";

  function fallbackModels() {
    if (!modelCache.length) return FALLBACK;
    const ids = modelCache.map((m) => m.id);
    const known = FALLBACK.filter((m) => ids.includes(m));
    return known.length ? known : ids.filter((i) => /flash/.test(i)).slice(0, 4);
  }

  function isBusy(err) {
    return [429, 500, 503].includes(err.status) || /high demand|overloaded|UNAVAILABLE|RESOURCE_EXHAUSTED|quota/i.test(err.message);
  }
  function isGone(err) {
    return err.status === 404 || /no longer available|not found|not supported/i.test(err.message);
  }

  async function streamOnce(model, body, onText, signal) {
    const url = `${API}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(settings.apiKey)}`;
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    if (!res.ok) {
      let msg = `Request failed (${res.status}).`;
      try { const j = await res.json(); if (j.error && j.error.message) msg = j.error.message; } catch {}
      const e = new Error(msg); e.status = res.status; throw e;
    }
    let text = "";
    try {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          let j;
          try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (j.error) { const e = new Error(j.error.message || "Stream error"); e.status = j.error.code; throw e; }
          if (j.promptFeedback && j.promptFeedback.blockReason) throw new Error("Blocked by safety filter: " + j.promptFeedback.blockReason);
          const cand = j.candidates && j.candidates[0];
          const piece = cand && cand.content && cand.content.parts
            ? cand.content.parts.filter((p) => !p.thought).map((p) => p.text || "").join("") : "";
          if (piece) { text += piece; onText(text); }
        }
      }
    } catch (e) { if (text) e.partial = text; throw e; }
    if (!text) { const e = new Error("Empty response. Try again or pick another model."); e.status = 0; throw e; }
    return text;
  }

  async function ask(chat) {
    if (!settings.apiKey) {
      chat.messages.push({ role: "model", text: "No API key yet. Tap the logo 5 times quickly to open settings and add your Gemini API key.", error: true });
      persist(); renderThread(); return;
    }

    const history = chat.messages.filter((m) => !m.error).map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
    const body = { contents: history, generationConfig: { temperature: Number(settings.temp) } };
    const sys = [settings.smartBoxes ? BASE_RULES : "", settings.sys.trim()].filter(Boolean).join("\n\n");
    if (sys) body.systemInstruction = { parts: [{ text: sys }] };

    const row = document.createElement("div");
    row.className = "msg bot";
    row.innerHTML = `<div class="bot-wrap"><div class="bubble"><div class="thinking"><div class="typing"><span></span><span></span><span></span></div><span class="think-label">Thinking…</span></div></div></div>`;
    el.empty.hidden = true;
    el.thread.appendChild(row);
    scrollDown(true);
    const bubble = row.querySelector(".bubble");
    const label = row.querySelector(".think-label");
    let status = "Thinking…";
    const started = Date.now();
    const tick = setInterval(() => {
      const s = Math.round((Date.now() - started) / 1000);
      if (label.isConnected) label.textContent = s >= 3 ? `${status} ${s}s` : status;
    }, 1000);
    const setStatus = (s) => { status = s; label.textContent = s; };

    setBusy(true);
    controller = new AbortController();
    const signal = controller.signal;
    const primary = (settings.model || DEFAULTS.model).trim();
    const queue = [primary];
    if (settings.autoSwitch) fallbackModels().forEach((m) => { if (!queue.includes(m)) queue.push(m); });

    let live = "", used = primary;
    const onText = (t) => { live = t; bubble.innerHTML = markdown(t); scrollDown(); };

    try {
      let lastErr = null, done = false;
      for (let qi = 0; qi < queue.length && !done; qi++) {
        const model = queue[qi];
        const tries = qi === 0 && settings.autoSwitch ? 2 : 1;
        for (let t = 0; t < tries; t++) {
          if (qi > 0) setStatus(`Busy — trying ${model}…`);
          else if (t > 0) setStatus("Busy — retrying…");
          try {
            await streamOnce(model, body, onText, signal);
            used = model; done = true; lastErr = null; break;
          } catch (err) {
            if (err.name === "AbortError" || err.partial) throw err;
            lastErr = err;
            if (!settings.autoSwitch || !(isBusy(err) || isGone(err))) throw err;
            if (isGone(err)) break; // no point retrying a missing model
            if (t < tries - 1) await sleep(2000, signal);
          }
        }
      }
      if (!done) throw lastErr;
      chat.messages.push(used !== primary ? { role: "model", text: live, model: used } : { role: "model", text: live });
    } catch (err) {
      const partial = err.partial || live;
      if (partial) chat.messages.push({ role: "model", text: partial });
      if (err.name !== "AbortError") chat.messages.push({ role: "model", text: friendlyError(err), error: true });
    } finally {
      clearInterval(tick);
      controller = null;
      chat.updated = Date.now();
      persist(); setBusy(false);
      if (activeId === chat.id) renderThread();
      renderList();
    }
  }

  function friendlyError(err) {
    const msg = err.message || String(err);
    if (/API key not valid|API_KEY_INVALID/i.test(msg)) return "Your API key isn't valid. Open settings and check it.";
    if (/high demand|overloaded|UNAVAILABLE/i.test(msg) || err.status === 503)
      return "All models are busy right now. Wait a minute and press Try again" + (settings.autoSwitch ? "." : ", or turn on auto-switch in settings.");
    if (/quota|RESOURCE_EXHAUSTED/i.test(msg) || err.status === 429)
      return "Free limit reached for now. Wait a bit, or pick a lighter model like gemini-3.5-flash-lite.";
    if (isGone(err)) return `Model "${settings.model}" isn't available. Open settings, press Refresh and pick another model.`;
    if (/Failed to fetch|NetworkError/i.test(msg)) return "Network error. Check your internet connection.";
    return msg;
  }

  function setBusy(b) {
    el.send.classList.toggle("stop", b);
    el.send.innerHTML = b ? ICON.stop : ICON.send;
    el.send.setAttribute("aria-label", b ? "Stop" : "Send");
    updateSend();
  }
  function updateSend() { el.send.disabled = !controller && !el.input.value.trim(); }

  function titleFrom(text) {
    const t = text.replace(/\s+/g, " ").trim();
    return t.length > 42 ? t.slice(0, 42).trim() + "…" : t || "New chat";
  }

  function submit() {
    if (controller) { controller.abort(); return; }
    const text = el.input.value.trim();
    if (!text) return;
    let chat = activeChat();
    if (!chat) {
      chat = { id: uid(), title: titleFrom(text), messages: [], updated: Date.now() };
      chats.push(chat); activeId = chat.id;
    }
    // Drop old errors and any earlier message that never got an answer
    chat.messages = chat.messages.filter((m) => !m.error);
    while (chat.messages.length && chat.messages[chat.messages.length - 1].role === "user") chat.messages.pop();
    chat.messages.push({ role: "user", text });
    chat.updated = Date.now();
    el.input.value = ""; autosize();
    persist(); renderAll();
    ask(chat);
  }

  function retry() {
    const chat = activeChat();
    if (!chat || controller) return;
    while (chat.messages.length && chat.messages[chat.messages.length - 1].role === "model") chat.messages.pop();
    if (!chat.messages.length) return;
    persist(); renderThread(); ask(chat);
  }

  // ---------- Composer ----------
  function autosize() {
    el.input.style.height = "auto";
    el.input.style.height = Math.min(el.input.scrollHeight, 220) + "px";
    updateSend();
  }
  el.input.addEventListener("input", autosize);
  el.input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && window.innerWidth > 820) { e.preventDefault(); submit(); }
  });
  el.composer.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
  el.hint.textContent = window.innerWidth > 820 ? "Shift + Enter for a new line" : "";

  // ---------- Secret logo: 5 clicks, each within 2s of the last ----------
  let clicks = 0, lastClick = 0;
  el.logo.addEventListener("click", () => {
    const now = Date.now();
    clicks = now - lastClick < 2000 ? clicks + 1 : 1;
    lastClick = now;
    if (clicks >= 5) { clicks = 0; openAdmin(); }
  });

  // ---------- Auth ----------
  async function hash(str) {
    const data = "ember::" + str;
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    }
    let h = 2166136261;
    for (let i = 0; i < data.length; i++) { h ^= data.charCodeAt(i); h = Math.imul(h, 16777619); }
    return "f" + (h >>> 0).toString(16);
  }

  let loginMode = "login"; // login | create | change
  const isAuthed = () => sessionStorage.getItem(K.auth) === "1";

  function openAdmin() {
    closeSidebar();
    if (isAuthed()) return showSettings();
    showLogin(localStorage.getItem(K.pass) ? "login" : "create");
  }

  function showLogin(mode) {
    loginMode = mode;
    const create = mode !== "login";
    el.loginTitle.textContent = mode === "create" ? "Create admin password" : mode === "change" ? "New password" : "Admin login";
    el.loginSub.textContent = mode === "create" ? "First time here. Set a password to protect your settings."
      : mode === "change" ? "Choose a new password." : "Enter your password to continue.";
    el.loginPass2.hidden = !create;
    el.loginBtn.textContent = create ? "Save password" : "Log in";
    el.loginPass.autocomplete = create ? "new-password" : "current-password";
    el.loginPass.value = el.loginPass2.value = "";
    el.loginError.textContent = "";
    el.adminOverlay.hidden = true;
    el.loginOverlay.hidden = false;
    setTimeout(() => el.loginPass.focus(), 50);
  }

  el.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const p = el.loginPass.value;
    if (loginMode === "login") {
      if ((await hash(p)) === load(K.pass, null)) {
        sessionStorage.setItem(K.auth, "1");
        el.loginOverlay.hidden = true; showSettings();
      } else {
        el.loginError.textContent = "Wrong password.";
        el.loginPass.select();
      }
      return;
    }
    if (p.length < 4) { el.loginError.textContent = "Use at least 4 characters."; return; }
    if (p !== el.loginPass2.value) { el.loginError.textContent = "Passwords don't match."; return; }
    save(K.pass, await hash(p));
    sessionStorage.setItem(K.auth, "1");
    el.loginOverlay.hidden = true;
    showSettings();
    toast(loginMode === "change" ? "Password changed" : "Password set");
  });

  // ---------- Models ----------
  function modelList() {
    return modelCache.length ? modelCache : FALLBACK.map((id) => ({ id, label: id, desc: "" }));
  }

  function fillModelSelect(selected) {
    const list = modelList();
    el.modelSelect.innerHTML = list.map((m) => `<option value="${esc(m.id)}">${esc(m.label || m.id)}</option>`).join("")
      + '<option value="__custom">Custom model name…</option>';
    if (list.some((m) => m.id === selected)) {
      el.modelSelect.value = selected;
      el.modelCustom.hidden = true;
    } else {
      el.modelSelect.value = "__custom";
      el.modelCustom.value = selected || "";
      el.modelCustom.hidden = false;
    }
    showModelInfo();
  }

  function showModelInfo(extra) {
    if (extra) { el.modelInfo.textContent = extra; return; }
    const id = el.modelSelect.value;
    if (id === "__custom") { el.modelInfo.textContent = "Type the exact model name from Google AI Studio."; return; }
    const m = modelList().find((x) => x.id === id);
    const desc = m && m.desc ? " · " + (m.desc.length > 140 ? m.desc.slice(0, 140) + "…" : m.desc) : "";
    const src = modelCache.length ? "" : " · Press Refresh to load the live list for your key.";
    el.modelInfo.textContent = id + desc + src;
  }

  function sortModels(list) {
    const rank = (id) => { const i = FALLBACK.indexOf(id); return i === -1 ? 99 : i; };
    return list.sort((a, b) => rank(a.id) - rank(b.id) || b.id.localeCompare(a.id, undefined, { numeric: true }));
  }

  async function loadModels() {
    const key = el.apiKey.value.trim();
    if (!key) { showModelInfo("Add your API key first, then press Refresh."); return; }
    const current = el.modelSelect.value === "__custom" ? el.modelCustom.value.trim() : el.modelSelect.value;
    el.refreshModels.disabled = true;
    showModelInfo("Loading models…");
    try {
      const res = await fetch(`${API}/models?pageSize=1000&key=${encodeURIComponent(key)}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((j.error && j.error.message) || `Request failed (${res.status})`);
      const list = (j.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => ({ id: m.name.replace(/^models\//, ""), label: m.displayName || "", desc: m.description || "" }))
        .filter((m) => /^gemini/i.test(m.id) && !/embed|tts|image|audio|live|aqa|robotics|computer-use|native/i.test(m.id))
        .map((m) => ({ ...m, label: m.label ? `${m.label}  (${m.id})` : m.id }));
      if (!list.length) throw new Error("No chat models found for this key.");
      modelCache = sortModels(list);
      save(K.models, modelCache);
      fillModelSelect(current);
      showModelInfo(`Loaded ${modelCache.length} models from your key.`);
      setTimeout(() => showModelInfo(), 2500);
    } catch (err) {
      showModelInfo("Couldn't load models: " + friendlyError(err));
    } finally {
      el.refreshModels.disabled = false;
    }
  }

  el.modelSelect.addEventListener("change", () => {
    const custom = el.modelSelect.value === "__custom";
    el.modelCustom.hidden = !custom;
    if (custom) el.modelCustom.focus();
    showModelInfo();
  });
  el.refreshModels.onclick = loadModels;
  el.apiKey.addEventListener("change", () => { if (el.apiKey.value.trim()) loadModels(); });

  // ---------- Settings ----------
  function syncTemp() {
    const v = Number(el.temperature.value);
    el.tempVal.textContent = v.toFixed(1);
    let best = null;
    el.presets.querySelectorAll(".preset").forEach((b) => {
      const on = Number(b.dataset.temp) === v;
      b.classList.toggle("active", on);
      if (on) best = b.dataset.temp;
    });
    el.tempHint.textContent = best ? PRESET_HINTS[best] : v < 0.6 ? "Lower = more exact and predictable." : v > 1.2 ? "Higher = more creative and surprising." : "Around 1 = natural conversation.";
  }
  el.presets.addEventListener("click", (e) => {
    const b = e.target.closest(".preset");
    if (!b) return;
    el.temperature.value = b.dataset.temp;
    syncTemp();
  });
  el.temperature.addEventListener("input", syncTemp);

  function showSettings() {
    el.apiKey.value = settings.apiKey;
    el.apiKey.type = "password"; el.toggleKey.textContent = "Show";
    fillModelSelect(settings.model);
    el.autoSwitch.checked = settings.autoSwitch;
    el.smartBoxes.checked = settings.smartBoxes;
    el.sysPrompt.value = settings.sys;
    el.botName.value = settings.name;
    el.temperature.value = settings.temp;
    syncTemp();
    el.savedMsg.textContent = "";
    el.adminOverlay.hidden = false;
    if (settings.apiKey && !modelCache.length) loadModels();
  }

  el.toggleKey.onclick = () => {
    const show = el.apiKey.type === "password";
    el.apiKey.type = show ? "text" : "password";
    el.toggleKey.textContent = show ? "Hide" : "Show";
  };

  el.adminForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const model = el.modelSelect.value === "__custom" ? el.modelCustom.value.trim() : el.modelSelect.value;
    settings = {
      apiKey: el.apiKey.value.trim(),
      model: model || DEFAULTS.model,
      sys: el.sysPrompt.value,
      name: el.botName.value.trim() || DEFAULTS.name,
      temp: Number(el.temperature.value),
      autoSwitch: el.autoSwitch.checked,
      smartBoxes: el.smartBoxes.checked,
    };
    save(K.settings, settings);
    el.savedMsg.textContent = "Saved.";
    renderHeader(); renderThread();
    setTimeout(() => { el.adminOverlay.hidden = true; }, 500);
  });

  el.clearAll.onclick = async () => {
    el.adminOverlay.hidden = true;
    if (await confirmBox("Delete all chats?", "Every conversation will be permanently deleted.", "Delete all")) {
      chats = []; activeId = null; persist(); renderAll(); toast("All chats deleted");
    } else el.adminOverlay.hidden = false;
  };
  el.changePass.onclick = () => showLogin("change");
  el.logout.onclick = () => { sessionStorage.removeItem(K.auth); el.adminOverlay.hidden = true; toast("Logged out"); };

  // ---------- Modals & shortcuts ----------
  document.querySelectorAll("[data-close]").forEach((b) =>
    b.addEventListener("click", () => { b.closest(".overlay").hidden = true; }));
  document.querySelectorAll(".overlay").forEach((o) =>
    o.addEventListener("mousedown", (e) => { if (e.target === o && o.id !== "confirmOverlay") o.hidden = true; }));
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") { e.preventDefault(); newChat(); return; }
    if (e.key !== "Escape") return;
    if (!el.confirmOverlay.hidden) return el.confirmNo.click();
    if (!el.loginOverlay.hidden || !el.adminOverlay.hidden) { el.loginOverlay.hidden = true; el.adminOverlay.hidden = true; return; }
    if (controller) { controller.abort(); return; }
    closeSidebar();
  });

  el.newChat.onclick = newChat;
  el.openSidebar.onclick = openSidebar;
  el.closeSidebar.onclick = closeSidebar;
  el.scrim.onclick = closeSidebar;

  // ---------- Start ----------
  save(K.settings, settings);
  if (activeId && !activeChat()) activeId = null;
  renderAll();
  setBusy(false);
})();
