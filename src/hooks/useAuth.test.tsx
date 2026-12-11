import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, act } from "@testing-library/react";
import { AuthProvider, useAuth } from "./useAuth";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), getUser: vi.fn(), signOut: vi.fn(), unsubscribe: vi.fn(), listener: null as null | ((event: string, session: unknown) => void) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: {
  getSession: mocks.getSession, getUser: mocks.getUser, signOut: mocks.signOut,
  onAuthStateChange: (listener: typeof mocks.listener) => { mocks.listener = listener; return { data: { subscription: { unsubscribe: mocks.unsubscribe } } }; },
} } }));
function Probe() { const { user, loading } = useAuth(); return <div>{loading ? "Checking" : user ? `Signed in ${user.id}` : "Signed out"}</div>; }
function open() { render(<AuthProvider><Probe /></AuthProvider>); }
const session = { user: { id: "test-user" } };
beforeEach(() => {
  cleanup(); vi.clearAllMocks(); mocks.listener = null;
  mocks.getSession.mockResolvedValue({ data: { session: null } });
  mocks.getUser.mockResolvedValue({ data: { user: session.user }, error: null });
  mocks.signOut.mockResolvedValue({ error: null });
});
describe("verified auth sessions", () => {
  it("verifies a stored account before exposing it", async () => {
    mocks.getSession.mockResolvedValue({ data: { session } }); open();
    await waitFor(() => expect(screen.getByText("Signed in test-user")).toBeInTheDocument());
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
  });
  it("does not freeze when initial storage fails", async () => {
    mocks.getSession.mockRejectedValue(new Error("storage")); open();
    await waitFor(() => expect(screen.getByText("Signed out")).toBeInTheDocument());
  });
  it("rejects a deleted or invalid account", async () => {
    mocks.getSession.mockResolvedValue({ data: { session } });
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new Error("invalid") }); open();
    await waitFor(() => expect(screen.getByText("Signed out")).toBeInTheDocument());
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("verifies the new Google/email session after the initial signed-out state", async () => {
    open(); await waitFor(() => expect(screen.getByText("Signed out")).toBeInTheDocument());
    act(() => mocks.listener?.("SIGNED_IN", session));
    await waitFor(() => expect(screen.getByText("Signed in test-user")).toBeInTheDocument());
    expect(mocks.getUser).toHaveBeenCalled();
  });
  it("cannot restore an old session after a newer sign-out", async () => {
    let finish: ((value: unknown) => void) | undefined;
    mocks.getSession.mockResolvedValue({ data: { session } });
    mocks.getUser.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    open(); await waitFor(() => expect(mocks.getUser).toHaveBeenCalled());
    act(() => mocks.listener?.("SIGNED_OUT", null));
    await act(async () => finish?.({ data: { user: session.user }, error: null }));
    expect(screen.getByText("Signed out")).toBeInTheDocument();
  });
});