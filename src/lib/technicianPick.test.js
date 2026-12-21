import { describe, it, expect } from "vitest";
import { pickBody, pickLabel, registerNote, technicianGroups } from "./technicianPick.js";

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
  it("lists FactorySuite technicians only, never our accounts", () => {
    const g = technicianGroups(choices);
    expect(g.map((x) => x.label)).toEqual(["FactorySuite technicians"]);
    expect(g[0].options.map((o) => o.value)).toEqual(["fs:t1", "fs:t2"]);
    expect(g[0].options[1].hint).toBe("no email on FactorySuite");
  });
  it("is empty when FactorySuite lists nobody, even with accounts", () => {
    expect(technicianGroups({ factorySuite: [], accounts: choices.accounts })).toEqual([]);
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
  it("sends only a FactorySuite id", () => {
    expect(pickBody("fs:t1")).toEqual({ factorySuiteId: "t1" });
    expect(pickBody("u:u2")).toBeNull();
    expect(pickBody("named")).toBeNull();
  });
  it("is null until something is picked", () => {
    expect(pickBody("")).toBeNull();
    expect(pickBody("fs:")).toBeNull();
  });
  it("names the pick", () => {
    expect(pickLabel(choices, "fs:t1")).toBe("Amani Juma");
    expect(pickLabel(choices, "u:u2")).toBeNull();
  });
});
