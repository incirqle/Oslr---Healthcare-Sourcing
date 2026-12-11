import { describe, expect, it } from "vitest";
import { authReturnUrl, describeOAuthFailure, isObfuscatedDuplicate, readAuthCallbackError } from "./auth-flow";

describe("auth callback failures", () => {
  it("reads the actual server_error variant without inventing an account collision", () => {
    const result = readAuthCallbackError("https://oslr.health/auth?mode=signup#error=server_error&error_code=unexpected_failure&error_description=failed+to+exchange+authorization+code&state=private&trace_id=private");
    expect(result?.message).toContain("couldn't complete sign-in");
    expect(result?.message).not.toContain("already exists");
    expect(result?.cleanUrl).toBe("/auth?mode=signup");
  });
  it("cleans query and hash errors while preserving the invite", () => {
    expect(readAuthCallbackError("https://oslr.health/auth?invite=abc&error=access_denied#error_description=cancelled")?.cleanUrl).toBe("/auth?invite=abc");
  });
  it("distinguishes cancellation from server failures", () => {
    expect(describeOAuthFailure("access_denied")).toContain("cancelled");
    expect(describeOAuthFailure("server_error")).not.toContain("cancelled");
  });
  it("recognizes expired single-use links", () => {
    expect(describeOAuthFailure("otp_expired")).toContain("expired");
    expect(describeOAuthFailure("invalid_grant")).toContain("already been used");
  });
  it("leaves successful sessions and recovery callbacks untouched", () => {
    expect(readAuthCallbackError("https://oslr.health/auth#access_token=test&type=signup")).toBeNull();
    expect(readAuthCallbackError("https://oslr.health/reset-password#type=recovery")).toBeNull();
  });
});

describe("signup and invite handoff", () => {
  it("recognizes the service's obfuscated duplicate instead of showing a false confirmation", () => {
    expect(isObfuscatedDuplicate({ identities: [] }, null)).toBe(true);
    expect(isObfuscatedDuplicate({ identities: [{ provider: "email" }] }, null)).toBe(false);
    expect(isObfuscatedDuplicate({ identities: [] }, { user: {} })).toBe(false);
    expect(isObfuscatedDuplicate(null, null)).toBe(false);
  });
  it("keeps invite links on a public same-origin callback for Google and email", () => {
    expect(authReturnUrl("https://oslr.health", "a/b?c")).toBe("https://oslr.health/auth?invite=a%2Fb%3Fc");
    expect(authReturnUrl("https://oslr.health", null)).toBe("https://oslr.health/auth");
  });
});