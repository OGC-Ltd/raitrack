import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Floored } from "./BelowZero";

const kg = (v) => `${v} kg`;

describe("Floored", () => {
  it("shows a negative as 0 with a red asterisk naming the real figure", () => {
    const html = renderToStaticMarkup(<Floored kg={-600} fmt={kg} />);
    expect(html).toContain("0 kg");
    expect(html).toContain('class="below-zero"');
    expect(html).toContain("Read as -600 kg; shown as 0");
  });
  it("leaves zero, positives and blanks alone", () => {
    expect(renderToStaticMarkup(<Floored kg={0} fmt={kg} />)).toBe("0 kg");
    expect(renderToStaticMarkup(<Floored kg={1200} fmt={kg} />)).toBe("1200 kg");
    expect(renderToStaticMarkup(<Floored kg={null} fmt={(v) => (v == null ? "-" : v)} />)).toBe("-");
  });
});
