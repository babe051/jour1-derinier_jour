/** Noms de collections Firestore, tous préfixés `gdf_` pour ne jamais entrer en collision avec le musée. */
export const C = {
  staff: "gdf_staff",
  users: "gdf_users",
  requests: "gdf_requests",
  memberships: "gdf_memberships",
  contributions: "gdf_contributions",
  notifications: "gdf_notifications",
  departures: "gdf_departures",
  summaries: "gdf_summaries",
  retentionLog: "gdf_retention_log",
  system: "gdf_system",
} as const;
