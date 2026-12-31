import { expect, it } from "vitest";
import { mineOrUnownedPending } from "./mine-filter";

it("pede as da pessoa e só as pendentes sem responsável", () => {
  expect(mineOrUnownedPending("u1")).toBe("assigned_user_id.eq.u1,and(status.eq.pending,assigned_user_id.is.null)");
});
