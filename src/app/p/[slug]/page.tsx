"use client";
import VisitorForm from "./VisitorForm";
import { use, useEffect, useState } from "react";
import {
  UserRound,
  Contact,
  ExternalLink,
  Leaf,
  ArrowLeft,
  Users,
} from "lucide-react";
import Link from "next/link";
import {
  getSession,
  loadPublicProfile,
  sendConnectionRequest,
  type Profile,
} from "@/lib/nisarga";
const KEY = "nisarga-contacts-v1";
type PublicProfile = Profile & { user_id: string };
export default function PublicProfile({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = use(params);
  return <ProfileCard key={slug} slug={slug} />;
}
function ProfileCard({ slug }: { slug: string }) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [guest, setGuest] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const p = await loadPublicProfile(slug);
        if (active && p)
          setProfile({
            name: p.display_name,
            headline: p.headline || "",
            company: p.company || "",
            location: p.location || "",
            website: p.website || "",
            about: p.about || "",
            email: "",
            phone: "",
            user_id: p.user_id,
          });
      } catch (e) {
        if (active)
          setStatus(e instanceof Error ? e.message : "Profile loading failed");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [slug]);
  function saveContact() {
    if (!profile) return;
    let contacts: Profile[] = [];
    try {
      contacts = JSON.parse(localStorage.getItem(KEY) || "[]");
    } catch {}
    if (
      !contacts.some(
        (c) => c.name === profile.name && c.email === profile.email,
      )
    ) {
      contacts.push(profile);
      localStorage.setItem(KEY, JSON.stringify(contacts));
    }
    setSaved(true);
  }
  async function connect() {
    if (!profile) return;
    const session = getSession();
    if (!session) {
      setGuest(true);
      return;
    }
    setStatus("");
    try {
      await sendConnectionRequest(profile.user_id, "");
      setSent(true);
      setStatus(
        "Connection request sent. Your contact details stay private until they choose to share.",
      );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Request could not be sent");
    }
  }
  if (loading)
    return (
      <main className="min-h-screen bg-[#090D0B] text-white px-5 py-16 text-center">
        Loading profile…
      </main>
    );
  if (!profile && status)
    return (
      <main className="min-h-screen bg-[#090D0B] text-white p-8 text-center">
        <p role="alert">
          Could not reach the profile. Check your connection and try again.
        </p>
        <button
          className="mt-4 rounded-xl bg-[#A4D5A2] text-black px-5 py-3"
          onClick={() => window.location.reload()}
        >
          Retry
        </button>
      </main>
    );
  if (!profile)
    return (
      <main className="min-h-screen bg-[#090D0B] text-white px-5 py-16">
        <div className="mx-auto max-w-md rounded-2xl border border-[#26352D] bg-[#111915] p-6 text-center">
          <Leaf className="mx-auto text-[#A4D5A2]" />
          <h1 className="mt-3 text-xl font-semibold">Profile not found</h1>
          <p className="mt-2 text-sm text-[#93A39A]">
            This profile may not exist or has been unpublished.
          </p>
          <Link href="/" className="mt-5 inline-flex text-sm text-[#A4D5A2]">
            <ArrowLeft size={16} /> Back
          </Link>
        </div>
      </main>
    );
  return (
    <main className="min-h-screen bg-[#090D0B] text-[#F2F5F1] px-4 py-10">
      <div className="mx-auto max-w-xl">
        <div className="flex items-center gap-2 text-sm text-[#93A39A]">
          <Leaf size={16} className="text-[#A4D5A2]" /> Nisarga
        </div>
        <article className="mt-6 rounded-3xl border border-[#26352D] bg-[#111915] p-6 sm:p-8">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#1A2A1E] text-[#A4D5A2]">
            <UserRound size={28} />
          </div>
          <h1 className="mt-5 text-2xl font-semibold">{profile.name}</h1>
          <p className="mt-1 text-[#A4D5A2]">
            {profile.headline}
            {profile.company ? " · " + profile.company : ""}
          </p>
          {profile.location && (
            <p className="mt-2 text-sm text-[#93A39A]">{profile.location}</p>
          )}
          {profile.about && (
            <p className="mt-5 whitespace-pre-wrap text-sm leading-6 text-[#D4DDD6]">
              {profile.about}
            </p>
          )}
          <div className="mt-6 space-y-2 text-sm">
            {profile.website && (
              <a
                className="inline-flex items-center gap-1 text-[#A4D5A2]"
                href={
                  profile.website.startsWith("http")
                    ? profile.website
                    : "https://" + profile.website
                }
                target="_blank"
                rel="noreferrer"
              >
                Website <ExternalLink size={14} />
              </a>
            )}
          </div>
          {guest ? (
            <VisitorForm recipient={profile.user_id} name={profile.name} />
          ) : (
            <button
              disabled={sent}
              onClick={connect}
              className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-[#A4D5A2] px-4 py-3 text-sm font-semibold text-[#102014] disabled:opacity-50"
            >
              <Users size={16} />
              {sent ? "Request sent" : "Connect"}
            </button>
          )}
          <button
            onClick={saveContact}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-[#34483A] px-4 py-3 text-sm text-[#A4D5A2]"
          >
            <Contact size={16} />
            {saved ? "Saved on this device" : "Save contact locally"}
          </button>
          {status && (
            <p className="mt-3 rounded-xl border border-[#34483A] bg-[#0A100C] p-3 text-center text-xs leading-5 text-[#A4D5A2]">
              {status}
            </p>
          )}
          <p className="mt-3 text-center text-xs text-[#718078]">
            Only the details you choose to share go to the profile owner.
          </p>
        </article>
      </div>
    </main>
  );
}
