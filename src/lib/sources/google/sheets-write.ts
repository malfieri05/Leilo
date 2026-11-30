export async function writeSheetValues(
  token: string,
  spreadsheetId: string,
  range: string,
  values: string[][],
) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`;
  const response = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ values }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Sheets write failed (${response.status}): ${text.slice(0, 200)}`);
  }
}