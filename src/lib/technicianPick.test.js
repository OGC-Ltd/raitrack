import { describe, it, expect } from "vitest";
import { NAMED, pickBody, pickLabel, registerNote, technicianGroups } from "./technicianPick.js";

const choices = {
  factorySuiteOk: true,
  factorySuite: [
    { id: "t1", name: "Amani Juma", email: "amani@mpm.co.tz", userId: null },
    { id: "t2", name: "Zawadi Mrema", email: null, userId: "u1" },
  ],
  accounts: [
    { id: "u1", fullName: "Zawadi Mrema", email: "zawadi@mpm.co.tz" },
    { id: "u2", fullName: null, email: "juma@x.co" },
  ],
};

describe("technicianGroups", () => {
  it("lists FactorySuite first and an account holder once", () => {
    const g = technicianGroups(choices);
    expect(g.map((x) => x.label)).toEqual(["FactorySuite technicians", "Technicians with an account"]);
    expect(g[0].options.map((o) => o.value)).toEqual(["fs:t1", "fs:t2"]);
    expect(g[0].options[1].hint).toBe("no email on FactorySuite");
    expect(g[1].options).toEqual([{ value: "u:u2", label: "juma@x.co", hint: "juma@x.co" }]);
  });
  it("leaves out an empty group", () => {
    expect(technicianGroups({ factorySuite: [], accounts: [] })).toEqual([]);
    expect(technicianGroups(null)).toEqual([]);
  });
});

describe("registerNote", () => {
  it("says when FactorySuite could not be read, or lists nobody", () => {
    expect(registerNote(choices)).toBeNull();
    expect(registerNote({ ...choices, factorySuite: [], factorySuiteOk: false })).toMatch(/could not be read/);
    expect(registerNote({ ...choices, factorySuite: [] })).toMatch(/no technicians/);
    expect(registerNote(null)).toBeNull();
  });
});

describe("pickBody", () => {
  it("sends a FactorySuite id, an account or a typed name", () => {
    expect(pickBody("fs:t1")).toEqual({ factorySuiteId: "t1" });
    expect(pickBody("u:u2")).toEqual({ technicianId: "u2" });
    expect(pickBody(NAMED, "  Baraka ")).toEqual({ name: "Baraka" });
  });
  it("is null until something is picked", () => {
    expect(pickBody("")).toBeNull();
    expect(pickBody(NAMED, " ")).toBeNull();
  });
  it("names the pick", () => {
    expect(pickLabel(choices, "fs:t1")).toBe("Amani Juma");
    expect(pickLabel(choices, NAMED, "Baraka")).toBe("Baraka");
    expect(pickLabel(choices, "u:zz")).toBeNull();
  });
});
