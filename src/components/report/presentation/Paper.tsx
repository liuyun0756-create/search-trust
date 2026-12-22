import {Brief} from "./Brief";
import { searchLegend } from "@/lib/report-capability/presentation/search-labels";
import type { ReactNode } from "react";
import type {
  Block,
  Brand,
  PublicDocument,
} from "@/lib/report-capability/presentation/model";
import css from "./paper.module.css";

export function Paper({
  brand,
  children,
}: {
  brand: Brand;
  children: ReactNode;
}) {
  return (
    <article className={css.paper}>
      {(brand.name || brand.contact || brand.logo) && (
        <header>
          {brand.logo && <img src={brand.logo} alt="Logo" />}
          <strong>{brand.name}</strong>
          <span>{brand.contact}</span>
        </header>
      )}
      {children}
      {brand.signature && <footer>{brand.signature}</footer>}
    </article>
  );
}
export function ReadingBlock({
  block: { text: t, kind, columns },
  showSearchLegend = false,
}: {
  block: Block;
  showSearchLegend?: boolean;
}) {
  if (kind === "title") return <h1>{t[0]}</h1>;
  if (kind === "lead") return <p className={css.lead}>{t[0]}</p>;
  if (columns) {
    const rows = t.slice(2);
    return (
      <>
        <h2>{t[0]}</h2>
        {t[1] && <p className={css.subtitle}>{t[1]}</p>}
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                {rows.slice(0, columns).map((v, i) => (
                  <th key={i} scope="col">
                    {v}
                  </th>
                ))}
              </tr>
              {showSearchLegend && kind === "search" && (
                <tr>
                  <td colSpan={columns} className={css.subtitle}>
                    {searchLegend}
                  </td>
                </tr>
              )}
            </thead>
            <tbody>
              {Array.from({ length: rows.length / columns - 1 }, (_, i) => (
                <tr key={i}>
                  <th scope="row">{rows[(i + 1) * columns]}</th>
                  {rows
                    .slice((i + 1) * columns + 1, (i + 2) * columns)
                    .map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }
  if (kind === "step")
    return (
      <div className={css.step}>
        <b>Next step</b>
        {t[0]}
      </div>
    );
  return (
    <div className={kind === "issue" ? css.problem : css.positive}>
      <b>{kind === "issue" ? "Priority" : "Strength"}</b>
      <h3>{t[0]}</h3>
      {t.slice(1).map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}
export function PublicPaper({
  document,
  showSearchLegend,
}: {
  document: PublicDocument;
  showSearchLegend?: boolean;
}) {
  if(document.format==="client_presentation_v2")return <Brief document={document}/>;
  return (
    <Paper brand={document.brand}>
      {document.blocks.map((b, i) => (
        <section key={i}>
          <ReadingBlock block={b} showSearchLegend={showSearchLegend} />
        </section>
      ))}
    </Paper>
  );
}
