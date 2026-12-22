// Which postings count: Summer 2027 internships in the US, in Sam's genre.
// Kept separate from the collector so the rules can be tested on their own.

// Sam's role families (2026-12-22). A title must match one of these after the
// word "intern" is set aside.
export const FAMILIES = [
  ['business analysis', /business (analy|systems)|systems analy|business intelligence|\bbi (analyst|intern)|operations analy|process (analy|improvement|excellence)/i],
  ['product', /^\W*((ai|digital|technical|associate) )?product( (&|and) \w+)?\W*(-.*)?$|product (manag|owner|analy|operations|ops\b|strategy|lead|planning|specialist|solutions|innovation)|offering manag|associate product manager|\bapm\b|\bpm intern|product management/i],
  ['project & program', /project (coordinat|manag|management|analy)|program(me)? (manag|coordinat|analy)|\bpmo\b|scrum|implementation manag|delivery manag|technical program/i],
  ['operations & strategy', /operations manag|strateg|management consult|business operations|biz ?ops|corporate development|chief of staff|\bconsult(ing|ant)\b|transformation/i],
  ['client & implementation', /implementation (consult|specialist|analy)|solutions? consult|customer success|client (services|success|solutions)/i],
  ['marketing & growth', /marketing analy|growth|market research|market intelligence|go[- ]to[- ]market|\bgtm\b|product marketing|marketing strateg/i],
  ['data & finance', /data analy|reporting analy|revenue operations|\brev ?ops\b|sales operations|financial analy|finance analy|\bfp&a\b|business analytics|analytics intern|insights analy/i],
];

// Titles that look close but are not this kind of job, or not for an undergrad.
const NOT = /internship program|early (careers?|talent) program|\bsr\.?\s|\bsenior\b|career growth|talent (management|acquisition)|recruit|drug|analytical development|substance|biolog|chemistry|software|developer|\bengineer(ing)?\b|scientist|(?<!market )research(er)?\b(?! analyst)|hardware|mechanical|electrical|civil|chemical|structural|geospatial|environmental|nurs(e|ing)|clinical|pharm|laborator|\baudit|\btax\b|legal|paralegal|warehouse|driver|technician|teacher|graphic|ux\b|ui\b|designer|\bmba\b|ph\.?d|doctoral|master'?s|\bgraduate\b|\bgrad\b|\bjd\b|law clerk|medical|veterinar|construction|manufacturing engineer|machinist|welder/i;

const INTERN = /\bintern(ship)?s?\b|summer (analyst|associate|internship|intern)/i;

export function family(title) {
  if (!INTERN.test(title) || NOT.test(title)) return null;
  const t = title.replace(/\b(summer|internship|intern|2027)\b/gi, ' ');
  for (const [name, re] of FAMILIES) if (re.test(t)) return name;
  return null;
}

// Summer 2027: a title that names another year or another season is out. A
// title with no year counts when it was posted after July 2026, when summer
// 2027 hiring opens; without a date it is kept only if the source says 2027.
const SUMMER_OPENS = Date.UTC(2026, 6, 1);
export function summer2027(title, posted, sourceSays) {
  if (/\b2026\b|\b2028\b/.test(title) && !/\b2027\b/.test(title)) return false;
  if (/\b(fall|autumn|spring|winter)\b/i.test(title) && !/summer/i.test(title)) return false;
  if (/\bco-?op\b/i.test(title) && !/summer/i.test(title)) return false;
  if (/\b2027\b/.test(title) || sourceSays) return true;
  return !!posted && posted >= SUMMER_OPENS;
}

// United States. A posting counts if any of its places is in the US; places
// abroad are dropped from what is shown.
const STATES = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia';
const ABBR = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC';
const US = new RegExp(`\\b(${STATES})\\b|United States|\\bUSA\\b|\\bU\\.S\\.?A?\\b|Bay Area|Silicon Valley|Remote in USA`, 'i');
const US_CODE = new RegExp(`(^|,|-|\\s)\\s*(${ABBR}|US|NYC|SF)\\b`);   // capitals only: "NY", not "ny"
const ABROAD = /canada|toronto|vancouver|montr[eé]al|ottawa|calgary|ontario|british columbia|quebec|\bU\.?K\.?\b|united kingdom|england|london|scotland|ireland|dublin|india|bangalore|bengaluru|hyderabad|mumbai|pune|chennai|delhi|gurgaon|noida|germany|berlin|munich|france|paris|spain|madrid|barcelona|italy|milan|netherlands|amsterdam|poland|warsaw|krak[oó]w|israel|tel aviv|singapore|japan|tokyo|china|shanghai|beijing|hong kong|taiwan|korea|seoul|australia|sydney|melbourne|mexico|brazil|s[aã]o paulo|argentina|colombia|costa rica|philippines|manila|switzerland|zurich|sweden|stockholm|denmark|norway|finland|portugal|lisbon|romania|czech|prague|hungary|budapest|uae|dubai|south africa|nigeria|kenya|egypt|vietnam|indonesia|malaysia|thailand|new zealand|belgium|austria|vienna|luxembourg|chile|peru|emea|apac|latam/i;
export function usPlaces(places) {
  return places.map(p => String(p || '').trim()).filter(p => p && !ABROAD.test(p) && (US.test(p) || US_CODE.test(p) || /^remote$/i.test(p)));
}
