import {
  displayActions,
  DISPLAY_ACTIONS,
  type AccountAccess,
  type AccountAccessInput,
} from "../../shared/account-access.ts";
import { effectiveAccess, type BoardPolicy } from "../../shared/access.ts";
import type { AccessStore } from "./access.ts";
import type { Store, StoredReport, StoredUser } from "./store.ts";
import { newId } from "./crypto.ts";

export class AccountAccessConflict extends Error {}

/** 将旧发布名单等价展开为当前账号的授权，不激活已关闭的旧规则。 */
export function editablePolicy(
  store: Store,
  access: AccessStore,
  report: StoredReport,
): BoardPolicy {
  const previous = access.policy(report.id);
  if (previous?.enabled) return structuredClone(previous);
  return {
    reportId: report.id,
    revision: previous?.revision ?? 0,
    enabled: true,
    grants: report.published
      ? store
          .listUsers()
          .filter(
            (user) =>
              user.role !== "editor" &&
              (report.visibility === "all" ||
                report.viewerIds.includes(user.id)),
          )
          .map((user) => ({
            id: `legacy_${user.id}`,
            subject: "user",
            subjectId: user.id,
            actions: [
              "view",
              ...(report.allowExport ? ["export" as const] : []),
            ],
            pageIds: null,
            visualIds: null,
            hiddenBlockIds: [],
            deniedFields: [],
            filters: [],
          }))
      : [],
  };
}

export function accountAccess(
  store: Store,
  access: AccessStore,
  user: StoredUser,
): AccountAccess {
  const { passwordHash: _secret, ...publicUser } = user;
  const groups = access.groups();
  return {
    user: publicUser,
    homeReportId: access.home(user),
    boards: store.listReports().map((report) => {
      const policy = editablePolicy(store, access, report);
      const matchingGroups = groups.filter((group) =>
        group.userIds.includes(user.id),
      );
      const direct = policy.grants.filter(
        (grant) => grant.subject === "user" && grant.subjectId === user.id,
      );
      const inherited = effectiveAccess(
        user.id,
        false,
        groups,
        {
          ...policy,
          grants: policy.grants.filter((grant) => grant.subject === "group"),
        },
        false,
        false,
      );
      const effective = access.effective(user, report);
      return {
        reportId: report.id,
        name: report.name,
        publishedAt: report.publishedAt,
        revision: policy.revision,
        direct: displayActions(direct.flatMap((grant) => grant.actions)),
        inherited: displayActions(inherited.actions),
        effective: displayActions(effective.actions),
        groupNames: matchingGroups
          .filter((group) =>
            policy.grants.some(
              (grant) =>
                grant.subject === "group" && grant.subjectId === group.id,
            ),
          )
          .map((group) => group.name),
        limited: !!(
          effective.pageIds ||
          effective.visualIds ||
          effective.hiddenBlockIds.length ||
          effective.deniedFields.length ||
          effective.filters.length
        ),
      };
    }),
  };
}

export function saveAccountAccess(
  store: Store,
  access: AccessStore,
  user: StoredUser,
  input: AccountAccessInput,
) {
  if (!input || !Array.isArray(input.changes) || input.changes.length > 5000)
    throw new Error("账号权限清单格式不正确");
  if (user.role === "editor" && input.changes.length)
    throw new Error("管理员始终拥有全部权限，无需逐份授权");
  const seen = new Set<string>();
  const policies = input.changes.map((change) => {
    if (
      !change ||
      typeof change.reportId !== "string" ||
      seen.has(change.reportId) ||
      !Number.isInteger(change.revision) ||
      !Array.isArray(change.actions) ||
      change.actions.some((action) => !DISPLAY_ACTIONS.includes(action))
    )
      throw new Error("账号权限清单格式不正确");
    seen.add(change.reportId);
    if (change.actions.length && !change.actions.includes("view"))
      throw new Error("选择设计、发布或导出时，请同时授予查看权限");
    const report = store.getReport(change.reportId);
    if (!report) throw new Error("看板已被删除，请重新打开权限清单");
    const policy = editablePolicy(store, access, report);
    if (policy.revision !== change.revision)
      throw new AccountAccessConflict(
        "权限已被其他管理员更新，请重新打开后再保存",
      );
    const matching = policy.grants.filter(
      (grant) => grant.subject === "user" && grant.subjectId === user.id,
    );
    if (matching.length)
      for (const grant of matching)
        grant.actions = [...new Set(change.actions)];
    else if (change.actions.length)
      policy.grants.push({
        id: newId("grant"),
        subject: "user",
        subjectId: user.id,
        actions: [...new Set(change.actions)],
        pageIds: null,
        visualIds: null,
        hiddenBlockIds: [],
        deniedFields: [],
        filters: [],
      });
    return policy;
  });
  let home: { userId: string; reportId: string | null } | undefined;
  if (Object.hasOwn(input, "homeReportId")) {
    if (input.homeReportId !== null && typeof input.homeReportId !== "string")
      throw new Error("默认看板格式不正确");
    const target = input.homeReportId
      ? store.getReport(input.homeReportId)
      : null;
    if (input.homeReportId) {
      if (!target?.published)
        throw new Error("默认看板须已发布并允许该账号查看");
      const policy =
        policies.find((policy) => policy.reportId === target.id) ??
        access.policy(target.id);
      const allowed = effectiveAccess(
        user.id,
        user.role === "editor",
        access.groups(),
        policy,
        target.visibility === "all" || target.viewerIds.includes(user.id),
        target.allowExport,
      );
      if (!allowed.actions.includes("view"))
        throw new Error("默认看板须已发布并允许该账号查看");
    }
    home = { userId: user.id, reportId: input.homeReportId ?? null };
  }
  access.saveAccountPolicies(policies, home);
  return accountAccess(store, access, user);
}
