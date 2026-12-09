import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StaffGate } from "./staff-gate";

describe("StaffGate", () => {
  it("StaffGate renders its children until plan 4", () => {
    render(
      <StaffGate roles={["Owner", "FullTime", "PartTime"]}>
        <p>Kitchen board</p>
      </StaffGate>,
    );
    expect(screen.getByText("Kitchen board")).toBeInTheDocument();
  });
});
