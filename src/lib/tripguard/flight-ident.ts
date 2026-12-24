/**
 * Turns what people type ("KE 74", "ac0856", airline "AC" + "856") into an IATA flight designator
 * a status provider understands, or null when it can't be worked out.
 */
export function flightIdent(airline: string, flightNumber: string): string | null {
  const number = flightNumber.toUpperCase().replace(/[\s-]+/g, "");
  const full = /^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(number);
  if (full && /[A-Z]/.test(full[1])) return `${full[1]}${full[2].replace(/^0+(?=\d)/, "")}`;
  const code = airline.toUpperCase().trim();
  const digits = /^(\d{1,4}[A-Z]?)$/.exec(number);
  if (digits && /^[A-Z0-9]{2}$/.test(code) && /[A-Z]/.test(code)) return `${code}${digits[1].replace(/^0+(?=\d)/, "")}`;
  return null;
}
