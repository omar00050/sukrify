import { describe, expect, it } from "vitest";
import { activeInsulinTypes, selectableInsulinTypes } from "@/lib/insulin";
import type { InsulinTypeDTO } from "@/types/domain";

const types: InsulinTypeDTO[] = [
  {
    id: "active",
    patientId: "patient",
    name: "NovoRapid",
    kind: "rapid",
    archived: false,
    proposed: false,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "archived",
    patientId: "patient",
    name: "Old Lantus",
    kind: "long",
    archived: true,
    proposed: false,
    createdAt: "2026-01-01T00:00:00.000Z",
  },
];

describe("insulin type archive selectors", () => {
  it("offers only active types for new readings", () => {
    expect(activeInsulinTypes(types).map((type) => type.id)).toEqual(["active"]);
    expect(selectableInsulinTypes(types).map((type) => type.id)).toEqual(["active"]);
  });

  it("keeps an archived type selectable only for a reading that already uses it", () => {
    expect(
      selectableInsulinTypes(types, ["archived"]).map((type) => type.id),
    ).toEqual(["active", "archived"]);
    expect(
      selectableInsulinTypes(types, ["active"]).map((type) => type.id),
    ).toEqual(["active"]);
  });
});
