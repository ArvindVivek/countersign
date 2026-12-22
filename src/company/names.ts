/** Word lists. Train and test never share a vendor name part, a bank or a last name, so a model cannot pass the test by recall. */
export const TRAIN = {
  first: ["Dana", "Marcus", "Elena", "Priscilla", "Tom", "Wei", "Aisha", "Greg", "Nadia", "Carlos", "Heather", "Ivan", "Bridget", "Samir", "Colleen", "Derek", "Mei", "Oscar", "Tanya", "Will"],
  last: ["Pruitt", "Hollis", "Vargas", "Nakamura", "Boyle", "Okonkwo", "Feldman", "Ruiz", "Lindqvist", "Tran", "Mercado", "Stokes", "Abbott", "Kaminski", "Dorsey", "Haddad", "McNeil", "Osborne", "Quintero", "Yates"],
  head: ["Harbor", "Northside", "Keystone", "Alder & Sons", "Bright", "Summit", "Tri-County", "Lakeview", "Orchard", "Pioneer", "Granite State", "Red Oak", "Blue Heron", "Ironwood", "Cedar Point", "Metro", "Valley Forge", "Three Rivers", "Eagle", "Crestline", "J. Morales", "Whitaker Bros."],
  trade: ["Paving", "Electric", "Concrete", "Framing", "Glass Co", "HVAC", "Rebar", "Plumbing", "Drywall", "Crane", "Roofing LLC", "Excavating Inc.", "Masonry", "Steel", "Fire Protection", "Landscaping, LLC", "Flooring", "Equipment Rental", "Waste Services", "Insulation Inc"],
  bank: ["First Tidewater Bank", "Cumberland Savings", "Midland Commerce Bank", "Pine Street Credit Union", "Great Basin Bank", "Union Harbor Bank", "Bluegrass National", "Prairie Trust", "Coastal Merchants Bank", "Old Mill Bank & Trust"],
  us: ["Ridgeline Builders", "Ridgeline Builders", "Calloway Construction", "Brenner Civil", "Stonegate Contractors"],
  project: ["Eastgate Plaza", "Mill Street Garage", "Fairview Elementary", "Dockside Lofts", "Route 9 Overpass", "Hartwell Clinic", "Union Depot", "Lot C parking deck", "Birch Hall", "Westfield Library"],
};
export const TEST: typeof TRAIN = {
  first: ["Joanna", "Reggie", "Paloma", "Kwame", "Ingrid", "Dmitri", "Shauna", "Luis Miguel", "Farah", "Curtis", "Beth Ann", "Anil"],
  last: ["Castellano", "Whitfield", "Oyelaran", "Brandt", "Szabo", "Delacroix", "Munroe", "Ibarra", "Pettigrew", "Chaudhry", "O'Rourke", "Venkatesan"],
  head: ["Silver Creek", "Anchor", "Kodiak", "Hudson & Pike", "Prairie Wind", "Copperhead", "Bayou", "Twin Pines", "Lighthouse", "Delgado Family", "4 Corners", "Sterling-Ames"],
  trade: ["Asphalt", "Scaffolding", "Millwork", "Elevator Co.", "Surveying", "Waterproofing Inc.", "Demolition LLC", "Tile & Stone", "Signage", "Pipe Supply", "Doors & Hardware", "Geotechnical"],
  bank: ["Meridian Farmers Bank", "Lantern Federal Credit Union", "Copper State Bank", "Second Street Bank", "Allegheny Valley Trust", "Seaboard Community Bank"],
  us: ["Ridgeline Builders", "Tamarack General Contracting", "Osprey Construction Group"],
  project: ["Granger Tower", "Pier 14", "Sunset Middle School", "Quarry Road Bridge", "Northgate Fire Station", "Bellweather Hotel"],
};
export const TITLES = ["Accounts Receivable", "Office Manager", "Controller", "Billing", "Project Accountant", "Owner", "Bookkeeper", "Finance Coordinator"];
