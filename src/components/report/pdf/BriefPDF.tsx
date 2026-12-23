import path from "node:path";
import React from "react";
import {
  Font,
  Document,
  Image,
  Link,
  Page,
  Text as PdfText,
  View,
  StyleSheet,
} from "@react-pdf/renderer";
import type { PublicDocument } from "@/lib/report-capability/presentation/model";
import { briefView } from "@/lib/report-capability/presentation/brief-view";
Font.register({
  family: "BriefLatin",
  src: path.join(process.cwd(), "public/fonts/capability/lato-latin-400-normal.woff"),
});
Font.register({
  family: "BriefLatinBold",
  src: path.join(process.cwd(), "public/fonts/capability/lato-latin-700-normal.woff"),
});
// Per-node callback: global registration would also change approved v1 exports.
const keepWhole = (word: string) => [word];
function Text(props: React.ComponentProps<typeof PdfText>) {
  return <PdfText {...props} hyphenationCallback={keepWhole} />;
}
const green = "#204636",
  line = "#cedbd4",
  orange = "#c33f0e",
  muted = "#435b50";
const s = StyleSheet.create({
  page: {
    fontFamily: ["BriefLatin", "CapabilitySans"],
    fontSize: 10,
    color: "#14251d",
    paddingVertical: 25,
    paddingHorizontal: 40,
    lineHeight: 1.27,
  },
  bold: { fontFamily: ["BriefLatinBold", "CapabilitySansBold"] },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  head: { fontFamily: ["BriefLatinBold", "CapabilitySansBold"], fontSize: 15, marginBottom: 7 },
  tiny: { fontSize: 8, color: muted },
  band: { marginHorizontal: -40, paddingHorizontal: 40, paddingVertical: 23 },
  rail: { position: "relative", width: "48%", height: 1, backgroundColor: line },
  point: {
    position: "absolute",
    borderRadius: 10,
    width: 15,
    height: 15,
    top: -7,
    marginLeft: -7.5,
    textAlign: "center",
    fontSize: 8,
    paddingTop: 2,
    fontFamily: ["BriefLatinBold", "CapabilitySansBold"],
    border: "1pt solid " + green,
    backgroundColor: "white",
  },
  side: { fontSize: 8, width: "13%", textAlign: "center" },
});
// preparePresentation normalizes every approved logo to PNG. Size the
// layout box itself from IHDR so a narrow mark leaves no empty gutter.
function logoSize(logo: string) {
  if (!logo) return null;
  const header = Buffer.from(logo.split(",")[1].slice(0, 32), "base64");
  const width = header.readUInt32BE(16);
  const height = header.readUInt32BE(20);
  const scale = Math.min(120 / width, 28 / height);
  return { width: width * scale, height: height * scale };
}

export function BriefPDF(doc: PublicDocument) {
  const v = briefView(doc),
    b = v.brand;
  const logo = logoSize(b.logo);
  // Letter width minus margins, mark, gap, company name and 12pt separation.
  const bylineWidth = Math.min(318, 612 - 80 - (logo ? logo.width + 7 : 0) - 174 - 12);
  // Let shorter result lists breathe. Leave room for the contact band, and
  // stay compact when all ten keywords and all three proposals are present.
  const short = v.ranks.length <= 7;
  const placePadding =
    v.places.length > 6 ? 8 : v.places.length === 6 ? 18 : v.places.length === 5 ? 23 : 33;
  const pageOne = !!(v.byline || v.title || v.lead || v.term || v.contact);
  const pageTwo = !!(v.jobs.length || v.ranks.length || v.recent.length);
  const footer = (
    <View style={{ marginTop: 6 }}>
      {b.signature && <Text>{b.signature}</Text>}
      {b.contact && <Text>{b.contact}</Text>}
      {v.ranks.length > 0 && <Text style={s.tiny}>{v.footer}</Text>}
    </View>
  );
  return (
    <Document
      author={b.name || "Advisor"}
      creator="Client reports"
      producer="Client reports"
      title={v.title || "Local search"}
    >
      {pageOne && (
        <Page size="LETTER" style={s.page}>
          <View style={s.row}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {logo && (
                <Image
                  src={b.logo}
                  style={{
                    ...logo,
                    objectFit: "contain",
                    objectPosition: "left center",
                    marginRight: 7,
                  }}
                />
              )}
              <Text style={[s.bold, { maxWidth: 174, fontSize: 12 }]}>{b.name}</Text>
            </View>
            <Text style={[s.tiny, { maxWidth: bylineWidth, textAlign: "right" }]}>{v.byline}</Text>
          </View>
          {v.title && (
            <Text
              style={[
                s.bold,
                {
                  fontSize: v.title.length > 104 ? 24 : 28,
                  lineHeight: 1.09,
                  letterSpacing: -0.45,
                  marginTop: 26,
                },
              ]}
            >
              {v.title}
            </Text>
          )}
          {v.lead && <Text style={{ fontSize: 12, marginTop: 14 }}>{v.lead}</Text>}
          {v.term && (
            <View style={{ marginTop: 24 }}>
              <View style={[s.row, { marginBottom: 7 }]}>
                <Text style={[s.bold, { maxWidth: 405, fontSize: 12 }]}>{v.term}</Text>
                <Text style={s.tiny}>Google Maps order</Text>
              </View>
              <View style={{ border: "1pt solid " + line, borderRadius: 8, overflow: "hidden" }}>
                {v.places.map(({ type, no, name, info }, i) => {
                  const compact = type === "gap" || type === "absent";
                  return (
                    <View
                      wrap={false}
                      key={i}
                      style={[
                        s.row,
                        {
                          justifyContent: "flex-start",
                          alignItems: "flex-start",
                          borderTop: i ? "0.5pt solid " + line : "0",
                          paddingVertical: compact ? (v.places.length <= 5 ? 16 : 10) : placePadding,
                          paddingHorizontal: 15,
                          backgroundColor: type === "you" ? "#fff0e8" : compact ? "#f6f9f7" : "#ffffff",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          s.bold,
                          { width: 37, fontSize: 12, color: type === "you" ? orange : muted },
                        ]}
                      >
                        {compact ? "" : no}
                      </Text>
                      <View style={{ width: 455 }}>
                        <Text style={compact ? { fontSize: 10 } : [s.bold, { fontSize: 12 }]}>
                          {name}
                          {type === "you" ? " (you)" : ""}
                        </Text>
                        {info && (
                          <Text style={{ color: muted, fontSize: 10, marginTop: 2 }}>{info}</Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
              <Text style={[s.tiny, { marginTop: 6 }]}>{v.saved}</Text>
            </View>
          )}
          {v.contact && (
            <View
              wrap={false}
              style={[s.band, s.row, { marginTop: 30, color: "white", backgroundColor: green }]}
            >
              <View style={{ width: "50%" }}>
                <Text style={s.head}>{v.contact.heading}</Text>
                <Text>{v.contact.intro}</Text>
              </View>
              <View style={{ width: "45%" }}>
                <Text style={s.bold}>{b.person}</Text>
                {v.contact.links.map((a) => (
                  <Link key={a.url} src={a.url} style={{ fontSize: 9, color: "white", marginTop: 3 }}>
                    {a.label === "Pick a time" ? "Pick a time: " : ""}
                    {a.text}
                  </Link>
                ))}
              </View>
            </View>
          )}
          {!pageTwo && footer}
        </Page>
      )}
      {pageTwo && (
        <Page size="LETTER" style={s.page}>
          {v.jobs.length > 0 && <Text style={s.head}>{v.workTitle}</Text>}
          {v.jobs.map((x, i) => (
            <View
              wrap={false}
              key={i}
              style={[
                s.row,
                {
                  alignItems: "flex-start",
                  paddingVertical: short ? 10 : 5,
                  borderTop: "1pt solid " + line,
                  fontSize: 9,
                },
              ]}
            >
              <View style={{ width: "48%" }}>
                <Text style={[s.bold, { fontSize: 10, marginBottom: 2 }]}>
                  {i + 1}. {x.name}
                </Text>
                <Text>{x.why}</Text>
              </View>
              <View style={{ width: "49%" }}>
                <Text style={s.bold}>What you get</Text>
                <Text>{x.deliver}</Text>
                {x.extras && <Text style={s.tiny}>{x.extras}</Text>}
              </View>
            </View>
          ))}
          {v.ranks.length > 0 && (
            <View style={{ marginTop: 10 }}>
              <Text style={s.head}>{v.rankTitle}</Text>
              <Text style={s.tiny}>{v.legend}</Text>
              <View style={[s.row, { marginVertical: 5 }]}>
                <Text style={[s.bold, { width: "28%", fontSize: 8 }]}>Search</Text>
                <Text style={{ width: "44%", fontSize: 8 }}>Google Maps</Text>
                <Text style={s.side}>Local</Text>
                <Text style={s.side}>Website</Text>
              </View>
              {v.ranks.map((x) => (
                <View wrap={false} key={x.query}>
                  {x.group && (
                    <Text style={[s.bold, { paddingVertical: 2, borderTop: "1pt solid " + line }]}>
                      {x.group}
                    </Text>
                  )}
                  <View
                    style={[
                      s.row,
                      {
                        minHeight: x.position && x.at - x.from < 7 ? 30 : short ? 28 : 20,
                        paddingVertical: 1,
                      },
                    ]}
                  >
                    <View style={{ width: "28%" }}>
                      <Text style={{ fontSize: 8.5 }}>{x.query}</Text>
                      {x.peer && (
                        <Text style={{ color: muted, fontSize: 7 }}>
                          {x.peer} #{x.position}
                        </Text>
                      )}
                    </View>
                    <View style={{ width: "46%", paddingHorizontal: 12 }}>
                      {x.rank ? (
                        <View style={[s.rail, { width: "100%" }]}>
                          {x.position && (
                            <View
                              style={{
                                position: "absolute",
                                height: 3,
                                top: -1,
                                left: x.from + "%",
                                width: x.at - x.from + "%",
                                backgroundColor: "#fab098",
                              }}
                            />
                          )}
                          {x.position && (
                            <Text
                              style={[
                                s.point,
                                { left: x.from + "%", top: x.at - x.from < 7 ? -13 : -7 },
                              ]}
                            >
                              {x.position}
                            </Text>
                          )}
                          <Text
                            style={[
                              s.point,
                              {
                                left: x.at + "%",
                                top: x.position && x.at - x.from < 7 ? -1 : -7,
                                backgroundColor: x.rank <= 3 ? green : orange,
                                borderColor: x.rank <= 3 ? green : orange,
                                color: "white",
                              },
                            ]}
                          >
                            {x.rank}
                          </Text>
                        </View>
                      ) : (
                        <Text style={{ fontSize: 8, textAlign: "center" }}>{x.maps}</Text>
                      )}
                    </View>
                    <Text style={s.side}>{x.local}</Text>
                    <Text style={s.side}>{x.web}</Text>
                  </View>
                </View>
              ))}
              <Text style={[s.tiny, { marginTop: 6 }]}>{v.key}</Text>
            </View>
          )}
          {v.recent.length > 0 && (
            <View
              wrap={false}
              style={[
                s.band,
                s.row,
                {
                  marginTop: short ? 18 : 8,
                  paddingVertical: short ? 16 : 8,
                  backgroundColor: "#edf5ef",
                },
              ]}
            >
              <View style={{ width: "45%" }}>
                <Text style={s.head}>New reviews, last 90 days</Text>
                <Text style={{ fontSize: 9 }}>{v.summary}</Text>
              </View>
              <View style={{ width: "51%" }}>
                {v.recent.map((x, i) => (
                  <View key={i} style={{ marginVertical: 1 }}>
                    <View style={[s.row, { fontSize: 8 }]}>
                      <Text style={{ width: "73%" }}>{x.name}</Text>
                      <Text style={s.bold}>{x.label}</Text>
                    </View>
                    <View style={{ backgroundColor: line, marginTop: 2 }}>
                      <View
                        style={{
                          backgroundColor:
                            x.tone === "peer" ? muted : x.tone === "behind" ? orange : green,
                          height: 5,
                          width: x.width + "%",
                        }}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}
          {footer}
        </Page>
      )}
    </Document>
  );
}
