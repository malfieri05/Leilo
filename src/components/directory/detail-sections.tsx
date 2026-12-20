import { Panel } from "@/components/panel";
import { EmptyRows } from "@/components/directory/directory-ui";
import type { ContactRow } from "@/lib/directory/types";

export function ContactsPanel({ contacts }: { contacts: ContactRow[] }) {
  return (
    <Panel title="Contacts" action="Up to 3 from HubSpot">
      {contacts.length === 0 ? (
        <EmptyRows>No contacts synced for this company.</EmptyRows>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {contacts.map((contact) => (
            <li key={contact.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="font-medium text-heading">{contact.name}</span>
              {contact.jobTitle ? <span className="text-muted">{contact.jobTitle}</span> : null}
              {contact.email ? (
                <a href={`mailto:${contact.email}`} className="text-muted underline">
                  {contact.email}
                </a>
              ) : null}
              {contact.phone ? (
                <a href={`tel:${contact.phone}`} className="text-muted underline">
                  {contact.phone}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
