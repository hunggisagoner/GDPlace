// Word filter for what players type: Group ID names and text objects (both are shown to everyone).
// Same service as the Wind1767/VietDuKy project. If it is slow or down the text is let through, so it can never
// stop people from playing. Set PROFANITY_FILTER=off to switch it off.
const API = "https://vector.profanity.dev";
const TIMEOUT_MS = 2500;
const MAX_CHARS = 1000; // the service takes short messages only
const verdicts = new Map(); // text -> boolean, so moving a text object does not ask again

export async function isProfane(message, fetcher = fetch) {
  const text = String(message || "").trim();
  if (!text) return false;
  if (verdicts.has(text)) return verdicts.get(text);
  try {
    const res = await fetcher(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const bad = (await res.json()).isProfanity === true;
    if (verdicts.size >= 500) verdicts.clear();
    verdicts.set(text, bad);
    return bad;
  } catch {
    return false;
  }
}

/** true when any of the texts is refused. A few are asked one by one, a big batch is joined into short messages. */
export async function anyProfane(env, texts, fetcher) {
  if (env?.PROFANITY_FILTER === "off") return false;
  let list = [...new Set(texts.filter(Boolean))];
  if (list.length > 10) {
    const joined = [""];
    for (const text of list) {
      const last = joined[joined.length - 1];
      if (last && last.length + text.length + 1 > MAX_CHARS) joined.push(text);
      else joined[joined.length - 1] = last ? `${last}\n${text}` : text;
    }
    list = joined;
  }
  return (await Promise.all(list.map((text) => isProfane(text, fetcher)))).includes(true);
}

/** the words of a text object (914, field 18 of the object string), or "" */
export function objectWords(objectString) {
  const props = objectString.split(";");
  if (props[0] !== "914" || !props[18]) return "";
  try {
    return decodeURIComponent(props[18]);
  } catch {
    return "";
  }
}
