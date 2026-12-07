/** Live ARK Brain — Weston’s company knowledge Google Doc. */
export const ARK_BRAIN_DOC_DEFAULT_ID = "1kkLVGaMe3TMKWPnUMip-QlduTxkpUYd4zxNhdANcj70";

export function arkBrainDocumentId() {
  return process.env.GOOGLE_DOC_ARK_BRAIN_ID?.trim() || ARK_BRAIN_DOC_DEFAULT_ID;
}

export function arkBrainDocumentUrl() {
  const id = arkBrainDocumentId();
  return `https://docs.google.com/document/d/${encodeURIComponent(id)}/edit`;
}

/** Weston doc — "Start Here" heading when using the default doc id. */
export const ARK_BRAIN_DOC_DEFAULT_OPEN_URL =
  "https://docs.google.com/document/d/1kkLVGaMe3TMKWPnUMip-QlduTxkpUYd4zxNhdANcj70/edit?tab=t.0#heading=h.2czb1i8mgp1x";

export function arkBrainDocumentOpenUrl() {
  return arkBrainDocumentId() === ARK_BRAIN_DOC_DEFAULT_ID
    ? ARK_BRAIN_DOC_DEFAULT_OPEN_URL
    : arkBrainDocumentUrl();
}

export function arkBrainDocConfigured() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim());
}