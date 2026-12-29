export const usd = (x: number) => "USD " + Math.round(x).toLocaleString("en-US");
export const kg = (x: number) => Math.round(x).toLocaleString("en-US") + " kg";
/** Dates as a person reads them, in the time zone the app runs in (Jakarta by default). */
export const when = (iso?: string): string => { if (!iso) return "-"; const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
export const dayOf = (iso?: string): string => { if (!iso) return "-"; const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso); return isNaN(+d) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
/** Rupiah, written with the same thousands commas as the dollar amounts next to it. */
export const rp = (x: number) => "Rp " + Math.round(x).toLocaleString("en-US");
/** Short form for an axis: 950, 12K, 1.2M. */
export const short = (x: number) => (x >= 1e9 ? `${+(x / 1e9).toFixed(1)}B` : x >= 1e6 ? `${+(x / 1e6).toFixed(1)}M` : x >= 1e4 ? `${Math.round(x / 1e3)}K` : Math.round(x).toLocaleString("en-US"));
export const ago = (iso?: string, now = Date.now()): string => { if (!iso) return "never"; const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
