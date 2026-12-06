import { DIABETES_PAGE_IDS, type DiabetesPage, type DiabetesPageId } from "./schema";
import { DIABETES_META } from "./meta";
import { hubPage } from "./hub";
import { whatIsPage } from "./what-is";
import { typesPage } from "./types";
import { symptomsPage } from "./symptoms";
import { levelsPage } from "./levels";
import { hba1cPage } from "./hba1c";
import { highLowPage } from "./high-low";
import { measurePage } from "./measure";

export const DIABETES_PAGES: Record<DiabetesPageId, DiabetesPage> = {
  hub: hubPage,
  "what-is": whatIsPage,
  types: typesPage,
  symptoms: symptomsPage,
  levels: levelsPage,
  hba1c: hba1cPage,
  "high-low": highLowPage,
  measure: measurePage,
};

export const DIABETES_SUBPAGES: DiabetesPage[] = DIABETES_PAGE_IDS.filter(
  (id) => id !== "hub",
)
  .map((id) => DIABETES_PAGES[id])
  .sort((a, b) => a.meta.order - b.meta.order);

export function diabetesPageByTopic(topic: string): DiabetesPage | null {
  const match = DIABETES_PAGE_IDS.map((id) => DIABETES_PAGES[id]).find(
    (page) => page.meta.id !== "hub" && page.meta.path === `/diabetes/${topic}`,
  );
  return match ?? null;
}

export { DIABETES_META, DIABETES_PAGE_IDS };
export * from "./schema";
export { DIABETES_UI } from "./ui";
export { FIGURES } from "./figures";
