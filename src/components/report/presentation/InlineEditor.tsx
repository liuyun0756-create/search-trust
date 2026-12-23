"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  blank,
  copyLimits,
  validBrand,
  hasContact,
  customKind,
  original,
  publish,
  resolveBlock,
  validSheet,
  type Brand,
  type Edit,
  type PublicDocument,
  type Sheet,
  type Source,
} from "@/lib/report-capability/presentation/model";
import { noContact } from "@/lib/report-capability/presentation/brief-view";
import { warnings } from "@/lib/report-capability/presentation/checks";
import { saveCapabilityPdf } from "../CapabilityDeliveryActions";
import { Paper, ReadingBlock, PublicPaper } from "./Paper";
import css from "./paper.module.css";

function insertAfterGroup(items: Edit[], added: Edit, sources: Source[]) {
  const kind = customKind(added.id);
  const next = [...items];
  let at = -1;
  items.forEach((e, i) => {
    if (resolveBlock(sources, e).kind === kind) at = i;
  });
  if (at === -1)
    at = items.findIndex((e) => resolveBlock(sources, e).kind === "lead");
  next.splice(at < 0 ? items.length : at + 1, 0, added);
  return next;
}
type Props = {
  sources: Source[];
  initial: Sheet;
  defaults: Brand;
  revision: number;
  endpoint: string;
  approved: boolean;
  frozen?: PublicDocument;
  legacy?: ReactNode;
  evidenceHref?: string;
};
type Check = {
  document: PublicDocument;
  digest: string;
  notes: string[];
  technical: boolean;
};
function Modal({
  children,
  close,
  drawer = false,
}: {
  drawer?: boolean;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? css.drawer : undefined}
      aria-label={drawer ? "Send to client" : undefined}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {children}
    </dialog>
  );
}
function TextEditor({
  block,
  save,
  close,
  sources,
}: {
  block: Edit;
  save: (v: Edit) => void;
  close: () => void;
  sources: Source[];
}) {
  const [text, setText] = useState(block.text);
  const { kind, columns } = resolveBlock(sources, block);
  const brief = sources[0]?.kind === "masthead";
  const canApply =
    !brief ||
    validSheet(sources, {
      brand: { ...blank, person: "", phone: "", email: "", booking: "" },
      edits: sources.map((s) =>
        s.id === block.id ? { ...block, text } : original(s),
      ),
    });
  const labels =
    brief && kind === "issue"
      ? [
          "What to do",
          "Why",
          "What you get",
          "Timing (optional)",
          "Price (optional)",
        ]
      : kind === "contact"
        ? ["Headline", "Invitation"]
        : kind === "issue"
          ? ["Title", "Problem", "Why it matters", "What to do"]
          : kind === "strength" && text.length > 1
            ? ["Title", "Description"]
            : ["Text"];
  return (
    <Modal close={close}>
      <h2>Edit {kind}</h2>
      {text.map((t, i) => (
        <label key={i}>
          {columns
            ? i < 2
              ? ["Heading", "Note"][i]
              : `Row ${Math.floor((i - 2) / columns) + 1} · Column ${((i - 2) % columns) + 1}`
            : labels[i]}
          <textarea
            value={t}
            rows={columns ? 1 : 3}
            maxLength={brief ? copyLimits[kind]?.[i] : columns ? 600 : 1200}
            onChange={(e) =>
              setText(text.map((v, j) => (i === j ? e.target.value : v)))
            }
          />
        </label>
      ))}
      <div className={css.buttons}>
        {!canApply && (
          <p role="alert">
            Use plain text. Describe deliverables without promising rankings,
            calls or revenue.
          </p>
        )}
        <button onClick={close}>Cancel</button>
        <button
          className={css.primary}
          disabled={
            !canApply ||
            text.some(
              (v, i) =>
                !v.trim() &&
                !(columns && i === 1) &&
                !(brief && kind === "issue" && i >= 3),
            )
          }
          onClick={() => save({ ...block, text })}
        >
          Apply text
        </button>
      </div>
    </Modal>
  );
}
function BrandForm({
  initial,
  defaults,
  close,
  save,
}: {
  initial: Brand;
  defaults: Brand;
  close: () => void;
  save: (b: Brand, keep: boolean) => void;
}) {
  const [keep, setKeep] = useState(true);
  const [brand, set] = useState(initial),
    [error, fail] = useState(""),
    [reading, busy] = useState(false);
  async function upload(f: File) {
    fail("");
    if (!["image/png", "image/jpeg"].includes(f.type) || f.size > 1048576)
      return fail("Choose a PNG or JPEG up to 1 MB.");
    busy(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(f);
      });
      set((b) => ({ ...b, logo: data }));
    } catch {
      fail("Could not read this logo.");
    } finally {
      busy(false);
    }
  }
  return (
    <Modal close={close}>
      <h2>Your brand</h2>
      <button disabled={reading} onClick={() => set(defaults)}>
        Use account default
      </button>
      <label>
        Display name
        <input
          maxLength={100}
          value={brand.name}
          onChange={(e) => set({ ...brand, name: e.target.value })}
        />
      </label>
      {brand.booking !== undefined &&
        (["person", "email", "phone", "booking"] as const).map((k, i) => (
          <label key={k}>
            {["Contact person", "Email", "Phone", "Booking link (https://)"][i]}
            <input
              maxLength={[90, 150, 32, 350][i]}
              value={brand[k]}
              onChange={(e) =>
                set({ ...brand, [k]: e.target.value.trimStart() })
              }
            />
          </label>
        ))}
      <label>
        Contact
        <input
          maxLength={160}
          value={brand.contact}
          onChange={(e) => set({ ...brand, contact: e.target.value })}
        />
      </label>
      <label>
        Signature
        <input
          maxLength={240}
          value={brand.signature}
          onChange={(e) => set({ ...brand, signature: e.target.value })}
        />
      </label>
      <label>
        Logo · PNG / JPEG
        <input
          type="file"
          disabled={reading}
          accept="image/png,image/jpeg"
          onChange={(e) => {
            if (e.target.files?.[0]) void upload(e.target.files[0]);
          }}
        />
      </label>
      {brand.logo && (
        <div className={css.buttons}>
          <img src={brand.logo} alt="Brand preview" width="80" />
          <button onClick={() => set({ ...brand, logo: "" })}>
            Remove logo
          </button>
        </div>
      )}
      {brand.booking !== undefined ? (
        <label>
          <input
            type="checkbox"
            checked={keep}
            onChange={(e) => setKeep(e.target.checked)}
          />{" "}
          Save as account default
        </label>
      ) : (
        <p>
          Saved to your account for future reports. Existing links keep their
          original branding.
        </p>
      )}
      {!validBrand(brand) && (
        <p role="alert">
          Check your details. Use a valid email, phone number and an HTTPS
          booking link or leave them blank.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className={css.buttons}>
        <button onClick={close}>Cancel</button>
        <button
          disabled={reading || !!error || !validBrand(brand)}
          className={css.primary}
          onClick={() => save(brand, keep)}
        >
          Save brand
        </button>
      </div>
    </Modal>
  );
}
export function InlineEditor({
  sources,
  initial,
  defaults,
  revision,
  endpoint,
  approved,
  frozen,
  legacy,
  evidenceHref = "?view=advisor",
}: Props) {
  const [editing, toggle] = useState(false),
    [sheet, setSheet] = useState(initial),
    [field, edit] = useState<Edit | null>(null),
    [branding, brand] = useState(false);
  const brief = sources[0]?.kind === "masthead";
  const [asDefault, remember] = useState(false),
    [account, setAccount] = useState(defaults);
  const [current, setRevision] = useState(revision),
    [dirty, mark] = useState(false),
    [busy, lock] = useState(false),
    [message, say] = useState("");
  const [preview, review] = useState<Check | null>(null),
    [ack, confirmOmission] = useState(false);
  const [panel, showPanel] = useState(false);
  const [approvedAt, setApprovedAt] = useState(approved ? revision : null);
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const readyToSend = !dirty && current === approvedAt;
  const active = useRef(false);

  const attempt = useRef<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  function change(edits: Edit[], brand = sheet.brand) {
    attempt.current = null;
    mark(true);
    setFailed(false);
    setUrl("");
    say("");
    setSheet({ edits, brand });
    review(null);
    confirmOmission(false);
  }
  function add(kind: "issue" | "strength") {
    edit({
      id: `advisor:${kind}:${crypto.randomUUID()}`,
      hidden: false,
      text: Array(kind === "issue" ? 4 : 2).fill(""),
    });
  }
  function move(i: number, j: number) {
    const copy = [...sheet.edits];
    copy.splice(j, 0, ...copy.splice(i, 1));
    change(copy);
  }
  function hide(item: Edit) {
    const child = sources.find((s) => s.parent === item.id);
    const link =
      child &&
      sheet.edits.some(
        (e) =>
          e.id === child.id &&
          e.hidden === item.hidden &&
          e.text.join() === child.text.join(),
      ) &&
      window.confirm(
        `${item.hidden ? "Show" : "Hide"} the related next step too? Cancel keeps that step unchanged.`,
      );
    change(
      sheet.edits.map((e) =>
        e === item || (link && e.id === child?.id)
          ? { ...e, hidden: !e.hidden }
          : e,
      ),
    );
  }
  const doc =
    current === revision && !dirty && frozen ? frozen : publish(sources, sheet);
  const paper =
    legacy && !dirty && current === revision ? (
      legacy
    ) : (
      <PublicPaper document={doc} showSearchLegend />
    );

  // Use the existing optimistic revision and digest checks. Do not infer an
  // approval from a successful preview or from a failed delivery request.
  async function run(work: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    lock(true);
    say("");
    try {
      await work();
    } catch (error) {
      if (dirty) setFailed(true);
      say(
        error instanceof Error
          ? error.message
          : "Connection interrupted. Please retry.",
      );
    } finally {
      active.current = false;
      lock(false);
    }
  }
  async function request(
    operation: "preview" | "draft" | "approve",
    expected: number,
  ) {
    if (!validSheet(sources, sheet))
      throw Error(
        "Check text, logo and hidden blocks. Keep at least one visible block.",
      );
    attempt.current ??= crypto.randomUUID();
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operation,
        expected,
        sheet,
        requestId: attempt.current,
        asDefault,
        digest: preview?.digest,
        ack,
      }),
    });
    if (!response.ok)
      throw Error(
        response.status === 409
          ? "The saved report changed. Reload before sending."
          : "Could not save this version. Check your edits and retry.",
      );
    const result = await response.json();
    if (operation === "preview") {
      if (
        !result.digest ||
        !result.document ||
        !Array.isArray(result.notes) ||
        typeof result.technical !== "boolean"
      )
        throw Error("Could not verify this preview.");
      review(result);
    } else {
      if (!result.revisionId)
        throw Error(
          "Could not verify the saved revision. Reload before sending.",
        );
      attempt.current = null;
      if (asDefault) setAccount(sheet.brand);
      remember(false);
      mark(false);
      setFailed(false);
      setRevision(expected + 1);
      if (operation === "approve") setApprovedAt(expected + 1);
    }
  }
  function save() {
    return run(async () => {
      await request("draft", current);
      say("Draft saved · revision " + (current + 1));
    });
  }
  // Edits are local until applied; only one version write may be in flight.
  // Never blindly repeat an ambiguous write after a disconnect.
  useEffect(() => {
    if (!dirty || failed || busy || field || branding) return;
    const timer = setTimeout(() => void save(), 350);
    return () => clearTimeout(timer);
  }, [sheet, dirty, failed, busy, field, branding]);
  useEffect(() => {
    if (panel && !readyToSend && !dirty && !preview && !active.current) {
      void run(() => request("preview", current));
    }
  }, [panel, readyToSend, dirty, preview, current]);

  async function deliver(kind: "link" | "pdf") {
    if (dirty || (!readyToSend && (!preview || (preview.technical && !ack))))
      return;
    await run(async () => {
      let expectedRevision = current;
      if (!readyToSend) {
        await request("approve", current);
        expectedRevision++;
      }
      const base = endpoint.replace(/\/presentation$/, "");
      const post = (path: string) =>
        fetch(base + path, {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expectedRevision }),
        });
      if (kind === "pdf") {
        await saveCapabilityPdf(await post("/client-pdf"));
        say("Downloaded approved revision " + expectedRevision + ".");
        return;
      }
      let link = url;
      if (!link) {
        const response = await post("/client-shares");
        if (!response.ok)
          throw Error(
            "Could not create the link. Check shared links before retrying.",
          );
        const parsed = new URL((await response.json()).url);
        if (
          parsed.origin !== window.location.origin ||
          parsed.pathname !== "/share" ||
          parsed.search ||
          parsed.username ||
          parsed.password ||
          !/^#[A-Za-z0-9_-]{43}$/.test(parsed.hash)
        )
          throw Error("Could not verify the share link.");
        link = parsed.toString();
        setUrl(link);
      }
      try {
        await navigator.clipboard.writeText(link);
        say(
          "Link copied. Anyone with this link can read this revision for 30 days.",
        );
      } catch {
        say("Link ready. Select and copy it below.");
      }
    });
  }
  const canDeliver =
    !busy &&
    !dirty &&
    (readyToSend || (!!preview && (!preview.technical || ack)));
  const status = message && (
    <p role="status" className={css.notice}>
      {message}
    </p>
  );
  const retry = failed && (
    <button disabled={busy} onClick={() => void save()}>
      Retry save
    </button>
  );
  return (
    <div className={css.work}>
      <header className={css.actionHeader}>
        <div className={css.topRow}>
          <a href="/reports">← Cases</a>
          <span aria-live="polite" className={css.state}>
            {dirty
              ? failed
                ? "Not saved"
                : "Saving…"
              : readyToSend
                ? "Approved · Revision " + current
                : current
                  ? "Draft · Revision " + current
                  : "Original · Not approved"}
          </span>
          <button disabled={busy} onClick={() => toggle(!editing)}>
            {editing ? "Exit edit mode" : "Edit"}
          </button>
          <button
            disabled={busy || dirty}
            className={css.primary}
            onClick={() => {
              say("");
              showPanel(true);
            }}
          >
            Send to client
          </button>
        </div>
        <nav aria-label="Report reading view" className={css.viewTabs}>
          <span aria-current="page">Client report</span>
          <a href={evidenceHref}>Evidence</a>
          {editing && !brief && (
            <>
              <button disabled={busy} onClick={() => add("issue")}>
                + Issue
              </button>
              <button disabled={busy} onClick={() => add("strength")}>
                + Strength
              </button>
            </>
          )}
        </nav>
        {!panel && (
          <>
            {status}
            {retry}
          </>
        )}
      </header>
      {panel && (
        <Modal
          drawer
          close={() => {
            if (!busy) showPanel(false);
          }}
        >
          <div className={css.topRow}>
            <h2 className={css.state}>Send to client</h2>
            <button disabled={busy} onClick={() => showPanel(false)}>
              Close
            </button>
          </div>
          <details className={css.preview} open>
            <summary>Client preview</summary>
            <div>
              {!readyToSend && preview ? (
                <PublicPaper document={preview.document} showSearchLegend />
              ) : (
                paper
              )}
            </div>
          </details>
          {brief && !hasContact(sheet.brand) && <p role="note">{noContact}</p>}
          <div className={css.brandRow}>
            <div>
              <strong>Brand settings</strong>
              <p>
                {sheet.brand.name || "Add your name or logo"} · Link and PDF
              </p>
            </div>
            <button disabled={busy || dirty} onClick={() => brand(true)}>
              Edit brand
            </button>
          </div>
          {!readyToSend &&
            preview?.notes.map((note, i) => (
              <p className={css.notice} key={i}>
                {note}
              </p>
            ))}
          {!readyToSend && preview?.technical && (
            <label>
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => confirmOmission(e.target.checked)}
              />{" "}
              I reviewed the hidden technical issue.
            </label>
          )}
          <p className={css.explain}>
            {readyToSend
              ? "Approved revision " + current + "."
              : "Copying or downloading approves and locks this version."}{" "}
            Existing links stay on their original version.
          </p>
          <div className={css.buttons}>
            <button
              className={css.primary}
              disabled={!canDeliver}
              onClick={() => void deliver("link")}
            >
              Copy link
            </button>
            <button disabled={!canDeliver} onClick={() => void deliver("pdf")}>
              Download PDF
            </button>
          </div>
          {status}
          {retry}
          {panel && !readyToSend && !preview && !dirty && !busy && message && (
            <button onClick={() => void run(() => request("preview", current))}>
              Retry preview
            </button>
          )}
          {url && (
            <label>
              Client link
              <input readOnly value={url} onFocus={(e) => e.target.select()} />
            </label>
          )}
          <a className={css.manage} href={evidenceHref + "#delivery"}>
            Manage shared links
          </a>
        </Modal>
      )}
      {editing ? (
        <>
          <fieldset disabled={busy}>
            <Paper brand={sheet.brand}>
              {sheet.edits.map((item, i) => {
                const b = resolveBlock(sources, item),
                  src = sources.find((s) => s.id === item.id),
                  notes = warnings(sources, item);
                const custom = !!customKind(item.id);
                return (
                  <section
                    key={item.id}
                    className={css.editing}
                    aria-label={item.id}
                  >
                    <div className={css.tools}>
                      <span data-check={!!notes.length}>
                        {custom ? "Advisor added · " : ""}
                        {notes.length ? "Needs verification" : "Confirmed"}
                        {src?.service ? " · " + src.service : null}
                      </span>
                      <button
                        aria-pressed={!item.hidden}
                        onClick={() => hide(item)}
                      >
                        {item.hidden ? "Show" : "Hide"}
                      </button>
                      {!brief && (
                        <>
                          <button
                            disabled={i === 0}
                            aria-label="Move up"
                            onClick={() => move(i, i - 1)}
                          >
                            ↑
                          </button>
                          <button
                            disabled={i === sheet.edits.length - 1}
                            aria-label="Move down"
                            onClick={() => move(i, i + 1)}
                          >
                            ↓
                          </button>
                        </>
                      )}
                      {!src?.locked && (
                        <button onClick={() => edit(item)}>Edit text</button>
                      )}
                      {src ? (
                        <button
                          onClick={() =>
                            change(
                              sheet.edits.map((e) =>
                                e === item ? original(src) : e,
                              ),
                            )
                          }
                        >
                          Restore
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            change(sheet.edits.filter((e) => e !== item))
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    {item.hidden ? (
                      <p>Hidden · {b.text[0]}</p>
                    ) : brief ? (
                      <div>
                        <strong>{b.kind === "issue" ? "Job" : b.kind}</strong>
                        {src?.locked ? (
                          <p>Saved evidence · {b.text[0]}</p>
                        ) : (
                          b.text.map((line, j) => <p key={j}>{line}</p>)
                        )}
                      </div>
                    ) : (
                      <ReadingBlock block={b} showSearchLegend />
                    )}
                    {!item.hidden &&
                      notes.map((s, j) => (
                        <p key={j} className={css.notice}>
                          {s}
                        </p>
                      ))}
                  </section>
                );
              })}
            </Paper>
          </fieldset>
        </>
      ) : (
        paper
      )}
      {field && (
        <TextEditor
          block={field}
          sources={sources}
          close={() => edit(null)}
          save={(v) => {
            change(
              sheet.edits.some((e) => e.id === v.id)
                ? sheet.edits.map((e) => (e.id === v.id ? v : e))
                : insertAfterGroup(sheet.edits, v, sources),
            );
            edit(null);
          }}
        />
      )}
      {branding && (
        <BrandForm
          initial={sheet.brand}
          defaults={account}
          close={() => brand(false)}
          save={(b, keep) => {
            remember(keep);
            change(sheet.edits, b);
            brand(false);
          }}
        />
      )}
    </div>
  );
}
