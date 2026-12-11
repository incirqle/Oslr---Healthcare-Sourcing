import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Auth from "./Auth";

const mocks = vi.hoisted(() => ({
  signUp: vi.fn(), signIn: vi.fn(), oauth: vi.fn(), rpc: vi.fn(), signOut: vi.fn(),
  auth: { user: null as { id: string; email: string } | null, loading: false },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ ...mocks.auth, signOut: mocks.signOut }) }));
vi.mock("@/integrations/lovable/index", () => ({ lovable: { auth: { signInWithOAuth: mocks.oauth } } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { signUp: mocks.signUp, signInWithPassword: mocks.signIn }, rpc: mocks.rpc,
} }));

function tree(path = "/auth") {
  return <MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/auth" element={<Auth />} />
    <Route path="/dashboard" element={<div>Dashboard destination</div>} />
  </Routes></MemoryRouter>;
}
function open(path = "/auth") { return render(tree(path)); }
function fill() {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "test@example.com" } });
  fireEvent.change(screen.getByLabelText("Password", { exact: true }), { target: { value: "test-password" } });
  const name = screen.queryByLabelText("Full name");
  if (name) fireEvent.change(name, { target: { value: "Test Recruiter" } });
}
beforeEach(() => {
  cleanup(); vi.clearAllMocks(); sessionStorage.clear();
  window.history.replaceState({}, "", "/auth");
  mocks.auth = { user: null, loading: false };
  mocks.oauth.mockResolvedValue({ error: null, redirected: false });
  mocks.rpc.mockResolvedValue({ data: [], error: null });
});

describe("sign-in variants", () => {
  it("surfaces the failed OAuth return and removes raw error details", async () => {
    window.history.replaceState({}, "", "/auth?mode=signup#error=server_error&error_description=internal");
    open("/auth?mode=signup");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("couldn't complete sign-in"));
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?mode=signup");
  });
  it.each(["/auth", "/auth?mode=signup"])("uses the same Google flow for existing/new accounts on %s", async (path) => {
    open(path);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(mocks.oauth).toHaveBeenCalledWith("google", { redirect_uri: `${window.location.origin}/auth` }));
    expect(screen.queryByText("Dashboard destination")).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).not.toBeDisabled());
  });
  it("recovers from a thrown Google request without freezing", async () => {
    mocks.oauth.mockRejectedValue(new Error("network")); open();
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("check your connection"));
    expect(screen.getByRole("button", { name: "Continue with Google" })).not.toBeDisabled();
  });
  it("shows cancellation instead of claiming an existing account", async () => {
    mocks.oauth.mockResolvedValue({ error: { message: "access_denied" } }); open();
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("cancelled"));
  });
  it("does not show check-inbox for an obfuscated existing-account response", async () => {
    mocks.signUp.mockResolvedValue({ data: { user: { identities: [] }, session: null }, error: null });
    open("/auth?mode=signup"); fill();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Sign in" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByLabelText("Email")).toHaveValue("test@example.com");
    expect(screen.queryByText("Check your inbox")).toBeNull();
  });
  it("waits for confirmation on a genuine new email signup", async () => {
    mocks.signUp.mockResolvedValue({ data: { user: { identities: [{ provider: "email" }] }, session: null }, error: null });
    open("/auth?mode=signup"); fill();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Check your inbox" })).toBeInTheDocument());
    expect(screen.queryByText("Dashboard destination")).toBeNull();
  });
  it("waits for AuthProvider instead of prematurely routing after password sign-in", async () => {
    mocks.signIn.mockResolvedValue({ data: {}, error: null }); open(); fill();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mocks.signIn).toHaveBeenCalledWith({ email: "test@example.com", password: "test-password" }));
    expect(screen.queryByText("Dashboard destination")).toBeNull();
  });
  it("routes a confirmed existing session into the app", async () => {
    mocks.auth.user = { id: "user", email: "test@example.com" }; open();
    await waitFor(() => expect(screen.getByText("Dashboard destination")).toBeInTheDocument());
  });
});

describe("team invitation variants", () => {
  it("preserves an invite in the Google callback and tab storage", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ email: "invite@example.com", company_name: "Clinical Team", accepted: false }], error: null });
    open("/auth?invite=team-token");
    await waitFor(() => expect(screen.getByLabelText("Email")).toHaveValue("invite@example.com"));
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(mocks.oauth).toHaveBeenCalledWith("google", { redirect_uri: `${window.location.origin}/auth?invite=team-token` }));
    expect(sessionStorage.getItem("oslr-pending-invite")).toBe("team-token");
  });
  it("keeps a failed invitation available for explicit retry, without repeated acceptance", async () => {
    sessionStorage.setItem("oslr-pending-invite", "team-token");
    mocks.auth.user = { id: "wrong-user", email: "other@example.com" };
    mocks.rpc.mockImplementation(async (name) => name === "accept_workspace_invite"
      ? { error: { message: "This invitation belongs to a different email." } }
      : { data: [{ email: "invite@example.com", company_name: "Clinical Team", accepted: false }], error: null });
    const view = open();
    await waitFor(() => expect(screen.getByRole("button", { name: "Try joining again" })).toBeInTheDocument());
    expect(sessionStorage.getItem("oslr-pending-invite")).toBe("team-token");
    view.rerender(tree());
    await waitFor(() => expect(screen.getByRole("button", { name: "Try joining again" })).toBeInTheDocument());
    const count = () => mocks.rpc.mock.calls.filter(([name]) => name === "accept_workspace_invite").length;
    expect(count()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Try joining again" }));
    await waitFor(() => expect(count()).toBe(2));
    expect(screen.getByRole("button", { name: "Use a different account" })).toBeInTheDocument();
  });
  it("retains the invitation on the email confirmation URL", async () => {
    mocks.signUp.mockResolvedValue({ data: { user: { identities: [{ provider: "email" }] }, session: null }, error: null });
    open("/auth?invite=team-token"); fill();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(mocks.signUp).toHaveBeenCalled());
    expect(mocks.signUp.mock.calls[0][0].options.emailRedirectTo).toBe(`${window.location.origin}/auth?invite=team-token`);
  });
});