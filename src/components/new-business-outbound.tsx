import { Panel } from "@/components/panel";
import { SymboCallWindow } from "@/components/symbo-call-window";
import { sendHeyreachReplyAction } from "@/app/(dashboard)/leads/actions";
import { loadHeyreachOutboundOverview } from "@/lib/heyreach/outbound-overview";
import { iveeOutboundFolderUrl } from "@/lib/outbound-resource-links";
import { loadSymboCallCounts } from "@/lib/symbo/call-metrics";

const HEYREACH_APP_URL = "https://app.heyreach.io/app/";
const SYMBO_APP_URL = "https://app.symbo.ai/";

export async function NewBusinessOutboundScaffold() {
  const [heyreach, calls] = await Promise.all([loadHeyreachOutboundOverview(), loadSymboCallCounts()]);
  const ready = heyreach.snapshot.state === "ready";
  const unibox = heyreach.conversations.length > 0 ? heyreach.conversations : [];

  return (
    <section aria-labelledby="outbound-heading" className="flex flex-col gap-4">
      <h2 id="outbound-heading" className="sr-only">
        Outbound channels
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Outbound LinkedIn" action={ready ? "HeyReach API connected" : "Set HEYREACH_API_KEY"}>
          <p className="text-sm text-muted">
            Active HeyReach campaigns and messages sent in the last 14 days. Replies land here from HeyReach webhooks,
            and recent inbox threads when the API allows them.
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-[10px] border border-line bg-paper px-3 py-3">
              <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted">Active campaigns</dt>
              <dd className="mt-1 font-display text-2xl text-heading">
                {heyreach.snapshot.state === "ready" ? heyreach.snapshot.activeCampaigns : "—"}
              </dd>
            </div>
            <div className="rounded-[10px] border border-line bg-paper px-3 py-3">
              <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted">Messages sent · 14 days</dt>
              <dd className="mt-1 font-display text-2xl text-heading">{ready ? heyreach.messagesSent14d.toLocaleString() : "—"}</dd>
            </div>
          </dl>
          {heyreach.snapshot.state === "error" ? (
            <p className="mt-3 text-sm text-heading">{heyreach.snapshot.message}</p>
          ) : null}
          {ready && heyreach.activeNames.length > 0 ? (
            <ul className="mt-4 flex flex-col gap-1 text-sm text-heading">
              {heyreach.activeNames.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          ) : null}
          <div className="mt-5 border-t border-line pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-display text-lg text-heading">Unibox</h3>
              <a href={HEYREACH_APP_URL} target="_blank" rel="noreferrer" className="text-sm font-semibold text-heading underline">
                Open HeyReach
              </a>
            </div>
            {heyreach.replies.length === 0 && unibox.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                No replies in the last 14 days. Point HeyReach webhooks at ARK for reply notifications.
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-3">
                {heyreach.replies.map((reply) => (
                  <li key={reply.id} className="border-t border-line pt-3 first:border-t-0 first:pt-0">
                    <p className="text-sm font-semibold text-heading">{reply.lead}</p>
                    <p className="text-xs text-muted">{reply.campaign ?? "Campaign"} · {reply.receivedAt ? reply.receivedAt.slice(0, 10) : ""}</p>
                    {reply.message ? <p className="mt-1 text-sm text-muted">{reply.message}</p> : null}
                  </li>
                ))}
                {unibox.map((thread) => (
                  <li key={thread.id} className="border-t border-line pt-3">
                    <p className="text-sm font-semibold text-heading">{thread.lead}</p>
                    <p className="text-xs text-muted">{thread.at ? thread.at.slice(0, 16).replace("T", " ") : "Inbox"}</p>
                    {thread.preview ? <p className="mt-1 text-sm text-muted">{thread.preview}</p> : null}
                    {heyreach.canReply && thread.accountId != null ? (
                      <form action={sendHeyreachReplyAction} className="mt-2 flex flex-col gap-2">
                        <input type="hidden" name="conversationId" value={thread.id} />
                        <input type="hidden" name="linkedInAccountId" value={thread.accountId} />
                        <textarea
                          name="message"
                          rows={2}
                          placeholder="Reply on LinkedIn"
                          className="rounded-[10px] border border-line bg-paper px-3 py-2 text-sm text-heading"
                        />
                        <button type="submit" className="self-start rounded-full bg-heading px-3 py-1.5 text-xs font-semibold text-paper">
                          Send reply
                        </button>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>

        <Panel title="Outbound Callers" action="Symbo">
          <p className="text-sm text-muted">
            Calls from Symbo webhooks, grouped by user. Map ids to names with SYMBO_USER_LABELS. Ivee’s outbound folder
            still needs a reorganize before Drive can feed new-account revenue.
          </p>
          <p className="mt-2 text-sm">
            <a href={SYMBO_APP_URL} target="_blank" rel="noreferrer" className="font-semibold text-heading underline">
              Open Symbo
            </a>
            <span className="text-muted"> · </span>
            <a href={iveeOutboundFolderUrl()} target="_blank" rel="noreferrer" className="font-semibold text-heading underline">
              Ivee outbound folder
            </a>
          </p>
          <SymboCallWindow counts={calls} />
        </Panel>
      </div>
    </section>
  );
}
