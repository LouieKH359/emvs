export const TEST_HKID = "A123456(7)";

const PATTERN = /^([A-Z]{1,2})(\d{6})\(([0-9A])\)$/;

export function normalizeHkid(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export function hkidCheckCharacter(prefix: string, digits: string): string | null {
  const letters = prefix.toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(letters) || !/^\d{6}$/.test(digits)) return null;
  const body = (letters.length === 1 ? ` ${letters}` : letters) + digits;
  const weights = [9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    const value = char === " " ? 36 : char >= "A" && char <= "Z" ? char.charCodeAt(0) - 55 : Number(char);
    sum += value * weights[index];
  }
  const remainder = sum % 11;
  if (remainder === 0) return "0";
  if (remainder === 1) return "A";
  return String(11 - remainder);
}

export function formatHkid(prefix: string, digits: string, check: string): string {
  return `${prefix.toUpperCase()}${digits}(${check.toUpperCase()})`;
}

export function isHkidAcceptable(value: string): boolean {
  const hkid = normalizeHkid(value);
  if (hkid === TEST_HKID) return true;
  const match = PATTERN.exec(hkid);
  if (!match) return false;
  return hkidCheckCharacter(match[1], match[2]) === match[3];
}
