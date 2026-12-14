import { MODULES, PERMISSIONS, PERMISSION_MODULE } from "@/lib/catalog";
/** Permissions grouped by module, administration first. */
export function permissionGroups() {
  const groups: { name: string; perms: { key: string; label: string }[] }[] = [{ name: "Administration and reports", perms: [] }];
  for (const m of MODULES) groups.push({ name: m.name, perms: [] });
  for (const [key, l] of Object.entries(PERMISSIONS)) {
    const mod = PERMISSION_MODULE[key];
    const g = mod ? groups.find((x) => x.name === MODULES.find((m) => m.key === mod)!.name)! : groups[0];
    g.perms.push({ key, label: l });
  }
  return groups.filter((g) => g.perms.length);
}
