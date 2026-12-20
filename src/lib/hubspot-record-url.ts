/** HubSpot portal used by this workspace. Existing account links keep their own hardcoded URLs. */
export const HUBSPOT_PORTAL_ID = "21506788";

const ORDER_OBJECT_ID = "0-123";

export function hubspotCompanyRecordUrl(companyId: string | null | undefined) {
  const id = companyId?.trim() ?? "";
  if (!id) return null;
  return `https://app.hubspot.com/contacts/${HUBSPOT_PORTAL_ID}/company/${id}`;
}

const ACTIVITY_OBJECT_IDS: Record<string, string> = {
  note: "0-46",
  call: "0-48",
  email: "0-49",
  meeting: "0-47",
  task: "0-27",
};

export function hubspotActivityRecordUrl(type: string, id: string | null | undefined) {
  const objectId = ACTIVITY_OBJECT_IDS[type];
  const recordId = id?.trim() ?? "";
  if (!objectId || !recordId) return null;
  return `https://app.hubspot.com/contacts/${HUBSPOT_PORTAL_ID}/record/${objectId}/${recordId}`;
}

export function hubspotOrderRecordUrl(orderId: string | null | undefined) {
  const id = orderId?.trim() ?? "";
  if (!id) return null;
  return `https://app.hubspot.com/contacts/${HUBSPOT_PORTAL_ID}/record/${ORDER_OBJECT_ID}/${id}`;
}
