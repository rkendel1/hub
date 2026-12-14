/**
 * Module permissions inside Hub. Each module's functions declare their permissions with the module's name in front
 * (scripts/port-module.mjs: "tasks.read" in My Work is "mywork.tasks.read" in Hub), so one module's grants never
 * open another module's functions. FeltKit's own services (files, notifications, jobs, ...) are shared by the whole
 * application and keep their names.
 */
const BUILTIN = new Set(["apikeys", "authority", "configuration", "credential", "feltkit", "files", "intelligence", "jobs", "notifications", "schedules", "secrets", "tenant", "webhooks", "integrations"]);

/** A product's role list as the product wrote it, with its own permissions moved under the module's name. */
export function scoped(module: string, permissions: readonly string[]): string[] {
  return permissions.map((p) => (BUILTIN.has(p.split(".")[0]!) ? p : `${module}.${p}`));
}
