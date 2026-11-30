/**
 * Checks Vehicle Provisioning's rules (Scanner App SOP + v1.6 re-onboarding block).
 * Run: npx tsx scripts/check-vehicle-provisioning-rules.ts  (exits 1 on any failure)
 */
import type { AssetVehicle } from "../src/store/asset-tracking";
import {
  assignBikeCheck, assignCustomerCheck, bringUpCheck, checkComponent, checkName, checkNotes, checkPhone, checkRfidTag, checkVin,
  customersFrom, dispatchCheck, newOtp, normPhone, onboardCheck, otpMatches, retireCheck, retireConfirmed, returnCheck, rfidCheck, tenantCheck,
  type Check,
} from "../src/lib/vehicle-provisioning/rules";

const failures: string[] = [];
const check = (name: string, ok: boolean) => { if (!ok) failures.push(name); };
const msg = (c: Check<unknown>) => (c.ok ? "" : c.message);

const bike = (over: Partial<AssetVehicle>): AssetVehicle => ({
  id: "x", vin: "ME92ZPSBB1J000001", customerName: "", customerPhone: "", status: "new", tenant: "retail/watu", storeCode: "ke-nbo-zhq",
  dateOfSale: "", odometer: 0, plate: "KMHB001A", imei: "860300000000001", connectivity: "Offline", lastConnected: "", lastLocationTime: "",
  immobilization: "Off", soc: 100, lat: 0, long: 0, vcuFirmware: "", zeConnectFirmware: "", evccFirmware: "", ...over,
});
const active = bike({ vin: "ME92ZPSBB1J000002", status: "active", customerName: "Jane", customerPhone: "254-711222333", rfidTag: "04A1B2C3", imei: "860300000000002", plate: "KMHB002A" });
const fleet = [bike({}), active, bike({ vin: "ME92ZPSBB1J000003", status: "used", imei: "860300000000003", plate: "KMHB003A", chassisId: "CH-3" })];
const customers = customersFrom(fleet, [{ phone: "254799000111", name: "New Rider" }], ["254700111222"]);

// Bring-Up
check("unknown VIN can be brought up", bringUpCheck(undefined).ok);
check("known VIN blocked", msg(bringUpCheck(fleet[0])) === "This bike is already brought up. Current status: New.");

// Tenant / Dispatch
for (const s of ["new", "used", "test"] as const) {
  check(`tenant allowed: ${s}`, tenantCheck(bike({ status: s })).ok);
  check(`dispatch allowed: ${s}`, dispatchCheck(bike({ status: s })).ok);
}
check("tenant blocked with customer", msg(tenantCheck(active)) === "This bike is with a customer. Return it before changing its tenant.");
check("dispatch blocked with customer", msg(dispatchCheck(active)) === "This bike is with a customer. Return it before moving it to another store.");
check("tenant blocked retired", msg(tenantCheck(bike({ status: "retired" }))) === "This bike is retired.");
check("tenant: unknown VIN", msg(tenantCheck(undefined)).startsWith("Bike not found."));

// Customer Onboarding
check("new phone can onboard", onboardCheck("254733444555", customers).ok);
check("phone on a bike already onboarded", msg(onboardCheck("254711222333", customers)) === "This phone number is already onboarded.");
check("phone onboarded here already onboarded", msg(onboardCheck("254799000111", customers)) === "This phone number is already onboarded.");
check("deactivated phone blocked", msg(onboardCheck("254-700-111222", customers)) === "This phone number was deactivated. Re-onboarding is blocked. Contact support@zeno.earth.");

// Bike Assignment
check("new bike with tenant can be assigned", assignBikeCheck(fleet[0]).ok);
check("used bike can be reassigned", assignBikeCheck(fleet[2]).ok);
check("no tenant blocked", msg(assignBikeCheck(bike({ tenant: "" }))) === "Assign a tenant first.");
check("active bike blocked", msg(assignBikeCheck(active)) === "This bike already has a customer.");
check("retired bike blocked", msg(assignBikeCheck(bike({ status: "retired" }))) === "This bike is retired.");
check("onboarded customer without a bike ok", assignCustomerCheck("254799000111", customers, fleet).ok);
check("customer name returned", (assignCustomerCheck("254799000111", customers, fleet) as { value?: string }).value === "New Rider");
check("not onboarded blocked", msg(assignCustomerCheck("254733444555", customers, fleet)) === "Onboard this customer first.");
check("customer with a bike blocked", msg(assignCustomerCheck("254711222333", customers, fleet)) === "This customer already has bike ME92ZPSBB1J000002.");
check("deactivated customer blocked", !assignCustomerCheck("254700111222", customers, fleet).ok);

// RFID
check("rfid on active bike without tag", rfidCheck({ ...active, rfidTag: "" }).ok);
check("rfid needs a customer", msg(rfidCheck(fleet[0])) === "Assign the bike to a customer first.");
check("one RFID per bike", msg(rfidCheck(active)) === "This bike already has RFID 04A1B2C3. Return or retire it first.");
check("tag on another bike", checkRfidTag("04a1b2c3", fleet) === "RFID 04A1B2C3 is already on ME92ZPSBB1J000002.");
check("tag format", !!checkRfidTag("ZZZ", fleet));
check("tag ok", !checkRfidTag("0A0B0C0D0E", fleet));

// Return / Retire
check("return active ok", returnCheck(active).ok);
check("return needs a customer", msg(returnCheck(fleet[0])) === "This bike has no customer to return.");
for (const s of ["new", "used", "test"] as const) check(`retire allowed: ${s}`, retireCheck(bike({ status: s })).ok);
check("retire blocked with customer", msg(retireCheck(active)) === "Return the bike before retiring it.");
check("retire blocked when retired", msg(retireCheck(bike({ status: "retired" }))) === "This bike is already retired.");
check("RETIRE exact", retireConfirmed("RETIRE") && !retireConfirmed("retire"));

// Field rules
check("VIN required", !!checkVin(""));
check("VIN 17 chars", !!checkVin("ME92ZPSBB1J00000"));
check("VIN no I/O/Q", !!checkVin("ME92ZPSBB1J00000O"));
check("VIN ok, any case", !checkVin("me92zpsbb1j000760"));
check("phone format", checkPhone("0712345678") === "Enter the phone as 254 followed by 9 digits.");
check("phone with dashes ok", !checkPhone("254-712-345678"));
check("phones compared as digits", normPhone("254-711 222333") === "254711222333");
check("name required", !!checkName(" "));
check("name too long", !!checkName("x".repeat(61)));
check("IMEI 15 digits", checkComponent("imei", "12345", fleet) === "The IMEI is 15 digits.");
check("IMEI unique", checkComponent("imei", "860300000000002", fleet) === "This VCU · IMEI is already on ME92ZPSBB1J000002.");
check("ICCID 19-20 digits", !!checkComponent("vcuIccid", "123", fleet));
check("ICCID ok", !checkComponent("vcuIccid", "8991101200003239915", fleet));
check("plate unique", checkComponent("plate", "kmhb003a", fleet) === "This Registration is already on ME92ZPSBB1J000003.");
check("chassis unique", !!checkComponent("chassisId", "ch-3", fleet));
check("chassis required", checkComponent("chassisId", "", fleet) === "Enter the Chassis.");
check("notes limit", !!checkNotes("x".repeat(501)) && !checkNotes("fine"));
check("OTP is 6 digits", /^\d{6}$/.test(newOtp(12345)));
check("OTP must match", otpMatches(" 123456 ", "123456") && !otpMatches("123457", "123456"));

if (failures.length) {
  console.error(`✗ ${failures.length} failed:\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
console.log("✓ all vehicle provisioning rules pass");
