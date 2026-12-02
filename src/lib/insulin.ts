import type { InsulinTypeDTO } from "@/types/domain";

export function activeInsulinTypes(types: InsulinTypeDTO[]): InsulinTypeDTO[] {
  return types.filter((type) => !type.archived && !type.proposed);
}

export function selectableInsulinTypes(
  types: InsulinTypeDTO[],
  selectedTypeIds: Iterable<string> = [],
): InsulinTypeDTO[] {
  const selected = new Set(selectedTypeIds);
  return types.filter(
    (type) => (!type.archived && !type.proposed) || selected.has(type.id),
  );
}
