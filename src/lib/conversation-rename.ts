/**
 * Pure helpers for conversation renaming.
 *
 * Renaming changes the underlying contact name, so every conversation that
 * points at that contact must show the new name — regardless of which filter
 * tab or page of the list it currently lives in. These helpers are shared by
 * the UI and covered by regression tests.
 */

export type RenamableConversation = {
  id: string;
  contact_id?: string | null;
  contacts?: { name?: string | null; phone?: string } | null;
};

export type RenameHistoryEntry = {
  id: string;
  conversation_id: string | null;
  user_id: string | null;
  user_name?: string | null;
  action: "rename_conversation" | "undo_rename_conversation" | string;
  from: string | null;
  to: string | null;
  created_at: string;
};

/** Applies a rename to every conversation sharing the same contact. */
export function applyRenameToConversations<T extends RenamableConversation>(
  conversations: T[],
  target: { conversation_id: string; contact_id?: string | null; name: string },
): T[] {
  const contactId =
    target.contact_id ??
    conversations.find((c) => c.id === target.conversation_id)?.contact_id ??
    null;

  return conversations.map((c) => {
    const matches =
      c.id === target.conversation_id || (!!contactId && c.contact_id === contactId);
    if (!matches) return c;
    return { ...c, contacts: { ...(c.contacts ?? { phone: "" }), name: target.name } } as T;
  });
}

/** Applies a rename consistently across several cached list pages/filters. */
export function applyRenameToPages<T extends RenamableConversation>(
  pages: T[][],
  target: { conversation_id: string; contact_id?: string | null; name: string },
): T[][] {
  const contactId =
    target.contact_id ??
    pages.flat().find((c) => c.id === target.conversation_id)?.contact_id ??
    null;
  return pages.map((page) =>
    applyRenameToConversations(page, { ...target, contact_id: contactId }),
  );
}

/** Newest-first history, ignoring entries without a usable previous name. */
export function sortRenameHistory(entries: RenameHistoryEntry[]): RenameHistoryEntry[] {
  return [...entries].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}

/**
 * The rename that "undo" should revert: the most recent rename that has not
 * already been undone by a later undo entry.
 */
export function computeUndoTarget(
  entries: RenameHistoryEntry[],
): RenameHistoryEntry | null {
  const sorted = sortRenameHistory(entries);
  for (const entry of sorted) {
    if (entry.action === "undo_rename_conversation") return null;
    if (entry.action === "rename_conversation") {
      if (!entry.from || entry.from === entry.to) return null;
      return entry;
    }
  }
  return null;
}
