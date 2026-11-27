"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {ArrowLeft,Check,Copy,Link2,Save,UserRound,BriefcaseBusiness} from "lucide-react";
type Profile={name:string;headline:string;company:string;location:string;phone:string;email:string;website:string;about:string;};
const blank:Profile={name:"",headline:"",company:"",location:"",phone:"",email:"",website:"",about:""};
const storageKey="nisarga-profile-v1";
function slugify(value:string){return value.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"my-profile";}
export default function IdentityPage(){
 const [profile,setProfile]=useState<Profile>(blank);const [saved,setSaved]=useState(false);const [loaded,setLoaded]=useState(false);
 useEffect(()=>{try{const value=localStorage.getItem(storageKey);if(value)setProfile({...blank,...JSON.parse(value)})}catch{}setLoaded(true)},[]);
 const update=(key:keyof Profile,value:string)=>{setProfile(p=>({...p,[key]:value}));setSaved(false)};
 const publicUrl=typeof window!=="undefined"?window.location.origin+"/p/"+slugify(profile.name):"";
 const qrUrl=profile.name&&typeof window!=="undefined"?"https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=12&data="+encodeURIComponent(publicUrl):"";
 async function copy(){if(!publicUrl)return;try{await navigator.clipboard.writeText(publicUrl);setSaved(true)}catch{setSaved(false)}}
 const fields:[keyof Profile,string,string][]=[["name","Full name","Your name"],["headline","Role / profession","Founder · Designer · Consultant"],["company","Company / business","Company name"],["location","City","Surat, India"],["phone","Phone","Phone number"],["email","Email","Email address"],["website","Website","https://"]];
 return <main className="min-h-screen bg-[#090D0B] text-[#F2F5F1] px-4 py-8 sm:px-8"><div className="mx-auto max-w-4xl">
 <Link href="/" className="inline-flex items-center gap-2 text-sm text-[#93A39A] hover:text-white"><ArrowLeft size={16}/>Dashboard</Link>
 <h1 className="mt-8 text-3xl font-semibold">Your identity</h1><p className="mt-2 max-w-xl text-sm leading-6 text-[#93A39A]">Build your professional identity and choose the information people can see when you connect.</p>
 <div className="mt-6 grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
 <section className="rounded-2xl border border-[#26352D] bg-[#111915] p-5 sm:p-6"><div className="flex items-center gap-2"><UserRound size={18} className="text-[#A4D5A2"/><h2 className="font-semibold">Personal details</h2></div>
 <div className="mt-5 grid gap-4 sm:grid-cols-2">{fields.map(([key,label,placeholder])=><label key={key} className="block text-xs font-medium text-[#D7E4D9">{label}<input value={profile[key]} onChange={e=>update(key,e.target.value)} placeholder={placeholder} className="mt-2 w-full rounded-xl border border-[#34483A] bg-[#0A100C] px-3 py-3 text-sm text-white outline-none focus:border-[#A4D5A2"/></label>)}
 <label className="block text-xs font-medium text-[#D7E4D9 sm:col-span-2">About you<textarea rows={4} value={profile.about} onChange={e=>update("about",e.target.value)} placeholder="What do you do? What are you looking to connect about?" className="mt-2 w-full resize-y rounded-xl border border-[#34483A] bg-[#0A100C] px-3 py-3 text-sm text-white outline-none focus:border-[#A4D5A2"/></label></div>
 <button onClick={()=>{localStorage.setItem(storageKey,JSON.stringify(profile));setSaved(true)}} disabled={!loaded||!profile.name.trim()} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#A4D5A2] px-4 py-3 text-sm font-semibold text-[#102014] disabled:opacity-50"><Save size={16}/>Save identity</button>{saved&&<p className="mt-3 text-center text-xs text-[#A4D5A2"><Check size={14} className="inline mr-1"/>Saved on this device</p>}</section>
 <aside className="rounded-2xl border border-[#26352D] bg-[#111915] p-5 sm:p-6"><div className="flex items-center gap-2"><BriefcaseBusiness size={18} className="text-[#A4D5A2"/><h2 className="font-semibold">Share your identity</h2></div><div className="mt-5 rounded-xl border border-[#34483A] bg-[#0A100C] p-4 text-center"><div className="text-sm font-semibold">{profile.name||"Your name"}</div><div className="mt-1 text-xs text-[#93A39A">{profile.headline||"Your profession"}{profile.company?" · "+profile.company:""}</div>{qrUrl?<img alt="Profile QR code" src={qrUrl} className="mx-auto mt-4 h-48 w-48 rounded bg-white p-2"/>:<div className="mx-auto mt-4 flex h-48 w-48 items-center justify-center rounded-xl border border-dashed border-[#34483A] text-xs text-[#718078">Add your name to<br/>create a profile QR</div>}<p className="mt-3 break-all text-xs text-[#93A39A">{publicUrl}</p></div>
 <div className="mt-4 flex gap-2"><button onClick={copy} disabled={!profile.name} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#34483A] px-3 py-3 text-xs disabled:opacity-50"><Copy size={15}/>Copy link</button><Link href="/nfc" className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1A2A1E] px-3 py-3 text-xs text-[#A4D5A2"><Link2 size={15}/>NFC writer</Link></div>
 <div className="mt-4 rounded-xl border border-amber-900/40 bg-amber-950/20 p-3 text-xs leading-5 text-amber-200">Prototype storage: identity is saved in this browser only. Public profiles, QR/NFC cross-device access and contact exchange require a shared backend integration.</div>
 </aside></div></div></main>
}
