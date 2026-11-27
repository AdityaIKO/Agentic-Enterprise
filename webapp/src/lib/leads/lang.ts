/** Which language a message is in, by rules: the script first, then common words for Latin-script languages. No model, no network.
 *  Used to answer every buyer in the language they wrote in: to pick or translate the automatic first reply, and to hold back a draft
 *  that came out in another language. "und" means it cannot tell (too short, or mixed); callers then fall back to the model's reading. */

export const LANG_NAME: Record<string, string> = {
  en: "English", ar: "Arabic", fa: "Persian", ur: "Urdu", tr: "Turkish", id: "Indonesian", ms: "Malay", fr: "French", es: "Spanish", pt: "Portuguese",
  de: "German", it: "Italian", nl: "Dutch", ru: "Russian", uk: "Ukrainian", el: "Greek", he: "Hebrew", hi: "Hindi", bn: "Bengali", th: "Thai",
  vi: "Vietnamese", zh: "Chinese", ja: "Japanese", ko: "Korean", pl: "Polish", ro: "Romanian", az: "Azerbaijani", uz: "Uzbek", sw: "Swahili", und: "unknown",
};
const byName = Object.fromEntries(Object.entries(LANG_NAME).map(([k, v]) => [v.toLowerCase(), k]));
/** "Arabic", "arabic (gulf)", "ar" -> "ar". */
export function codeOf(nameOrCode?: string): string | undefined {
  if (!nameOrCode) return undefined; const t = nameOrCode.toLowerCase().trim();
  if (LANG_NAME[t]) return t; const first = t.split(/[\s(,/-]+/)[0]; return byName[t] ?? byName[first];
}

const WORDS: Record<string, string[]> = {
  en: ["the", "and", "you", "we", "need", "please", "price", "your", "for", "with", "what", "is", "are", "can", "hello", "hi", "thanks", "thank", "how", "much", "do", "have"],
  id: ["saya", "kami", "yang", "dan", "untuk", "dengan", "ini", "itu", "ada", "berapa", "harga", "mau", "bisa", "tidak", "apa", "terima", "kasih", "pak", "bu", "kak"],
  tr: ["ve", "bir", "bu", "için", "fiyat", "merhaba", "teşekkür", "ederim", "ne", "kadar", "istiyorum", "mı", "mi", "var", "nargile", "kömür", "lütfen", "bilgi"],
  fr: ["le", "la", "les", "et", "est", "pour", "nous", "vous", "bonjour", "prix", "avec", "une", "des", "merci", "je", "voudrais", "charbon"],
  es: ["el", "la", "los", "y", "es", "para", "con", "hola", "precio", "una", "por", "gracias", "quiero", "necesito", "carbón", "cuánto", "que"],
  pt: ["o", "os", "e", "é", "para", "com", "olá", "preço", "uma", "obrigado", "obrigada", "quero", "preciso", "carvão", "quanto", "não", "você"],
  de: ["der", "die", "das", "und", "ist", "für", "mit", "wir", "sie", "hallo", "preis", "bitte", "danke", "ich", "brauchen", "kohle", "nicht"],
  it: ["il", "lo", "gli", "e", "è", "per", "con", "ciao", "prezzo", "una", "grazie", "vorrei", "carbone", "quanto", "non", "siamo"],
  nl: ["de", "het", "en", "is", "voor", "met", "wij", "jullie", "hallo", "prijs", "graag", "dank", "ik", "nodig", "houtskool", "niet"],
  pl: ["i", "jest", "dla", "z", "cena", "dzień", "dobry", "proszę", "dziękuję", "węgiel", "chcemy", "nie", "jak"],
  ro: ["și", "este", "pentru", "cu", "bună", "preț", "vă", "mulțumesc", "cărbune", "dorim", "nu"],
  vi: ["và", "là", "cho", "với", "chào", "giá", "xin", "cảm", "ơn", "chúng", "tôi", "than", "không"],
  sw: ["na", "ni", "kwa", "habari", "bei", "asante", "tunahitaji", "mkaa", "sana"],
};

const HELLO: Record<string, string> = { hi: "en", hello: "en", hey: "en", merhaba: "tr", selam: "tr", halo: "id", hallo: "de", hola: "es", bonjour: "fr", salut: "fr", ciao: "it", olá: "pt", oi: "pt", hej: "nl", cześć: "pl", habari: "sw" };
/** The language of a text, as a code from LANG_NAME. */
export function detectLang(text: string): string {
  const t = text.replace(/https?:\/\/\S+|\[[^\]]*\]|[0-9.,:;!?()"'*_+=\-/\\@#%&$€£]+/g, " ").trim();
  if (!t) return "und";
  const count = (re: RegExp) => (t.match(re) ?? []).length, letters = count(/\p{L}/gu) || 1;
  const share = (re: RegExp) => count(re) / letters;
  if (share(/[؀-ۿݐ-ݿ]/g) > 0.4) return /[پچژگک]/.test(t) && !/[ة]/.test(t) ? (/[ٹڈڑںے]/.test(t) ? "ur" : "fa") : "ar";
  if (share(/[Ѐ-ӿ]/g) > 0.4) return /[іїєґ]/i.test(t) ? "uk" : "ru";
  if (share(/[֐-׿]/g) > 0.4) return "he";
  if (share(/[Ͱ-Ͽ]/g) > 0.4) return "el";
  if (share(/[฀-๿]/g) > 0.4) return "th";
  if (share(/[ऀ-ॿ]/g) > 0.4) return "hi";
  if (share(/[ঀ-৿]/g) > 0.4) return "bn";
  if (share(/[가-힯ᄀ-ᇿ]/g) > 0.3) return "ko";
  if (share(/[぀-ヿ]/g) > 0.1) return "ja";
  if (share(/[一-鿿]/g) > 0.3) return "zh";
  const words = t.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  if (words.length < 2) return HELLO[words[0] ?? ""] ?? "und";
  const score: Record<string, number> = {};
  for (const [code, list] of Object.entries(WORDS)) { const set = new Set(list); score[code] = words.filter((w) => set.has(w)).length; }
  if (/[ğış]/.test(t)) score.tr += 2;                                          // letters only Turkish (and Azerbaijani) use
  if (/[ăâîșț]/.test(t)) score.ro += 2; if (/[ąćęłńśźż]/.test(t)) score.pl += 2; if (/[ãõç]/.test(t)) score.pt += 1; if (/[ñ¿¡]/.test(t)) score.es += 2;
  if (/[ßäöü]/.test(t) && !/[ğış]/.test(t)) score.de += 1; if (/[ơưđ]/.test(t)) score.vi += 3;
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  if (ranked[0][1] === 0 || ranked[0][1] === ranked[1][1]) return "und";
  return ranked[0][0];
}

/** The buyer's language: rules on the text first, then the model's reading, then the phone's country. */
export function buyerLang(texts: string[], modelLang?: string, country?: string): string {
  const joined = texts.slice(-3).join("\n"), r = detectLang(joined);
  if (r !== "und") return r;
  const m = codeOf(modelLang); if (m) return m;
  const C: Record<string, string> = { Turkey: "tr", "Türkiye": "tr", Indonesia: "id", Malaysia: "ms", France: "fr", Spain: "es", Mexico: "es", Brazil: "pt", Portugal: "pt", Germany: "de", Italy: "it", Netherlands: "nl", Russia: "ru", Iran: "fa", Pakistan: "ur", Greece: "el", Israel: "he", Thailand: "th", Vietnam: "vi", Poland: "pl", Romania: "ro", Azerbaijan: "az", "South Korea": "ko", Japan: "ja", China: "zh" };
  return (country && C[country]) || "und";
}
