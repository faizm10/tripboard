// @vitest-environment node
import { describe, expect, it } from "vitest";
import { bookingFileKind, bookingFileText, calendarText } from "./booking-files";

describe("bookingFileKind", () => {
  it("recognises PDFs, calendars and text by type or name", () => {
    expect(bookingFileKind("ticket.PDF", "")).toBe("pdf");
    expect(bookingFileKind("x", "application/pdf")).toBe("pdf");
    expect(bookingFileKind("invite.ics", "application/octet-stream")).toBe("calendar");
    expect(bookingFileKind("mail.eml", "")).toBe("text");
    expect(bookingFileKind("photo.jpg", "image/jpeg")).toBeNull();
  });
});

describe("calendarText", () => {
  it("unfolds lines and keeps the booking fields", () => {
    const ics = "BEGIN:VCALENDAR\r\nPRODID:-//Airline//EN\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Flight AC 856 Toronto\r\n  to London\r\nDTSTART;TZID=America/Toronto:20260501T183000\r\nLOCATION:Toronto Pearson\\, Terminal 1\r\nEND:VEVENT\r\nEND:VCALENDAR";
    const text = calendarText(ics);
    expect(text).toContain("SUMMARY:Flight AC 856 Toronto to London");
    expect(text).toContain("DTSTART;TZID=America/Toronto:20260501T183000");
    expect(text).toContain("LOCATION:Toronto Pearson, Terminal 1");
    expect(text).not.toContain("PRODID");
    expect(text).not.toContain("UID");
  });

  it("decodes calendar and text files", async () => {
    expect(await bookingFileText(new TextEncoder().encode("BEGIN:VEVENT\nSUMMARY:Eurostar 9014\nEND:VEVENT"), "calendar")).toBe("--- Event ---\nSUMMARY:Eurostar 9014");
    expect(await bookingFileText(new TextEncoder().encode("Booking ref AB12CD"), "text")).toBe("Booking ref AB12CD");
  });
});

/** A one-page PDF with a single line of Helvetica text, built by hand so the test needs no fixture file. */
function tinyPdf(line: string) {
  const content = `BT /F1 18 Tf 72 720 Td (${line}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

describe("PDF booking files", () => {
  it("reads the text out of a PDF", async () => {
    expect(await bookingFileText(tinyPdf("Air Canada AC 856 booking AB12CD"), "pdf")).toBe("Air Canada AC 856 booking AB12CD");
  });
});
