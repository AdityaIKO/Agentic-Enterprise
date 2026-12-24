export const usd = (x: number) => "USD " + Math.round(x).toLocaleString("en-US");
export const kg = (x: number) => Math.round(x).toLocaleString("en-US") + " kg";
/** Dates as a person reads them, in the time zone the app runs in (Jakarta by default). */
export const when = (iso?: string): string => { if (!iso) return "-"; const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
export const dayOf = (iso?: string): string => { if (!iso) return "-"; const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso); return isNaN(+d) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); };
