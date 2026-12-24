export const MAX_BOOKING_FILE_BYTES = 4 * 1024 * 1024;

export type BookingFileKind = "pdf" | "calendar" | "text";

/** What kind of booking file this is, from its type or name; null for anything Tripboard can't read. */
export function bookingFileKind(name: string, type: string): BookingFileKind | null {
  if (type === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
  if (/calendar/i.test(type) || /\.(ics|ical|ifb)$/i.test(name)) return "calendar";
  if (type.startsWith("text/") || /\.(txt|eml)$/i.test(name)) return "text";
  return null;
}

/** Unfolds an iCalendar file into readable "SUMMARY: …" lines, keeping only the fields that describe bookings. */
export function calendarText(ics: string) {
  const unfolded = ics.replace(/\r?\n[ \t]/g, "");
  const keep = /^(SUMMARY|DESCRIPTION|LOCATION|DTSTART|DTEND|ORGANIZER|BEGIN:VEVENT|END:VEVENT)/;
  return unfolded
    .split(/\r?\n/)
    .filter((line) => keep.test(line))
    .map((line) => line.replace(/^BEGIN:VEVENT$/, "--- Event ---").replace(/^END:VEVENT$/, "").replace(/\\n/g, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";"))
    .filter(Boolean)
    .join("\n")
    .slice(0, 20_000);
}

/** Text out of an uploaded booking file. PDFs are read page by page; scanned PDFs have no text to read. */
export async function bookingFileText(bytes: Uint8Array, kind: BookingFileKind) {
  if (kind === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: true });
    return text.replace(/[ \t]+/g, " ").trim().slice(0, 20_000);
  }
  const decoded = new TextDecoder().decode(bytes);
  return (kind === "calendar" ? calendarText(decoded) : decoded).slice(0, 20_000);
}
