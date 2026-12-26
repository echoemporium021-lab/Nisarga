"use client";
import { useEffect, useRef, useState } from "react";
import { api, getSession } from "@/lib/nisarga";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Leaf,
  Nfc,
  ScanLine,
  Smartphone,
} from "lucide-react";
type NdefRecord = { recordType: string; data?: unknown };
type ReadingEvent = Event & { message: { records: NdefRecord[] } };
type ReaderLike = {
  scan: (options?: { signal?: AbortSignal }) => Promise<void>;
  write: (
    message: { records: Array<{ recordType: string; data: string }> },
    options?: { signal?: AbortSignal },
  ) => Promise<void>;
  onreading: ((event: ReadingEvent) => void) | null;
  onreadingerror: (() => void) | null;
};
type ReaderCtor = new () => ReaderLike;
export default function NfcPage() {
  const [url, setUrl] = useState("");
  const [supported, setSupported] = useState(false);
  const [status, setStatus] = useState(
    "Enter the public URL to write to your tag.",
  );
  const [busy, setBusy] = useState(false);
  const [scanned, setScanned] = useState("");
  const controller = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(true);
  const [published, setPublished] = useState("");
  useEffect(() => {
    let active = true;
    setSupported(window.isSecureContext && "NDEFReader" in window);
    const session = getSession();
    async function init() {
      try {
        if (!session) {
          setStatus(
            "Sign in and publish your identity, or paste a public link.",
          );
          return;
        }
        const rows = await api(
          "profiles?user_id=eq." +
            encodeURIComponent(session.user.id) +
            "&is_public=eq.true&select=slug",
        );
        if (!active) return;
        if (rows?.[0]?.slug && getSession()?.user.id === session.user.id) {
          const href =
            window.location.origin + "/p/" + encodeURIComponent(rows[0].slug);
          setUrl(href);
          setPublished(href);
          setStatus("Your published profile link is ready.");
        } else
          setStatus("Publish your identity first, or paste a public link.");
      } catch {
        if (active)
          setStatus(
            "Could not load your published link. Check your connection or paste your profile URL.",
          );
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
      controller.current?.abort();
    };
  }, []);
  function explain(e: unknown) {
    if (e instanceof Error && e.name === "NotAllowedError")
      return "Allow NFC in Chrome site settings and try again.";
    if (e instanceof Error && e.name === "NotReadableError")
      return "Turn on NFC and hold the tag against the back of your unlocked phone.";
    if (e instanceof Error && e.name === "NotSupportedError")
      return "Use a writable NDEF tag with Chrome on an NFC-enabled Android phone.";
    return e instanceof Error
      ? e.message
      : "NFC failed. Check the tag and try again.";
  }
  const reader = () => {
    const C = (window as unknown as { NDEFReader?: ReaderCtor }).NDEFReader;
    return C ? new C() : null;
  };
  async function writeTag() {
    const c = new AbortController();
    controller.current = c;
    try {
      const parsed = new URL(url.trim());
      if (
        !["https:", "http:"].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password
      )
        throw new Error("Use a public web URL starting with https://");
      const n = reader();
      if (!n) {
        setStatus("Use Chrome on an NFC-enabled Android phone.");
        return;
      }
      setBusy(true);
      setStatus(
        "Keep your phone unlocked. Hold the tag against the back of the phone…",
      );
      await n.write(
        { records: [{ recordType: "url", data: parsed.href }] },
        { signal: c.signal },
      );
      if (!c.signal.aborted)
        setStatus("Tag written. Use Start scan to check the saved link.");
    } catch (e) {
      if (!c.signal.aborted) setStatus(explain(e));
    } finally {
      if (controller.current === c) setBusy(false);
    }
  }
  async function scan() {
    const n = reader();
    if (!n) {
      setStatus("NFC scanning is unsupported in this browser.");
      return;
    }
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setScanned("");
    setBusy(true);
    setStatus("Scanning—hold an NFC tag close to the phone.");
    n.onreading = (event) => {
      const r = event.message.records[0];
      if (!r) {
        setStatus("Tag found but empty.");
        c.abort();
        setBusy(false);
        return;
      }
      let text = "";
      if (typeof r.data === "string") text = r.data;
      else if (r.data instanceof DataView)
        text = new TextDecoder().decode(r.data);
      setScanned(text || "Tag found (record type: " + r.recordType + ")");
      setStatus(
        published && text === published
          ? "Verified. This tag opens your published profile."
          : "Tag read. Check the link below.",
      );
      c.abort();
      setBusy(false);
    };
    n.onreadingerror = () => {
      setStatus("Could not read this tag. Try holding it still.");
      c.abort();
      setBusy(false);
    };
    try {
      await n.scan({ signal: c.signal });
    } catch (e) {
      if (!c.signal.aborted) setStatus(explain(e));
      if (controller.current === c) setBusy(false);
    }
  }
  function stop() {
    controller.current?.abort();
    setBusy(false);
    setStatus("NFC stopped.");
  }
  return (
    <main className="min-h-screen bg-[#090D0B] px-4 py-8 text-[#F2F5F1] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-[#93A39A] hover:text-white"
        >
          <ArrowLeft size={16} />
          Back to Nisarga
        </Link>
        <div className="mt-8 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#42634A] bg-[#17251B] text-[#A4D5A2]">
            <Leaf size={22} />
          </div>
          <div className="text-lg font-semibold">
            nisarga<span className="text-[#A4D5A2">.</span>
            <p className="text-xs text-[#93A39A] font-normal">
              NFC · connect with a tap
            </p>
          </div>
        </div>
        <h1 className="mt-8 text-3xl font-semibold sm:text-4xl">
          Connect through NFC
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-[#93A39A]">
          Write your public profile link onto a tag. People tap it with their
          phone to open your profile—no app installation required for a web
          link.
        </p>
        <div className="mt-6 rounded-2xl border border-[#26352D] bg-[#111915] p-4">
          <div className="flex items-center gap-2 text-sm font-medium">
            {supported ? (
              <CheckCircle2 size={17} className="text-[#A4D5A2" />
            ) : (
              <CircleAlert size={17} className="text-amber-300" />
            )}
            {supported
              ? "NFC available in this browser"
              : "NFC not supported here"}
          </div>
          <p className="mt-2 text-xs leading-5 text-[#93A39A]">
            To write a tag, open this page in Chrome on an NFC-enabled Android
            phone. Turn on NFC, allow access and use a writable NDEF tag. On
            iPhone or desktop, share your QR or copy the link instead.
          </p>
        </div>
        <Link
          href="/identity"
          className="mt-5 inline-flex text-sm text-[#A4D5A2]"
        >
          Open your identity and QR
        </Link>
        <section className="mt-6 rounded-2xl border border-[#26352D] bg-[#111915] p-5">
          <div className="flex items-center gap-2">
            <Nfc size={18} className="text-[#A4D5A2" />
            <h2 className="font-semibold">Write a link to NFC tag</h2>
          </div>
          <label
            htmlFor="url"
            className="mt-4 block text-xs font-medium text-[#D7E4D9]"
          >
            Profile URL / website
          </label>
          <input
            id="url"
            disabled={busy || loading}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://your-public-profile.com"
            className="mt-2 w-full rounded-xl border border-[#34483A] bg-[#0A100C] px-4 py-3 text-sm outline-none focus:border-[#A4D5A2]"
          />
          <button
            onClick={writeTag}
            disabled={busy || loading || !supported || !url.trim()}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#A4D5A2] px-4 py-3 text-sm font-semibold text-[#102014] disabled:opacity-50"
          >
            <Nfc size={17} />
            {busy ? "Working…" : "Write to NFC tag"}
          </button>
          {url && (
            <button
              disabled={busy}
              className="mt-3 w-full rounded-xl border border-[#34483A] py-3 text-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setStatus("Link copied.");
                } catch {
                  setStatus("Select and copy the URL above.");
                }
              }}
            >
              Copy link
            </button>
          )}
        </section>
        <section className="mt-4 rounded-2xl border border-[#26352D] bg-[#111915] p-5">
          <div className="flex items-center gap-2">
            <ScanLine size={18} className="text-[#A4D5A2" />
            <h2 className="font-semibold">Read / test an NFC tag</h2>
          </div>
          <p className="mt-2 text-xs text-[#93A39A]">
            Scan an existing tag to check its stored URL or text.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              onClick={scan}
              disabled={busy || !supported}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#34483A] bg-[#18231B] px-4 py-3 text-sm disabled:opacity-50"
            >
              <Smartphone size={16} />
              Start scan
            </button>
            {busy && (
              <button
                onClick={stop}
                className="rounded-xl border border-[#34483A] px-4 py-3 text-sm"
              >
                Stop
              </button>
            )}
          </div>
          {scanned && (
            <div className="mt-4 break-all rounded-xl border border-[#34483A] bg-[#0A100C] p-4 text-sm">
              {scanned}
            </div>
          )}
        </section>
        <div
          role="status"
          className="mt-4 rounded-xl border border-[#26352D] bg-[#0D1410] p-4 text-sm leading-6 text-[#93A39A"
        >
          {status}
        </div>
        <p className="mt-5 text-xs leading-5 text-[#718078]">
          Your tag stores the public link. Visitors can open the profile and tap
          Connect without signing in.
        </p>
      </div>
    </main>
  );
}
