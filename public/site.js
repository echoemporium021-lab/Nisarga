"use strict";

const byId = (id) => document.getElementById(id);

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function status(id, message = "", error = false) {
  const node = byId(id);
  node.textContent = message;
  node.classList.toggle("error", error);
}

async function api(path, payload) {
  let response;
  try {
    response = await fetch(path, {
      method: payload === undefined ? "GET" : "POST",
      headers: payload === undefined ? {} : {"Content-Type": "application/json"},
      body: payload === undefined ? undefined : JSON.stringify(payload),
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(30000)
    });
  } catch {
    throw new Error("The server could not be reached. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.detail;
    const message = Array.isArray(detail) ? detail[0]?.msg : detail;
    const error = new Error(typeof message === "string" ? message : "The request could not be completed. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

async function copyValue(value, statusId) {
  try {
    await navigator.clipboard.writeText(value);
    status(statusId, "Copied to clipboard.");
  } catch {
    const field = element("input");
    field.value = value;
    field.readOnly = true;
    field.setAttribute("aria-label", "Text to copy");
    status(statusId, "Select and copy this text.");
    byId(statusId).append(field);
    field.select();
  }
}

function addLink(parent, label, href) {
  const link = element("a", label);
  link.href = href;
  parent.append(link);
  return link;
}

function setupAuth() {
  const mode = location.pathname.replaceAll("/", "");
  const settings = {
    register: ["Create your account", "Start with your email, then build your public business profile.", "Create account"],
    login: ["Welcome back", "Log in to manage your profile and connections.", "Log in"],
    recover: ["Recover your account", "Enter the email you use to sign in.", "Request recovery email"],
    reset: ["Choose a new password", "Use a password of at least 12 characters.", "Update password"]
  }[mode];
  if (!settings) return;
  const [title, intro, action] = settings;
  document.title = title + " | Nisarga";
  byId("auth-title").textContent = title;
  byId("auth-intro").textContent = intro;
  byId("auth-submit").textContent = action;
  const email = byId("auth-email");
  const password = byId("auth-password");
  email.disabled = byId("email-field").hidden = mode === "reset";
  password.disabled = byId("password-field").hidden = mode === "recover";
  if (mode === "register" || mode === "reset") {
    password.autocomplete = "new-password";
    password.minLength = 12;
    byId("pass-hint").hidden = false;
    byId("pass-hint").textContent = "At least 12 characters.";
    password.setAttribute("aria-describedby", "pass-hint");
  }
  const links = byId("auth-links");
  if (mode === "login") {
    addLink(links, "Create an account", "/register");
    addLink(links, "Forgot password?", "/recover");
  } else addLink(links, "Back to log in", "/login");
  const token = new URLSearchParams(location.hash.slice(1)).get("token");
  if (mode === "reset" && location.hash) history.replaceState(null, "", location.pathname);
  if (mode === "reset" && !token) {
    status("auth-status", "Open the recovery link from your email, or request a new link.", true);
    byId("auth-submit").disabled = true;
    addLink(links, "Request recovery link", "/recover");
  }
  byId("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = byId("auth-submit");
    if (submit.disabled) return;
    submit.disabled = true;
    const payload = mode === "reset" ? {token, password: password.value} :
      mode === "recover" ? {email: email.value.trim()} : {email: email.value.trim(), password: password.value};
    status("auth-status", "Please wait…");
    try {
      const result = await api("/api/auth/" + mode, payload);
      if (mode === "register" || mode === "login") location.assign("/dashboard");
      else {
        status("auth-status", result.message);
        if (mode === "reset") {
          password.value = "";
          byId("password-field").hidden = true;
          submit.hidden = true;
          links.querySelector("a")?.focus();
        }
      }
    } catch (error) {
      status("auth-status", error.message, true);
    } finally {
      submit.disabled = false;
    }
  });
}

function addImage(node, url) {
  if (!url) return;
  const path = new URL(url, location.origin);
  if (path.origin === location.origin && path.pathname.startsWith("/api/assets/")) {
    node.src = path.href;
    node.hidden = false;
  }
}

function renderProfile(profile) {
  const name = profile.full_name || profile.company;
  document.title = name + " | Nisarga";
  byId("profile-name").textContent = name;
  byId("portrait").textContent = name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase();
  if (profile.photo_url) {
    const photo = element("img");
    photo.alt = "";
    photo.hidden = true;
    addImage(photo, profile.photo_url);
    if (!photo.hidden) byId("portrait").replaceChildren(photo);
  }
  byId("profile-role").textContent = [profile.designation, profile.company].filter(Boolean).join(" · ");
  byId("company-name").textContent = profile.company || "About the business";
  byId("category").textContent = profile.category;
  addImage(byId("company-logo"), profile.logo_url);
  byId("description").textContent = profile.description;
  byId("services").textContent = profile.services;
  byId("services-wrap").hidden = !profile.services;
  const dir = byId("directory");
  const details = [
    ["Email", profile.email, "mailto:"], ["Phone", profile.phone, "tel:"], ["Website", profile.website, "web"],
    ["LinkedIn", profile.linkedin, "web"], ["Instagram", profile.instagram, "web"], ["Other social link", profile.other_social, "web"],
    ["Location", profile.location, ""]
  ];
  for (const [label, val, kind] of details) {
    if (!val) continue;
    let href = "";
    if (kind === "web") {
      try { const url = new URL(val); if (["http:", "https:"].includes(url.protocol)) href = url.href; } catch { /* Show plain text. */ }
    } else if (kind) href = kind + val;
    const row = element("li");
    const block = element("div");
    block.append(element("div", label, "meta"));
    if (href) {
      const link = addLink(block, val, href);
      if (kind === "web") link.rel = "noreferrer noopener";
    } else block.append(element("span", val, "readable"));
    row.append(block);
    if (kind === "mailto:" || kind === "tel:") {
      const copy = element("button", "Copy", "btn copy");
      copy.setAttribute("aria-label", "Copy " + label.toLowerCase());
      copy.type = "button";
      copy.addEventListener("click", () => copyValue(val, "directory-status"));
      row.append(copy);
    }
    dir.append(row);
  }
  const feedback = element("p", "", "status");
  feedback.id = "directory-status";
  feedback.setAttribute("role", "status");
  dir.after(feedback);
  byId("contact-prefs").textContent = profile.contact_preferences;
  byId("contact-panel").hidden = !dir.children.length && !profile.contact_preferences;
  for (const qa of profile.knowledge || []) {
    const pair = element("div");
    pair.append(element("h3", qa.question), element("p", qa.answer, "subtle readable"));
    byId("qa").append(pair);
  }
  byId("knowledge-panel").hidden = !byId("qa").children.length;
  if (profile.demo) {
    byId("profile-badge").textContent = "Demo profile";
    byId("demo-info").hidden = false;
    byId("open-connect").hidden = true;
  }
  byId("share-profile").addEventListener("click", async () => {
    const url = new URL("/u/" + encodeURIComponent(profile.slug), location.origin).href;
    if (navigator.share) {
      try { await navigator.share({title: name + " | Nisarga", url}); }
      catch (error) { if (error.name !== "AbortError") await copyValue(url, "share-status"); }
    } else await copyValue(url, "share-status");
  });
  byId("profile-loading").hidden = true;
  byId("profile-data").hidden = false;
}

const visitorFields = [
  {key: "email", label: "Email", type: "email", autofill: "email", limit: 254},
  {key: "phone", label: "Phone", type: "tel", autofill: "tel", limit: 32},
  {key: "company", label: "Company", type: "text", autofill: "organization", limit: 160},
  {key: "designation", label: "Designation", type: "text", autofill: "organization-title", limit: 120},
  {key: "website", label: "Website", type: "url", autofill: "url", limit: 400},
  {key: "message", label: "Message", type: "textarea", autofill: "off", limit: 1200}
];

function setupExchange(profile) {
  const dialog = byId("connect-dialog");
  const form = byId("connect-form");
  byId("open-connect").addEventListener("click", () => dialog.showModal());
  byId("connect-intro").textContent = "Share your name and selected details with " + profile.full_name + ".";
  for (const {key, label, type, autofill, limit} of visitorFields) {
    const selector = element("label", "", "opt");
    const check = element("input");
    check.type = "checkbox";
    check.id = "share-" + key;
    check.setAttribute("aria-label", "Share " + label.toLowerCase());
    selector.append(check, document.createTextNode(label));
    byId("sharing-options").append(selector);
    const field = element("div", "", "field");
    field.hidden = true;
    const fieldLabel = element("label", label);
    const input = element(type === "textarea" ? type : "input");
    input.id = "visitor-" + key;
    input.name = key;
    input.autocomplete = autofill;
    input.maxLength = limit;
    if (type !== "textarea") input.type = type;
    input.disabled = true;
    input.required = true;
    fieldLabel.htmlFor = input.id;
    field.append(fieldLabel, input);
    byId("sharing-fields").append(field);
    check.setAttribute("aria-controls", input.id);
    check.addEventListener("change", () => {
      input.disabled = field.hidden = !check.checked;
      status("request-status");
    });
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector("button[type=submit]");
    if (submit.disabled || profile.demo) return;
    const share = ["name", ...visitorFields.map(f => f.key).filter(key => byId("share-" + key).checked)];
    if (!share.includes("phone") && !share.includes("email")) {
      status("request-status", "Choose an email address or phone number to share.", true);
      byId("share-email").focus();
      return;
    }
    const from = new URLSearchParams(location.search).get("via");
    const payload = {share, consent: byId("visitor-consent").checked, source: ["qr", "nfc"].includes(from) ? from : "link", fax: byId("fax").value};
    for (const key of share) payload[key] = byId("visitor-" + key).value.trim();
    const name = byId("visitor-name");
    if (!payload.name) { status("request-status", "Enter your name.", true); name.focus(); return; }
    status("request-status", "Sending request…");
    submit.disabled = true;
    try {
      await api("/api/public/" + encodeURIComponent(profile.slug) + "/connect", payload);
      form.reset();
      byId("connect-title").textContent = "Request received";
      byId("request-content").hidden = true;
      byId("request-success").hidden = false;
      byId("request-success").querySelector("button").focus();
    } catch (error) {
      status("request-status", error.message, true);
    } finally { submit.disabled = false; }
  });
}

function setupChat(profile) {
  let conversationId;
  const dialog = byId("chat-dialog");
  const form = byId("chat-form");
  const submit = form.querySelector("button[type=submit]");
  const question = byId("chat-question");
  const log = byId("chatlog");
  byId("open-chat").addEventListener("click", () => dialog.showModal());
  byId("chat-connect").addEventListener("click", () => {
    dialog.close();
    if (!profile.demo) byId("connect-dialog").showModal();
  });
  const append = (label, text, className) => {
    const entry = element("p", "", className);
    entry.append(element("span", label, "detail"), document.createTextNode(text));
    log.append(entry);
    log.scrollTop = log.scrollHeight;
  };
  byId("chat-suggestions").addEventListener("click", (event) => {
    if (submit.disabled || event.target.tagName !== "BUTTON") return;
    question.value = event.target.textContent;
    form.requestSubmit();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = question.value.trim();
    if (!message || submit.disabled) return;
    submit.disabled = true;
    question.readOnly = true;
    status("chat-status", "Looking up the business’s approved information…");
    try {
      const reply = await api("/api/public/" + encodeURIComponent(profile.slug) + "/chat", {message, conversation_id: conversationId});
      conversationId = reply.conversation_id;
      append("You", message, "question");
      append(reply.mode === "ai" ? "AI · approved business information" : "Approved business information", reply.reply);
      byId("chat-connect").hidden = profile.demo || reply.action !== "connect";
      question.value = "";
      status("chat-status");
    } catch (error) {
      if (error.status === 404 && conversationId) {
        conversationId = undefined;
        status("chat-status", "This conversation expired. Submit your question again to start a fresh conversation.", true);
      } else status("chat-status", error.message, true);
    }
    finally { submit.disabled = false; question.readOnly = false; }
  });
}

async function setupPublic() {
  const loading = byId("profile-loading");
  try {
    const slug = location.pathname.split("/").filter(Boolean)[1];
    const initial = byId("initial-profile");
    const profile = initial ? JSON.parse(initial.textContent) : await api("/api/public/" + encodeURIComponent(slug));
    renderProfile(profile);
    if (!profile.demo) setupExchange(profile);
    setupChat(profile);
    for (const closer of document.querySelectorAll("[data-close]")) {
      closer.addEventListener("click", () => closer.closest("dialog").close());
    }
  } catch (error) {
    loading.replaceChildren(element("h1", "Profile unavailable"), element("p", error.message, "subtle"), addLink(element("span"), "Try again", location.pathname + location.search));
  }
}

if (document.body.dataset.view === "auth") setupAuth();
if (document.body.dataset.view === "profile") setupPublic();
