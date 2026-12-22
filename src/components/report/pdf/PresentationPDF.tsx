import {BriefPDF} from "./BriefPDF";
import React from "react";
import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
} from "@react-pdf/renderer";
import { assertCapabilityPdfText } from "@/lib/report-pdf/capability-fonts";
import type {
  Block,
  PublicDocument,
} from "@/lib/report-capability/presentation/model";
const bold = "CapabilitySansBold";
const styles = StyleSheet.create({
  page: {
    fontFamily: "CapabilitySans",
    color: "#173e39",
    fontSize: 10,
    lineHeight: 1.42,
    paddingHorizontal: 38,
    paddingTop: 36,
    paddingBottom: 56,
  },
  mast: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 14,
    borderBottom: "1pt solid #9cbbb4",
    marginBottom: 17,
  },
  brand: { fontFamily: bold, fontSize: 13, flexGrow: 1 },
  meta: { fontSize: 8, color: "#3b645c" },
  label: {
    fontSize: 7,
    fontFamily: bold,
    letterSpacing: 1.1,
    color: "#497065",
    marginBottom: 5,
  },
  heading: { fontFamily: bold, fontSize: 13, marginBottom: 5 },
  footer: {
    position: "absolute",
    top: 795,
    left: 38,
    right: 38,
    borderTop: "0.6pt solid #afc6be",
    paddingTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
  },
});
function Section({ block: { text: t, columns: w, kind } }: { block: Block }) {
  if (kind === "title" || kind === "lead")
    return (
      <Text
        style={{
          fontSize: kind === "title" ? 21 : 13,
          fontFamily: kind === "title" ? bold : "CapabilitySans",
          lineHeight: 1.25,
          marginBottom: 12,
        }}
      >
        {t[0]}
      </Text>
    );
  if (w)
    return (
      <View style={{ marginBottom: 16 }}>
        <View minPresenceAhead={60}>
          <Text style={styles.heading}>{t[0]}</Text>
          {t[1] && (
            <Text style={{ ...styles.meta, marginBottom: 6 }}>{t[1]}</Text>
          )}
        </View>
        {Array.from({ length: (t.length - 2) / w }, (_, i) => (
          <View
            key={i}
            wrap={false}
            style={{
              flexDirection: "row",
              backgroundColor: !i ? "#193e39" : i % 2 ? "#edf5f2" : "#ffffff",
              color: i ? "#183d38" : "white",
            }}
          >
            {t.slice(2 + i * w, 2 + (i + 1) * w).map((v, j) => (
              <Text
                key={j}
                style={{
                  width: `${100 / w}%`,
                  padding: 6,
                  fontSize: 8,
                  fontFamily: !i || !j ? bold : "CapabilitySans",
                }}
              >
                {v}
              </Text>
            ))}
          </View>
        ))}
      </View>
    );
  return (
    <View
      wrap={t.join("").length > 800}
      style={{
        marginBottom: 10,
        padding: 12,
        borderRadius: 5,
        backgroundColor: kind === "issue" ? "#faf3e8" : "#eaf5ef",
      }}
    >
      <Text style={styles.label}>
        {kind === "issue"
          ? "PRIORITY"
          : kind === "step"
            ? "NEXT STEP"
            : "STRENGTH"}
      </Text>
      {t.map((v, i) => (
        <Text
          key={i}
          style={!i && kind !== "step" ? styles.heading : { marginBottom: 2 }}
        >
          {v}
        </Text>
      ))}
    </View>
  );
}
export function PresentationPDF(doc: PublicDocument) {
  const {brand,blocks}=doc;
  if(doc.format==="client_presentation_v2"){
    assertCapabilityPdfText([...blocks.flatMap(b=>b.text),brand.name,brand.contact,brand.signature,brand.person,brand.phone,brand.email,brand.booking].join("\n"));
    return BriefPDF(doc);
  }
  const title =
    blocks.find((b) => b.kind === "title")?.text[0] || "Local SEO report";
  assertCapabilityPdfText(
    [
      brand.name,
      brand.contact,
      brand.signature,
      ...blocks.flatMap((b) => b.text),
    ].join("\n"),
  );
  return (
    <Document
      title={title}
      author={brand.name || "Advisor"}
      creator="Client reports"
      producer="Client reports"
    >
      <Page size="A4" style={styles.page}>
        {(brand.logo || brand.name || brand.contact) && (
          <View style={styles.mast}>
            {brand.logo && (
              <Image
                src={brand.logo}
                style={{
                  width: 52,
                  height: 26,
                  objectFit: "contain",
                  marginRight: 12,
                }}
              />
            )}
            <Text style={styles.brand}>{brand.name}</Text>
            <Text style={styles.meta}>{brand.contact}</Text>
          </View>
        )}
        {blocks.map((block, i) => (
          <Section key={i} block={block} />
        ))}
        {brand.signature && <Text style={styles.meta}>{brand.signature}</Text>}
        <View fixed style={styles.footer}>
          <Text style={{ maxWidth: 430 }}>
            {[brand.name, brand.contact].filter(Boolean).join(" · ")}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `${pageNumber} / ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
