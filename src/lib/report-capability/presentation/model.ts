export type Kind =
  | "masthead"
  | "maps"
  | "contact"
  | "ranks"
  | "reviews"
  | "title"
  | "lead"
  | "issue"
  | "search"
  | "strength"
  | "comparison"
  | "step";
export type Block = { kind: Kind; text: string[]; columns?: number };
export type Brand = {
  person?: string;
  email?: string;
  phone?: string;
  booking?: string;
  name: string;
  contact: string;
  signature: string;
  logo: string;
};
export type PublicDocument = {
  format: "client_presentation_v1" | "client_presentation_v2";
  brand: Brand;
  blocks: Block[];
};
export type Source = Block & {
  id: string;
  service?: string;
  incomplete?: boolean;
  technical?: boolean;
  locked?: boolean;
  parent?: string;
};
export type Edit = { id: string; hidden: boolean; text: string[] };
export type Sheet = { edits: Edit[]; brand: Brand };
export type Snapshot = {
  source_checksum: string;
  document_digest: string;
  document: PublicDocument;
  edits: { items: Edit[]; technicalReviewed?: boolean };
};
export const blank: Brand = { name: "", contact: "", signature: "", logo: "" };
export function customKind(id: string) {
  const match = /^advisor:(issue|strength):[a-f0-9-]{36}$/.exec(id);
  return match?.[1] === "issue"
    ? "issue"
    : match?.[1] === "strength"
      ? "strength"
      : null;
}
export function resolveBlock(sources: Source[], edit: Edit): Block {
  const source = sources.find((s) => s.id === edit.id);
  const kind = source?.kind ?? customKind(edit.id);
  if (!kind) throw Error("Unknown block");
  return {
    kind,
    text: [...edit.text],
    ...(source?.columns ? { columns: source.columns } : {}),
  };
}
export function hasContact(b: Brand) {
  return !!(b.email || b.phone || b.booking);
}
export function briefBrand(b: Brand, brief: boolean): Brand {
  const { name, contact, logo, signature } = b;
  return brief
    ? { person: "", email: "", phone: "", booking: "", ...b }
    : { name, contact, signature, logo };
}
export function safeBooking(url: string) {
  try {
    const u = new URL(url);
    return (
      /^https:\/\/[a-z0-9.-]+(:[0-9]+)?([/?#][^\s\\]*)?$/i.test(url) &&
      !u.username &&
      !u.password &&
      !!u.hostname
    );
  } catch {
    return false;
  }
}
export const copyLimits: Partial<Record<Kind, number[]>> = {
  title: [170],
  lead: [320],
  contact: [65, 170],
  issue: [120, 300, 175, 35, 35],
};
export function publish(sources: Source[], sheet: Sheet): PublicDocument {
  return {
    format:
      sources[0]?.kind === "masthead"
        ? "client_presentation_v2"
        : "client_presentation_v1",
    brand: { ...sheet.brand },
    blocks: sheet.edits
      .filter(
        (e) => !e.hidden && (e.id !== "contact" || hasContact(sheet.brand)),
      )
      .map((e) => resolveBlock(sources, e)),
  };
}
export function original(s: Source): Edit {
  return { id: s.id, hidden: false, text: [...s.text] };
}
export function validCopy(value: unknown, max = 1200): value is string {
  return (
    typeof value === "string" &&
    value.length <= max &&
    !/[\u0000-\u0008\u000b-\u001f<>]|search\s*trust|\/payload\/|source_refs|snapshot_id|confirm(?:ed)? (?:the )?identity|reassessment|business identity/i.test(
      value,
    )
  );
}
export function validBrand(b: Brand) {
  return (
    !!b &&
    (Object.keys(b).sort().join() === "contact,logo,name,signature" ||
      (Object.keys(b).sort().join() ===
        "booking,contact,email,logo,name,person,phone,signature" &&
        validCopy(b.person, 90) &&
        validCopy(b.phone, 32) &&
        (!b.phone ||
          (/^[+()\d .-]{5,32}$/.test(b.phone) &&
            b.phone.replace(/\D/g, "").length >= 5)) &&
        validCopy(b.email, 150) &&
        (!b.email ||
          /^[a-zA-Z0-9._%+'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(b.email)) &&
        validCopy(b.booking, 350) &&
        (!b.booking || safeBooking(b.booking)))) &&
    validCopy(b.name, 100) &&
    validCopy(b.contact, 160) &&
    validCopy(b.signature, 240) &&
    typeof b.logo === "string" &&
    (!b.logo ||
      (b.logo.length <= 1400000 &&
        /^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(b.logo)))
  );
}
// Never accept an arbitrary document, type or source reference from a browser.
export function validSheet(sources: Source[], s: Sheet) {
  if (
    !s ||
    !Array.isArray(s.edits) ||
    !validBrand(s.brand) ||
    s.edits.length > 50
  )
    return false;
  const brief = sources[0]?.kind === "masthead";
  if (brief !== (s.brand.booking !== undefined)) return false;
  const ids = new Set<string>();
  for (const item of s.edits) {
    if (
      !item ||
      Object.keys(item).sort().join() !== "hidden,id,text" ||
      typeof item.id !== "string" ||
      ids.has(item.id) ||
      typeof item.hidden !== "boolean" ||
      !Array.isArray(item.text)
    )
      return false;
    ids.add(item.id);
    const source = sources.find((b) => b.id === item.id),
      kind = customKind(item.id);
    if (brief) {
      if (!source || source !== sources[ids.size - 1]) return false;
      if (source.locked && item.text.some((v, i) => v !== source.text[i]))
        return false;
      if (
        !source.locked &&
        item.text.some(
          (v, i) =>
            !validCopy(v, copyLimits[source.kind]?.[i]) ||
            (source.kind === "issue" &&
              i === 2 &&
              /\b(?:guarantee\w*|promise\w*|will (?:rank|get|deliver|bring|increase|generate|boost))\b.*\b(?:calls?|rank\w*|revenue|sales|leads?|traffic|top|first)\b/i.test(
                v,
              )),
        )
      )
        return false;
    }
    if (!source && !kind) return false;
    if (
      item.text.length !== (source?.text.length ?? (kind === "issue" ? 4 : 2))
    )
      return false;
    if (
      !item.text.every(
        (x, i) =>
          validCopy(x, source?.columns ? 600 : 1200) &&
          (x.trim() || source?.text[i] === ""),
      )
    )
      return false;
  }
  return (
    sources.every((b) => ids.has(b.id)) &&
    s.edits.some(
      (e) => !e.hidden && (e.id !== "contact" || hasContact(s.brand)),
    )
  );
}

// Suppress even the raw contact fields in the public JSON if the advisor
// hides the invitation. The stored approval and account defaults stay intact.
export function forPublicLink(doc: PublicDocument): PublicDocument {
  if (
    doc.format !== "client_presentation_v2" ||
    doc.blocks.some((b) => b.kind === "contact")
  )
    return doc;
  return {
    ...doc,
    brand: { ...doc.brand, person: "", phone: "", email: "", booking: "" },
  };
}
