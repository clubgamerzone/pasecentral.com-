import { expect, type APIRequestContext } from "@playwright/test";
export const DEMO_BUYER = "00000000-0000-4000-8000-000000000015";
const DEMO_ADMIN = "00000000-0000-4000-8000-000000000011";
const headers = { origin: "http://127.0.0.1:3100" };

// Test fixture only. Use existing authorized commands; no reset endpoint or SQL backdoor.
export async function resetDemoBuyer(request: APIRequestContext) {
  const login = await request.post("/api/auth", {
    headers,
    data: { action: "demo", id: DEMO_ADMIN },
  });
  expect(login.ok()).toBeTruthy();
  const before = await (await request.get("/api/state")).json();
  expect(before.demo).toBe(true);
  expect(before.actor.id).toBe(DEMO_ADMIN);
  const reset = await request.post("/api/commands", {
    headers,
    data: {
      action: "team_update",
      user_id: DEMO_BUYER,
      platform_admin: false,
      // team_update patches only explicitly listed events; [] changes no event assignments.
      assignments: before.events.map((e: { id: string }) => ({
        event_id: e.id,
        roles: [],
      })),
    },
  });
  expect(reset.ok()).toBeTruthy();
  for (const member of before.members.filter(
    (m: { user_id: string }) => m.user_id === DEMO_BUYER,
  )) {
    expect(
      (
        await request.post("/api/commands", {
          headers,
          data: {
            action: "member",
            organization_id: member.organization_id,
            user_id: DEMO_BUYER,
            active: false,
          },
        })
      ).ok(),
    ).toBeTruthy();
  }
  const after = await (await request.get("/api/state")).json();
  expect(
    after.people.find((p: { id: string }) => p.id === DEMO_BUYER)
      .platform_admin,
  ).toBe(false);
  expect(
    after.staff.filter(
      (s: { user_id: string; active: boolean }) =>
        s.user_id === DEMO_BUYER && s.active,
    ),
  ).toEqual([]);
  expect(
    after.members.filter((m: { user_id: string }) => m.user_id === DEMO_BUYER),
  ).toEqual([]);
  return reset;
}
