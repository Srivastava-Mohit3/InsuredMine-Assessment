const COLUMNS = [
  "agent",
  "userType",
  "policy_mode",
  "producer",
  "policy_number",
  "premium_amount_written",
  "premium_amount",
  "policy_type",
  "company_name",
  "category_name",
  "policy_start_date",
  "policy_end_date",
  "csr",
  "account_name",
  "email",
  "gender",
  "firstname",
  "city",
  "account_type",
  "phone",
  "address",
  "state",
  "zip",
  "dob",
];

const norm = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const clean = (value) => {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") {
    const text = value.trim();
    return text === "" ? null : text;
  }
  return value;
};

const toDate = (value) => {
  if (value === null || value === undefined || value === "") return null;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(
      Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()),
    );
  }

  if (typeof value === "number" && value > 0) {
    const ms = Math.round((value - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return Number.isNaN(d.getTime())
      ? null
      : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }

  const text = String(value).trim();
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (match) return new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));

  match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  if (match) return new Date(Date.UTC(+match[3], +match[1] - 1, +match[2]));

  return null;
};

const toNumber = (value) => {
  const text = clean(value);
  if (text === null) return null;
  const num = Number(String(text).replace(/,/g, ""));
  return Number.isNaN(num) ? null : num;
};

const toText = (value) => {
  const text = clean(value);
  return text === null ? null : String(text);
};

const DATE_FIELDS = new Set(["policy_start_date", "policy_end_date", "dob"]);
const NUMBER_FIELDS = new Set(["premium_amount_written", "premium_amount"]);

export default function normalizeRows(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return [];

  const headerIndex = new Map();
  rows[0].forEach((cell, index) => headerIndex.set(norm(cell), index));

  const result = [];
  for (let i = 1; i < rows.length; i++) {
    const raw = rows[i];
    if (!Array.isArray(raw) || raw.every((cell) => clean(cell) === null))
      continue;

    const row = {};
    for (const column of COLUMNS) {
      const index = headerIndex.get(norm(column));
      const value = index === undefined ? null : raw[index];
      if (DATE_FIELDS.has(column)) row[column] = toDate(value);
      else if (NUMBER_FIELDS.has(column)) row[column] = toNumber(value);
      else row[column] = toText(value);
    }
    result.push(row);
  }
  return result;
}
