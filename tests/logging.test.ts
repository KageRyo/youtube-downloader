import { describe, expect, it } from "vitest";

import { sanitizeLogValue } from "../src/utils/logging";

describe("sanitizeLogValue", () => {
  it("escapes line breaks and control characters but keeps the rest of the value", () => {
    expect(sanitizeLogValue("/download/影片\r\n[api forged] GET /admin\u001b[2J\u2028"))
      .toBe("/download/影片\\u000d\\u000a[api forged] GET /admin\\u001b[2J\\u2028");
  });
});
