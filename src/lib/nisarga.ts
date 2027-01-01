export type Profile = {
  name: string;
  headline: string;
  company: string;
  location: string;
  phone: string;
  email: string;
  website: string;
  about: string;
};
export type Session = {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  user: { id: string; email?: string };
};
const SESSION_KEY = "nisarga-auth-session-v1";
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";
export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}
export function setSession(s: Session | null) {
  if (typeof window === "undefined") return;
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
}
export function slugify(s: string) {
  return (
    s
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "my-profile"
  );
}
async function auth(path: string, body: unknown) {
  const r = await fetch(URL + "/auth/v1/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: KEY },
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) {
    if (d?.error_code === "email_not_confirmed")
      throw new Error("Email not confirmed");
    if (r.status === 429) {
      const limit =
        d?.error_code === "over_email_send_rate_limit" ||
        /email rate limit/i.test(d?.msg || d?.message || "");
      if (limit) {
        throw new Error(
          "Email limit reached. No new link was sent. Check the most recent email or try again in an hour.",
        );
      }
      throw new Error("Too many attempts. Please wait before retrying.");
    }
    throw new Error(
      d?.msg ||
        d?.message ||
        d?.error_description ||
        d?.error ||
        "Authentication failed",
    );
  }
  if (!d) throw new Error("No response from the sign-in service. Try again.");
  return d;
}
export async function signIn(email: string, password: string) {
  const d = await auth("token?grant_type=password", { email, password });
  setSession({ ...d, expires_at: Date.now() + d.expires_in * 1000 });
  return d;
}
export async function signUp(
  email: string,
  password: string,
  fullName: string,
) {
  return auth("signup", {
    email: email.trim(),
    password,
    data: { full_name: fullName },
  });
}
export async function resendConfirmation(email: string) {
  const address = email.trim();
  if (!/^[^@\s]+@[^@\s]+[.][^@\s]+$/.test(address))
    throw new Error("Enter the email you used to sign up.");
  return auth("resend", { type: "signup", email: address });
}
export async function signOut() {
  const s = getSession();
  if (s)
    await fetch(URL + "/auth/v1/logout", {
      method: "POST",
      headers: { apikey: KEY, Authorization: "Bearer " + s.access_token },
    }).catch(() => {});
  setSession(null);
}
const refreshing = new Map<string, Promise<void>>();

async function refreshSession(s: Session) {
  const d = await auth("token?grant_type=refresh_token", {
    refresh_token: s.refresh_token,
  });
  // Another tab may have signed out, switched users, or rotated the token.
  const current = getSession();
  if (current?.user.id !== s.user.id || current.refresh_token !== s.refresh_token)
    return;
  if (!d.access_token || !d.refresh_token || !(d.expires_in > 0) ||
      (d.user && d.user.id !== s.user.id))
    throw new Error("Invalid session response");
  setSession({ ...s, ...d, expires_at: Date.now() + d.expires_in * 1000 });
}

export async function api(
  path: string,
  options: RequestInit = {},
  ownerId?: string,
) {
  const s = getSession();
  if (!s?.access_token || (ownerId && s.user.id !== ownerId))
    throw new Error("Please sign in to the same account and retry.");
  if (s.expires_at && s.expires_at < Date.now() + 30000) {
    if (!s.refresh_token) throw new Error("Session expired. Sign in again.");
    let pending = refreshing.get(s.refresh_token);
    if (!pending) {
      pending = refreshSession(s).finally(() => refreshing.delete(s.refresh_token));
      refreshing.set(s.refresh_token, pending);
    }
    try {
      await pending;
    } catch {
      // A temporary outage must not erase the session or downgrade a write.
      throw new Error("Could not renew your session. Retry or sign in again.");
    }
  }
  const current = getSession();
  if (!current?.access_token || current.user.id !== s.user.id ||
      (current.expires_at && current.expires_at <= Date.now()))
    throw new Error("Session changed. Sign in again.");
  return rest(path, options, current);
}

async function rest(path: string, options: RequestInit = {}, s?: Session) {
  const headers = new Headers(options.headers);
  headers.set("apikey", KEY);
  if (s?.access_token) headers.set("Authorization", "Bearer " + s.access_token);
  if (options.body) headers.set("Content-Type", "application/json");
  const r = await fetch(URL + "/rest/v1/" + path, { ...options, headers });
  if (!r.ok) {
    let d;
    try {
      d = await r.json();
    } catch {}
    throw new Error(
      d?.message ||
        d?.details ||
        d?.hint ||
        "Database request failed (" + r.status + ")",
    );
  }
  const payload = await r.text();
  return payload.trim() ? JSON.parse(payload) : null;
}
export async function saveProfile(s: Session, p: Profile) {
  const ownerApi = (path: string, options?: RequestInit) =>
    api(path, options, s.user.id);
  const existing = await ownerApi(
    "profiles?user_id=eq." + encodeURIComponent(s.user.id) + "&select=slug",
  );
  const slug = existing?.[0]?.slug || slugify(p.name) + "-" + s.user.id;
  const row = {
    user_id: s.user.id,
    slug,
    display_name: p.name,
    headline: p.headline,
    company: p.company,
    location: p.location,
    website: p.website,
    about: p.about,
    avatar_url: null,
    is_public: true,
    updated_at: new Date().toISOString(),
  };
  await ownerApi("profiles?on_conflict=user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(row),
  });
  try {
    await ownerApi("profile_contact_details?on_conflict=user_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        user_id: s.user.id,
        email: p.email,
        phone: p.phone,
        updated_at: new Date().toISOString(),
      }),
    });
  } catch (error) {
    const reason = error instanceof Error ? " " + error.message : "";
    throw new Error("Profile published. Contact details could not be confirmed." + reason);
  }
  return slug;
}
export async function loadPublicProfile(slug: string) {
  const rows = await rest(
    "public_profiles?slug=eq." +
      encodeURIComponent(slug) +
      "&select=user_id,slug,display_name,headline,company,location,website,about,avatar_url",
  );
  return rows?.[0] || null;
}
export async function loadContacts() {
  const s = getSession();
  if (!s) return [];
  return api(
    "connections?select=user_a,user_b,connected_at&order=connected_at.desc",
  );
}
export async function sendConnectionRequest(
  recipientId: string,
  message: string,
) {
  const s = getSession();
  if (!s) throw new Error("Please log in first");
  return api("connection_requests", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      requester_id: s.user.id,
      recipient_id: recipientId,
      message,
      status: "pending",
    }),
  }, s.user.id);
}

export async function loadMyProfile(s: Session) {
  const rows = await api(
    "profiles?user_id=eq." +
      s.user.id +
      "&select=slug,is_public,display_name,headline,company,location,website,about",
    {},
    s.user.id,
  );
  const row = rows?.[0];
  if (!row) return null;
  const details = await api(
    "profile_contact_details?user_id=eq." + s.user.id + "&select=email,phone",
    {},
    s.user.id,
  );
  const d = details?.[0] || {};
  return {
    slug: row.is_public === true ? row.slug : "",
    name: row.display_name,
    headline: row.headline || "",
    company: row.company || "",
    location: row.location || "",
    website: row.website || "",
    about: row.about || "",
    email: d.email || "",
    phone: d.phone || "",
  } as Profile & { slug: string };
}

export async function submitVisitor(recipient: string, form: FormData) {
  const read = (field: string) => String(form.get(field) ?? "").trim() || null;
  const full_name = read("full_name");
  const email = read("email");
  const phone = read("phone")?.replace(/[\s().-]/g, "") || null;
  if (!full_name || !form.has("consent"))
    throw new Error("Enter your name and confirm sharing.");
  if (!email && !phone) throw new Error("Include your email or phone.");
  if (phone && !/^\+?\d{7,15}$/.test(phone))
    throw new Error("Check your phone number, including the country code.");
  const website = read("website");
  if (website && !/^https?:\/\//i.test(website))
    throw new Error("Use an http or https website address.");

  // No session or implicit account creation. Only fields chosen on this form are sent.
  const response = await fetch(URL + "/rest/v1/visitor_requests", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      apikey: KEY,
      Prefer: "return=minimal",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      recipient_id: recipient,
      full_name,
      email,
      phone,
      website,
      company: read("company"),
      designation: read("designation"),
      message: read("message"),
      consent: true,
    }),
  }).catch(() => {
    throw new Error(
      "Could not confirm submission. Check your connection and retry.",
    );
  });
  if (response.status === 429)
    throw new Error("High request volume. Please retry in a minute.");
  if (response.status !== 201 && response.status !== 204) {
    throw new Error(
      "Request could not be confirmed. Your entries are still here. Please retry later.",
    );
  }
}
