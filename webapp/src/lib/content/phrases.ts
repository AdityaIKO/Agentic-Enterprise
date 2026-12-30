/** The fixed sentences and hashtags of the long captions, per language. Checked once, used every day; the copywriter (writer.ts) puts its own sentences in the middle.
 *  Same rules as copy.ts: nothing that is not in the price list or a verified claim, no superlatives, nothing about "our factory". Pure. */
import type { Category } from "../types";
import type { LangId } from "../agents/content";

/** Which hashtags fit: shisha charcoal, or charcoal for the grill. */
export type Group = "shisha" | "grill";
export const groupOf = (c: Category): Group => (c === "coconut" ? "shisha" : "grill");
export interface Phrases { who: string /* {t} = the product */; full: string; one: string; hours: string; name: string /* coconut charcoal without the word shisha */; labels?: Record<string, string> /* in a list the words differ a little from those on the picture */ }
export const PHRASES: Record<LangId, Phrases> = {
  en: { who: "{t} from Indonesia, for importers, wholesalers and distributors.", full: "Full containers, FOB Central Java", one: "one container", hours: "hours", name: "Coconut charcoal" },
  ar: { who: "{t} من إندونيسيا، للمستوردين وتجار الجملة والموزعين.", full: "حاويات كاملة، FOB جاوة الوسطى", one: "حاوية واحدة", hours: "ساعات", name: "فحم جوز الهند", labels: { ash: "الرماد", size: "حجم القطعة" } },
  tr: { who: "{t}, Endonezya'dan. İthalatçılar, toptancılar ve distribütörler için.", full: "Tam konteyner, FOB Orta Cava", one: "bir konteyner", hours: "saat", name: "Hindistan cevizi kömürü", labels: { ash: "Kül oranı" } },
  de: { who: "{t} aus Indonesien, für Importeure, Großhändler und Distributoren.", full: "Volle Container, FOB Zentraljava", one: "ein Container", hours: "Stunden", name: "Kokoskohle" },
  nl: { who: "{t} uit Indonesië, voor importeurs, groothandels en distributeurs.", full: "Volle containers, FOB Midden-Java", one: "één container", hours: "uur", name: "Kokoskool" },
  id: { who: "{t} dari Indonesia, untuk importir, grosir, dan distributor.", full: "Kontainer penuh, FOB Jawa Tengah", one: "satu kontainer", hours: "jam", name: "Arang batok kelapa" },
  ko: { who: "{t}, 인도네시아산. 수입업체, 도매업체, 유통업체용.", full: "컨테이너 단위, FOB 중부 자바", one: "컨테이너 한 대", hours: "시간", name: "코코넛 숯" },
  ja: { who: "{t}、インドネシア産。輸入業者、卸売業者、販売代理店向け。", full: "コンテナ単位、FOB 中部ジャワ", one: "コンテナ一本", hours: "時間", name: "ココナッツ炭" },
};

/** What a post tells after its opening line, when the copywriter has not written something of its own. */
export type StoryId = "ash" | "burn" | "long" | "from-coconut" | "from-sawdust" | "from-hardwood" | "one" | "inside" | "tested" | "report" | "port";
export const storyId = (hook: string, from: string): StoryId => (hook === "from" ? (`from-${from}` as StoryId) : hook === "moq" ? "one" : (hook.replace("Max", "") as StoryId));
export const STORY: Partial<Record<LangId, Record<StoryId, string>>> = {
  en: { ash: "Less ash means less cleaning and a steadier heat.", burn: "The longer charcoal burns, the less often it has to be replaced. That saves work.", long: "Long pieces are easy to stack and to lay on the grill.",
    "from-coconut": "Coconut shells are carbonised, ground, pressed into shape and dried. What was left over becomes fuel.", "from-sawdust": "Sawdust is pressed into logs and then carbonised. What was left over becomes fuel.", "from-hardwood": "Hardwood is carbonised, cooled and sorted by size.",
    one: "One full container is enough to start with. You can judge the quality in your own market before you order more.", inside: "Loaded layer by layer until the container is full. This is how your order leaves Indonesia.", tested: "Numbers say more than promises. Ask for them before you buy charcoal, from us or from anybody else.",
    report: "Ash, moisture, fixed carbon and heat value. Ask for these numbers before you buy.", port: "The charcoal is loaded in Central Java and handed over on board (FOB). You or your forwarder book the sea freight to your port." },
  ar: { ash: "رماد أقل يعني تنظيفًا أقل وحرارة أكثر ثباتًا.", burn: "كلما طال اشتعال الفحم قلّت الحاجة إلى تبديله، وهذا يوفّر الجهد.", long: "القطع الطويلة سهلة الترتيب والوضع على الشواية.",
    "from-coconut": "تُفحَّم قشور جوز الهند ثم تُطحن وتُكبس وتُجفف. ما كان بقايا يصبح وقودًا.", "from-sawdust": "تُكبس نشارة الخشب في قوالب ثم تُفحَّم. ما كان بقايا يصبح وقودًا.", "from-hardwood": "يُفحَّم الخشب الصلب ثم يُبرَّد ويُفرز حسب الحجم.",
    one: "تكفي حاوية كاملة واحدة للبداية. هكذا تختبر الجودة في سوقك قبل أن تطلب المزيد.", inside: "تُحمَّل طبقة فوق طبقة حتى تمتلئ الحاوية. هكذا تغادر طلبيتك إندونيسيا.", tested: "الأرقام أصدق من الوعود. اطلبها قبل أن تشتري الفحم، منا أو من غيرنا.",
    report: "الرماد والرطوبة والكربون الثابت والقيمة الحرارية. اطلب هذه الأرقام قبل الشراء.", port: "يُحمَّل الفحم في جاوة الوسطى ويُسلَّم على ظهر السفينة (FOB). أنت أو وكيل الشحن لديك تحجزان الشحن البحري إلى مينائك." },
  tr: { ash: "Daha az kül, daha az temizlik ve daha dengeli ısı demektir.", burn: "Kömür ne kadar uzun yanarsa o kadar az değiştirilir. Bu da iş yükünü azaltır.", long: "Uzun parçaları istiflemek ve ızgaraya yerleştirmek kolaydır.",
    "from-coconut": "Hindistan cevizi kabukları kömürleştirilir, öğütülür, kalıplanır ve kurutulur. Artan kabuk yakıta dönüşür.", "from-sawdust": "Talaş kalıplanır, ardından kömürleştirilir. Artan malzeme yakıta dönüşür.", "from-hardwood": "Sert odun kömürleştirilir, soğutulur ve boyuna göre ayrılır.",
    one: "Başlamak için tam bir konteyner yeterli. Daha fazla sipariş vermeden önce kaliteyi kendi pazarınızda görebilirsiniz.", inside: "Konteyner dolana kadar kat kat yüklenir. Siparişiniz Endonezya'dan böyle yola çıkar.", tested: "Rakamlar vaatlerden daha çok şey söyler. Kömür almadan önce bizden de başkasından da bu değerleri isteyin.",
    report: "Kül, nem, sabit karbon ve ısı değeri. Satın almadan önce bu değerleri isteyin.", port: "Kömür Orta Cava'da yüklenir ve gemide teslim edilir (FOB). Limanınıza kadar olan deniz taşımasını siz veya nakliyeciniz ayarlar." },
  de: { ash: "Weniger Asche bedeutet weniger Reinigung und eine gleichmäßigere Hitze.", burn: "Je länger Kohle brennt, desto seltener muss sie ersetzt werden. Das spart Arbeit.", long: "Lange Stücke lassen sich leicht stapeln und auf den Grill legen.",
    "from-coconut": "Kokosschalen werden verkohlt, gemahlen, gepresst und getrocknet. Aus einem Reststoff wird Brennstoff.", "from-sawdust": "Sägemehl wird gepresst und danach verkohlt. Aus einem Reststoff wird Brennstoff.", "from-hardwood": "Hartholz wird verkohlt, abgekühlt und nach Größe sortiert.",
    one: "Für den Anfang genügt ein voller Container. So prüfen Sie die Qualität in Ihrem eigenen Markt, bevor Sie mehr bestellen.", inside: "Schicht für Schicht beladen, bis der Container voll ist. So verlässt Ihre Bestellung Indonesien.", tested: "Zahlen sagen mehr als Versprechen. Fragen Sie danach, bevor Sie Kohle kaufen, bei uns und bei jedem anderen.",
    report: "Asche, Feuchtigkeit, Fixkohlenstoff und Heizwert. Fragen Sie vor dem Kauf nach diesen Werten.", port: "Die Kohle wird in Zentraljava geladen und an Bord übergeben (FOB). Die Seefracht bis zu Ihrem Hafen buchen Sie oder Ihr Spediteur." },
  nl: { ash: "Minder as betekent minder schoonmaken en een gelijkmatigere hitte.", burn: "Hoe langer houtskool brandt, hoe minder vaak u moet bijvullen. Dat scheelt werk.", long: "Lange stukken zijn makkelijk te stapelen en op de grill te leggen.",
    "from-coconut": "Kokosschalen worden verkoold, gemalen, geperst en gedroogd. Wat overbleef, wordt brandstof.", "from-sawdust": "Zaagsel wordt geperst en daarna verkoold. Wat overbleef, wordt brandstof.", "from-hardwood": "Hardhout wordt verkoold, afgekoeld en op grootte gesorteerd.",
    one: "Eén volle container is genoeg om te beginnen. Zo beoordeelt u de kwaliteit in uw eigen markt voordat u meer bestelt.", inside: "Laag voor laag geladen tot de container vol is. Zo verlaat uw bestelling Indonesië.", tested: "Cijfers zeggen meer dan beloften. Vraag ernaar voordat u houtskool koopt, bij ons en bij ieder ander.",
    report: "As, vocht, vaste koolstof en verbrandingswaarde. Vraag naar deze cijfers voordat u koopt.", port: "De houtskool wordt in Midden-Java geladen en aan boord overgedragen (FOB). U of uw expediteur boekt de zeevracht naar uw haven." },
  id: { ash: "Abu yang sedikit berarti lebih jarang dibersihkan dan panas yang lebih stabil.", burn: "Semakin lama arang menyala, semakin jarang perlu diganti. Itu menghemat tenaga.", long: "Arang panjang mudah ditumpuk dan ditata di pemanggang.",
    "from-coconut": "Batok kelapa diarangkan, digiling, dicetak, lalu dikeringkan. Yang tersisa menjadi bahan bakar.", "from-sawdust": "Serbuk gergaji dicetak, lalu diarangkan. Yang tersisa menjadi bahan bakar.", "from-hardwood": "Kayu keras diarangkan, didinginkan, lalu disortir menurut ukuran.",
    one: "Satu kontainer penuh sudah cukup untuk memulai. Anda bisa menilai kualitasnya di pasar Anda sebelum memesan lebih banyak.", inside: "Dimuat lapis demi lapis sampai kontainer penuh. Begitulah pesanan Anda berangkat dari Indonesia.", tested: "Angka lebih jelas daripada janji. Mintalah angkanya sebelum membeli arang, dari kami atau dari siapa pun.",
    report: "Kadar abu, kadar air, karbon tetap, dan nilai kalor. Mintalah angka-angka ini sebelum membeli.", port: "Arang dimuat di Jawa Tengah dan diserahkan di atas kapal (FOB). Anda atau forwarder Anda memesan pengiriman laut ke pelabuhan tujuan." },
};

// ---------------------------------------------------------------- hashtags
const w = (t: string) => t.split(" ");
/** The most fitting ones first: where only a few are allowed, the first of every language is taken. */
const PRODUCT: Record<LangId, Record<Group, string[]>> = {
  en: { shisha: w("coconutcharcoal shishacharcoal charcoal hookahcharcoal charcoalcubes charcoalbriquettes coconutshell shisha hookah shishalounge naturalcharcoal"), grill: w("bbqcharcoal lumpcharcoal charcoal hardwoodcharcoal naturalcharcoal bbq barbecue grilling grill steakhouse restaurant") },
  ar: { shisha: w("فحم_جوز_الهند فحم_شيشة فحم شيشة أرجيلة فحم_مكعبات فحم_طبيعي مقاهي"), grill: w("فحم_شواء فحم فحم_طبيعي فحم_مطاعم شواء مشاوي كشتة كشتات") },
  tr: { shisha: w("hindistancevizikömürü nargilekömürü kömür nargile nargilecafe doğalkömür"), grill: w("mangalkömürü odunkömürü kömür mangal ocakbaşı restoran doğalkömür") },
  de: { shisha: w("Kokoskohle Shishakohle Naturkohle Shisha Wasserpfeife Shishabar"), grill: w("Grillkohle Holzkohle Hartholzkohle Grillen Restaurantkohle Gastronomie Naturkohle") },
  nl: { shisha: w("kokoskolen shishakolen houtskool shisha waterpijp"), grill: w("houtskool barbecue bbq grillen horeca") }, id: { shisha: w("arangbatokkelapa arangshisha arang shisha briketarang"), grill: w("arang arangkayu arangbbq bbq restoran") },
  ko: { shisha: w("코코넛숯 시샤숯 숯 시샤 물담배"), grill: w("숯 바베큐숯 참숯 바베큐 고깃집") }, ja: { shisha: w("ココナッツ炭 シーシャ炭 炭 シーシャ 水タバコ"), grill: w("炭 バーベキュー BBQ 焼肉 炭火焼き") },
};
/** For buyers, and for the reach of the short-video places. */
const TRADE: Record<LangId, { trade: string[]; reach: string[] }> = {
  en: { trade: w("wholesale importer distributor export b2b indonesia"), reach: w("saudiarabia dubai kuwait qatar fyp foryou viral") }, ar: { trade: w("فحم_بالجملة استيراد توريد تجارة إندونيسيا السعودية الإمارات الكويت قطر البحرين عمان"), reach: w("الرياض جدة الدمام دبي اكسبلور") },
  tr: { trade: w("toptankömür toptan ithalat ithalatçı distribütör dışticaret endonezya türkiye"), reach: w("istanbul keşfet keşfetteyiz") }, de: { trade: w("Großhandel Import Importeur Außenhandel Indonesien Deutschland Österreich Schweiz"), reach: w("fürdich") },
  nl: { trade: w("groothandel import importeur indonesië nederland belgië"), reach: [] }, id: { trade: w("grosir ekspor importir indonesia jawatengah"), reach: w("fyp") }, ko: { trade: w("도매 수입 인도네시아"), reach: [] }, ja: { trade: w("卸売 輸入 インドネシア"), reach: [] },
};
const TOPIC: Record<"lab" | "ship" | "make", Partial<Record<LangId, string[]>>> = {
  lab: { en: w("labtested qualitycontrol"), ar: w("جودة مختبر"), tr: w("kalitekontrol laboratuvar"), de: w("Laborgeprüft Qualitätskontrolle"), nl: w("kwaliteitscontrole"), id: w("ujilab") }, ship: { en: w("container shipping"), ar: w("شحن_بحري حاويات"), tr: w("konteyner lojistik"), de: w("Containerfracht Logistik"), nl: w("container"), id: w("kontainer") },
  make: { en: w("howitsmade"), ar: w("كيف_يصنع"), tr: w("nasılyapılır"), de: w("soentsteht"), nl: w("hoehetgemaaktwordt"), id: w("prosespembuatan") },
};
/** TikTok does not allow marketing for shisha: these words stay out of everything that goes there. */
export const NOT_ON_TIKTOK = /shisha|hookah|nargile|wasserpfeife|waterpijp|sheesha|شيشة|الشيشة|أرجيلة|نرجيلة|معسل|시샤|물담배|후카|シーシャ|水タバコ/iu;
/** All hashtags for a product and an opening line in one language, the best first, without #. */
export function hashtags(lang: LangId, c: Category, hook: string, o: { tiktok?: boolean; reach?: boolean } = {}): string[] {
  const topic = /tested|report/.test(hook) ? "lab" : /one|moq|port|inside/.test(hook) ? "ship" : hook === "from" ? "make" : null, sawdust = c === "sawdust" && lang === "en" ? ["sawdustcharcoal"] : [], all = [...PRODUCT[lang][groupOf(c)].slice(0, 3), ...sawdust, ...(topic ? TOPIC[topic][lang] ?? [] : []), ...PRODUCT[lang][groupOf(c)].slice(3), ...TRADE[lang].trade, ...(o.reach ? TRADE[lang].reach : [])].filter((t) => !(c === "sawdust" && /lump|hardwood|odunkömürü|Hartholz/i.test(t)));
  return [...new Set(all)].filter((t) => !o.tiktok || !NOT_ON_TIKTOK.test(t));
}
