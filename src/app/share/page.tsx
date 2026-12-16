import type { Metadata } from "next";

import { SharedReportEntry } from "@/components/report/v22/shared-report-entry";

export const metadata: Metadata = {
  title: { absolute: "Shared client report" }, description: "Private local SEO report",
  icons: {icon:[]}, keywords: [], alternates: null, openGraph: null, twitter: null,
  referrer: "no-referrer",
  robots: { index: false, follow: false, noarchive: true },
};

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function SharedReportPage() {
  return <SharedReportEntry />;
}
