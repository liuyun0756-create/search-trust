import {actionAdviceFields} from "@/lib/report-capability/action-advice-fields";
import {clientPossibleReasons} from "@/lib/report-capability/possible-reasons";
import {clientLandingComparison} from "@/lib/report-capability/landing-page-comparison";
import {GBP_LABELS,clientGbpComparison} from "@/lib/report-capability/gbp-comparison";
import {clientKeywordVisibility} from "@/lib/report-capability/keyword-visibility";
import {clientActions} from "@/lib/report-capability/action-visibility";
import {PresentationPDF} from "./PresentationPDF";
import React from "react";
import { Document, Image, Page, StyleSheet, Text, View, Svg, Path } from "@react-pdf/renderer";
import type { ApprovedCapabilityDelivery } from "@/lib/report-capability/delivery";
import type { EffectiveBranding } from "@/lib/report-pdf/branding";
import { assertCapabilityPdfText } from "@/lib/report-pdf/capability-fonts";
import { evidenceFieldLabel, evidenceValue, readerLimits, readerTarget, readerDate, readerScope, evidenceSourceLabel, evidenceScopes, findingLabels, readerFinding, contactCheckLabel } from "@/lib/report-capability/reader-copy";

const styles = StyleSheet.create({
  page: { padding: 38, paddingBottom: 72, fontFamily: "CapabilitySans", fontSize: 9, color: "#213D32", lineHeight: 1.5 },
  heading: { fontFamily: "CapabilitySansBold", fontSize: 24, lineHeight: 1.2, marginBottom: 16 },
  section: { fontFamily: "CapabilitySansBold", fontSize: 15, lineHeight: 1.25, marginTop: 18, marginBottom: 10 },
  kicker: { fontFamily: "CapabilitySansBold", color: "#5C805E", fontSize: 7, letterSpacing: 1.2, marginBottom: 9 },
  body: { marginBottom: 8 },
  meta: { color: "#66796D", fontSize: 7.5, marginBottom: 6 },
  card: { padding: 14, backgroundColor: "#F1F6EF", borderRadius: 8, marginBottom: 14 },
  evidenceCard: { paddingHorizontal: 14, paddingTop: 14, backgroundColor: "#F1F6EF", borderRadius: 8, marginBottom: 14 },
  title: { fontFamily: "CapabilitySansBold", fontSize: 11, lineHeight: 1.35, marginBottom: 8 },
  row: { paddingTop: 8, marginTop: 8 },
  note: { borderLeftWidth: 2, borderLeftColor: "#82A96D", paddingLeft: 10, marginTop: 8, marginBottom: 10 },
  brand: { marginBottom: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  logo: { width: 85, height: 34, objectFit: "contain" },
  footer: { position: "absolute", top: 790, left: 38, right: 38, borderTopWidth: 0.5, borderTopColor: "#DDE6DB", paddingTop: 7, fontSize: 7, color: "#66796D", flexDirection: "row", justifyContent: "space-between" },
});

// Keep typography substitutions separate from evidence/projection content.
function clean(value: string) {
  const text = value.replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"').replace(/\u2026/g, "...").replace(/\u2192/g, "->");
  assertCapabilityPdfText(text);
  return text;
}
function checkText(value: unknown): void {
  if (typeof value === "string") { clean(value); return; }
  if (Array.isArray(value)) { value.forEach(checkText); return; }
  if (value && typeof value === "object") Object.values(value).forEach(checkText);
}
function Copy({ children, style = styles.body }: { children: string; style?: (typeof styles)[keyof typeof styles] }) {
  return <Text style={style} minPresenceAhead={style === styles.title || style === styles.section ? 48 : 0}>{clean(children)}</Text>;
}
function Footer({ delivery, note }: { delivery: ApprovedCapabilityDelivery; note?: string | null }) {
  return <View fixed style={styles.footer}><Text style={{ width: 450 }}>{clean(note || `SearchTrust | Approved revision ${delivery.revision}`)}</Text><Text style={{ width: 45, textAlign: "right" }} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} /></View>;
}

/** Pure renderer of one approved projection. No report rewording or fetching. */
export function CapabilityReportPDFDocument({ delivery, branding }: { delivery: ApprovedCapabilityDelivery; branding?: EffectiveBranding }) {
  if(delivery.presentation)return PresentationPDF(delivery.presentation);
  const d = {...delivery.document,actions:clientActions(delivery.document.actions)};
  const reasons=d.possibleReasons ? clientPossibleReasons(d.possibleReasons) : undefined;
  const landing=d.landingPageComparison ? clientLandingComparison(d.landingPageComparison) : undefined;
  const gbp=d.gbpComparison ? clientGbpComparison(d.gbpComparison) : undefined;
  const keywords=d.keywordVisibility ? clientKeywordVisibility(d.keywordVisibility) : undefined;
  const brand = branding?.enabled ? branding : undefined;
  if (brand?.agencyLogoData && (brand.agencyLogoData.length > 1_500_000 || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/i.test(brand.agencyLogoData))) throw new Error("CAPABILITY_PDF_LOGO_INVALID");
  if (d.customerOverview) {
    const overview = d.customerOverview;
    checkText(overview);
    checkText([brand?.agencyName, brand?.footerNote]);
    return <Document title={clean(overview.title)} author={clean(brand?.agencyName || "SearchTrust")}>
      <Page size="A4" style={styles.page} wrap>
        {brand?.agencyLogoData ? <Image src={brand.agencyLogoData} style={styles.logo}/> : null}
        <Copy style={styles.heading}>{overview.title}</Copy>
        {overview.lead && <Copy>{overview.lead}</Copy>}
        {overview.issues.length > 0 && <View>
          <Copy style={styles.section}>Priority issues</Copy>
          {overview.issues.map(issue => <View key={issue.title} style={styles.card} wrap={false}>
            <Copy style={styles.title}>{issue.title}</Copy>
            <Copy>{issue.problem}</Copy><Copy>{issue.importance}</Copy><Copy>{issue.remedy}</Copy>
          </View>)}
        </View>}
        {!!overview.positions?.length && <View>
          <Copy style={styles.section}>Your position in search</Copy>
          {overview.localEdge && <Copy>{overview.localEdge}</Copy>}
          {overview.positions.map(row => <View key={row.query} wrap={false}>
            <Copy style={styles.title}>{row.query}</Copy>
            <Copy>{`Local results: ${row.local}${row.edge ? " · Just outside the top three" : ""} | Google Maps: ${row.maps} | Organic search: ${row.organic}`}</Copy>
            {row.pageOne && <Copy>{`Also on page one: ${row.pageOne}`}</Copy>}
          </View>)}
        </View>}
        {!!overview.strengths?.length && <View>
          <Copy style={styles.section}>What’s working</Copy>
          {overview.strengths.map(strength => <Copy key={strength}>{strength}</Copy>)}
        </View>}
        {overview.comparison && <View>
          <Copy style={styles.section}>Business comparison</Copy>
          {overview.profileScope && <Copy>{overview.profileScope}</Copy>}
          {[{label:"Measure", values:overview.comparison.businesses}, ...overview.comparison.rows].map(row =>
            <View key={row.label} wrap={false} style={{flexDirection:"row", borderBottomWidth:0.5, borderBottomColor:"#DDE6DB"}}>
              <Text style={{flex:1, padding:4, fontFamily:"CapabilitySansBold"}}>{clean(row.label)}</Text>
              {row.values.map((value, index) => <Text key={index} style={{flex:1, padding:4}}>{clean(value)}</Text>)}
            </View>
          )}
        </View>}
        {overview.nextSteps.length > 0 && <View>
          <Copy style={styles.section}>Next steps</Copy>
          {overview.nextSteps.map(step => <Copy key={step}>{step}</Copy>)}
        </View>}
        <Footer delivery={delivery} note={brand?.footerNote}/>
      </Page>
    </Document>;
  }
  checkText(delivery);
  checkText([brand?.agencyName, brand?.clientName, brand?.footerNote]);
  const evidence = new Map(d.evidence.map((item) => [item.id, item]));
  const reportLabel = delivery.reportType === "prospect" ? "Prospect Evidence Report" : "Verified Action Plan";
  return <Document title={clean(d.title)} author={clean(brand?.agencyName || "SearchTrust")} subject={`${reportLabel} - approved revision ${delivery.revision}`}>
    <Page size="A4" style={styles.page} wrap>
      <View style={styles.brand}><Copy style={styles.kicker}>SEARCHTRUST / CLIENT DELIVERY</Copy>{brand?.agencyLogoData ? <Image src={brand.agencyLogoData} style={styles.logo} /> : null}</View>
      <Copy style={styles.meta}>{`${reportLabel} | Report version ${delivery.reportVersion} | Approved revision ${delivery.revision}`}</Copy>
      {!d.hideSourceIdentifiers ? <Copy style={styles.meta}>{`Source report ${delivery.reportId} | Approved revision ${delivery.revisionId} | ${delivery.contentChecksum}`}</Copy> : null}
      <Copy style={styles.heading}>{d.title}</Copy>
      {brand?.agencyName ? <Copy style={styles.meta}>{`Prepared by ${brand.agencyName}`}</Copy> : null}
      {brand?.clientName ? <Copy style={styles.meta}>{`Prepared for ${brand.clientName}`}</Copy> : null}
      <Copy style={styles.meta}>{`${delivery.siteUrl} | ${delivery.market} | Evaluated ${delivery.evaluatedAt}`}</Copy>
      <View style={styles.card}><Copy style={styles.kicker}>THE DECISION</Copy><Copy>{d.summary}</Copy></View>
      <Copy style={styles.section}>{d.actions.length ? "Proposed work, in order" : "No action proposed"}</Copy>
      {d.actions.length ? d.actions.map((action) => <View key={action.id} style={styles.row} wrap={false}>
        <Copy style={styles.title}>{`${String(action.sequence).padStart(2, "0")} / ${action.title}`}</Copy>
        <Copy style={styles.meta}>{readerTarget(action.target)}</Copy>
      </View>) : <Copy>The eligible evidence supports a diagnosis, not a proposed change. Review the recorded observations and unresolved checks before deciding what to investigate next.</Copy>}
      {d.clientNote ? <View style={styles.note}><Copy style={styles.title}>Note from your SEO</Copy><Copy>{d.clientNote}</Copy></View> : null}
      <Footer delivery={delivery} note={brand?.footerNote} />
    </Page>
    <Page size="A4" style={styles.page} wrap>
      <Copy style={styles.kicker}>CHECKED EVIDENCE</Copy><Copy style={styles.heading}>The basis for the decision</Copy>
      {d.localEntityCoverage ? <View>
        <Copy style={styles.section}>Target city coverage</Copy>
        <Copy>{[d.localEntityCoverage.city, d.localEntityCoverage.status].filter(Boolean).join(" · ")}</Copy>
        <Copy>{d.localEntityCoverage.limit}</Copy>
        <Copy>{d.localEntityCoverage.scope}</Copy>
        {d.localEntityCoverage.observations.map(row => <Copy key={row.position}>{row.position + ": " + row.quote}</Copy>)}
      </View> : null}
      {reasons ? <View><Copy style={styles.section}>Possible contributing factors</Copy>{reasons.items.length ? reasons.items.map((item,i)=><Copy key={i}>{item.text}</Copy>) : <Copy>Not assessed</Copy>}</View> : null}
      {landing ? <View><Copy style={styles.section}>Landing page comparison</Copy><Copy>{landing.cityLimit}</Copy>{landing.rows.map((row,i)=><View key={i}><Copy style={styles.section}>{row.name}</Copy><Copy>{row.scope}</Copy><Copy>{row.pageTypes.map(p=>p.label+": "+p.count).join("; ")}</Copy>{row.metrics.map(m=><Copy key={m.key}>{m.label+": "+m.text}</Copy>)}{row.sources.map(url=><Copy key={url}>{url}</Copy>)}</View>)}{landing.comparisons.map(c=><Copy key={c.metric}>{c.label+" — Inference: "+c.text}</Copy>)}</View> : null}
      {gbp ? <View><Copy style={styles.section}>Google Business Profile comparison</Copy><Copy>Saved profile observations and bounded review samples.</Copy>{gbp.rows.map((row,i)=><View key={i}><Copy style={styles.section}>{row.name+(row.subject==='customer'?' · Customer':'')}</Copy>{row.metrics.map(metric=><Copy key={metric.key}>{`${metric.label}: ${metric.text}${metric.sampledAt?` (Sampled ${metric.sampledAt})`:''}`}</Copy>)}</View>)}{gbp.differences.map(d=><Copy key={d.metric}>{`${GBP_LABELS[d.metric]}: ${d.text}`}</Copy>)}</View> : null}
      {keywords ? <View style={styles.evidenceCard}>
        <Copy style={styles.title}>Target keyword visibility</Copy>
        <Copy>{`Map Pack visibility: ${keywords.localPack.label} ${keywords.localPack.coverage}`}</Copy>
        <Copy>{`Organic visibility: ${keywords.organic.label} ${keywords.organic.coverage}`}</Copy>
        {keywords.rows.map(row=><View key={row.query} style={styles.row} wrap={false}>
          <Copy style={styles.title}>{row.query}</Copy>
          <Copy>{`Map Pack: ${row.localPack.text}`}</Copy><Copy>{`Organic first page: ${row.organic.text}`}</Copy>
        </View>)}
      </View> : null}
      {d.contactChecks?.length ? <View style={styles.evidenceCard}>
        <Copy style={styles.title}>Business details check</Copy>
        {d.contactChecks.map(check=><Copy key={check.field}>{contactCheckLabel(check)}</Copy>)}
      </View> : null}
      {d.findings.map((finding) => { const labels=findingLabels(finding), copy=readerFinding(finding); return <View key={finding.id} style={styles.evidenceCard}>
        <View wrap={finding.target.length + finding.observed_fact.length > 600}>
          <Copy style={styles.title}>{readerTarget(finding.target)}</Copy><Copy>{copy.observed_fact}</Copy>
        </View>
        <Copy style={styles.meta}>{`${labels.kind} | ${labels.status}`}</Copy>
        {finding.coverage?.length ? <View style={{marginBottom:8}}>
          <Copy style={styles.meta}>Coverage for this finding</Copy>
          {finding.coverage.map(c=><View key={c.source} style={{flexDirection:"row",alignItems:"center",gap:5}}>
            <Svg width={8} height={8} viewBox="0 0 10 10"><Path d={c.checked ? "M1 5 L4 8 L9 1" : "M2 2 L8 8 M8 2 L2 8"} stroke="#315a41" strokeWidth={1.5} fill="none"/></Svg>
            <Copy style={styles.meta}>{`${evidenceSourceLabel(c.source)} · ${c.checked ? "Checked" : "Not checked"}`}</Copy>
          </View>)}
        </View> : <Copy style={styles.meta}>Coverage: Unlabelled</Copy>}
        <Copy>{copy.judgment}</Copy><Copy>{copy.impact_path}</Copy>
        <Copy style={styles.meta}>{`${readerScope(finding.comparison_scope)} | ${readerDate(finding.observed_at)}`}</Copy>
        {finding.evidence_ids.map((id) => { const item = evidence.get(id)!; return <View key={id} style={styles.row} wrap={item.object.length + item.field_path.length + String(item.value).length > 1000}>
          <Copy style={styles.meta}>{`${evidenceSourceLabel(item.source_kind)} | ${evidenceFieldLabel(item.field_path)} | ${item.object}`}</Copy>
          <Copy>{`${evidenceValue(item.value)}${item.unit ? ` ${item.unit}` : ""}`}</Copy>
          <Copy style={styles.meta}>{`${readerDate(item.observed_at)}`}</Copy>
        </View>; })}
        {evidenceScopes(finding.evidence_ids.map(id => evidence.get(id)!)).map(scope => <Copy key={scope} style={styles.meta}>{scope}</Copy>)}
        {readerLimits(finding.limitations).map((limit, index) => <Copy key={index} style={styles.meta}>{`Limit: ${limit}`}</Copy>)}
      </View>; })}
      <Footer delivery={delivery} note={brand?.footerNote} />
    </Page>
    {d.actions.map((action) => <Page key={action.id} size="A4" style={styles.page} wrap>
      <Copy style={styles.kicker}>{`ACTION ${String(action.sequence).padStart(2, "0")}`}</Copy>
      <Copy style={styles.heading}>{action.title}</Copy><Copy style={styles.meta}>{`Target: ${readerTarget(action.target)}`}</Copy>
      {action.advice ? <>
        {actionAdviceFields(action.advice).map(([label, lines]) => <View key={label} style={styles.row}>
          <Copy style={styles.title}>{label}</Copy>
          {lines.map((line, index) => <Copy key={index}>{line}</Copy>)}
        </View>)}
        {action.advice.example ? <View style={styles.card}>
          <Copy style={styles.title}>Example copy</Copy><Copy>{action.advice.example}</Copy>
        </View> : null}
        {action.advice.reference ? <View style={styles.card}>
          <Copy style={styles.title}>Quote from your website</Copy>
          <Copy>{action.advice.reference.text}</Copy><Copy>{action.advice.reference.url}</Copy>
        </View> : null}
      </> : <>
      {action.whyNow ? <View style={styles.card}>
        <Copy style={styles.title}>{action.whyNow.candidateSelection ? "Advisor-selected action" : action.whyNow.deliveryChanged ? `System recommendation - original position ${action.whyNow.systemPosition}` : "Why now"}</Copy>
        <Copy>{action.whyNow.explanation}</Copy>
        {action.whyNow.deliveryChanged ? <Copy>{`The delivery plan was edited. This rationale describes the original recommendation: ${action.whyNow.systemTitle} | ${readerTarget(action.whyNow.systemTarget)}`}</Copy> : null}
        <Copy>{`Prerequisites: ${action.whyNow.prerequisites.join("; ") || "No explicit prerequisite action recorded."}`}</Copy>
        <Copy>{`Business relevance: ${action.whyNow.business}`}</Copy><Copy>{`Evidence: ${action.whyNow.evidence}`}</Copy>
        <Copy>{`Execution conditions: ${action.whyNow.execution}`}</Copy>
        {action.whyNow.impactPaths.map((path,i) => <Copy key={`impact-${i}`}>{`Potential impact path: ${path}`}</Copy>)}
        {[...new Set(action.whyNow.comparisonScopes.map(readerTarget))].map((scope,i) => <Copy key={`scope-${i}`} style={styles.meta}>{`Checked scope: ${scope}`}</Copy>)}
        {action.whyNow.limits.map((limit,i) => <Copy key={`limit-${i}`} style={styles.meta}>{limit}</Copy>)}
      </View> : null}
      <Copy style={styles.section}>Execution steps</Copy>{action.steps.map((step, i) => <Copy key={i}>{`${i + 1}. ${readerTarget(step)}`}</Copy>)}
      <Copy style={styles.section}>Completion checks</Copy>{action.completion.map((item, i) => <Copy key={i}>{`- ${item}`}</Copy>)}
      <Copy style={styles.section}>Review basis</Copy><Copy>{action.review}</Copy>
      </>}
      {action.materials.map((material) => <View key={material.id} style={styles.card} wrap={material.body.length + material.target.length >= 1500}>
        <Copy style={styles.title}>{material.title}</Copy>
        <Copy style={styles.kicker}>{material.readiness === "requires_confirmation" ? "CONFIRM BEFORE PUBLISHING" : material.readiness === "ready_to_use" ? "READY FOR YOUR REVIEW" : "EXECUTION INSTRUCTIONS"}</Copy>
        <Copy style={styles.meta}>{`Material target: ${readerTarget(material.target)}`}</Copy><Copy>{material.body}</Copy>
        {material.confirmation_items.map((item, i) => <Copy key={i}>{`Confirm: ${item}`}</Copy>)}
      </View>)}
      <Footer delivery={delivery} note={brand?.footerNote} />
    </Page>)}
    <Page size="A4" style={styles.page} wrap><Copy style={styles.kicker}>SCOPE AND LIMITS</Copy><Copy style={styles.heading}>What this report does not establish</Copy>
      {readerLimits(d.limitations, true).map((limit, index) => <Copy key={index}>{`- ${limit}`}</Copy>)}
      <Footer delivery={delivery} note={brand?.footerNote} />
    </Page>
  </Document>;
}
