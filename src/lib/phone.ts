/** Bengali digits (০-৯) to ASCII, so a customer can type their number in either script. */
export function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6));
}

/**
 * Bangladesh mobile number to the 11-digit local form "01XXXXXXXXX", or null when it is not valid.
 * Accepts spaces, dashes, "+880", "880", "00880", Bengali digits, and a missing leading zero.
 */
export function normalizeBdPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = toAsciiDigits(input).replace(/[\s\-().]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith("00880")) digits = digits.slice(4);
  if (digits.startsWith("880") && digits.length === 13) digits = `0${digits.slice(3)}`;
  if (digits.length === 10 && digits.startsWith("1")) digits = `0${digits}`;
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null;
}

/** "01712345678" -> "017•••••678". For screens that show a phone number back to a visitor. */
export function maskPhone(phone: string): string {
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}${"•".repeat(phone.length - 6)}${phone.slice(-3)}`;
}
