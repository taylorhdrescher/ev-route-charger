const COORDS_RE = /^(-?\d{1,3}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/;

function parseNumber(value) {
  const n = parseFloat(String(value).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function toCoords(lat, lng) {
  if (lat == null || lng == null) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export function parseCoords(text) {
  const input = String(text == null ? "" : text).trim();
  if (!input) return null;

  if (input.includes(";")) {
    const parts = input.split(";").map((part) => part.trim()).filter(Boolean);
    if (parts.length !== 2) return null;
    return toCoords(parseNumber(parts[0]), parseNumber(parts[1]));
  }

  const match = input.match(COORDS_RE);
  if (!match) return null;
  return toCoords(parseNumber(match[1]), parseNumber(match[2]));
}
