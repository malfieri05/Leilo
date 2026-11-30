/** Live ARK Brain — Weston’s company knowledge Google Doc. */
export const ARK_BRAIN_DOC_DEFAULT_ID = "1kkLVGaMe3TMKWPnUMip-QlduTxkpUYd4zxNhdANcj70";

export function arkBrainDocumentId() {
  return process.env.GOOGLE_DOC_ARK_BRAIN_ID?.trim() || ARK_BRAIN_DOC_DEFAULT_ID;
}

export function arkBrainDocumentUrl() {
  const id = arkBrainDocumentId();
  return `https://docs.google.com/document/d/${encodeURIComponent(id)}/edit`;
}

export function arkBrainDocConfigured() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim());
}