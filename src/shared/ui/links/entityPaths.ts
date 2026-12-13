/** One place for "where does this record live" so every table links the same way. */
export const entityPath = {
  user: (userId: number | string) => `/users/${userId}/journey`,
  engagement: (code: string) => `/engagements/${encodeURIComponent(code.trim())}`,
  camp: (campNo: number | string) => `/organisations/camps/${campNo}`,
  diagnosticPackage: (packageId: number | string) => `/diagnostics/packages/${packageId}`,
  ticket: (ticketId: number | string) => `/support/${ticketId}`,
  notificationService: (serviceId: number | string) => `/notifications/services/${serviceId}`,
  notificationEvent: (eventCode: string) =>
    `/notifications/notifications/events/${encodeURIComponent(eventCode)}`,
};
