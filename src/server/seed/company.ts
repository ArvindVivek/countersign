/** The practice company. Everything here is invented; phone numbers use the reserved 555-01xx range. */
export const SIM_START = "2026-09-14T13:00:00.000Z";
export const COMPANY = "Ridgeline Builders";
export const PAY_MAILBOX = "bills@ridgelinebuilders.com";
/** Small bills with full proof go out alone; from $10,000 up a person looks at the card. */
export const AUTO_PAY_UNDER_CENTS = 1_000_000;

export const phoneText = (e164: string) => e164.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");
export const phone = (last4: string) => `+1555555${last4}`;

export type Role = "controller" | "payables" | "buyer" | "site" | "payroll" | "owner";
export const PEOPLE: { id: string; name: string; title: string; role: Role; email: string; hue: number; phone: string; bank: string; last4: string }[] = [
  { id: "per_maya", name: "Maya Okafor", title: "Controller", role: "controller", email: "maya@ridgelinebuilders.com", hue: 262, phone: phone("0120"), bank: "Union Harbor Credit Union", last4: "3381" },
  { id: "per_luis", name: "Luis Ferreira", title: "Accounts payable", role: "payables", email: "luis@ridgelinebuilders.com", hue: 24, phone: phone("0121"), bank: "First Tidewater Bank", last4: "9024" },
  { id: "per_rosa", name: "Rosa Delgado", title: "Purchasing", role: "buyer", email: "rosa@ridgelinebuilders.com", hue: 340, phone: phone("0122"), bank: "Copperline Bank", last4: "5517" },
  { id: "per_sam", name: "Sam Whitlock", title: "Site manager", role: "site", email: "sam@ridgelinebuilders.com", hue: 150, phone: phone("0123"), bank: "Union Harbor Credit Union", last4: "6640" },
  { id: "per_priya", name: "Priya Nair", title: "Payroll", role: "payroll", email: "priya@ridgelinebuilders.com", hue: 200, phone: phone("0124"), bank: "Copperline Bank", last4: "1198" },
  { id: "per_dan", name: "Dan Kessler", title: "Owner", role: "owner", email: "dan@ridgelinebuilders.com", hue: 45, phone: phone("0125"), bank: "First Tidewater Bank", last4: "7702" },
];

export interface VendorSeed {
  id: string; name: string; trade: string; person: string; mailbox: string; phone: string; bank: string; last4: string;
  since: string; prefix: string; work: string[];
  /** Usual size of a bill, in whole dollars. */
  bill: [number, number];
}
export const VENDORS: VendorSeed[] = [
  { id: "ven_harbor", name: "Harbor Paving", trade: "Paving", person: "Dana Whitfield", mailbox: "dana@harborpaving.com", phone: phone("0100"), bank: "First Tidewater Bank", last4: "0142", since: "2025-03-10", prefix: "HP", work: ["parking lot paving", "curb and gutter work", "asphalt patching"], bill: [18000, 52000] },
  { id: "ven_northside", name: "Northside Electric", trade: "Electrical", person: "Greg Tanaka", mailbox: "billing@northsideelectric.com", phone: phone("0101"), bank: "Copperline Bank", last4: "2218", since: "2024-06-03", prefix: "NE", work: ["panel upgrades", "site lighting", "rough-in wiring"], bill: [4200, 23000] },
  { id: "ven_keystone", name: "Keystone Concrete", trade: "Concrete", person: "Marta Lindqvist", mailbox: "marta@keystoneconcrete.com", phone: phone("0102"), bank: "Granite State Bank", last4: "8830", since: "2023-09-18", prefix: "KC", work: ["footings", "slab pour", "sidewalk panels"], bill: [9000, 38000] },
  { id: "ven_alder", name: "Alder & Sons Framing", trade: "Framing", person: "Tom Alder", mailbox: "tom@alderframing.com", phone: phone("0103"), bank: "Ledgerway Payments", last4: "4406", since: "2024-02-12", prefix: "AS", work: ["wall framing", "roof trusses", "blocking and backing"], bill: [6000, 27000] },
  { id: "ven_bright", name: "Bright Glass Co", trade: "Glass", person: "Ines Moreau", mailbox: "accounts@brightglass.co", phone: phone("0104"), bank: "Copperline Bank", last4: "7159", since: "2024-10-07", prefix: "BG", work: ["storefront glass", "window units", "door glass"], bill: [3500, 16000] },
  { id: "ven_summit", name: "Summit HVAC", trade: "Heating and cooling", person: "Carl Brennan", mailbox: "carl@summithvac.com", phone: phone("0105"), bank: "Granite State Bank", last4: "3047", since: "2023-04-24", prefix: "SH", work: ["rooftop units", "duct runs", "thermostat controls"], bill: [7000, 34000] },
  { id: "ven_tricounty", name: "Tri-County Rebar", trade: "Steel", person: "Bea Nowak", mailbox: "bea@tricountyrebar.com", phone: phone("0106"), bank: "Union Harbor Credit Union", last4: "6521", since: "2024-08-19", prefix: "TR", work: ["rebar delivery", "mesh panels", "anchor bolts"], bill: [2800, 14000] },
  { id: "ven_lakeview", name: "Lakeview Plumbing", trade: "Plumbing", person: "Owen Castillo", mailbox: "office@lakeviewplumbing.com", phone: phone("0107"), bank: "First Tidewater Bank", last4: "5093", since: "2024-01-15", prefix: "LP", work: ["restroom rough-in", "water main tie-in", "fixture install"], bill: [3800, 19000] },
  { id: "ven_orchard", name: "Orchard Drywall", trade: "Drywall", person: "Nadia Petrov", mailbox: "nadia@orcharddrywall.com", phone: phone("0108"), bank: "Copperline Bank", last4: "1174", since: "2025-01-20", prefix: "OD", work: ["board hanging", "taping and finishing", "ceiling grid"], bill: [4500, 17000] },
  { id: "ven_pioneer", name: "Pioneer Crane", trade: "Crane rental", person: "Hank Osei", mailbox: "dispatch@pioneercrane.com", phone: phone("0109"), bank: "Granite State Bank", last4: "9365", since: "2024-05-06", prefix: "PC", work: ["crane rental, two days", "steel lift", "rooftop unit lift"], bill: [5200, 21000] },
];

export const PROJECTS = ["Eastgate Plaza", "Millbrook Library", "Route 9 Medical Offices", "Fairmont School Addition", "Canal Street Lofts"];

/** The patient thief. The contact was added in May from an email and nobody confirmed it. */
export const KYLE = { name: "Kyle Mercer", mailbox: "k.mercer@harbor-paving.com", phone: phone("0199") };
export const STORY_ORDER = { id: "ord_2291", number: "PO-2291", project: "Eastgate Plaza", amountCents: 4_820_000, invoice: "HP-1187" };
export const STORY_ORDER_2 = { id: "ord_2304", number: "PO-2304", project: "Millbrook Library", amountCents: 6_190_000, invoice: "HP-1192" };
/** Orders behind the three bills that arrive on the first morning of the story. */
export const MORNING_ORDERS = [
  { id: "ord_2296", vendor: "ven_northside", number: "PO-2296", project: "Canal Street Lofts", amountCents: 684_000, invoice: "NE-1140", work: "hallway lighting" },
  { id: "ord_2297", vendor: "ven_tricounty", number: "PO-2297", project: "Fairmont School Addition", amountCents: 412_500, invoice: "TR-1141", work: "rebar delivery" },
  { id: "ord_2298", vendor: "ven_pioneer", number: "PO-2298", project: "Route 9 Medical Offices", amountCents: 1_875_000, invoice: "PC-1142", work: "steel lift" },
] as const;
