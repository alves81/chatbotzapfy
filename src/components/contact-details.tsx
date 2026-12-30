import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QueueChip } from "@/components/queue-chip";
import { contactDisplayName, formatPhoneDisplay } from "@/lib/phone";
import { formatTaxId } from "@/lib/tax-id";

type Contact = {
  name: string | null;
  phone: string | null;
  email?: string | null;
  city?: string | null;
  state?: string | null;
  company_name?: string | null;
  cpf_cnpj?: string | null;
  notes?: string | null;
  contact_tags?: { tags: { id: string; name: string; color: string } | null }[] | null;
};

/** Dados do contato ao lado da conversa. Só aparece o que está preenchido. */
export function ContactDetails({ contact, isGroup, onEdit }: { contact: Contact | null; isGroup: boolean; onEdit: () => void }) {
  const tags = (contact?.contact_tags ?? []).flatMap((t) => (t.tags ? [t.tags] : []));
  const fields: [string, string | null | undefined][] = [
    ["Empresa", contact?.company_name],
    ["CPF/CNPJ", contact?.cpf_cnpj && formatTaxId(contact.cpf_cnpj)],
    ["Cidade", [contact?.city, contact?.state].map((v) => v?.trim()).filter(Boolean).join(" · ")],
    ["E-mail", contact?.email],
  ];
  const filled = fields.filter(([, v]) => v?.trim());
  return (
    <div className="space-y-2">
      <div>
        <p className="text-xs font-medium uppercase text-muted-foreground">{isGroup ? "Grupo" : "Contato"}</p>
        <p className="break-words text-sm font-semibold">{contactDisplayName(contact?.name, contact?.phone) || "—"}</p>
        {!isGroup && <p className="text-xs tabular-nums text-muted-foreground">{formatPhoneDisplay(contact?.phone)}</p>}
      </div>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Etiquetas">
          {tags.map((t) => (
            <li key={t.id} className="max-w-full rounded-full border px-2 py-0.5">
              <QueueChip queue={t} />
            </li>
          ))}
        </ul>
      )}
      {filled.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
          {filled.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="break-words tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {contact?.notes?.trim() && (
        <div className="text-xs">
          <p className="text-muted-foreground">Observações</p>
          <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words">{contact.notes.trim()}</p>
        </div>
      )}
      <Button size="sm" variant="ghost" className="-ml-2 h-8 px-2 text-xs" onClick={onEdit} disabled={!contact}>
        <Pencil className="h-3.5 w-3.5" /> {isGroup ? "Editar grupo" : filled.length || tags.length ? "Editar contato" : "Completar cadastro"}
      </Button>
    </div>
  );
}
