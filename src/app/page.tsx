"use client";

import { useState } from "react";
import {
  ArrowUpRight, Bell, BriefcaseBusiness, ChevronDown, CircleHelp,
  ContactRound, Fingerprint, LayoutDashboard, Leaf, Link2, Menu,
  MessageCircle, Plus, QrCode, Search, Settings2, Sparkles, Users,
  X, Globe2, ShieldCheck,
} from "lucide-react";

const navItems = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My identity", icon: Fingerprint },
  { label: "Connections", icon: Users },
  { label: "Contacts", icon: ContactRound },
  { label: "AI representative", icon: Sparkles },
];

export default function Home() {
  const [active, setActive] = useState("Overview");
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <main className="min-h-screen bg-canvas text-[#F2F5F1]">
      <div className="mx-auto flex min-h-screen max-w-[1600px]">
        <aside className={`fixed inset-y-0 left-0 z-30 flex w-[260px] flex-col border-r border-line bg-[#0B110E] px-5 py-6 transition-transform lg:static lg:translate-x-0 ${menuOpen ? "translate-x-0" : "-translate-x-full"}`}>
          <div className="flex items-center justify-between px-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#42634A] bg-[#17251B] text-moss"><Leaf size={21} /></div>
              <div><div className="text-lg font-semibold tracking-wide">nisarga<span className="text-moss">.</span></div><div className="text-[10px] uppercase tracking-[.24em] text-muted">Connected by nature</div></div>
            </div>
            <button onClick={() => setMenuOpen(false)} className="rounded-lg p-2 text-muted lg:hidden" aria-label="Close menu"><X size={18}/></button>
          </div>

          <div className="mt-12 px-3 text-[10px] font-semibold uppercase tracking-[.2em] text-[#718078]">Workspace</div>
          <nav className="mt-3 space-y-1">
            {navItems.map(({ label, icon: Icon }) => (
              <button key={label} onClick={() => { setMenuOpen(false); if (label === "My identity") { window.location.assign("/identity"); return; } if (label === "Contacts" || label === "Connections") { window.location.assign("/contacts"); return; } setActive(label); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition ${active === label ? "border border-[#314637] bg-[#17231B] text-[#C7E6C3]" : "text-[#A0ADA5] hover:bg-[#141D18] hover:text-white"}`}>
                <Icon size={17}/><span className="flex-1">{label}</span>
              </button>
            ))}
          </nav>

          <div className="mt-10 px-3 text-[10px] font-semibold uppercase tracking-[.2em] text-[#718078]">Manage</div>
          <nav className="mt-3 space-y-1">
            <button onClick={() => window.location.assign("/identity")} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#A0ADA5] hover:bg-[#141D18]"><BriefcaseBusiness size={17}/>Business profile</button>
            <a href="/nfc" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#A0ADA5] hover:bg-[#141D18]"><QrCode size={17}/>NFC & QR sharing</a>
            <button onClick={() => setActive("Settings")} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#A0ADA5] hover:bg-[#141D18]"><Settings2 size={17}/>Settings</button>
          </nav>

          <div className="mt-auto rounded-2xl border border-line bg-[#111A14] p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-[#D9E8D8]"><ShieldCheck size={15} className="text-moss"/> Your space is private</div>
            <p className="mt-2 text-xs leading-5 text-muted">You decide what to share and who can access your details.</p>
            <button className="mt-3 flex items-center gap-1 text-xs text-moss">Privacy controls <ArrowUpRight size={13}/></button>
          </div>
          <div className="mt-5 flex items-center gap-3 border-t border-line px-2 pt-5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#263A2B] text-sm font-semibold text-moss">E</div>
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">Your workspace</div><div className="text-xs text-muted">Free account</div></div>
            <ChevronDown size={16} className="text-muted"/>
          </div>
        </aside>

        {menuOpen && <button aria-label="Close navigation" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-20 bg-black/60 lg:hidden"/>}

        <section className="min-w-0 flex-1">
          <header className="flex h-[76px] items-center justify-between border-b border-line px-5 sm:px-8 lg:px-10">
            <div className="flex items-center gap-3">
              <button onClick={() => setMenuOpen(true)} className="rounded-lg border border-line p-2 text-muted lg:hidden" aria-label="Open menu"><Menu size={18}/></button>
              <div className="hidden items-center gap-2 text-xs text-muted sm:flex"><span>Workspace</span><span className="text-[#526057]">/</span><span className="text-[#E7EEE7]">{active}</span></div>
              <div className="text-sm font-medium sm:hidden">{active}</div>
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
              <button aria-label="Search" className="rounded-xl p-2 text-muted hover:bg-panel hover:text-white"><Search size={18}/></button>
              <button aria-label="Notifications" className="relative rounded-xl p-2 text-muted hover:bg-panel hover:text-white"><Bell size={18}/><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-moss"/></button>
              <div className="h-7 w-px bg-line"/>
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#45624A] bg-[#1C2B20] text-sm font-semibold text-moss">E</div>
            </div>
          </header>

          <div className="mx-auto max-w-[1250px] px-5 py-8 sm:px-8 sm:py-10 lg:px-10">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[.18em] text-moss"><span className="h-1.5 w-1.5 rounded-full bg-moss"/> Your connected space</div>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-[40px]">Good to have you here.</h1>
                <p className="mt-2 max-w-xl text-sm leading-6 text-muted">Your identity, relationships and opportunities — thoughtfully connected in one place.</p>
              </div>
              <button onClick={() => window.location.assign("/identity")} className="inline-flex h-11 items-center justify-center gap-2 self-start rounded-xl bg-moss px-4 text-sm font-semibold text-[#102014] transition hover:bg-[#B8E2B5] sm:self-auto"><Plus size={17}/> Create your identity</button>
            </div>

            <div className="relative mt-9 overflow-hidden rounded-[26px] border border-[#344A39] bg-[radial-gradient(ellipse_at_85%_15%,rgba(103,151,102,.22),transparent_38%),linear-gradient(115deg,#142019,#101813_65%,#17251B)] p-6 shadow-glow sm:p-9">
              <div className="relative z-10 max-w-[600px]">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#45634A] bg-[#1B2B20]/70 px-3 py-1.5 text-[11px] text-[#C3E1C0]"><Sparkles size={13}/> Your digital presence starts here</div>
                <h2 className="mt-5 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">One identity.<br/>More meaningful connections.</h2>
                <p className="mt-3 max-w-md text-sm leading-6 text-[#AAB9AC]">Create a business profile you can share anywhere. Let people discover you, connect with consent and keep every relationship organised.</p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button onClick={() => window.location.assign("/identity")} className="rounded-xl bg-[#B4DDB0] px-4 py-2.5 text-sm font-semibold text-[#142318] hover:bg-[#C5E8C1]">Set up profile <ArrowUpRight size={15} className="ml-1 inline"/></button>
                  <button className="rounded-xl border border-[#526B56] px-4 py-2.5 text-sm font-medium text-[#D5E3D5] hover:bg-white/5">Explore Nisarga</button>
                </div>
              </div>
              <div className="pointer-events-none absolute -right-8 -top-16 hidden h-[360px] w-[360px] items-center justify-center rounded-full border border-[#46634A]/40 sm:flex">
                <div className="flex h-[260px] w-[260px] items-center justify-center rounded-full border border-[#46634A]/50"><div className="flex h-[165px] w-[165px] items-center justify-center rounded-full border border-[#68876A]/50 bg-[#1A2B1E]/70 text-[#9BCB98] shadow-[0_0_90px_rgba(133,190,127,.12)]"><Leaf size={64} strokeWidth={1}/></div></div>
              </div>
            </div>

            <div className="mt-9 flex items-center justify-between">
              <div><h3 className="text-base font-semibold">Your workspace</h3><p className="mt-1 text-xs text-muted">A simple view of your Nisarga network</p></div>
              <button className="text-xs text-moss hover:text-white">View all <ArrowUpRight size={13} className="ml-1 inline"/></button>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {label:"Profile views",value:"—",note:"Starts when you publish",icon:Globe2},
                {label:"Connections",value:"0",note:"People in your network",icon:Users},
                {label:"Saved contacts",value:"0",note:"Your private contact book",icon:ContactRound},
                {label:"Profile strength",value:"0%",note:"Complete your identity",icon:Fingerprint},
              ].map(({label,value,note,icon:Icon}) => <div key={label} className="rounded-2xl border border-line bg-panel/80 p-5 transition hover:border-[#3C5943]"><div className="flex items-center justify-between"><span className="text-xs text-muted">{label}</span><Icon size={17} className="text-[#91B88E]"/></div><div className="mt-4 text-2xl font-semibold tracking-tight">{value}</div><div className="mt-1 text-[11px] text-[#78887E]">{note}</div></div>)}
            </div>

            <div className="mt-9 grid gap-4 lg:grid-cols-[1.3fr_.7fr]">
              <div className="rounded-2xl border border-line bg-panel/70 p-5 sm:p-6">
                <div className="flex items-center justify-between"><div><h3 className="text-sm font-semibold">Get started</h3><p className="mt-1 text-xs text-muted">Build your presence in a few simple steps</p></div><span className="rounded-lg border border-line px-2.5 py-1 text-[10px] text-muted">0 of 3 done</span></div>
                <div className="mt-5 space-y-3">
                  {[
                    {title:"Create your personal identity",desc:"Add your name, role and a profile photo",icon:Fingerprint},
                    {title:"Add your business details",desc:"Help people understand what you do",icon:BriefcaseBusiness},
                    {title:"Share your connection QR",desc:"Meet people and exchange details with consent",icon:QrCode},
                  ].map(({title,desc,icon:Icon},i)=><button key={title} onClick={() => window.location.assign(i === 2 ? "/nfc" : "/identity")} className="flex w-full items-center gap-4 rounded-xl border border-line bg-[#0D1410] p-4 text-left transition hover:border-[#45634A]"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B2A20] text-moss"><Icon size={18}/></div><div className="min-w-0 flex-1"><div className="text-sm font-medium">{title}</div><div className="mt-1 text-xs text-muted">{desc}</div></div><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#3A4B3E] text-[10px] text-muted">{i+1}</span></button>)}
                </div>
              </div>
              <div className="flex flex-col rounded-2xl border border-line bg-panel/70 p-5 sm:p-6">
                <div className="flex items-center gap-2"><MessageCircle size={17} className="text-moss"/><h3 className="text-sm font-semibold">Your AI representative</h3></div>
                <p className="mt-3 text-xs leading-5 text-muted">A public-facing assistant that can introduce your work and answer questions using information you choose to share.</p>
                <div className="mt-5 rounded-xl border border-dashed border-[#3A4B3E] bg-[#0D1410] p-4 text-center">
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#1D2D21] text-moss"><Sparkles size={18}/></div>
                  <div className="mt-3 text-sm font-medium">Your representative is waiting</div>
                  <div className="mt-1 text-[11px] text-muted">Complete your profile to get started</div>
                </div>
                <button className="mt-auto flex items-center justify-center gap-2 pt-5 text-xs font-medium text-moss">Learn how it works <ArrowUpRight size={13}/></button>
              </div>
            </div>

            <footer className="mt-10 flex flex-col gap-2 border-t border-line pt-5 text-[11px] text-[#728078] sm:flex-row sm:items-center sm:justify-between"><span>© 2026 Nisarga. Built for meaningful connections.</span><span className="flex items-center gap-2"><Link2 size={12}/> One connected experience across web and mobile</span></footer>
          </div>
        </section>
      </div>
    </main>
  );
}
