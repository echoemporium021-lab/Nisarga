"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Leaf, ArrowLeft, Mail, Lock, UserRound } from "lucide-react";
import { signIn, signUp, resendConfirmation } from "@/lib/nisarga";
export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  const [confirm, setConfirm] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    function handleReturn() {
      // An email link verifies the address at Supabase. Never import a session from an arbitrary URL.
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const search = new URLSearchParams(window.location.search);
      if (
        hash.has("error") ||
        search.has("error") ||
        hash.has("error_code") ||
        search.has("error_code")
      ) {
        setConfirm(true);
        setMessage(
          "This confirmation link is invalid or expired. Enter your signup email and request a fresh link.",
        );
      } else if (hash.has("access_token") || search.has("code")) {
        setMessage(
          "Sign in to continue. To recover a saved draft, use the browser where you created it.",
        );
      } else return;
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
      setMode("login");
    }
    handleReturn();
    window.addEventListener("hashchange", handleReturn);
    return () => window.removeEventListener("hashchange", handleReturn);
  }, []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  async function resend() {
    if (busy || cooldown) return;
    setBusy(true);
    setMessage("");
    try {
      await resendConfirmation(email);
      setCooldown(60);
      setConfirm(true);
      setMessage(
        "If your signup is pending, check your inbox and spam folder. Open the newest confirmation link, then sign in here.",
      );
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Could not request a link. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    setConfirm(false);
    try {
      if (mode === "login") {
        await signIn(email.trim(), password);
        router.replace("/identity");
      } else {
        await signUp(email, password, name);
        setPassword("");
        setConfirm(true);
        setCooldown(60);
        setMessage(
          "Check your inbox and spam folder. Open the newest confirmation link, then sign in here.",
        );
        setMode("login");
      }
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : "Something went wrong";
      if (/email not confirmed/i.test(reason)) {
        setConfirm(true);
        setMessage(
          "Confirm your email before signing in. Check your inbox and spam folder, or request a new link below.",
        );
      } else setMessage(reason);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="min-h-screen bg-[#090D0B] text-[#F2F5F1] px-4 py-10">
      <div className="mx-auto max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-[#93A39A]"
        >
          <ArrowLeft size={16} /> Back
        </Link>
        <div className="mt-8 rounded-3xl border border-[#26352D] bg-[#111915] p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-[#42634A] bg-[#17251B] p-3 text-[#A4D5A2]">
              <Leaf />
            </div>
            <div>
              <h1 className="text-xl font-semibold">
                nisarga<span className="text-[#A4D5A2]">.</span>
              </h1>
              <p className="text-xs text-[#93A39A]">Your connected identity</p>
            </div>
          </div>
          <h2 className="mt-7 text-2xl font-semibold">
            {mode === "login" ? "Welcome back" : "Create your account"}
          </h2>
          <p className="mt-2 text-sm text-[#93A39A]">
            Sign in to save your profile across devices.
          </p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === "signup" && (
              <label className="block text-xs text-[#D7E4D9]">
                Full name
                <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#34483A] bg-[#0A100C] px-3">
                  <UserRound size={16} className="text-[#93A39A]" />
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full bg-transparent py-3 text-sm outline-none"
                  />
                </div>
              </label>
            )}
            <label className="block text-xs text-[#D7E4D9]">
              Email
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#34483A] bg-[#0A100C] px-3">
                <Mail size={16} className="text-[#93A39A]" />
                <input
                  disabled={busy}
                  autoComplete="email"
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  className="w-full bg-transparent py-3 text-sm outline-none"
                />
              </div>
            </label>
            <label className="block text-xs text-[#D7E4D9]">
              Password
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-[#34483A] bg-[#0A100C] px-3">
                <Lock size={16} className="text-[#93A39A]" />
                <input
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  required
                  minLength={6}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full bg-transparent py-3 text-sm outline-none"
                />
              </div>
            </label>
            <button
              disabled={busy}
              className="w-full rounded-xl bg-[#A4D5A2] py-3 text-sm font-semibold text-[#102014] disabled:opacity-50"
            >
              {busy
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>
          {message && (
            <p
              role="status"
              className="mt-4 rounded-xl border border-[#34483A] bg-[#0A100C] p-3 text-sm text-[#A4D5A2]"
            >
              {message}
            </p>
          )}
          {mode === "login" && (
            <button
              type="button"
              onClick={resend}
              disabled={busy || cooldown > 0}
              className={
                "mt-4 w-full rounded-xl py-3 text-sm font-semibold disabled:opacity-60 " +
                (confirm
                  ? "bg-[#A4D5A2] text-[#102014]"
                  : "text-[#A4D5A2] border border-[#34483A]")
              }
            >
              {cooldown
                ? "Resend in " + cooldown + "s"
                : "Resend confirmation email"}
            </button>
          )}
          <p className="mt-3 text-xs leading-5 text-[#AFC2B6]">
            Your draft stays in the browser where you saved it. After sign-in,
            load the draft and choose Save and publish to get your QR and NFC
            link.
          </p>
          <p className="mt-5 text-center text-sm text-[#93A39A]">
            {mode === "login" ? "New to Nisarga?" : "Already have an account?"}{" "}
            <button
              onClick={() => {
                setConfirm(false);
                setMode(mode === "login" ? "signup" : "login");
                setMessage("");
              }}
              className="font-medium text-[#A4D5A2]"
            >
              {mode === "login" ? "Create account" : "Sign in"}
            </button>
          </p>
        </div>
      </div>
    </main>
  );
}
