type Permissions = {
  admin: boolean;
  analytics?: string[];
  viewer_only?: boolean;
  manage: string[];
  sell: string[];
  access: string[];
};

export function landingPage(permissions: Permissions) {
  if (permissions.viewer_only)
    return `/admin?event=${encodeURIComponent(permissions.analytics?.[0] ?? "")}`;
  if (permissions.admin || permissions.manage.length) return "/admin";
  if (permissions.sell.length) return "/box-office";
  if (permissions.access.length) return "/access";
  return "/account/tickets";
}
