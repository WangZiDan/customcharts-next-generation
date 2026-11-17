import type { PublicationMenuOptions } from "../../shared/publications.ts";
import type { ReportDoc } from "../../shared/types.ts";

/** 入口页只从调用者获准的页面中选择，避免暴露已隐藏的页面标识。 */
export function menuOptions(
  input: PublicationMenuOptions | undefined,
  doc: ReportDoc,
  name: string,
): PublicationMenuOptions {
  return {
    name: input?.name || name,
    order: input?.order ?? 0,
    startPageId: doc.pages.some((page) => page.id === input?.startPageId)
      ? input!.startPageId
      : (doc.pages[0]?.id ?? ""),
  };
}
export function readMenu(
  input: unknown,
  doc: ReportDoc,
  name: string,
): PublicationMenuOptions {
  if (input === undefined) return menuOptions(undefined, doc, name);
  if (!input || typeof input !== "object")
    throw new Error("发布菜单格式不正确");
  const candidate = input as Partial<PublicationMenuOptions>;
  if (
    typeof candidate.name !== "string" ||
    !candidate.name.trim() ||
    candidate.name.length > 120 ||
    !Number.isInteger(candidate.order) ||
    Math.abs(candidate.order!) > 100000 ||
    typeof candidate.startPageId !== "string" ||
    !doc.pages.some((page) => page.id === candidate.startPageId)
  )
    throw new Error("请填写菜单名称、有效的默认页面和整数排序");
  return {
    name: candidate.name.trim(),
    order: candidate.order!,
    startPageId: candidate.startPageId,
  };
}
