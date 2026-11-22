// Display times in Indian Standard Time with an explicit label, whatever the viewer's clock.
export function istTime(iso: string, seconds = false): string {
  const t = new Date(iso).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" } : {}),
    hour12: false,
  });
  return `${t} IST`;
}
