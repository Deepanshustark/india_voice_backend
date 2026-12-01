const PERMISSION_GROUPS = {
  dashboard: ["dashboard.access","dashboard.stats.view","dashboard.activities.view"],
  posts: ["posts.read_published","posts.read_pending","posts.create","posts.edit_own","posts.edit_all","posts.submit","posts.approve","posts.reject","posts.publish","posts.delete"],
  media: ["media.upload_images","media.upload_videos","media.manage","media.delete"],
  editorial: ["editorial.categories.manage","editorial.tags.manage","editorial.headlines.edit","editorial.content.manage"],
  grievances: ["grievances.view","grievances.manage_assigned","grievances.assign_reporters","grievances.publish"],
  users: ["users.view_team","users.view_public","users.edit","users.block_public","users.manage_permissions"],
  services: ["services.view_jobs","services.manage_applications","services.view_branding","services.manage_branding"],
  analytics: ["analytics.view","feedback.view","feedback.manage"],
  admin: ["settings.manage","admins.manage"],
};
const ALL_PERMISSIONS = Object.values(PERMISSION_GROUPS).flat();
function legacyPermissions(user) {
  if (user.role === "full-admin" || user.fullAccess === true) return ALL_PERMISSIONS;
  if (user.role === "read-only-admin" || user.accessLevel === "view-only") return [
    "dashboard.access","dashboard.stats.view","dashboard.activities.view","posts.read_published","posts.read_pending",
    "users.view_team","users.view_public","services.view_jobs","services.view_branding","grievances.view","analytics.view","feedback.view"
  ];
  if (user.role === "reporter") {
    if (user.accountType === "public-contributor" || user.accountType === "public-user") return [];
    if (user.accessLevel === "full-access") return ["dashboard.access","dashboard.stats.view","posts.read_published","posts.read_pending","posts.create","posts.edit_own","posts.submit","media.upload_images","grievances.manage_assigned","feedback.view"];
    if (user.accessLevel === "view-only") return ["dashboard.access","posts.read_published","posts.read_pending","grievances.manage_assigned","feedback.view"];
    return ["dashboard.access","posts.read_published","posts.create","posts.edit_own","posts.submit","media.upload_images","grievances.manage_assigned","feedback.view"];
  }
  return [];
}

export { PERMISSION_GROUPS, ALL_PERMISSIONS, legacyPermissions };
