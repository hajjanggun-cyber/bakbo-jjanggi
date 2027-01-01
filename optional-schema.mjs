// Use exactly the same schema for the first normal save and an approved restore.
export const draftSchema = `CREATE TABLE IF NOT EXISTS bakbo_drafts_v1 (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, bikjang INTEGER NOT NULL,
  rating INTEGER, moves INTEGER, unit TEXT, archived INTEGER NOT NULL DEFAULT 1,
  revision INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
export const maskSchema = "CREATE TABLE IF NOT EXISTS scanner_masks_v1(id INTEGER PRIMARY KEY, batch TEXT NOT NULL, mask TEXT NOT NULL, c TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(batch,mask))";

// Stored codes normally list squares in ascending order. Put older unordered
// records and extended headers in one fallback bucket without rewriting rows.
const unordered = Array.from({length:31}, (_,i)=>{
  const start = 3 + 3*i;
  return `(length(code)>=${start+5} AND substr(code,${start},2)>=substr(code,${start+3},2))`;
});
export const duplicateIndexKey = `CASE WHEN length(code)%3<>2 OR ${unordered.join(" OR ")} THEN '' ELSE code END`;
