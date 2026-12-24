import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CANCELLED,
  NOT_INVITED,
  SESSION_NOT_CREATED,
  clientErrorCode,
  loginErrorCallback,
  loginErrorMessage,
  markFailedReturn,
} from "@/lib/auth/login-error";

const INVITE = "This email isn't invited to ARK. Ask an admin to add you, and sign in with the exact email you were invited with.";

/** What the login page receives after Neon Auth appends its code to our errorCallbackURL. */
function afterGoogle(code: string, next = "/sales") {
  const url = new URL(`${loginErrorCallback(next)}&error=${code}`, "http://localhost:3001");
  const errors = url.searchParams.getAll("error");
  return { message: loginErrorMessage(errors.length > 1 ? errors : errors[0]), errors, next: url.searchParams.get("next") };
}

describe("sign-in error messages", () => {
  it("says nothing without an error", () => {
    assert.equal(loginErrorMessage(undefined), null);
    assert.equal(loginErrorMessage(""), null);
    assert.equal(loginErrorMessage([]), null);
  });

  it("not on the invite list", () => {
    for (const code of [NOT_INVITED, "signup_disabled", "denied"]) assert.equal(loginErrorMessage(code), INVITE);
  });

  it("account_not_linked: exists, not verified, and how an admin fixes it", () => {
    const { message } = afterGoogle("account_not_linked");
    assert.match(message ?? "", /exists but isn't verified yet/);
    assert.match(message ?? "", /re-invite you from Admin → Users/);
    assert.match(message ?? "", /remove your email, then invite it again/);
  });

  it("cancelled at Google", () => {
    assert.equal(afterGoogle("access_denied").message, "Sign-in was cancelled. Try again.");
  });

  it("anything else shows a short message and the code", () => {
    assert.equal(
      afterGoogle("unable_to_get_user_info").message,
      "Sign-in didn't finish. Try again, or send this code to an admin: unable_to_get_user_info",
    );
  });

  it("never shows free text from the address bar", () => {
    for (const raw of ["Call 555-0100 now", "<b>x</b>", "a".repeat(65)]) {
      assert.match(loginErrorMessage(raw) ?? "", /admin: unknown$/);
    }
    assert.match(loginErrorMessage("constructor") ?? "", /admin: constructor$/);
  });

  it("the return address adds no error of its own, and the last code wins", () => {
    const result = afterGoogle("account_not_linked", "/accounts?type=a&page=2");
    assert.deepEqual(result.errors, ["account_not_linked"]);
    assert.equal(result.next, "/accounts?type=a&page=2");
    assert.equal(loginErrorMessage(["denied", "access_denied"]), "Sign-in was cancelled. Try again.");
  });
});

describe("failures before leaving for Google", () => {
  it("picks the most useful code", () => {
    assert.equal(clientErrorCode({ code: "PROVIDER_NOT_FOUND", status: 404 }), "PROVIDER_NOT_FOUND");
    assert.equal(clientErrorCode({ status: 503, message: "" }), "http_503");
    assert.equal(clientErrorCode(new TypeError("Failed to fetch")), "could_not_reach_sign_in");
    assert.equal(clientErrorCode(undefined), "could_not_reach_sign_in");
    assert.equal(clientErrorCode(new Error("OAuth popup was closed. Please try again.")), CANCELLED);
  });
});

describe("back from Google without a session", () => {
  const verifier = "neon_auth_session_verifier";

  it("adds the error and drops the used verifier", () => {
    const login = new URL(`http://localhost:3001/login?${verifier}=abc`);
    const next = markFailedReturn(login, new URL(`http://localhost:3001/accounts?page=2&${verifier}=abc`));
    assert.equal(next, "/accounts?page=2");
    assert.equal(login.searchParams.get("error"), SESSION_NOT_CREATED);
    assert.equal(login.searchParams.has(verifier), false);
  });

  it("leaves an ordinary signed-out visit alone", () => {
    const login = new URL("http://localhost:3001/login");
    assert.equal(markFailedReturn(login, new URL("http://localhost:3001/sales?range=ytd")), "/sales?range=ytd");
    assert.equal(login.searchParams.has("error"), false);
  });
});
