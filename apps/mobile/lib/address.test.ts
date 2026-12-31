import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAddress } from "./address";

const release = { dev: false };

test("an address comes back without its last slash", () => {
  assert.equal(checkAddress("X", "https://abc.supabase.co/", release), "https://abc.supabase.co");
  assert.equal(checkAddress("X", "https://slopkins.example:8443", release), "https://slopkins.example:8443");
  assert.equal(checkAddress("X", "http://192.168.1.20:3000", { dev: true }), "http://192.168.1.20:3000");
});

test("anything else stops the app with the setting's name, not somewhere deep in Supabase", () => {
  for (const value of [
    undefined, "", "abc.supabase.co", "https://", "https://slopkins.example?x=1", "https://slopkins.example#top",
    "https://slopkins.example/app", "https://me@slopkins.example", "ftp://slopkins.example", "https://slop kins.example",
  ]) assert.throws(() => checkAddress("EXPO_PUBLIC_SITE_URL", value, release), /EXPO_PUBLIC_SITE_URL/, String(value));
});

test("plain http only in development", () => {
  assert.throws(() => checkAddress("X", "http://slopkins.example", release), /https/);
  assert.equal(checkAddress("X", "http://localhost:3000", { dev: true }), "http://localhost:3000");
});
