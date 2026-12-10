import { test } from "node:test";
import assert from "node:assert/strict";
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  signSessionPayload,
  validateAuthInput,
  verifyPassword,
  verifySessionPayload,
} from "../lib/auth-crypto.js";

test("hashPassword and verifyPassword match the original password", () => {
  const hash = hashPassword("super-secret-pass");
  assert.ok(hash.includes(":"));
  assert.equal(verifyPassword("super-secret-pass", hash), true);
  assert.equal(verifyPassword("wrong-password", hash), false);
  assert.equal(verifyPassword("super-secret-pass", "bad-format"), false);
});

test("hashPassword uses a unique salt per call", () => {
  const h1 = hashPassword("same-password-123");
  const h2 = hashPassword("same-password-123");
  assert.notEqual(h1, h2);
});

test("session token generation and hashing are deterministic for lookup", () => {
  const token = generateSessionToken();
  assert.equal(token.length, 64);
  assert.equal(hashSessionToken(token), hashSessionToken(token));
  assert.notEqual(hashSessionToken(token), token);
});

test("validateAuthInput validates registration and login inputs", () => {
  const badName = validateAuthInput({ mode: "register", name: "A", email: "a@b.com", password: "password123" });
  assert.equal(badName.ok, false);

  const badEmail = validateAuthInput({ mode: "login", email: "not-an-email", password: "x" });
  assert.equal(badEmail.ok, false);

  const shortPass = validateAuthInput({ mode: "register", name: "Rajdeep", email: "RAJ@Example.com", password: "short" });
  assert.equal(shortPass.ok, false);

  const valid = validateAuthInput({
    mode: "register",
    name: "  Rajdeep Singh  ",
    email: "  RAJ@Example.COM ",
    password: "password123",
  });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.values, {
    name: "Rajdeep Singh",
    email: "raj@example.com",
    password: "password123",
  });
});

test("signSessionPayload and verifySessionPayload validate HMAC cookies", () => {
  const secret = "test-secret-key";
  const future = Date.now() + 60_000;
  const token = signSessionPayload({ id: 7, name: "Rajdeep", email: "raj@example.com", exp: future }, secret);

  assert.deepEqual(verifySessionPayload(token, secret), {
    id: 7,
    name: "Rajdeep",
    email: "raj@example.com",
  });
  assert.equal(verifySessionPayload(token, "wrong-secret"), null);
  assert.equal(verifySessionPayload(token + "x", secret), null);

  const expired = signSessionPayload({ id: 7, name: "Rajdeep", email: "raj@example.com", exp: Date.now() - 1 }, secret);
  assert.equal(verifySessionPayload(expired, secret), null);
});
