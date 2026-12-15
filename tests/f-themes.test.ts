// Themes: a personal choice is saved per user, the company default applies to everyone else, and only admins set the default.
import { test } from "node:test";
import assert from "node:assert/strict";
import { User } from "./helpers";

const paletteOf = async (u: User) => /<html[^>]*data-palette="(\w+)"/.exec((await u.page("/me")).text)?.[1];

test("F. Themes", async (t) => {
  const [admin, karthik, rohan] = await Promise.all(["admin", "karthik", "rohan"].map((n) => User.login(`${n}@aerionix.demo`)));
  await t.test("everyone starts on the company default (Aerionix)", async () => {
    assert.equal(await paletteOf(karthik), "aerionix");
  });
  await t.test("a personal theme is saved for that user only", async () => {
    assert.equal((await karthik.patch("/api/me", { palette: "midnight", theme: "dark" })).status, 200);
    assert.equal(await paletteOf(karthik), "midnight");
    assert.equal(await paletteOf(rohan), "aerionix");
    assert.equal((await karthik.patch("/api/me", { palette: "neon" })).status, 422, "unknown themes are rejected");
  });
  await t.test("only an admin can change the company default; it applies to people without a personal choice", async () => {
    assert.equal((await karthik.patch("/api/settings/company", { default_palette: "graphite" })).status, 403);
    assert.equal((await admin.patch("/api/settings/company", { default_palette: "graphite" })).status, 200);
    assert.equal(await paletteOf(rohan), "graphite");
    assert.equal(await paletteOf(karthik), "midnight", "personal choice wins");
    assert.equal((await karthik.patch("/api/me", { palette: null })).status, 200);
    assert.equal(await paletteOf(karthik), "graphite", "back to the company default");
    assert.equal((await admin.patch("/api/settings/company", { default_palette: "aerionix" })).status, 200);
    await karthik.patch("/api/me", { theme: "system" });
  });
});
