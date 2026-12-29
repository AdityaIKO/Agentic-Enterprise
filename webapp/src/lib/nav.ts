/** The menu, in the order of a working day. Shared by the side menu, the phone bar and the quick search. */
export interface NavItem { href: string; name: string; icon: string; words: string; badge?: "decide" | "leads" | "chats" | "waiting" | "due" | "content" }
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: "", items: [{ href: "/", name: "Today", icon: "today", words: "home inbox approve decisions briefing", badge: "decide" }] },
  { group: "Sell", items: [
    { href: "/inquiries", name: "Inquiries", icon: "chat", words: "rfq quote price buyer message", badge: "waiting" }, { href: "/chats", name: "WhatsApp", icon: "talk", words: "chat conversation reply message inbox buyer", badge: "chats" }, { href: "/customers", name: "Customers", icon: "people", words: "buyers whatsapp conversation profile" },
    { href: "/followups", name: "Follow-ups", icon: "clock", words: "nudge quiet remind" }, { href: "/orders", name: "Orders", icon: "box", words: "purchase documents bl vessel shipment tracking" },
    { href: "/leads", name: "Lead finder", icon: "radar", words: "prospect outreach importers search companies" }, { href: "/registry", name: "Lead registry", icon: "list", words: "pipeline stages board crm" }] },
  { group: "Promote", items: [{ href: "/content", name: "Content studio", icon: "image", words: "post instagram tiktok video reel picture caption", badge: "content" }, { href: "/marketing", name: "Marketing", icon: "megaphone", words: "ads budget campaigns meta google" }] },
  { group: "Supply", items: [{ href: "/products", name: "Prices", icon: "tag", words: "products price list margin markup grades" }, { href: "/suppliers", name: "Suppliers", icon: "factory", words: "capacity lead time producer" }, { href: "/freight", name: "Freight", icon: "ship", words: "shipping rates forwarder container" }, { href: "/market", name: "Market watch", icon: "globe", words: "routes red sea hormuz suez rules eudr dangerous goods ramadan season news" }] },
  { group: "Money", items: [{ href: "/finance", name: "Finance", icon: "coins", words: "invoices unpaid reminders cash payment", badge: "due" }] },
  { group: "Team", items: [{ href: "/office", name: "Office", icon: "office", words: "agents 3d live" }, { href: "/activity", name: "Activity", icon: "pulse", words: "events log who did what" }, { href: "/feedback", name: "Goals and rules", icon: "target", words: "feedback scorecard learned" }] },
  { group: "System", items: [{ href: "/assurance", name: "Health and safety", icon: "shield", words: "assurance reliability security checks" }, { href: "/eval", name: "Evaluation", icon: "chart", words: "quality score models" }, { href: "/audit", name: "Audit log", icon: "book", words: "history hash proof" }, { href: "/settings", name: "Settings", icon: "gear", words: "routines whatsapp telegram reset model discount" }] },
];
export const PHONE_BAR = ["/", "/inquiries", "/content", "/orders"];
export type Badges = Partial<Record<NonNullable<NavItem["badge"]>, number>>;
