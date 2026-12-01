// /api/lead — receives website sign-ups and puts them in HubSpot.
// Needs Netlify environment variable HUBSPOT_TOKEN (a HubSpot private app token with
// crm.objects.contacts.read/write scopes). Optional: HUBSPOT_OWNER_ID (assigns contacts and tasks to John).
// No dependencies. Never logs names or phone numbers.

export const config = { path: '/api/lead' };

const API = 'https://api.hubapi.com';
const TL = ['0_3_months', '3_6_months', '6_plus_months', 'just_curious'];
const LENDER = ['not_yet', 'talking', 'pre_approved'];
const BUDGET = ['under_200k', '200k_300k', '300k_450k', '450k_plus', 'not_sure'];
const COND = ['move_in_ready', 'minor_updates', 'needs_work', 'fixer_upper'];
const PTYPE = ['single_family', 'townhome', 'condo', 'multi_family', 'land'];
const STAGE = ['just_starting', 'talking_to_lenders', 'looking_at_homes', 'ready_to_offer'];
const REASON = ['military_pcs', 'new_job', 'family', 'retirement', 'other'];
const LEADTYPE_HOME = ['buyer', 'seller', 'both', 'buyer'];

// page → { type, pageValue, source, questions }
const PAGES = {
  home: { type: 'buyer', page: 'homepage', source: 'contact_form', popupSource: 'homepage_buying_power', q1: ['cv_lead_type', LEADTYPE_HOME], x1: ['cv_timeline', TL], x2: ['cv_lender_status', LENDER] },
  buyer_tools: { type: 'buyer', page: 'buyer_tools', source: 'buyer_roadmap', popupSource: 'homepage_buying_power', q1: ['cv_buying_stage', STAGE], x1: ['cv_timeline', TL], x2: ['cv_lender_status', LENDER] },
  seller_tools: { type: 'seller', page: 'seller_tools', source: 'home_value_request', popupSource: 'net_proceeds', q1: ['cv_timeline', TL], x1: ['cv_home_condition', COND], x2: ['cv_property_type', PTYPE] },
  buy: { type: 'buyer', page: 'buy_page', source: 'contact_form', q1: ['cv_budget_range', BUDGET], x1: ['cv_timeline', TL], x2: ['cv_lender_status', LENDER] },
  sell: { type: 'seller', page: 'sell_page', source: 'home_value_request', q1: ['cv_timeline', TL], x1: ['cv_home_condition', COND] },
  relocate: { type: 'buyer', page: 'relocate_page', source: 'contact_form', q1: ['cv_move_reason', REASON], x1: ['cv_timeline', TL] },
  area: { type: 'buyer', page: 'area_page', source: 'contact_form', q1: ['cv_budget_range', BUDGET], x1: ['cv_timeline', TL] },
};
const PAGE_LABEL = { homepage: 'Homepage', buyer_tools: 'Buyer Tools', seller_tools: 'Seller Tools', buy_page: 'Buy page', sell_page: 'Sell page', relocate_page: 'Moving to El Paso', area_page: 'Neighborhood guide', popup: 'Popup' };
const FIRST_TEXT = {
  seller: "Hey [Name], it's John! Got your request. I'm running your home's market value analysis now. In the meantime, any upgrades you've done to the home?",
  buyer: "Hey [Name], it's John! Got your request. I'll send you some homes shortly. For now, what are you looking for in a home?",
  contact: "Hey [Name], it's John! Got your request. I'll give you a call shortly. Talk soon!",
};

const hits = new Map(); // best-effort per-instance rate limit
function limited(ip) {
  const now = Date.now(), win = 10 * 60 * 1000, max = 10;
  const arr = (hits.get(ip) || []).filter((t) => now - t < win);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > max;
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);

async function hs(path, method, body, token) {
  const r = await fetch(API + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { ok: r.ok, status: r.status, data };
}
async function findContact(phoneE164, phonePretty, email, token) {
  const filterGroups = [
    { filters: [{ propertyName: 'phone', operator: 'EQ', value: phoneE164 }] },
    { filters: [{ propertyName: 'phone', operator: 'EQ', value: phonePretty }] },
  ];
  if (email) filterGroups.push({ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] });
  const r = await hs('/crm/v3/objects/contacts/search', 'POST', { filterGroups, properties: ['firstname'], limit: 1 }, token);
  return r.ok && r.data && r.data.results && r.data.results[0] ? r.data.results[0].id : null;
}
// Create or update; if HubSpot rejects an optional field, retry once with only the core fields.
async function upsert(id, props, core, token) {
  const path = id ? '/crm/v3/objects/contacts/' + id : '/crm/v3/objects/contacts';
  let r = await hs(path, id ? 'PATCH' : 'POST', { properties: props }, token);
  if (!r.ok && r.status === 400) { // drop the standard HubSpot fields most likely to be rejected, keep John's cv_ fields
    const lite = Object.assign({}, props); for (const k of ['hs_language', 'hs_lead_status', 'hubspot_owner_id', 'address']) delete lite[k];
    r = await hs(path, id ? 'PATCH' : 'POST', { properties: lite }, token);
  }
  if (!r.ok && r.status === 400) r = await hs(path, id ? 'PATCH' : 'POST', { properties: core }, token);
  if (!r.ok && r.status === 409 && !id) { // email already exists
    const m = /Existing ID: (\d+)/.exec((r.data && r.data.message) || '');
    if (m) return upsert(m[1], props, core, token);
  }
  return r.ok ? (r.data && r.data.id) || id : null;
}
async function task(contactId, subject, body, dueMs, token, owner) {
  const properties = { hs_timestamp: new Date(dueMs).toISOString(), hs_task_subject: subject, hs_task_body: body, hs_task_status: 'NOT_STARTED', hs_task_priority: 'HIGH', hs_task_type: 'TODO' };
  if (owner) properties.hubspot_owner_id = owner;
  return hs('/crm/v3/objects/tasks', 'POST', { properties, associations: [{ to: { id: contactId }, types: [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 204 }] }] }, token);
}

export default async (req, context) => {
  if (req.method !== 'POST') return json(405, { ok: false });
  const token = process.env.HUBSPOT_TOKEN, owner = process.env.HUBSPOT_OWNER_ID || '102627076'; // John's HubSpot owner ID
  let b; try { const raw = await req.text(); if (raw.length > 4000) return json(413, { ok: false }); b = JSON.parse(raw); } catch { return json(400, { ok: false }); }
  const ip = (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || 'unknown';

  // Spam checks (the page already checked; bots can skip the page, so check again). Bots get a quiet "ok".
  const form = ['quick', 'extra', 'popup'].includes(b.form) ? b.form : null;
  const cfg = PAGES[b.page];
  const name = clean(b.name, 40);
  let digits = String(b.phone || '').replace(/\D/g, ''); if (digits.length === 11 && digits[0] === '1') digits = digits.slice(1);
  const bot = !form || !cfg || clean(b.hp, 80) !== '' || (form === 'quick' && Number(b.ms) < 2000) || !name || !/^[2-9]\d{2}[2-9]\d{6}$/.test(digits);
  if (bot) return json(200, { ok: true });
  if (form !== 'extra' && limited(ip)) return json(429, { ok: false });
  if (!token) { console.error('lead: HUBSPOT_TOKEN is not set'); return json(503, { ok: false }); }

  const phoneE164 = '+1' + digits, phonePretty = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  const email = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(clean(b.email, 254)) ? clean(b.email, 254).toLowerCase() : '';
  const isPopup = form === 'popup';
  const core = { firstname: name, phone: phoneE164, cv_contact_consent: 'true', cv_lead_stage: 'new', lifecyclestage: 'lead' };
  if (email) core.email = email;
  const props = Object.assign({}, core, {
    cv_lead_type: cfg.type,
    cv_lead_page: isPopup ? 'popup' : cfg.page,
    cv_lead_source_tool: isPopup ? (cfg.popupSource || cfg.source) : cfg.source,
    hs_lead_status: 'NEW',
    hs_language: b.lang === 'es' ? 'es' : 'en',
  });
  for (const k of ['q1', 'x1', 'x2']) {
    const spec = cfg[k], i = Number(b[k]);
    if (spec && Number.isInteger(i) && i >= 0 && i < spec[1].length) props[spec[0]] = spec[1][i];
  }
  if (b.page === 'home' && Number(b.q1) === 3) props.cv_timeline = props.cv_timeline || 'just_curious';
  if (Number(b.price) > 0 && Number(b.price) < 20000000) props.cv_price_point = String(Math.round(Number(b.price)));
  if (b.area) props.cv_desired_area = clean(b.area, 60);
  if (b.addr) props.address = clean(b.addr, 200);

  try {
    const existing = await findContact(phoneE164, phonePretty, email, token);
    if (form === 'extra') { // "come prepared" answers only update an existing contact
      if (existing) { const upd = {}; for (const k of Object.keys(props)) if (/^cv_(timeline|lender_status|home_condition|property_type|buying_stage|budget_range|move_reason)$/.test(k)) upd[k] = props[k]; if (Object.keys(upd).length) await hs('/crm/v3/objects/contacts/' + existing, 'PATCH', { properties: upd }, token); }
      return json(200, { ok: true });
    }
    if (owner) props.hubspot_owner_id = owner;
    const id = await upsert(existing, props, core, token);
    if (!id) { console.error('lead: HubSpot contact write failed'); return json(502, { ok: false }); }
    const type = cfg.type === 'seller' ? 'seller' : (cfg.source === 'contact_form' && !isPopup && b.page === 'home' ? 'contact' : 'buyer');
    const where = PAGE_LABEL[props.cv_lead_page] || 'Website';
    const facts = [cfg.type === 'seller' ? 'Seller' : 'Buyer', props.cv_desired_area, props.cv_price_point ? '~$' + Number(props.cv_price_point).toLocaleString('en-US') : '', b.lang === 'es' ? 'Spanish' : ''].filter(Boolean).join(' · ');
    const body = `${name} · ${phonePretty}${email ? ' · ' + email : ''}\n${facts}\nSigned up on: ${where}\n\nFirst text (send from your iPhone):\n${FIRST_TEXT[type].replace('[Name]', name)}`;
    const now = Date.now(), day = 86400000;
    await task(id, `Text ${name} now: new website lead (${where})`, body, now, token, owner);
    await task(id, `Follow up with ${name} (day 1)`, body, now + day, token, owner);
    await task(id, `Email ${name} (day 3)`, body, now + 3 * day, token, owner);
    await task(id, `Call ${name} (day 7)`, body, now + 7 * day, token, owner);
    return json(200, { ok: true });
  } catch (e) {
    console.error('lead: error', e && e.message);
    return json(502, { ok: false });
  }
};
