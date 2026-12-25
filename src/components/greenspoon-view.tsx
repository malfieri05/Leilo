import type { ReactNode } from "react";
import { Panel } from "@/components/panel";

const LINKS: { label: string; url: string; icon: ReactNode }[] = [
  {
    label: "Greenspoon Spooniverse",
    url: "https://app.powerbi.com/groups/me/apps/03e167ea-7520-4eb1-baf3-8def04ee69ac/reports/eaf481df-5a1c-4901-8402-51b6e980f8f7/d5962196bd23dcec43d0?ctid=d7c949ee-52e1-43be-a5c6-75b7636ce1b2&experience=power-bi",
    icon: <path d="M4 16.5V10M8 16.5V6.5M12 16.5V9M16 16.5V3.5" />,
  },
  {
    label: "Greenspoon/Leilo OneDrive",
    url: "https://netorg567312-my.sharepoint.com/personal/maren_trocki_greenspoonsales_com/_layouts/15/onedrive.aspx?id=%2Fpersonal%2Fmaren%5Ftrocki%5Fgreenspoonsales%5Fcom%2FDocuments%2FShared%20with%20Brands%2FLeilo&ga=1",
    icon: <path d="M6 15.5a3.5 3.5 0 0 1-.4-7 4.75 4.75 0 0 1 9-.9 4 4 0 0 1-.6 7.9H6z" />,
  },
  {
    label: "Greenspoon Google Drive",
    url: "https://drive.google.com/drive/folders/1PizVhULNJsAW2vGayXEAa34DJww30bg7",
    icon: <path d="M2.75 5.5c0-.7.55-1.25 1.25-1.25h3.6l1.9 2H16c.7 0 1.25.55 1.25 1.25v7c0 .7-.55 1.25-1.25 1.25H4c-.7 0-1.25-.55-1.25-1.25v-9z" />,
  },
];

export function GreenspoonView() {
  return (
    <Panel title="Reports and files" csv={null}>
      <ul className="grid gap-4 lg:grid-cols-3">
        {LINKS.map((link) => (
          <li key={link.label}>
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-[10px] border border-line bg-cream px-4 py-4 font-medium text-heading transition hover:border-lagoon hover:bg-foam"
            >
              <svg
                viewBox="0 0 20 20"
                aria-hidden
                className="h-6 w-6 shrink-0 text-heading"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {link.icon}
              </svg>
              <span className="min-w-0 flex-1">{link.label}</span>
              <span aria-hidden className="text-muted">
                ↗
              </span>
              <span className="sr-only"> (new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
