export type Kind =
  "title" | "lead" | "issue" | "search" | "strength" | "comparison" | "step";
export type Block = { kind: Kind; text: string[]; columns?: number };
export type Brand = {
  name: string;
  contact: string;
  signature: string;
  logo: string;
};
export type PublicDocument = {
  format: "client_presentation_v1";
  brand: Brand;
  blocks: Block[];
};
export type Source = Block & {
  id: string;
  service?: string;
  incomplete?: boolean;
  technical?: boolean;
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
export function publish(sources: Source[], sheet: Sheet): PublicDocument {
  return {
    format: "client_presentation_v1",
    brand: { ...sheet.brand },
    blocks: sheet.edits
      .filter((e) => !e.hidden)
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
    Object.keys(b).sort().join() === "contact,logo,name,signature" &&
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
  return sources.every((b) => ids.has(b.id)) && s.edits.some((e) => !e.hidden);
}
