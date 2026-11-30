import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { listReportFiles, fileReport, reportFileLink, MAX_REPORT_FILE_BYTES } from "./reportFiles";

// The real apiFetch, with fetch stubbed: what leaves the browser is what is checked
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue(new Response(JSON.stringify({ data: { id: "f1" } }), { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("filed reports API", () => {
  it("sends the PDF itself as application/pdf, the month and report in the query", async () => {
    const blob = new Blob(["%PDF-1.7 rest"], { type: "application/pdf" });
    await fileReport({ orgId: "org-1", kind: "monthly2", period: "2026-11", title: "November 2026", fileName: "Monthly report November 2026.pdf", draftId: "d1", blob });

    const [url, init] = fetchMock.mock.calls[0];
    const u = new URL(url, "http://x");
    expect(u.pathname).toBe("/api/v1/organisations/org-1/report-files");
    expect(Object.fromEntries(u.searchParams)).toEqual({ kind: "monthly2", period: "2026-11", title: "November 2026", fileName: "Monthly report November 2026.pdf", draftId: "d1" });
    expect(init.method).toBe("POST");
    expect(init.body).toBe(blob);
    expect(init.headers["Content-Type"]).toBe("application/pdf");
  });

  it("refuses a PDF over the limit before sending it", async () => {
    const blob = { size: MAX_REPORT_FILE_BYTES + 1 };
    await expect(fileReport({ orgId: "o", kind: "monthly2", period: "2026-11", fileName: "a.pdf", blob })).rejects.toThrow(/over 20 MB/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists a month's saved reports and asks for a download link", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "f1" }] }), { status: 200 }));
    await expect(listReportFiles({ orgId: "org-1", kind: "monthly2", period: "2026-11" })).resolves.toEqual([{ id: "f1" }]);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/report-files\?kind=monthly2&period=2026-11$/);

    await reportFileLink({ orgId: "org-1", id: "f/1" });
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/report-files\/f%2F1\/download$/);
  });
});
