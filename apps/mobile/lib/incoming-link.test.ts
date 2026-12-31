import assert from "node:assert/strict";
import { test } from "node:test";
import { whereTo } from "./incoming-link";

const SITE = "https://slopkins.example";
const CODE = "0b88250a-1234-4abc-8def-0123456789ab";

test("our web links open their screen, or the browser when there isn't one", () => {
  assert.deepEqual(whereTo(`${SITE}/post/12?comment=3`, SITE), { screen: "/post/12?comment=3" });
  assert.deepEqual(whereTo(`https://SLOPKINS.example/u/maya`, SITE), { screen: "/u/maya" });
  assert.deepEqual(whereTo(`${SITE}/auth/invite/${CODE}`, SITE), { screen: `/auth/invite/${CODE}` });
  assert.deepEqual(whereTo(`${SITE}/post/12/likes`, SITE), { browser: `${SITE}/post/12/likes` });
  assert.deepEqual(whereTo(`${SITE}/dining/new-hall`, SITE), { browser: `${SITE}/dining/new-hall` });
  assert.equal(whereTo(SITE, SITE), "start");
});

test("other sites are ignored, however they're dressed up", () => {
  for (const link of [
    "https://evil.example/post/12", `${SITE}.evil.example/post/12`, "https://slopkins.example@evil.example/post/12", "http://slopkins.example/post/12",
  ]) assert.equal(whereTo(link, SITE), "ignore", link);
});

test("the app's own scheme: only shared screens, never a login or settings", () => {
  assert.deepEqual(whereTo("slopkins://post/12", SITE), { screen: "/post/12" });
  assert.deepEqual(whereTo("/u/maya", SITE), { screen: "/u/maya" });
  assert.equal(whereTo("slopkins://", SITE), "start");
  assert.equal(whereTo("/", SITE), "start");
  for (const link of [
    "slopkins://auth/callback?code=x", "slopkins:///auth/callback?code=x", "/auth/callback#x", "slopkins://settings/delete-account", "javascript:alert(1)",
  ]) assert.equal(whereTo(link, SITE), "ignore", link);
});

test("a development build's link to its computer passes only in development, and only as itself", () => {
  const devLink = "slopkins://expo-development-client/?url=http%3A%2F%2F192.168.1.20%3A8081";
  assert.deepEqual(whereTo(devLink, SITE, { dev: true }), { screen: devLink });
  assert.equal(whereTo(devLink, SITE), "ignore");
  for (const link of [
    "slopkins://settings/delete-account?expo-development-client", "slopkins://auth/callback?code=x#expo-development-client",
    "slopkins:///auth/callback?x=expo-development-client", "slopkins://expo-development-client.evil/settings",
  ]) {
    assert.equal(whereTo(link, SITE), "ignore", link);
    assert.equal(whereTo(link, SITE, { dev: true }), "ignore", link);
  }
});

test("sign-in links are dropped however they're written", () => {
  for (const link of [
    "slopkins:/auth/callback?code=x", "SLOPKINS://AUTH/CALLBACK?code=x", "slopkins://auth/%63allback?code=x", "slopkins:auth/callback?code=x",
  ]) assert.equal(whereTo(link, SITE), "ignore", link);
});
