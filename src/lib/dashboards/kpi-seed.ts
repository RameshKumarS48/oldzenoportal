/**
 * The KPI catalogue: Category › Subcategory › KPI, as the business tracks it.
 * Each KPI is a ready-made card on the registry's data. Where a KPI maps onto
 * a record we already hold (Successful swaps = Swaps where status is
 * Completed), it uses that. Where the data isn't in the registry yet (install
 * cost, unbilled transactions), it uses a stand-in metric (`calc: value`)
 * until engineering maps it, so the card still draws.
 *
 * Like the records, this is a sample of what the backend will publish.
 */
import type { CardFilter, FieldRef, Kpi, Measure, NamedMetric } from "./types";

export const KPI_CATEGORIES = [
  "Stations", "Battery", "Swap", "Charging", "Billing", "Commercial", "Customer", "Identity", "Vehicle", "Network Operations", "Security & Compliance",
];

const count = (record: string): Measure => ({ record, fn: "count" });
const sum = (record: string, field: string): Measure => ({ record, fn: "sum", field });
const avg = (record: string, field: string): Measure => ({ record, fn: "avg", field });
const metric = (record: string, metricId: string): Measure => ({ record, fn: "metric", metricId });
const where = (field: string, ...values: string[]): CardFilter[] => [{ field: { field }, values }];
const by = (field: string): FieldRef[] => [{ field }];

/** Stand-in metrics for KPIs whose data isn't in the registry yet. */
export const KPI_METRICS: NamedMetric[] = [];
/** A stand-in: a % (rate) or a plain number in `unit` (value). */
function stand(id: string, name: string, record: string, unit: string, base: number, spread: number, inputs: string[]): Measure {
  KPI_METRICS.push({
    id: `kpi_${id}`, name, record, unit,
    calc: unit === "%" ? { type: "rate", base, spread } : { type: "value", base, spread },
    definition: `Sample figure until engineering maps this KPI. Built from: ${inputs.join(", ")}.`,
  });
  return metric(record, `kpi_${id}`);
}

type Row = [name: string, inputs: string, subcategory: string, category: string, measure: (inputs: string[], name: string) => Measure, extra?: { filters?: CardFilter[]; splits?: FieldRef[] }];
const s = (id: string, record: string, unit: string, base: number, spread = 0.08) => (inputs: string[], name: string) => stand(id, name, record, unit, base, spread, inputs);
const m = (x: Measure) => () => x;

const ROWS: Row[] = [
  ["SS total installed base", "Total SS installed, SS installation status, active SS count", "SS Deployment", "Stations", m(count("stations")), { filters: where("status", "Live") }],
  ["SS incremental deployed", "New SS installations, installation date, installation status", "SS Deployment", "Stations", s("ss_new", "stations", "stations", 6, 0.5)],
  ["FC total installed base", "Total FC installed, FC installation status, active FC count", "FC Deployment", "Stations", m(count("fast_chargers")), { filters: where("status", "Live") }],
  ["FC incremental deployed", "New FC installations, installation date, installation status", "FC Deployment", "Stations", s("fc_new", "fast_chargers", "chargers", 4, 0.5)],
  ["Total batteries deployed (network + bikes)", "Batteries deployed in network, batteries assigned to bikes, battery status", "Battery Deployment", "Battery", m(count("batteries")), { filters: where("state", "Active") }],
  ["Total batteries in SS", "Battery IDs assigned to stations, battery location, battery status", "Battery Distribution", "Battery", m(count("batteries")), { filters: where("assetType", "Station") }],
  ["Total batteries in inventory", "Total battery count, inventory status, battery assignment status", "Battery Inventory", "Battery", m(count("batteries")), { filters: where("assetType", "Warehouse") }],
  ["Swap station availability %", "Available stations, total eligible stations, station operational status", "Station Availability", "Stations", s("ss_availability", "stations", "%", 0.95, 0.03)],
  ["Swap station uptime %", "Total operational time, total scheduled time, downtime duration", "Station Uptime", "Stations", m(metric("stations", "station_uptime"))],
  ["Slot level availability %", "Available slots, occupied slots, faulty slots, total configured slots", "Slot Availability", "Stations", s("slot_availability", "stations", "%", 0.88, 0.04)],
  ["% swaps with wait time over 10 mins", "Swap start time, swap completion time, total swaps, swaps exceeding 10 minutes", "Swap Wait Time", "Swap", s("swap_wait", "swaps", "%", 0.06, 0.03)],
  ["New SS average install cost", "Total SS installation cost, number of newly installed SS", "SS Installation Economics", "Commercial", s("ss_install_cost", "stations", "KES", 850000, 0.1)],
  ["New FC average install cost", "Total FC installation cost, number of newly installed FC", "FC Installation Economics", "Commercial", s("fc_install_cost", "fast_chargers", "KES", 420000, 0.1)],
  ["SS average rental (overall)", "Total SS rental cost, number of SS, rental period", "SS Rental Economics", "Commercial", m(avg("sites", "monthlyRent"))],
  ["FC average rental (overall)", "Total FC rental cost, number of FC, rental period", "FC Rental Economics", "Commercial", s("fc_rent", "fast_chargers", "KES", 9000, 0.1)],
  ["New SS average rental", "Rental cost of newly installed SS, number of new SS", "SS Rental Economics", "Commercial", s("ss_rent_new", "stations", "KES", 16000, 0.12)],
  ["New FC average rental", "Rental cost of newly installed FC, number of new FC", "FC Rental Economics", "Commercial", s("fc_rent_new", "fast_chargers", "KES", 10000, 0.12)],
  ["SS kWh sold", "SS energy delivered, completed swap transactions, transaction timestamps", "SS Energy Sales", "Billing", m(sum("swaps", "kwh"))],
  ["FC kWh sold", "FC energy delivered, completed charging transactions, transaction timestamps", "FC Energy Sales", "Billing", m(sum("fast_charge_sessions", "kwh"))],
  ["HC kWh sold", "HC energy delivered, completed home charging transactions, transaction timestamps", "HC Energy Sales", "Billing", m(sum("home_charge_sessions", "kwh"))],
  ["SS share of kWh sold", "SS kWh sold, total network kWh sold", "Energy Sales Contribution", "Commercial", s("ss_kwh_share", "swaps", "%", 0.62, 0.04)],
  ["FC share of kWh sold", "FC kWh sold, total network kWh sold", "Energy Sales Contribution", "Commercial", s("fc_kwh_share", "fast_charge_sessions", "%", 0.23, 0.04)],
  ["HC share of kWh sold", "HC kWh sold, total network kWh sold", "Energy Sales Contribution", "Commercial", s("hc_kwh_share", "home_charge_sessions", "%", 0.15, 0.04)],
  ["SS revenue", "SS transaction amount, billed amount, successful transactions, transaction timestamp", "SS Revenue", "Billing", m(metric("swap_charges", "swap_revenue"))],
  ["FC revenue", "FC transaction amount, billed amount, successful transactions, transaction timestamp", "FC Revenue", "Billing", m(sum("fast_charge_sessions", "amount"))],
  ["HC revenue", "HC transaction amount, billed amount, successful transactions, transaction timestamp", "HC Revenue", "Billing", m(sum("home_charge_sessions", "amount"))],
  ["SS share of revenue", "SS revenue, total network revenue", "Revenue Contribution", "Commercial", s("ss_rev_share", "swap_charges", "%", 0.64, 0.04)],
  ["FC share of revenue", "FC revenue, total network revenue", "Revenue Contribution", "Commercial", s("fc_rev_share", "fast_charge_sessions", "%", 0.22, 0.04)],
  ["HC share of revenue", "HC revenue, total network revenue", "Revenue Contribution", "Commercial", s("hc_rev_share", "home_charge_sessions", "%", 0.14, 0.04)],
  ["Overall blended KES/kWh pricing", "Total revenue, total kWh sold", "Blended Pricing", "Commercial", s("price_blended", "swap_charges", "KES/kWh", 110, 0.04)],
  ["SS KES/kWh pricing", "SS revenue, SS kWh sold", "SS Pricing", "Commercial", s("price_ss", "swap_charges", "KES/kWh", 112, 0.04)],
  ["FC KES/kWh pricing", "FC revenue, FC kWh sold", "FC Pricing", "Commercial", s("price_fc", "fast_charge_sessions", "KES/kWh", 105, 0.04)],
  ["HC KES/kWh pricing", "HC revenue, HC kWh sold", "HC Pricing", "Commercial", s("price_hc", "home_charge_sessions", "KES/kWh", 95, 0.04)],
  ["SS blended KES/kWh electric rate", "SS electricity cost, SS electricity consumption", "SS Electricity Cost", "Commercial", s("elec_ss", "electricity_bills", "KES/kWh", 24, 0.05)],
  ["FC blended KES/kWh electric rate", "FC electricity cost, FC electricity consumption", "FC Electricity Cost", "Commercial", s("elec_fc", "electricity_bills", "KES/kWh", 26, 0.05)],
  ["Overall blended KES/kWh electric rate", "Total electricity cost, total electricity consumption", "Blended Electricity Cost", "Commercial", s("elec_all", "electricity_bills", "KES/kWh", 25, 0.05)],
  ["Bikes per SS", "Total deployed bikes, total installed SS", "Network Ratios", "Network Operations", s("bike_per_ss", "stations", "bikes", 51, 0.05)],
  ["Bikes per FC", "Total deployed bikes, total installed FC", "Network Ratios", "Network Operations", s("bike_per_fc", "fast_chargers", "bikes", 83, 0.05)],
  ["Battery pairs per bike", "Total batteries deployed, total active bikes", "Battery-to-Vehicle Allocation", "Battery", s("battery_per_bike", "batteries", "pairs", 1.8, 0.03)],
  ["Total bikes handed over", "VIN, handover date, financier ID, handover status", "Vehicle Handover", "Vehicle", m(count("deliveries")), { filters: where("stage", "Delivered to customer"), splits: by("channel") }],
  ["Attempted swaps (RFID taps)", "RFID tap ID, RFID timestamp, customer ID, station ID, attempt status", "Swap Attempts", "Swap", m(count("swaps"))],
  ["Successful swap transactions", "Successful swap transaction ID, customer ID, station ID, transaction timestamp", "Swap Transactions", "Swap", m(count("swaps")), { filters: where("status", "Completed") }],
  ["Successful fast charger transactions", "Successful FC transaction ID, customer ID, charger ID, transaction timestamp", "Fast Charging Transactions", "Charging", m(count("fast_charge_sessions")), { filters: where("outcome", "Completed") }],
  ["Successful home charge transactions", "Successful HC transaction ID, customer ID, charger ID, transaction timestamp", "Home Charging Transactions", "Charging", m(count("home_charge_sessions"))],
  ["Unbilled swap transactions", "Successful swap transaction ID, billing status, invoice ID, billing timestamp", "Swap Billing Exceptions", "Billing", s("unbilled_ss", "swaps", "transactions", 38, 0.4)],
  ["Unbilled FC transactions", "Successful FC transaction ID, billing status, invoice ID", "FC Billing Exceptions", "Billing", s("unbilled_fc", "fast_charge_sessions", "transactions", 9, 0.5)],
  ["Unbilled HC transactions", "Successful HC transaction ID, billing status, invoice ID", "HC Billing Exceptions", "Billing", s("unbilled_hc", "home_charge_sessions", "transactions", 14, 0.5)],
  ["Tamper alerts", "Alert ID, alert type, VIN/battery/station ID, alert timestamp", "Tamper Detection", "Security & Compliance", m(count("tampering_alerts"))],
  ["Tamper alert rate", "Total tamper alerts, total monitored assets or transactions", "Tamper Detection Rate", "Security & Compliance", s("tamper_rate", "tampering_alerts", "%", 0.004, 0.002)],
  ["Tamper alerts per station", "Tamper alert ID, station ID, alert timestamp", "Station-Level Tampering", "Security & Compliance", s("tamper_per_ss", "tampering_alerts", "alerts", 0.4, 0.3)],
  ["Swaps per active customer", "Successful swap count, unique active customer count", "Customer Swap Utilisation", "Customer", s("swaps_per_cust", "swaps", "swaps", 9.5, 0.06)],
  ["Fast charges per active customer", "Successful FC count, unique active customer count", "Customer Charging Utilisation", "Customer", s("fc_per_cust", "fast_charge_sessions", "charges", 1.2, 0.1)],
  ["kWh per active customer", "Total kWh sold, unique active customer count", "Customer Energy Utilisation", "Customer", s("kwh_per_cust", "swaps", "kWh", 18, 0.06)],
  ["ARPU", "Total customer revenue, unique active customer count", "Customer Revenue", "Commercial", s("arpu", "customers", "KES", 2100, 0.06)],
  ["Active customers", "Unique customer ID, successful transaction/activity timestamp, customer status", "Customer Activity", "Customer", m(count("customers")), { filters: where("status", "Active") }],
  ["Churned customers", "Customer ID, previous activity date, churn classification/status", "Customer Churn", "Customer", m(count("customers")), { filters: where("status", "Churned") }],
  ["Churn rate %", "Churned customers, opening active customer base", "Customer Churn", "Customer", s("churn_rate", "customers", "%", 0.04, 0.015)],
  ["App signups", "Customer account ID, registration date, signup status", "Customer Acquisition", "Identity", s("signups", "customers", "signups", 140, 0.25)],
  ["Wallet top-ups", "Top-up transaction ID, top-up amount, customer ID, transaction timestamp, top-up status", "Wallet Top-ups", "Billing", m(count("recharges")), { filters: where("status", "Success") }],
  ["Average top-up size", "Total successful top-up value, number of successful top-up transactions", "Wallet Top-up Economics", "Billing", m(avg("recharges", "amount"))],
  ["Top-up success rate %", "Successful top-up count, attempted top-up count, top-up status", "Wallet Transaction Success", "Billing", m(metric("recharges", "recharge_success_rate"))],
  ["Total wallet balance (points liability)", "Customer wallet balance, outstanding points, points value/conversion rate", "Wallet Liability", "Billing", m(sum("customers", "balance"))],
  ["Immobilisations triggered", "Immobilisation command ID, VIN, command timestamp, command status", "Vehicle Immobilisation", "Vehicle", m(count("immobilisations"))],
  ["Time to release from immobilisation", "Immobilisation timestamp, release command timestamp, release acknowledgement timestamp, VIN", "Immobilisation Lifecycle", "Vehicle", s("release_hours", "immobilisations", "hours", 3.5, 0.3)],
  ["Referrals nominated", "Referral ID, referrer customer ID, nomination timestamp", "Referral Activity", "Identity", m(count("referrals"))],
  ["Referral conversion rate %", "Total referrals nominated, converted referrals, referral status", "Referral Conversion", "Identity", s("referral_conversion", "referrals", "%", 0.35, 0.06)],
  ["App accounts not converted", "App account ID, account creation date, customer conversion status", "Account Conversion", "Identity", m(count("customers")), { filters: where("status", "Pending KYC") }],
  ["Active customers by market", "Customer ID, market, customer activity, customer status", "Customer Segmentation", "Customer", m(count("customers")), { filters: where("status", "Active"), splits: by("country") }],
  ["Active customers by financier", "Customer ID, financier ID, customer activity, customer status", "Financier Segmentation", "Identity", m(count("customers")), { filters: where("status", "Active"), splits: by("partner") }],
  ["Average SoC returned", "Battery return SOC, battery return timestamp, completed swap count", "Battery Return & Health", "Battery", s("soc_returned", "swaps", "% SoC", 22, 0.1)],
];

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export const KPIS: Kpi[] = ROWS.map(([name, inputs, subcategory, category, make, extra]) => {
  const list = inputs.split(/,\s*/);
  return { id: slug(name), name, category, subcategory, inputs: list, measure: make(list, name), ...extra };
});
