import type {
  ColorMeasurement,
  RecipeVersion,
  TextileFlow,
  TextileSummary,
} from "../../../shared/textile.ts";
import { ApiError, call } from "../api.ts";
import { download, safeFileName } from "../export/download.ts";

export interface SourceColor {
  key: string;
  name: string;
  colorNumber: string;
  measurement: ColorMeasurement;
  rawReflectance: number[] | null;
  wavelengthStart: number | null;
}
export const textileApi = {
  list: () => call<TextileSummary[]>("GET", "/api/textile/flows"),
  create: (body: {
    name?: string;
    colorNumber?: string;
    orderNo?: string;
    demo?: boolean;
  }) => call<TextileFlow>("POST", "/api/textile/flows", body),
  get: (id: string, published = false, revision?: number) =>
    call<TextileFlow>(
      "GET",
      `/api/textile/flows/${id}?mode=${published ? "published" : "draft"}${revision ? `&revision=${revision}` : ""}`,
    ),
  save: (flow: TextileFlow) =>
    call<TextileFlow>("PUT", `/api/textile/flows/${flow.id}`, flow),
  publish: (
    flow: TextileFlow,
    allowExport: boolean,
    visibility: "all" | "users",
    viewerIds: string[],
  ) =>
    call<TextileFlow>("POST", `/api/textile/flows/${flow.id}/publish`, {
      revision: flow.revision,
      allowExport,
      visibility,
      viewerIds,
    }),
  sourceColors: (id: string, query: string) =>
    call<SourceColor[]>(
      "GET",
      `/api/textile/sources/${id}/colors?q=${encodeURIComponent(query)}`,
    ),
  sourceRecipes: (id: string, key: string) =>
    call<RecipeVersion[]>(
      "GET",
      `/api/textile/sources/${id}/colors/${encodeURIComponent(key)}/recipes`,
    ),
  publications: (id: string) =>
    call<{ revision: number; publishedAt: string }[]>(
      "GET",
      `/api/textile/flows/${id}/publications`,
    ),
  qtx: async (
    flow: TextileFlow,
    sampleIds: string[],
    published: boolean,
    revision?: number,
  ) => {
    const res = await fetch(`/api/textile/flows/${flow.id}/qtx`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sampleIds,
        mode: published ? "published" : "draft",
        revision,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new ApiError(res.status, data.error ?? "QTX 下载失败");
    }
    download(await res.blob(), `${safeFileName(flow.name)}.qtx`);
  },
};
