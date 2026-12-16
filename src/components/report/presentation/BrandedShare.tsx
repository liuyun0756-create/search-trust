"use client";
import { useState } from "react";
import type { PublicDocument } from "@/lib/report-capability/presentation/model";
import { PublicPaper } from "./Paper";
import { saveCapabilityPdf } from "../CapabilityDeliveryActions";
import styles from "./paper.module.css";

export function BrandedShare({
  document,
  token,
}: {
  document: PublicDocument;
  token: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  return (
    <main className={styles.work} style={{ padding: "24px 0" }}>
      <PublicPaper document={document} />
      <div className={styles.buttons}>
        {error && <span role="alert">Unable to download. Try again.</span>}
        <button
          disabled={busy}
          className={styles.primary}
          onClick={async () => {
            setBusy(true);
            setError(false);
            try {
              await saveCapabilityPdf(
                await fetch("/api/share/pdf", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ token }),
                  cache: "no-store",
                  referrerPolicy: "no-referrer",
                }),
              );
            } catch {
              setError(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Preparing PDF…" : "Download PDF"}
        </button>
      </div>
    </main>
  );
}
