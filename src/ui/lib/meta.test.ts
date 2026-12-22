import { expect, it } from "vitest";
import { noTicketId } from "./meta";

it("takes the ticket id out of a refusal and leaves other messages alone", () => {
  expect(noTicketId("Ticket tkt_abc was not issued by the verifier.")).toBe("This ticket was made up.");
  expect(noTicketId("Ticket tkt_abc was already used")).toBe("This ticket was already used");
  expect(noTicketId("The amount is not what this ticket allows.")).toBe("The amount is not what this ticket allows.");
});
