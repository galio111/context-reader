// Shared layout supplies the study panel. This document must contain no account data.
export const metadata = { robots: { index: false, follow: false } };
export default function OfflineStudyShell() {
  return <span hidden data-offline-study-shell="1" />;
}
