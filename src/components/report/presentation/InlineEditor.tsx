"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  blank,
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
  evidenceHref?:string;
  delivery?: ReactNode;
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
}: {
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
  const labels =
    kind === "issue"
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
            maxLength={columns ? 600 : 1200}
            onChange={(e) =>
              setText(text.map((v, j) => (i === j ? e.target.value : v)))
            }
          />
        </label>
      ))}
      <div className={css.buttons}>
        <button onClick={close}>Cancel</button>
        <button
          className={css.primary}
          disabled={text.some((v, i) => !v.trim() && !(columns && i === 1))}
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
  save: (b: Brand, d: boolean) => void;
}) {
  const [brand, set] = useState(initial),
    [error, fail] = useState(""),
    [remember, keep] = useState(false),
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
      <label>
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => keep(e.target.checked)}
        />{" "}
        Also save as account default on save or approval
      </label>
      {error && <p role="alert">{error}</p>}
      <div className={css.buttons}>
        <button onClick={close}>Cancel</button>
        <button
          disabled={reading || !!error}
          className={css.primary}
          onClick={() => save(brand, remember)}
        >
          Apply brand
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
  evidenceHref="?view=advisor",
  delivery,
}: Props) {
  const [editing, toggle] = useState(false),
    [sheet, setSheet] = useState(initial),
    [field, edit] = useState<Edit | null>(null),
    [branding, brand] = useState(false);
  const [asDefault, remember] = useState(false),
    [account, setAccount] = useState(defaults);
  const [current, setRevision] = useState(revision),
    [dirty, mark] = useState(false),
    [busy, lock] = useState(false),
    [message, say] = useState("");
  const [preview, review] = useState<Check | null>(null),
    [ack, confirmOmission] = useState(false);
  const reloading = useRef(false);
  const attempt = useRef<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      if (reloading.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  function change(edits: Edit[], brand = sheet.brand) {
    attempt.current = null;
    mark(true);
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
  async function send(operation: "proof" | "draft" | "preview" | "approve") {
    if (busy) return;
    if (!validSheet(sources, sheet)) {
      say(
        "Check for empty blocks, unsupported text or a hidden report. Keep at least one visible block.",
      );
      return;
    }
    lock(true);
    say("");
    attempt.current ??= crypto.randomUUID();
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation,
          expected: current,
          sheet,
          requestId: attempt.current,
          asDefault,
          digest: preview?.digest,
          ack,
        }),
      });
      if (!response.ok) {
        say(
          response.status === 409
            ? "The saved report changed. Reload before approving."
            : "Unable to save. Check the text and logo, then try again.",
        );
        return;
      }
      if (operation === "proof") {
        await saveCapabilityPdf(response);
        return;
      }
      const result = await response.json();
      if (operation === "preview") {
        review(result);
        toggle(true);
        window.scrollTo?.(0,0);
        return;
      }
      if (operation === "approve") {
        attempt.current = null;
        reloading.current = true;
        window.location.reload();
        return;
      }
      if (asDefault) setAccount(sheet.brand);
      remember(false);
      attempt.current = null;
      setRevision(current + 1);
      mark(false);
      say(`Draft saved · revision ${current + 1}`);
    } catch {
      say("Connection interrupted. Try again; your edits are still here.");
    } finally {
      if (!reloading.current) lock(false);
    }
  }
  const readyToSend=approved && !dirty && current===revision;
  const [sendMenu,setSendMenu]=useState(false);
  const doc =
    current === revision && !dirty && frozen ? frozen : publish(sources, sheet);
  return (
    <div className={css.work}>
      {!preview && <header className={css.actionHeader}>
        <div className={css.topRow}>
          <a href="/reports">← Cases</a>
          <span className={css.state}>{dirty ? "Unsaved changes" : readyToSend ? "Approved · Revision "+current : current ? "Draft · Revision "+current : "Original · Not approved"}</span>
          {editing ? <>
            <button disabled={busy} onClick={()=>toggle(false)}>Exit edit mode</button>
            <button disabled={busy || !dirty} onClick={()=>send("draft")}>Save draft</button>
            <button disabled={busy} onClick={()=>brand(true)}>Brand</button>
            <button disabled={busy} className={css.primary} onClick={()=>send("preview")}>Review &amp; approve</button>
          </> : <>
            <button disabled={busy} className={css.primary} onClick={()=>{toggle(true);setSendMenu(false);}}>Edit</button>
            <button className={css.sendMenu} aria-expanded={sendMenu} onClick={()=>setSendMenu(!sendMenu)}>Send ▾</button>
            <div className={css.sendActions} data-open={sendMenu}>
              {readyToSend && delivery ? delivery : <>
                <button disabled={busy} onClick={()=>send("preview")}>Share link</button>
                <button disabled={busy} onClick={()=>send("preview")}>Download PDF</button>
              </>}
            </div>
          </>}
        </div>
        <nav aria-label="Report reading view" className={css.viewTabs}>
          <span aria-current="page">Client report</span><a href={evidenceHref}>Evidence</a>
          {editing ? <><button disabled={busy} onClick={()=>add("issue")}>+ Issue</button>
            <button disabled={busy} onClick={()=>add("strength")}>+ Strength</button></>
            : !readyToSend && <small>Review and approve before sharing or downloading.</small>}
        </nav>
      </header>}
      {message && <p role="status" className={css.notice}>{message}</p>}
      {preview ? (
        <>
          <PublicPaper document={preview.document} />
          <div className={css.buttons}>
            <button disabled={busy} onClick={() => send("proof")}>
              Preview PDF
            </button>
            <strong>Review before approval · revision {current + 1}</strong>
          </div>
          <p>
            Only the report above will be sent. Existing links stay on their
            approved version.
          </p>
          {preview.notes.map((s, i) => (
            <p className={css.notice} key={i}>
              {s}
            </p>
          ))}
          {preview.technical && (
            <label>
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => confirmOmission(e.target.checked)}
              />{" "}
              I reviewed the hidden technical issue.
            </label>
          )}
          <div className={css.buttons}>
            <button
              disabled={busy}
              onClick={() => {
                review(null);
                confirmOmission(false);
              }}
            >
              Back to editing
            </button>
            <button
              className={css.primary}
              disabled={busy || (preview.technical && !ack)}
              onClick={() => send("approve")}
            >
              Approve this version
            </button>
          </div>
        </>
      ) : (
        <>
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
                            {src?.service ? " · "+src.service:null}
                          </span>
                          <button
                            aria-pressed={!item.hidden}
                            onClick={() => hide(item)}
                          >
                            {item.hidden ? "Show" : "Hide"}
                          </button>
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
                          <button onClick={() => edit(item)}>Edit text</button>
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
                        ) : (
                          <ReadingBlock block={b} />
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
          ) : legacy && !dirty && current === revision ? (
            legacy
          ) : (
            <PublicPaper document={doc} />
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
              save={(b, d) => {
                remember(d);
                change(sheet.edits, b);
                brand(false);
              }}
            />
          )}
        </>
      )}

    </div>
  );
}
