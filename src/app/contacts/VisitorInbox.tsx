import { useEffect, useState } from "react";
import { api } from "@/lib/nisarga";

type Visitor = {
  id: string;
  full_name: string;
  company: string | null;
  designation: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  message: string | null;
  status: "accepted" | "pending";
  consented_at: string;
};

export default function VisitorInbox({ owner }: { owner: string }) {
  const [rows, setRows] = useState<Visitor[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api(
      "visitor_requests?select=id,full_name,company,designation,email,phone,website,message,status,consented_at&recipient_id=eq." +
        encodeURIComponent(owner) +
        "&status=in.(pending,accepted)&order=consented_at.desc",
    )
      .then((data) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active)
          setError("Could not load visitor requests. Refresh to retry.");
      });
    return () => {
      active = false;
    };
  }, [owner]);

  async function decide(
    id: string,
    status: "accepted" | "declined" | "blocked",
  ) {
    setBusy(true);
    setError("");
    try {
      const updated = await api(
        "visitor_requests?id=eq." + id + "&status=eq.pending&select=id,status",
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ status }),
        },
      );
      if (updated?.[0]?.status !== status) throw new Error();
      setRows(
        (current) =>
          current &&
          (status === "accepted"
            ? current.map((row) => (row.id === id ? { ...row, status } : row))
            : current.filter((row) => row.id !== id)),
      );
    } catch {
      setError("Could not confirm this change. Refresh to check and retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-[#26352D] bg-[#111915] p-5">
      {error && (
        <p role="alert" className="text-red-200">
          {error}
        </p>
      )}
      {!rows && !error && <p>Loading visitors…</p>}
      {rows &&
        (["pending", "accepted"] as const).map((status) => {
          const group = rows.filter((row) => row.status === status);
          return (
            <div key={status} className="mb-3 last:mb-0">
              <h2 className="font-semibold">
                {status === "pending"
                  ? "Visitor requests"
                  : "Visitor connections"}{" "}
                ({group.length})
              </h2>
              {group.map((person) => (
                <article
                  key={person.id}
                  className="mt-3 space-y-2 break-words rounded-xl bg-[#0A100C] p-4 text-sm"
                >
                  <h3 className="font-semibold">{person.full_name}</h3>
                  <p>
                    {[person.designation, person.company]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {person.email && (
                    <a
                      className="block text-[#A4D5A2]"
                      href={"mailto:" + person.email}
                    >
                      {person.email}
                    </a>
                  )}
                  {person.phone && (
                    <a
                      className="block text-[#A4D5A2]"
                      href={"tel:" + person.phone}
                    >
                      {person.phone}
                    </a>
                  )}
                  {person.website && <p>{person.website}</p>}
                  {person.message && <p>{person.message}</p>}
                  <p className="text-xs text-[#93A39A]">
                    Shared on{" "}
                    {new Date(person.consented_at).toLocaleDateString()}
                  </p>
                  {status === "pending" && (
                    <div className="flex flex-wrap gap-2">
                      {(["accepted", "declined", "blocked"] as const).map(
                        (action, index) => (
                          <button
                            key={action}
                            disabled={busy}
                            className="rounded-lg border border-[#34483A] px-3 py-3 text-[#A4D5A2]"
                            onClick={() => decide(person.id, action)}
                          >
                            {["Accept", "Decline", "Block"][index]}
                          </button>
                        ),
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          );
        })}
    </section>
  );
}
