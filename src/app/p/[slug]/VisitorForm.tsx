import { useState, type FormEvent } from "react";
import { submitVisitor } from "@/lib/nisarga";

const fields = [
  ["full_name", "Full name", "text", 90, "name"],
  ["email", "Email", "email", 254, "email"],
  ["phone", "Phone", "tel", 25, "tel"],
  ["company", "Company", "text", 120, "organization"],
  ["designation", "Role", "text", 100, "organization-title"],
  ["website", "Website", "url", 255, "url"],
] as const;
const input =
  "mt-1 w-full rounded-xl border border-[#34483A] bg-[#0A100C] px-3 py-3 text-base text-white focus:border-[#A4D5A2]";

export default function VisitorForm({
  recipient,
  name,
}: {
  recipient: string;
  name: string;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await submitVisitor(recipient, new FormData(event.currentTarget));
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <p
        role="status"
        className="mt-5 rounded-xl bg-[#1A2A1E] p-4 text-[#A4D5A2]"
      >
        Request submitted. {name} can review your details privately. Repeat
        submissions are grouped.
      </p>
    );

  return (
    <form className="mt-5 space-y-4 text-sm" onSubmit={send}>
      <p>
        Enter an email or phone number. Leave any other details you prefer to
        keep private blank.
      </p>
      <fieldset disabled={busy} className="space-y-3">
        {fields.map(([field, label, type, max, autocomplete]) => (
          <label key={field} className="block">
            {label}
            <input
              name={field}
              type={type}
              maxLength={max}
              autoComplete={autocomplete}
              required={field === "full_name"}
              className={input}
            />
          </label>
        ))}
        <label className="block">
          Message
          <textarea name="message" maxLength={600} rows={3} className={input} />
        </label>
        <label className="flex items-start gap-3 leading-5">
          <input
            type="checkbox"
            required
            name="consent"
            className="mt-1 h-5 w-5 shrink-0 accent-[#A4D5A2]"
          />
          I agree to share these details with {name} and let them save them and
          contact me about this request.
        </label>
      </fieldset>
      {error && (
        <p role="alert" className="text-red-200">
          {error}
        </p>
      )}
      <button
        disabled={busy}
        className="w-full rounded-xl bg-[#A4D5A2] px-4 py-3 font-semibold text-[#102014]"
      >
        {busy ? "Submitting…" : "Send request"}
      </button>
    </form>
  );
}
