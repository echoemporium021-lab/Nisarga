"use client";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Copy,
  Link2,
  Save,
  UserRound,
  BriefcaseBusiness,
  Cloud,
} from "lucide-react";
import {
  getSession,
  loadMyProfile,
  saveProfile,
  type Profile,
} from "@/lib/nisarga";
const blank: Profile = {
  name: "",
  headline: "",
  company: "",
  location: "",
  phone: "",
  email: "",
  website: "",
  about: "",
};
const KEY = "nisarga-profile-v1";
export default function IdentityPage() {
  const [profile, setProfile] = useState<Profile>(blank);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [cloud, setCloud] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState("");
  const [editorId, setEditorId] = useState<string | null>(null);
  const [deviceDraft, setDeviceDraft] = useState<Profile | null>(null);
  useEffect(() => {
    let alive = true;
    async function init() {
      const session = getSession();
      const id = session?.user.id || null;
      setEditorId(id);
      const read = (key: string): Profile | null => {
        try {
          return JSON.parse(localStorage.getItem(key) || "null");
        } catch {
          return null;
        }
      };
      const draft = read(id ? KEY + ":" + id : KEY);
      if (draft) setProfile({ ...blank, ...draft });
      if (session) {
        setDeviceDraft(read(KEY));
        try {
          const current = await loadMyProfile(session);
          if (current && alive) {
            setPublishedSlug(current.slug);
            if (!draft) {
              setProfile(current);
              setCloud(Boolean(current.slug));
            } else
              setStatus(
                "Recovered edits saved on this device. Save to sync them.",
              );
          }
        } catch {
          if (alive) {
            setLoadFailed(true);
            setStatus(
              "Could not load your profile. Reload or sign in again before editing to avoid overwriting saved details.",
            );
          }
          return;
        }
      }
      if (alive) setLoaded(true);
    }
    init();
    return () => {
      alive = false;
    };
  }, []);
  const update = (key: keyof Profile, value: string) => {
    setProfile((old) => ({ ...old, [key]: value }));
    setSaved(false);
    setCloud(false);
  };
  const url =
    typeof window !== "undefined" && publishedSlug
      ? window.location.origin + "/p/" + encodeURIComponent(publishedSlug)
      : "";
  const fields: [keyof Profile, string, string][] = [
    ["name", "Full name", "Your name"],
    ["headline", "Role / profession", "Founder · Designer · Consultant"],
    ["company", "Company / business", "Company name"],
    ["location", "City", "Surat, India"],
    ["phone", "Phone", "Phone number"],
    ["email", "Email", "Email address"],
    ["website", "Website", "https://"],
  ];
  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Published link copied.");
    } catch {
      setStatus("Select the published link and copy it.");
    }
  }
  async function save() {
    const session = getSession();
    if ((session?.user.id || null) !== editorId) {
      setStatus("Sign in to the same account before saving these edits.");
      return;
    }
    const key = editorId ? KEY + ":" + editorId : KEY;
    let stored = false;
    setBusy(true);
    setSaved(false);
    setCloud(false);
    try {
      try {
        localStorage.setItem(key, JSON.stringify(profile));
        stored = true;
      } catch {
        /* Try the cloud even if device storage is unavailable. */
      }
      if (!session) {
        setSaved(stored);
        setStatus(
          stored
            ? "Draft saved. Sign in on this browser, load the draft and publish to enable QR and NFC."
            : "Device storage is unavailable. Keep this page open to retain your edits.",
        );
        return;
      }
      const slug = await saveProfile(session, profile);
      setPublishedSlug(slug);
      setCloud(true);
      setSaved(true);
      setStatus("Profile and contact details saved online.");
      try {
        localStorage.removeItem(key);
      } catch {
        /* Online save already succeeded. */
      }
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : "Save could not be confirmed.";
      setStatus(
        detail +
          (stored
            ? " Edits kept on this device. Retry to sync."
            : " Keep this page open to retry."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-[#090D0B] px-4 py-8 text-[#F2F5F1] sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-[#93A39A] hover:text-white"
        >
          <ArrowLeft size={16} /> Dashboard
        </Link>
        <h1 className="mt-8 text-3xl font-semibold">Your identity</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-[#93A39A]">
          Build your professional identity and choose what you share when you
          connect.
        </p>
        <div className="mt-6 grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
          <section className="rounded-2xl border border-[#26352D] bg-[#111915] p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <UserRound size={18} className="text-[#A4D5A2" />
              <h2 className="font-semibold">Personal details</h2>
            </div>
            {deviceDraft && !publishedSlug && (
              <button
                className="mt-4 w-full rounded-xl border border-[#A4D5A2] py-3 text-sm text-[#A4D5A2]"
                disabled={!loaded || busy}
                onClick={() => {
                  setProfile({ ...blank, ...deviceDraft });
                  setDeviceDraft(null);
                  setStatus(
                    "Device draft loaded. Review the details before publishing.",
                  );
                }}
              >
                Use this device’s draft
              </button>
            )}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {fields.map(([key, label, placeholder]) => (
                <label
                  key={key}
                  className="block text-xs font-medium text-[#D7E4D9]"
                >
                  {label}
                  <input
                    disabled={!loaded || busy}
                    value={profile[key]}
                    onChange={(e) => update(key, e.target.value)}
                    placeholder={placeholder}
                    className="mt-2 w-full rounded-xl border border-[#34483A] bg-[#0A100C] px-3 py-3 text-sm text-white outline-none focus:border-[#A4D5A2]"
                  />
                </label>
              ))}
              <label className="block text-xs font-medium text-[#D7E4D9] sm:col-span-2">
                About you
                <textarea
                  disabled={!loaded || busy}
                  rows={4}
                  value={profile.about}
                  onChange={(e) => update("about", e.target.value)}
                  placeholder="What do you do? What are you looking to connect about?"
                  className="mt-2 w-full resize-y rounded-xl border border-[#34483A] bg-[#0A100C] px-3 py-3 text-sm text-white outline-none focus:border-[#A4D5A2]"
                />
              </label>
            </div>
            <button
              onClick={save}
              disabled={!loaded || busy || !profile.name.trim()}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#A4D5A2] px-4 py-3 text-sm font-semibold text-[#102014] disabled:opacity-50"
            >
              <Save size={16} />
              {busy
                ? "Saving…"
                : editorId
                  ? "Save and publish"
                  : "Save draft on this device"}
            </button>
            {loadFailed && (
              <div className="mt-3 flex gap-4 text-sm underline">
                <button onClick={() => window.location.reload()}>Reload profile</button>
                <Link href="/login">Sign in again</Link>
              </div>
            )}
            {saved && (
              <p className="mt-3 text-center text-xs text-[#A4D5A2]">
                <Check size={14} className="inline mr-1" />
                {cloud ? "Synced to cloud" : "Saved locally"}
              </p>
            )}
            {status && (
              <p className="mt-3 rounded-xl border border-[#34483A] bg-[#0A100C] p-3 text-xs leading-5 text-[#A4D5A2]">
                {status}
              </p>
            )}
          </section>
          <aside className="rounded-2xl border border-[#26352D] bg-[#111915] p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <BriefcaseBusiness size={18} className="text-[#A4D5A2" />
              <h2 className="font-semibold">Share your identity</h2>
            </div>
            <div className="mt-5 rounded-xl border border-[#34483A] bg-[#0A100C] p-4 text-center">
              <div className="text-sm font-semibold">
                {profile.name || "Your name"}
              </div>
              <div className="mt-1 text-xs text-[#93A39A]">
                {profile.headline || "Your profession"}
                {profile.company ? " · " + profile.company : ""}
              </div>
              {url ? (
                <QRCodeSVG
                  role="img"
                  aria-label="QR code for profile link"
                  value={url}
                  size={256}
                  marginSize={4}
                  level="M"
                  className="mx-auto mt-4 h-48 w-48 rounded bg-white p-2"
                />
              ) : (
                <div className="mx-auto mt-4 flex h-48 w-48 items-center justify-center rounded-xl border border-dashed border-[#34483A] text-xs text-[#718078]">
                  {editorId
                    ? "Save and publish to generate your QR and NFC link."
                    : "Sign in and publish to generate your QR and NFC link."}
                </div>
              )}
              <p className="mt-3 break-all text-xs text-[#93A39A]">{url}</p>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                onClick={copyLink}
                disabled={!url}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#34483A] px-3 py-3 text-xs disabled:opacity-50"
              >
                <Copy size={15} />
                Copy link
              </button>
              {url ? (
                <Link
                  href="/nfc"
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1A2A1E] px-3 py-3 text-xs text-[#A4D5A2]"
                >
                  <Link2 size={15} />
                  NFC writer
                </Link>
              ) : (
                <button
                  disabled
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1A2A1E] px-3 py-3 text-xs text-[#A4D5A2] opacity-50"
                >
                  <Link2 size={15} /> NFC writer
                </button>
              )}
            </div>
            {loaded && !editorId && (
              <Link
                href="/login"
                onClick={(e) => {
                  if (!Object.values(profile).some((v) => v?.trim())) return;
                  try {
                    localStorage.setItem(KEY, JSON.stringify(profile));
                  } catch {
                    e.preventDefault();
                    setStatus(
                      "Draft storage is unavailable. Copy your details before leaving this page.",
                    );
                  }
                }}
                className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-[#34483A] px-3 py-3 text-xs text-[#A4D5A2]"
              >
                <Cloud size={15} />
                Sign in to publish
              </Link>
            )}
            <div className="mt-4 rounded-xl border border-[#34483A] bg-[#0A100C] p-3 text-xs leading-5 text-[#93A39A]">
              {url
                ? cloud
                  ? "Your QR and NFC tag open the same public profile. Phone and email stay private by default."
                  : "Your QR opens the last published version. Save to update it."
                : editorId
                  ? "Review your details, then select Save and publish."
                  : "Save a draft here. Confirm your email and sign in on this browser to publish."}
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
