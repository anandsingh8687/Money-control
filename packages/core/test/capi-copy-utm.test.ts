import { describe, expect, it } from "vitest";
import { allCopyStrings, bannedIn, capiEvent, capiRequest, COPY, fbcFrom, isSubId, newSubId, partnerUrl, readLanding, sha256Hex, unitHash, parseCsv, num, toCsv, findColumn } from "@pc/core";

describe("ids", () => {
  it("sub_ids have one shape", () => {
    for (let i = 0; i < 50; i++) expect(isSubId(newSubId())).toBe(true);
    expect(isSubId("pc_ABC")).toBe(false);
    expect(isSubId("pc_0123456789x")).toBe(false);
  });
  it("unitHash is stable and in [0,1)", () => {
    expect(unitHash("pc_aaaaaaaaaa")).toBe(unitHash("pc_aaaaaaaaaa"));
    const xs = Array.from({ length: 2000 }, () => unitHash(newSubId()));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    const share = xs.filter((x) => x < 0.15).length / xs.length;
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(0.2);
  });
});

describe("UTM", () => {
  it("reads and cleans the landing query", () => {
    const r = readLanding("?utm_source=meta&utm_content=120200000000000&utm_campaign=<script>&fbclid=IwAR1abc");
    expect(r.utm.utm_content).toBe("120200000000000");
    expect(r.utm.utm_campaign).toBe("script");
    expect(r.fbclid).toBe("IwAR1abc");
    expect(fbcFrom(r.fbclid, 1700000000000)).toBe("fb.1.1700000000000.IwAR1abc");
    expect(fbcFrom(undefined, 1)).toBeUndefined();
  });
  it("builds the partner link without overriding the partner's own parameters", () => {
    const u = new URL(partnerUrl("https://partner.example/stpl?utm_source=partnerdefault&x=1", { utm_source: "meta", utm_content: "123" }, "pc_aaaaaaaaaa"));
    expect(u.searchParams.get("utm_source")).toBe("partnerdefault");
    expect(u.searchParams.get("utm_content")).toBe("123");
    expect(u.searchParams.get("sub_id")).toBe("pc_aaaaaaaaaa");
    expect(u.searchParams.get("x")).toBe("1");
  });
});

describe("CAPI", () => {
  it("sends events and a value, never answers", async () => {
    const e = await capiEvent("Disbursed", { subId: "pc_aaaaaaaaaa", tsMs: 1700000000123, eventId: "Disbursed.pc_aaaaaaaaaa", fbc: "fb.1.1.x", ip: "1.2.3.4", ua: "UA", value: 2400.4 });
    expect(e.event_name).toBe("Purchase");
    expect(e.event_time).toBe(1700000000);
    expect(e.custom_data).toEqual({ currency: "INR", value: 2400 });
    expect(e.user_data.external_id).toEqual([await sha256Hex("pc_aaaaaaaaaa")]);
    expect(JSON.stringify(e)).not.toMatch(/income|track|tier|answers|amount/);
  });
  it("only a disbursal carries a value", async () => {
    const e = await capiEvent("Qualified", { subId: "pc_aaaaaaaaaa", tsMs: 1, eventId: "q", value: 999 });
    expect(e.event_name).toBe("Lead");
    expect(e.custom_data).toBeUndefined();
  });
  it("builds the Graph API request", () => {
    const r = capiRequest("123", "tok en", [], { testEventCode: "TEST1" });
    expect(r.url).toBe("https://graph.facebook.com/v21.0/123/events?access_token=tok%20en");
    expect(r.body).toEqual({ data: [], test_event_code: "TEST1" });
  });
});

describe("copy", () => {
  it("both languages have the same keys", () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? keys(v).map((x) => `${k}.${x}`) : [k])).sort();
    expect(keys(COPY.hi)).toEqual(keys(COPY.en));
  });
  it("no banned claim appears anywhere on the page", () => {
    for (const s of allCopyStrings()) expect(bannedIn(s), s).toEqual([]);
  });
  it("the banned list catches the claims we may not make", () => {
    for (const s of ["Instant loan", "2 minute approval", "50+ lenders", "No CIBIL impact", "100% paperless", "Pre-approved", "15 banks", "Moneycontrol se loan"]) expect(bannedIn(s).length, s).toBeGreaterThan(0);
    expect(bannedIn("Apna sahi amount jaaniye")).toEqual([]);
  });
  it("every page discloses that we are not a lender and that applying runs a credit check", () => {
    expect(COPY.hi.disclosure).toMatch(/lender nahi/);
    expect(COPY.hi.disclosure).toMatch(/credit check/);
    expect(COPY.en.disclosure).toMatch(/not a lender/);
  });
});

describe("csv", () => {
  it("parses quotes, commas and CRLF", () => {
    expect(parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
  });
  it("reads Indian amounts", () => {
    expect(num("₹1,23,456.50")).toBe(123456.5);
    expect(num("1.2 L")).toBe(120000);
    expect(num("2 lakh")).toBe(200000);
    expect(num("1 cr")).toBe(10000000);
    expect(num("(500)")).toBe(-500);
    expect(num("")).toBe(0);
  });
  it("writes CSV that reads back", () => {
    expect(parseCsv(toCsv([["a", 'q"x'], [1, "x,y"]]))).toEqual([["a", 'q"x'], ["1", "x,y"]]);
  });
  it("finds columns exactly first, then by containment", () => {
    expect(findColumn(["Lead Status", "Status Code"], ["status"])).toBe("lead status");
    expect(findColumn(["Status", "Lead Status"], ["status"])).toBe("status");
    expect(findColumn(["Sub ID", "x"], ["sub_id"])).toBe("sub id");
  });
});

describe("event ids", () => {
  it("never carry the sub_id, and a disbursal's id is stable", async () => {
    const { newEventId, disbursedEventId } = await import("../src/ids");
    expect(newEventId("Result")).toMatch(/^Result\.[0-9a-z]{14}$/);
    const a = await disbursedEventId("pc_aaaaaaaaaa");
    expect(a).toMatch(/^Disbursed\.[0-9a-f]{24}$/);
    expect(a).not.toContain("pc_");
    expect(await disbursedEventId("pc_aaaaaaaaaa")).toBe(a);
    expect(await disbursedEventId("pc_bbbbbbbbbb")).not.toBe(a);
  });
});
