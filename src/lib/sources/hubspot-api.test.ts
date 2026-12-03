import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TICKET_SEARCH_PROPERTIES,
  contactPropertiesWithoutEmail,
  contactReadForbiddenMessage,
  formatHubSpotFailure,
  hubspotAccessToken,
  hubspotObjectsUrl,
  missingScopesFrom,
  propertiesAfterSearch400,
  readHubSpotError,
} from "@/lib/sources/hubspot-api";

describe("hubspot api errors", () => {
  it("parses a HubSpot JSON error body", async () => {
    const response = new Response(
      JSON.stringify({
        message: "Property values were not valid",
        category: "VALIDATION_ERROR",
        errors: [{ code: "PROPERTY_DOESNT_EXIST", context: { propertyName: ["closed_date"] } }],
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
    const body = await readHubSpotError(response);
    assert.equal(body.message, "Property values were not valid");
    assert.equal(body.errors?.[0]?.code, "PROPERTY_DOESNT_EXIST");
  });

  it("includes missing scopes in the failure line", () => {
    const body = { message: "This app hasn't been granted all required scopes", context: { missingScopes: ["crm.objects.contacts.read"] } };
    assert.deepEqual(missingScopesFrom(body), ["crm.objects.contacts.read"]);
    assert.match(formatHubSpotFailure("HubSpot contacts request failed", 403, body), /crm\.objects\.contacts\.read/);
    assert.match(contactReadForbiddenMessage(403, body), /Regenerate the private app token/);
  });

  it("drops email from the contact property list", () => {
    assert.deepEqual(contactPropertiesWithoutEmail(["firstname", "lastname", "email"]), ["firstname", "lastname"]);
    assert.equal(contactPropertiesWithoutEmail(["firstname", "lastname"]), null);
  });

  it("drops the ticket property named in a 400 body", () => {
    const next = propertiesAfterSearch400(TICKET_SEARCH_PROPERTIES, {
      message: "Property values were not valid",
      errors: [{ code: "PROPERTY_DOESNT_EXIST", context: { propertyName: ["closed_date"] } }],
    });
    assert.ok(next);
    assert.equal(next.includes("closed_date"), false);
    assert.equal(next.includes("content"), true);
    assert.equal(next.includes("subject"), true);
  });

  it("strips quotes and whitespace from the access token", () => {
    assert.equal(hubspotAccessToken('  "pat-na1-abc"  '), "pat-na1-abc");
    assert.equal(hubspotAccessToken("'pat-na1-abc'"), "pat-na1-abc");
    assert.equal(hubspotAccessToken(""), "");
  });

  it("uses the 2026-09 objects API", () => {
    assert.equal(hubspotObjectsUrl("companies"), "https://api.hubapi.com/crm/objects/2026-09/companies");
    assert.equal(hubspotObjectsUrl("contacts", "/batch/read"), "https://api.hubapi.com/crm/objects/2026-09/contacts/batch/read");
  });

  it("drops an optional ticket property when the 400 body does not name one", () => {
    const next = propertiesAfterSearch400(TICKET_SEARCH_PROPERTIES, { message: "Invalid input" });
    assert.deepEqual(next, TICKET_SEARCH_PROPERTIES.filter((name) => name !== "content"));
  });
});
