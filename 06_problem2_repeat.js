// 06_problem2_repeat.js  |  PROBLEM 2: do new customers who got a deep first order discount come back less often?
// Run:  mongosh --file scripts/06_problem2_repeat.js         (needs MongoDB 5.0 or newer)
//
// Stakeholder : Head of CRM and Growth
// Decision    : keep the 30 percent welcome coupon, cut it to 15 percent, or change which channels get acquisition budget
// Population  : NEW customers (signed up on or after 1 Oct 2025, so their first order is in this data) whose first
//               delivered order was placed on or before 25 Mar 2026. That gives every one of them 90 days to come back
//               before the last order in the data (23 Jun 2026).
// Metric      : 90 day repeat rate = customers with a 2nd delivered order within 90 days of their 1st / customers in the group
// Thresholds  : a group is ranked only if it has at least 100 customers (the 95 percent margin is then about 9 points or less);
//               two groups are called different only when their margins do not overlap

load("scripts/dq_lib.js");
db = db.getSiblingDB("urbannest");

function show(title, rows, cols, widths) { print("\n=== " + title); printTable(rows, cols, widths); }
var SIGNUP_FROM = ISODate("2025-10-01T00:00:00Z"), FIRST_ORDER_TO = ISODate("2026-03-25T23:59:59Z");

// Stage list that builds one document per customer: first and second delivered order, the discount on the first, and the repeat flag.
var CUSTOMER_COHORT = [
  { $match: { status: "Delivered" } },
  { $lookup: { from: "returns", localField: "order_id", foreignField: "order_id", as: "rets" } },
  { $set: { list_value: { $sum: { $map: { input: "$lines", in: { $multiply: ["$$this.qty", "$$this.list_price"] } } } },
            paid_value: { $sum: { $map: { input: "$lines", in: { $multiply: ["$$this.qty", "$$this.unit_price"] } } } } } },
  { $set: { discount_pct: { $multiply: [100, { $subtract: [1, { $divide: ["$paid_value", "$list_value"] }] }] } } },
  { $sort: { customer_id: 1, order_date: 1, order_id: 1 } },
  { $group: { _id: "$customer_id",
      orders: { $push: { order_date: "$order_date", discount_pct: "$discount_pct", coupon: "$coupon_code", had_return: { $gt: [{ $size: "$rets" }, 0] } } } } },
  { $set: { first: { $arrayElemAt: ["$orders", 0] }, second: { $arrayElemAt: ["$orders", 1] } } },
  { $lookup: { from: "customers", localField: "_id", foreignField: "_id", as: "c" } },
  { $unwind: "$c" }
];
var IN_COHORT = [ { $match: { "c.signup_date": { $gte: SIGNUP_FROM }, "first.order_date": { $lte: FIRST_ORDER_TO } } } ];
var MARK_REPEAT = [
  { $set: { days_to_second: { $cond: [{ $ifNull: ["$second", false] }, { $dateDiff: { startDate: "$first.order_date", endDate: "$second.order_date", unit: "day" } }, null] },
            band: { $switch: { branches: [ { case: { $lt: ["$first.discount_pct", 10] }, then: "1: under 10%" },
                                           { case: { $lt: ["$first.discount_pct", 20] }, then: "2: 10 to 19%" },
                                           { case: { $lt: ["$first.discount_pct", 30] }, then: "3: 20 to 29%" } ], default: "4: 30% or more" } } } },
  { $set: { repeat90: { $cond: [{ $and: [{ $ne: ["$days_to_second", null] }, { $lte: ["$days_to_second", 90] }] }, 1, 0] } } }
];
function rates(groupKey) {   // groups the cohort by groupKey and adds the repeat rate with its 95 percent margin
  return [
    { $group: { _id: groupKey, customers: { $sum: 1 }, repeaters: { $sum: "$repeat90" } } },
    { $set: { p: { $divide: ["$repeaters", "$customers"] } } },
    { $set: { repeat_rate_pct: { $round: [{ $multiply: [100, "$p"] }, 1] },
              margin_pct: { $round: [{ $multiply: [196, { $sqrt: { $divide: [{ $multiply: ["$p", { $subtract: [1, "$p"] }] }, "$customers"] } }] }, 1] },
              rankable: { $gte: ["$customers", 100] } } },
    { $sort: { _id: 1 } }
  ];
}

// ---------------------------------------------------------------------------------------------
// 2.1  Who is in the population? (every customer who is dropped is counted)
// ---------------------------------------------------------------------------------------------
var allCustomers = db.customers.countDocuments({});
var withOrder = db.orders.aggregate([{ $match: { status: "Delivered" } }, { $group: { _id: "$customer_id" } }, { $count: "n" }]).toArray()[0].n;
var firstOnes = db.orders.aggregate(CUSTOMER_COHORT).toArray();
var newOnes = firstOnes.filter(function (r) { return r.c.signup_date && r.c.signup_date >= SIGNUP_FROM; });
var cohort = newOnes.filter(function (r) { return r.first.order_date <= FIRST_ORDER_TO; });
var noDate = db.customers.countDocuments({ signup_date: null });
print("\n=== P2.1 how the population is built");
printTable([
  { step: "customers in the clean collection", n: allCustomers },
  { step: "with at least one delivered order", n: withOrder },
  { step: "signed up on or after 1 Oct 2025 (new customers)", n: newOnes.length },
  { step: "first delivered order on or before 25 Mar 2026 (cohort)", n: cohort.length }
], ["step", "n"], [60, 6]);
print("customers with an unknown signup_date (cannot be placed, left out of the new customer group): " + noDate);

// ---------------------------------------------------------------------------------------------
// 2.2  Repeat rate by the discount on the first order
// ---------------------------------------------------------------------------------------------
var byBand = db.orders.aggregate(CUSTOMER_COHORT.concat(IN_COHORT, MARK_REPEAT, rates("$band"))).toArray();
show("P2.2 90 day repeat rate by discount depth of the first order", byBand.map(function (r) {
  return { first_order_discount: r._id, customers: r.customers, repeaters: r.repeaters, repeat_rate_pct: r.repeat_rate_pct, margin_pct: "+/- " + r.margin_pct, rankable: r.rankable ? "yes" : "no" }; }),
  ["first_order_discount", "customers", "repeaters", "repeat_rate_pct", "margin_pct", "rankable"], [20, 9, 9, 15, 10, 8]);
var overall = db.orders.aggregate(CUSTOMER_COHORT.concat(IN_COHORT, MARK_REPEAT, rates(null))).toArray()[0];
print("all cohort customers: " + overall.customers + ", repeaters " + overall.repeaters + ", repeat rate " + overall.repeat_rate_pct.toFixed(1) + " percent");

// ---------------------------------------------------------------------------------------------
// 2.3  Repeat rate by acquisition channel
// ---------------------------------------------------------------------------------------------
var byChannel = db.orders.aggregate(CUSTOMER_COHORT.concat(IN_COHORT, MARK_REPEAT, rates("$c.channel"), [{ $sort: { repeat_rate_pct: -1 } }])).toArray();
show("P2.3 90 day repeat rate by acquisition channel", byChannel.map(function (r) {
  return { channel: r._id, customers: r.customers, repeaters: r.repeaters, repeat_rate_pct: r.repeat_rate_pct, margin_pct: "+/- " + r.margin_pct, rankable: r.rankable ? "yes" : "no" }; }),
  ["channel", "customers", "repeaters", "repeat_rate_pct", "margin_pct", "rankable"], [20, 9, 9, 15, 10, 8]);

// ---------------------------------------------------------------------------------------------
// 2.4  Is it the discount or the channel? Share of customers in each band, by channel, and repeat rate inside each cell
// ---------------------------------------------------------------------------------------------
var cross = db.orders.aggregate(CUSTOMER_COHORT.concat(IN_COHORT, MARK_REPEAT, rates({ channel: "$c.channel", band: "$band" }))).toArray();
function cell(ch, band) { return cross.filter(function (r) { return r._id.channel === ch && r._id.band === band; })[0]; }
var chans = ["paid_social", "organic_search", "referral", "email", "marketplace_partner"];
var bands = ["1: under 10%", "2: 10 to 19%", "3: 20 to 29%", "4: 30% or more"];
var chTotal = {}; cross.forEach(function (r) { chTotal[r._id.channel] = (chTotal[r._id.channel] || 0) + r.customers; });
show("P2.4a share of each channel's customers in the 30% or more band, and repeat rate in each cell (customers in brackets)", chans.map(function (ch) {
  var row = { channel: ch, share_in_30plus_pct: (100 * (cell(ch, bands[3]) ? cell(ch, bands[3]).customers : 0) / chTotal[ch]).toFixed(0) };
  bands.forEach(function (b, i) { var c = cell(ch, b); row["band" + (i + 1)] = c ? c.repeat_rate_pct.toFixed(1) + " (" + c.customers + ")" : "-"; });
  return row; }), ["channel", "share_in_30plus_pct", "band1", "band2", "band3", "band4"], [20, 19, 12, 12, 12, 12]);

// 2.4b  Same comparison after giving every band the same channel mix (a simple standardisation)
var N = cohort.length;
show("P2.4b repeat rate by discount band if every band had the cohort's channel mix", bands.map(function (b) {
  var wsum = 0, used = 0;
  chans.forEach(function (ch) { var c = cell(ch, b); if (c) { wsum += (chTotal[ch] / N) * c.p; used += chTotal[ch] / N; } });
  return { first_order_discount: b, standardised_repeat_rate_pct: (100 * wsum / used).toFixed(1), raw_repeat_rate_pct: byBand.filter(function (r) { return r._id === b; })[0].repeat_rate_pct.toFixed(1) };
}), ["first_order_discount", "standardised_repeat_rate_pct", "raw_repeat_rate_pct"], [20, 28, 19]);

// ---------------------------------------------------------------------------------------------
// 2.5  Did a return on the first order matter?
// ---------------------------------------------------------------------------------------------
var byReturn = db.orders.aggregate(CUSTOMER_COHORT.concat(IN_COHORT, MARK_REPEAT, rates("$first.had_return"))).toArray();
show("P2.5 90 day repeat rate by whether the first order had a return", byReturn.map(function (r) {
  return { first_order_had_return: r._id, customers: r.customers, repeaters: r.repeaters, repeat_rate_pct: r.repeat_rate_pct, margin_pct: "+/- " + r.margin_pct }; }),
  ["first_order_had_return", "customers", "repeaters", "repeat_rate_pct", "margin_pct"], [22, 9, 9, 15, 10]);

// ---------------------------------------------------------------------------------------------
// CHECKS
// ---------------------------------------------------------------------------------------------
function sumOf(rows, f) { return rows.reduce(function (a, r) { return a + r[f]; }, 0); }
// independent route: no aggregation, a plain loop over each customer's delivered orders
var loopCohort = 0, loopRepeat = 0;
var starts = {};
db.customers.find({ signup_date: { $gte: SIGNUP_FROM } }, { _id: 1 }).forEach(function (c) { starts[c._id] = 1; });
var perCust = {};
db.orders.find({ status: "Delivered" }, { customer_id: 1, order_date: 1 }).sort({ order_date: 1, order_id: 1 }).forEach(function (o) {
  (perCust[o.customer_id] = perCust[o.customer_id] || []).push(o.order_date);
});
Object.keys(perCust).forEach(function (id) {
  if (!starts[id]) return;
  var d = perCust[id]; if (d[0] > FIRST_ORDER_TO) return;
  loopCohort++;
  if (d.length > 1 && Math.round((dayOf(d[1]) - dayOf(d[0])) / 86400000) <= 90) loopRepeat++;   // calendar days, same as $dateDiff
});
function chk(name, a, b) { return { check: name, from_pipeline: a, independent: b, result: a === b ? "OK" : "MISMATCH" }; }
print("\n=== CHECKS (pipeline totals against the cleaned collections)");
printTable([
  chk("cohort size in P2.1 = loop over orders (no pipeline)", cohort.length, loopCohort),
  chk("repeaters: sum over discount bands = loop", sumOf(byBand, "repeaters"), loopRepeat),
  chk("customers: sum over discount bands = cohort size", sumOf(byBand, "customers"), cohort.length),
  chk("customers: sum over channels = cohort size", sumOf(byChannel, "customers"), cohort.length),
  chk("customers: sum over the 20 channel x band cells = cohort size", sumOf(cross, "customers"), cohort.length),
  chk("customers: first order with / without return = cohort size", sumOf(byReturn, "customers"), cohort.length),
  chk("repeaters: sum over channels = sum over bands", sumOf(byChannel, "repeaters"), sumOf(byBand, "repeaters"))
], ["check", "from_pipeline", "independent", "result"], [62, 13, 11, 8]);
