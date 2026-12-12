export interface CslAuthor {
  family?: string;
  given?: string;
  literal?: string;
}

export interface CslJsonItem {
  id: string;
  type: string;
  title: string;
  author?: CslAuthor[];
  "container-title"?: string;
  issued?: { "date-parts": number[][] };
  DOI?: string;
  URL?: string;
  page?: string;
  volume?: string;
  issue?: string;
  publisher?: string;
  "publisher-place"?: string;
  ISBN?: string;
  ISSN?: string;
}

const TYPE_MAP: Record<string, string> = {
  journalArticle: "article-journal",
  book: "book",
  bookSection: "chapter",
  conferencePaper: "paper-conference",
  thesis: "thesis",
  report: "report",
  webpage: "webpage",
};

/** RFC 4180 rows: quoted fields may hold commas, quotes and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (quoted) {
      if (ch === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      // CRLF: the newline follows.
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function slugPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/**
 * Zotero CSV export to CSL-JSON. The id is the first author's family name
 * plus the year, suffixed a, b, ... on collision.
 */
export function zoteroCsvToCslJson(csv: string): CslJsonItem[] {
  const rows = parseCsv(csv).filter((row) => row.some((cell) => cell.trim()));
  if (rows.length === 0) return [];
  const headers = rows[0].map((header) => header.trim());
  const get = (row: string[], name: string): string => {
    const index = headers.indexOf(name);
    return index < 0 ? "" : (row[index] ?? "").trim();
  };
  const items: CslJsonItem[] = [];
  const used = new Set<string>();
  for (const row of rows.slice(1)) {
    const title = get(row, "Title");
    if (!title) continue;
    const author: CslAuthor[] = get(row, "Author")
      .split(";")
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => {
        const [family, given] = name.split(",").map((part) => part.trim());
        return given ? { family, given } : { family: name };
      });
    const year =
      get(row, "Publication Year") || /(\d{4})/.exec(get(row, "Date"))?.[1] || "";
    const base = `${slugPart(author[0]?.family ?? "anon")}${year}`;
    let id = base;
    let suffix = 97;
    while (used.has(id)) {
      id = base + String.fromCharCode(suffix);
      suffix += 1;
    }
    used.add(id);

    const item: CslJsonItem = {
      id,
      type: TYPE_MAP[get(row, "Item Type")] ?? get(row, "Item Type"),
      title,
    };
    if (author.length) item.author = author;
    const container = get(row, "Publication Title");
    if (container) item["container-title"] = container;
    if (year) item.issued = { "date-parts": [[Number(year)]] };
    if (get(row, "DOI")) item.DOI = get(row, "DOI");
    if (get(row, "Url")) item.URL = get(row, "Url");
    if (get(row, "Pages")) item.page = get(row, "Pages");
    if (get(row, "Volume")) item.volume = get(row, "Volume");
    if (get(row, "Issue")) item.issue = get(row, "Issue");
    if (get(row, "Publisher")) item.publisher = get(row, "Publisher");
    if (get(row, "Place")) item["publisher-place"] = get(row, "Place");
    if (get(row, "ISBN")) item.ISBN = get(row, "ISBN");
    if (get(row, "ISSN")) item.ISSN = get(row, "ISSN");
    items.push(item);
  }
  return items;
}
