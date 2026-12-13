export const NEA_MAINTENANCE_URL = "https://nea.org.np/en/maintenance";
export const NEA_OFFICE_DIRECTORY_URL = "https://nea.org.np/en/contact-information-of-dcs";

export const NEA_OFFICE_PAGES = [
  { id: 286, province: "Koshi Province" },
  { id: 287, province: "Madhesh Province" },
  { id: 288, province: "Bagmati Province" },
  { id: 289, province: "Bagmati Province" },
  { id: 290, province: "Lumbini Province" },
  { id: 291, province: "Lumbini Province" },
  { id: 292, province: "Gandaki Province" },
  { id: 293, province: "Sudurpashchim Province" },
  { id: 294, province: "Karnali Province" },
];

function decodeHtml(value) {
  return String(value)
    .replace(/&#x([a-f\d]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'");
}

function cleanHtml(value) {
  const text = String(value).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ");
  return decodeHtml(decodeHtml(text)).replace(/\s+/g, " ").trim();
}

function getTables(html) {
  return [...String(html).matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(table => {
    const rows = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row => {
      const cells = [...row[1].matchAll(/<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(cell => ({
        html: cell[2],
        text: cleanHtml(cell[2]),
      }));
      return cells.length ? cells : null;
    }).filter(Boolean);
    return rows;
  });
}

function headerIndexes(rows, required) {
  const headerRow = rows.find(row => {
    const headers = row.map(cell => cell.text.toLowerCase().replace(/[.\s]+/g, " ").trim());
    return required.every(name => headers.includes(name));
  });
  if (!headerRow) return null;
  const indexes = {};
  headerRow.forEach((cell, index) => {
    indexes[cell.text.toLowerCase().replace(/[.\s]+/g, " ").trim()] = index;
  });
  return { headerRow, indexes };
}

function cellValue(row, indexes, key) {
  const index = indexes[key];
  return index == null ? "" : row[index]?.text || "";
}

function nepalTime(value) {
  const match = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const [, date, time, seconds = "00"] = match;
  const utcCandidate = Date.parse(`${date}T${time}:${seconds}+05:45`);
  return Number.isFinite(utcCandidate) ? `${date}T${time}:${seconds}+05:45` : null;
}

function officialDocumentUrl(cellHtml) {
  const href = cellHtml.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
  if (!href) return null;
  try {
    const url = new URL(href, "https://nea.org.np");
    return url.protocol === "https:" && url.hostname === "nea.org.np" ? url.href : null;
  } catch {
    return null;
  }
}

export function parseNeaMaintenanceHtml(html) {
  const rows = getTables(html).find(table => headerIndexes(table, [
    "province", "dcs name", "feeder name", "area", "from", "to", "details", "published date",
  ]));
  const headers = rows && headerIndexes(rows, [
    "province", "dcs name", "feeder name", "area", "from", "to", "details", "published date",
  ]);
  if (!rows || !headers) throw new Error("The NEA maintenance page did not contain its expected schedule table.");

  return rows.slice(rows.indexOf(headers.headerRow) + 1).map(row => {
    const startText = cellValue(row, headers.indexes, "from");
    const endText = cellValue(row, headers.indexes, "to");
    return {
      province: cellValue(row, headers.indexes, "province"),
      distributionCenter: cellValue(row, headers.indexes, "dcs name"),
      feeder: cellValue(row, headers.indexes, "feeder name"),
      affectedArea: cellValue(row, headers.indexes, "area"),
      scheduledStart: nepalTime(startText),
      scheduledStartLabel: startText || null,
      scheduledEnd: nepalTime(endText),
      scheduledEndLabel: endText || null,
      details: cellValue(row, headers.indexes, "details") || null,
      publishedDate: cellValue(row, headers.indexes, "published date") || null,
      noticeUrl: officialDocumentUrl(row[headers.indexes.file]?.html || ""),
    };
  }).filter(item => item.distributionCenter || item.affectedArea);
}

export function parseNeaOfficeHtml(html, province) {
  const rows = getTables(html).find(table => headerIndexes(table, [
    "office name", "office chief name", "number", "mail address",
  ]));
  const headers = rows && headerIndexes(rows, [
    "office name", "office chief name", "number", "mail address",
  ]);
  if (!rows || !headers) throw new Error("The NEA contact page did not contain its expected office table.");

  return rows.slice(rows.indexOf(headers.headerRow) + 1).map(row => {
    const officeName = cellValue(row, headers.indexes, "office name");
    const phone = cellValue(row, headers.indexes, "number");
    const email = cellValue(row, headers.indexes, "mail address").toLowerCase();
    return {
      officeName,
      province,
      phone: /^[+()\d\s.,;/\-]+$/.test(phone) && /\d{3}/.test(phone) ? phone : null,
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
      streetAddress: null,
      district: null,
    };
  }).filter(office => office.officeName);
}
