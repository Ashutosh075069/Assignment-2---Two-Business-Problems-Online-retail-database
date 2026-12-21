// dq_lib.js  |  helper functions shared by the audit and cleaning scripts.
// Loaded with load("scripts/dq_lib.js"). Uses var and function so the names stay visible after load().

var CANON_CITIES = ["Mumbai", "Delhi", "Bengaluru", "Hyderabad", "Pune", "Chennai", "Kolkata", "Ahmedabad"];
var CITY_MAP = { "mumbai": "Mumbai", "bombay": "Mumbai", "delhi": "Delhi", "new delhi": "Delhi", "delhi ncr": "Delhi",
                 "bengaluru": "Bengaluru", "bangalore": "Bengaluru", "hyderabad": "Hyderabad", "hyd": "Hyderabad",
                 "pune": "Pune", "chennai": "Chennai", "madras": "Chennai", "kolkata": "Kolkata", "calcutta": "Kolkata",
                 "ahmedabad": "Ahmedabad", "ahemdabad": "Ahmedabad" };
var CANON_CHANNELS = ["organic_search", "paid_social", "referral", "email", "marketplace_partner"];
var CHANNEL_MAP = { "organic search": "organic_search", "organic": "organic_search", "paid social": "paid_social",
                    "referral": "referral", "email": "email", "e mail": "email",
                    "marketplace partner": "marketplace_partner", "marketplace": "marketplace_partner" };
var CANON_TYPES = ["individual", "business"];
var CANON_CATS = ["Women's Apparel", "Men's Apparel", "Footwear", "Home Decor", "Kitchen and Dining", "Electronics Accessories"];
var CANON_STATUS = ["Delivered", "Cancelled"];
var STATUS_MAP = { "delivered": "Delivered", "cancelled": "Cancelled", "canceled": "Cancelled" };
var CANON_PAY = ["UPI", "Card", "COD", "NetBanking", "Wallet"];
var PAY_MAP = { "upi": "UPI", "card": "Card", "credit card": "Card", "debit card": "Card", "cod": "COD",
                "cash on delivery": "COD", "netbanking": "NetBanking", "net banking": "NetBanking", "wallet": "Wallet" };
var CANON_REASONS = ["size_fit", "defective", "not_as_described", "changed_mind"];
var REASON_MAP = { "size fit": "size_fit", "wrong size": "size_fit", "defective": "defective", "damaged": "defective",
                   "faulty": "defective", "not as described": "not_as_described", "not as per description": "not_as_described",
                   "changed mind": "changed_mind", "no longer needed": "changed_mind" };
var KNOWN_COUPONS = ["WELCOME30", "WELCOME15", "APP10", "SAVE20"];
var EXTRACT_END = new Date("2026-07-16T00:00:00Z");   // anything on or after this date is later than the data extract (15 Jul 2026)
var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function key(s) { return String(s).trim().toLowerCase().replace(/[-_\/\s]+/g, " "); }
function lookup(map, s) { return s == null ? null : (map[key(s)] || null); }
function catKey(s) { return String(s).toLowerCase().replace(/[\u2019'`]/g, "").replace(/&/g, "and").replace(/\u00e9/g, "e").replace(/\s+/g, " ").trim(); }
function cleanCategory(v) {
  var hit = CANON_CATS.filter(function (c) { return catKey(c) === catKey(v); })[0];
  if (!hit) throw new Error("Unknown category: " + v);
  return hit;
}
function titleCase(s) {
  return String(s).trim().replace(/\s+/g, " ").split(" ")
    .map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); }).join(" ");
}
function toNum(v) {
  if (typeof v === "number") return v;
  if (v == null) return null;
  var m = String(v).replace(/,/g, "").match(/-?[0-9]+(\.[0-9]+)?/);
  return m ? parseFloat(m[0]) : null;
}
// Accepts a Date, "2026-03-01", "2026-03-01 19:30", "01/03/2026 19:30" (day first) or "1 Mar 2026".
// Returns a Date (clock time stored as UTC) or null when the text is not a real calendar date.
function parseDT(v) {
  if (v instanceof Date) return v;
  if (v == null || String(v).trim() === "") return null;
  var s = String(v).trim(), y, mo, d, h = 0, mi = 0, sec = 0, m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/))) {
    y = +m[1]; mo = +m[2] - 1; d = +m[3]; h = +(m[4] || 0); mi = +(m[5] || 0); sec = +(m[6] || 0);
  } else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/))) {
    d = +m[1]; mo = +m[2] - 1; y = +m[3]; h = +(m[4] || 0); mi = +(m[5] || 0);
  } else if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/))) {
    d = +m[1]; mo = MONTHS[m[2].toLowerCase()]; y = +m[3]; h = +(m[4] || 0); mi = +(m[5] || 0);
    if (mo === undefined) return null;
  } else return null;
  var dt = new Date(Date.UTC(y, mo, d, h, mi, sec));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo || dt.getUTCDate() !== d) return null;
  return dt;
}
function dayOf(dt) { return new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate())); }
function normId(v) { return v == null ? null : (String(v).trim().toUpperCase() || null); }
function normEmail(v) { return v == null ? null : (String(v).trim().toLowerCase() || null); }
function idOf(d, field) { return d[field] !== undefined ? d[field] : d._id; }   // raw has customer_id, clean uses _id
function sumLines(lines) {
  return (lines || []).reduce(function (a, l) { return a + toNum(l.qty) * toNum(l.unit_price); }, 0);
}

function printTable(rows, cols, widths) {
  print(cols.map(function (c, i) { return String(c).padEnd(widths[i]); }).join(" | "));
  print(widths.map(function (w) { return "-".repeat(w); }).join("-+-"));
  rows.forEach(function (r) {
    print(cols.map(function (c, i) { return String(r[c]).slice(0, widths[i]).padEnd(widths[i]); }).join(" | "));
  });
}

// ------------------------------------------------------------------------------------------
// auditAll("_raw") checks the raw collections, auditAll("") checks the clean ones.
// Every check is written so that it works on both versions of the data.
// A row marked ok:true is a valid missing value, not a problem.
// ------------------------------------------------------------------------------------------
function auditAll(sfx) {
  var rows = [];
  function add(k, coll, check, n, validMissing) { rows.push({ k: k, coll: coll, check: check, n: n, ok: !!validMissing }); }
  var C = db.getCollection("customers" + sfx), P = db.getCollection("products" + sfx),
      O = db.getCollection("orders" + sfx), R = db.getCollection("returns" + sfx);
  var cu = C.find().toArray(), pr = P.find().toArray(), od = O.find().toArray(), rt = R.find().toArray();
  var i;

  // ----- customers
  add("c.total", "customers", "documents", cu.length);
  var seen = {}, dup = 0;
  cu.forEach(function (d) { var e = normEmail(d.email); if (e) { if (seen[e]) dup++; seen[e] = 1; } });
  add("c.dup", "customers", "duplicate people (same email)", dup);
  add("c.city", "customers", "city spelled in a non-standard way", cu.filter(function (d) { return d.city != null && d.city !== "" && CANON_CITIES.indexOf(d.city) < 0; }).length);
  add("c.cityempty", "customers", "city is an empty string", cu.filter(function (d) { return d.city === ""; }).length);
  add("c.citynull", "customers", "city is null (allowed, not given)", cu.filter(function (d) { return d.city === null || d.city === undefined; }).length, true);
  add("c.emptymail", "customers", "email is an empty string", cu.filter(function (d) { return d.email === ""; }).length);
  add("c.mailcase", "customers", "email has capital letters or spaces", cu.filter(function (d) { return typeof d.email === "string" && d.email !== d.email.trim().toLowerCase(); }).length);
  add("c.mailnull", "customers", "email is null (allowed, partner customers have none)", cu.filter(function (d) { return d.email === null || d.email === undefined; }).length, true);
  add("c.channel", "customers", "channel not in the standard list", cu.filter(function (d) { return CANON_CHANNELS.indexOf(d.channel) < 0; }).length);
  add("c.type", "customers", "customer_type not in the standard list", cu.filter(function (d) { return CANON_TYPES.indexOf(d.customer_type) < 0; }).length);
  add("c.sdtext", "customers", "signup_date stored as text", C.countDocuments({ signup_date: { $type: "string" } }));
  add("c.sdbad", "customers", "signup_date is not a real date", cu.filter(function (d) { return d.signup_date != null && parseDT(d.signup_date) === null; }).length);
  add("c.sdfuture", "customers", "signup_date after the extract date", cu.filter(function (d) { var x = parseDT(d.signup_date); return x && x >= EXTRACT_END; }).length);
  add("c.sdnull", "customers", "signup_date is null (allowed, unknown)", cu.filter(function (d) { return d.signup_date == null; }).length, true);
  add("c.name", "customers", "name has odd spacing or capitals", cu.filter(function (d) { return d.name !== titleCase(d.name); }).length);

  // ----- products
  add("p.total", "products", "documents", pr.length);
  var seenP = {}, dupP = 0;
  pr.forEach(function (d) { var k = idOf(d, "product_id"); if (seenP[k]) dupP++; seenP[k] = 1; });
  add("p.dup", "products", "duplicate product_id", dupP);
  add("p.cat", "products", "category not in the standard list", pr.filter(function (d) { return CANON_CATS.indexOf(d.category) < 0; }).length);
  add("p.mrptext", "products", "mrp stored as text", P.countDocuments({ mrp: { $type: "string" } }));
  add("p.mrpneg", "products", "mrp zero or negative", pr.filter(function (d) { return !(toNum(d.mrp) > 0); }).length);
  add("p.cost", "products", "cost_price above mrp", pr.filter(function (d) { return d.cost_price != null && toNum(d.cost_price) > toNum(d.mrp); }).length);
  add("p.costnull", "products", "cost_price is null (allowed, unknown)", pr.filter(function (d) { return d.cost_price == null; }).length, true);

  // ----- orders
  var custIds = {}, prodMrp = {}, ordById = {};
  cu.forEach(function (d) { custIds[idOf(d, "customer_id")] = 1; });
  pr.forEach(function (d) { prodMrp[idOf(d, "product_id")] = toNum(d.mrp); });
  add("o.total", "orders", "documents", od.length);
  var seenO = {}, dupO = 0;
  od.forEach(function (d) { var k = normId(d.order_id); if (seenO[k]) dupO++; else ordById[k] = d; seenO[k] = 1; });
  add("o.dup", "orders", "duplicate rows (same order_id)", dupO);
  add("o.oid", "orders", "order_id has spaces or lower case", od.filter(function (d) { return !/^UN[0-9]{6}$/.test(d.order_id); }).length);
  add("o.cid", "orders", "customer_id has spaces or lower case", od.filter(function (d) { return !/^C[0-9]{4}$/.test(d.customer_id); }).length);
  add("o.status", "orders", "status not Delivered or Cancelled", od.filter(function (d) { return CANON_STATUS.indexOf(d.status) < 0; }).length);
  add("o.pay", "orders", "payment_method not in the standard list", od.filter(function (d) { return CANON_PAY.indexOf(d.payment_method) < 0; }).length);
  add("o.dtext", "orders", "order_date stored as text", O.countDocuments({ order_date: { $type: "string" } }));
  add("o.dbad", "orders", "order_date is not a real date", od.filter(function (d) { return parseDT(d.order_date) === null; }).length);
  add("o.dfut", "orders", "order_date after the extract date (15 Jul 2026)", od.filter(function (d) { var x = parseDT(d.order_date); return x && x >= EXTRACT_END; }).length);
  add("o.nodeliv", "orders", "Delivered order without a delivered_date", od.filter(function (d) { return lookup(STATUS_MAP, d.status) === "Delivered" && d.delivered_date == null; }).length);
  add("o.delbefore", "orders", "delivered_date earlier than order_date", od.filter(function (d) {
    var a = parseDT(d.order_date), b = parseDT(d.delivered_date); return a && b && b < dayOf(a); }).length);
  add("o.candel", "orders", "Cancelled order that has a delivered_date", od.filter(function (d) { return lookup(STATUS_MAP, d.status) === "Cancelled" && d.delivered_date != null; }).length);
  add("o.nolines", "orders", "order with no lines", od.filter(function (d) { return !Array.isArray(d.lines) || d.lines.length === 0; }).length);
  add("o.qtytext", "orders", "a line qty stored as text", O.countDocuments({ "lines.qty": { $type: "string" } }));
  add("o.qtyneg", "orders", "a line qty zero or negative", od.filter(function (d) { return (d.lines || []).some(function (l) { return !(toNum(l.qty) > 0); }); }).length);
  add("o.ptext", "orders", "a line unit_price stored as text", O.countDocuments({ "lines.unit_price": { $type: "string" } }));
  add("o.pzero", "orders", "a line unit_price zero or negative", od.filter(function (d) { return (d.lines || []).some(function (l) { return !(toNum(l.unit_price) > 0); }); }).length);
  add("o.pabove", "orders", "a line unit_price above its list_price", od.filter(function (d) { return (d.lines || []).some(function (l) { return toNum(l.unit_price) > toNum(l.list_price); }); }).length);
  add("o.lp", "orders", "a line list_price differs from the product mrp", od.filter(function (d) { return (d.lines || []).some(function (l) { return prodMrp[l.product_id] !== undefined && toNum(l.list_price) !== prodMrp[l.product_id]; }); }).length);
  add("o.total_diff", "orders", "order_total differs from lines plus shipping", od.filter(function (d) { return Math.abs(toNum(d.order_total) - (sumLines(d.lines) + toNum(d.shipping_fee))) > 0.5; }).length);
  add("o.ship", "orders", "shipping_fee negative", od.filter(function (d) { return toNum(d.shipping_fee) < 0; }).length);
  add("o.cur", "orders", "currency is not INR", O.countDocuments({ currency: { $ne: "INR" } }));
  add("o.coupon", "orders", "coupon_code not in the known list", od.filter(function (d) { return d.coupon_code != null && KNOWN_COUPONS.indexOf(d.coupon_code) < 0; }).length);
  add("o.refc", "orders", "customer_id points to no customer", od.filter(function (d) { return !custIds[normId(d.customer_id)]; }).length);
  add("o.refp", "orders", "a line product_id points to no product", od.filter(function (d) { return (d.lines || []).some(function (l) { return prodMrp[l.product_id] === undefined; }); }).length);

  // ----- returns
  add("r.total", "returns", "documents", rt.length);
  var seenR = {}, dupR = 0;
  rt.forEach(function (d) { var k = idOf(d, "return_id"); if (seenR[k]) dupR++; seenR[k] = 1; });
  add("r.dup", "returns", "duplicate rows (same return_id)", dupR);
  add("r.oid", "returns", "order_id has spaces or lower case", rt.filter(function (d) { return !/^UN[0-9]{6}$/.test(d.order_id); }).length);
  add("r.reason", "returns", "reason not in the standard list", rt.filter(function (d) { return CANON_REASONS.indexOf(d.reason) < 0; }).length);
  add("r.reftext", "returns", "refund_amount stored as text", R.countDocuments({ refund_amount: { $type: "string" } }));
  add("r.qtyneg", "returns", "return_qty zero or negative", rt.filter(function (d) { return !(toNum(d.return_qty) > 0); }).length);
  add("r.cur", "returns", "currency is not INR", R.countDocuments({ currency: { $ne: "INR" } }));
  var unk = 0, notdel = 0, notin = 0, qtyabove = 0, before = 0, late = 0, refabove = 0;
  rt.forEach(function (d) {
    var o = ordById[normId(d.order_id)];
    if (!o) { unk++; return; }
    if (lookup(STATUS_MAP, o.status) !== "Delivered") notdel++;
    var line = (o.lines || []).filter(function (l) { return l.product_id === d.product_id; })[0];
    if (!line) { notin++; } else {
      if (toNum(d.return_qty) > toNum(line.qty)) qtyabove++;
      if (toNum(d.refund_amount) > toNum(line.unit_price) * toNum(d.return_qty) + 0.5) refabove++;
    }
    var dd = parseDT(o.delivered_date), rd = parseDT(d.return_date);
    if (dd && rd && rd < dd) before++;
    if (dd && rd && (rd - dd) / 86400000 > 15) late++;
  });
  add("r.unk", "returns", "order_id points to no order", unk);
  add("r.notdel", "returns", "return on an order that was not Delivered", notdel);
  add("r.notin", "returns", "product_id is not a line of that order", notin);
  add("r.qtyabove", "returns", "return_qty above the quantity ordered", qtyabove);
  add("r.before", "returns", "return_date earlier than delivered_date", before);
  add("r.late", "returns", "return made more than 15 days after delivery", late);
  add("r.refabove", "returns", "refund_amount above unit_price x return_qty", refabove);
  return rows;
}
