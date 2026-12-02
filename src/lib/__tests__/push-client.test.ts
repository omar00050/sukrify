import { describe, expect, it } from "vitest";
import { applicationServerKeyMatches } from "@/lib/push-client";

function bytes(values: number[]): ArrayBuffer {
  return new Uint8Array(values).buffer as ArrayBuffer;
}

describe("push applicationServerKey matching", () => {
  it("matches identical keys", () => {
    expect(applicationServerKeyMatches(bytes([1, 2, 3]), "AQID")).toBe(true);
  });

  it("accepts ArrayBuffer views", () => {
    expect(applicationServerKeyMatches(new Uint8Array([1, 2, 3]), "AQID")).toBe(true);
  });

  it("rejects different keys", () => {
    expect(applicationServerKeyMatches(bytes([1, 2, 4]), "AQID")).toBe(false);
  });

  it("rejects different lengths", () => {
    expect(applicationServerKeyMatches(bytes([1, 2]), "AQID")).toBe(false);
  });

  it("rejects missing keys so the subscription is renewed", () => {
    expect(applicationServerKeyMatches(null, "AQID")).toBe(false);
    expect(applicationServerKeyMatches(undefined, "AQID")).toBe(false);
  });

  it("decodes URL-safe base64 keys", () => {
    expect(applicationServerKeyMatches(bytes([0xfb, 0xff]), "-_8")).toBe(true);
  });
});
