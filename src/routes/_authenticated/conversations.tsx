import { plural } from "@/lib/utils";
import { createFileRoute } from "@tanstack/react-router";
import { friendlyError } from "@/lib/friendly-error";
import { lengthNotice } from "@/lib/message-limit";
import { keepIfDirty } from "@/lib/keep-dialog";
import { selectFiles, type Attachment, type AttachmentKind } from "@/lib/attachments";
import { useToastsBelow } from "@/hooks/use-toasts-below";
import { AttachmentDialog } from "@/components/attachment-dialog";
import { ContactSchedules, contactSchedulesKey } from "@/components/contact-schedules";
import { micErrorText } from "@/lib/mic-error";
import { conversationLabel, listMove } from "@/lib/conversation-label";
import { PENDING_COLOR, conversationStatusLabel, isAutomatedOrigin, messageOriginLabel, messageStatusLabel } from "@/lib/labels";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { historyAfter, isMessageTimestamp, prependOlder, REFRESH_CAP, type HistoryState } from "@/lib/message-history";
import { QueueChip, QueueFiberBar } from "@/components/queue-chip";
import { onlineManager, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FEATURES } from "@/lib/features";
import { canSendFreeform } from "@/lib/whatsapp/window";
import { MetaTemplateSender } from "@/components/meta-template-sender";
import { splitHighlight } from "@/lib/highlight";
import {
  Send,
  Search,
  ChevronUp,
  ChevronDown,
  CheckCircle2,
  Clock4,
  MessageSquare,
  StickyNote,
  FileText,
  Paperclip,
  Zap,
  Image as ImageIcon,
  Video as VideoIcon,
  Keyboard,
  MapPin,
  Mic,
  X,
  Music,
  UserPlus,
  Play,
  UserRound,
  UserCog,
  ArrowRightLeft,
  Plus,
  Users,
  ArrowDown,
  ArrowDownUp,
  Clock,
  RotateCw,
  PanelRight,
  Smartphone,
  CalendarClock,
  ListChecks,
  Reply,
  Forward,
  ChevronLeft,
  CheckSquare,
  Loader2,
  Pencil,
  SlidersHorizontal,
  MoreHorizontal,
  Merge,
  WifiOff,
} from "lucide-react";
import { listQuickReplies } from "@/lib/templates.functions";
import { fillQuickReply, filterQuickReplies, quickReplyQuery, type QuickReply } from "@/lib/quick-replies";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { groupByDay, formatListTime, formatWait, waitTone } from "@/lib/conversation-time";



import { AppShell } from "@/components/app-shell";
import { contactDisplayName, formatPhoneDisplay } from "@/lib/phone";
import { useSidebar } from "@/components/ui/sidebar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { createInboundNotifier, inboundAlertText } from "@/lib/inbound-alert";
import { beep } from "@/lib/alert-sound";
import { SoundToggle } from "@/components/sound-toggle";
import { markOwnChange } from "@/components/company-alerts";
import { visiblePending, type PendingSend } from "@/lib/pending-send";
import { outbox, useOutbox } from "@/lib/outbox";
import { readResume, resumeConversation, saveResume, type InboxFilter, type ReplyTarget } from "@/lib/inbox-resume";
import { applyMessageChange } from "@/lib/realtime-messages";
import { withEntry } from "@/lib/by-conversation";
import { canClaim, canStart, reopenHint } from "@/lib/claim";
import { countByStatus, countNewAfter } from "@/lib/conv-search";
import { friendlyText, mapUrl } from "@/lib/message-text";
import { useIsMobile } from "@/hooks/use-mobile";
import { nextConversation } from "@/lib/next-conversation";
import { onlyWaiting, waitingFirst } from "@/lib/waiting";
import { isRefused, resendKind } from "@/lib/refused";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { hasFolder, kindOfFile, pastedFiles } from "@/lib/paste-file";
import { shortNames } from "@/lib/owner-name";
import { filterByQueue, NO_QUEUE, queueSegments as segmentsByQueue, type QueueSegment } from "@/lib/queue-filter";
import { loadState } from "@/lib/load-state";
import { getShowGroups, setShowGroups, useShowGroups } from "@/lib/show-groups";
import { useAuth } from "@/components/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/error-state";
import { ContactAvatar, useContactPhotos } from "@/components/contact-avatar";
import { useUpdateGuard } from "@/lib/auto-update";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { LastMessage, lastMessageText, mediaKind } from "@/components/last-message";
import { ContactDetails } from "@/components/contact-details";
import { QuotePreview, type Quote } from "@/components/quote-preview";
import { AudioPlayer } from "@/components/audio-player";
import { ImageViewer, type ViewerImage } from "@/components/image-viewer";
import { isForwardableMedia } from "@/lib/media";
import {
  SaveContactModal,
  TransferModal,
  UNDO_MS,
  NewConversationModal,
} from "@/components/conversation-modals";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ForwardMessagesModal, ScheduleMessageModal } from "@/components/chat-action-modals";
import { MergeDuplicatesButton, RenameHistory } from "@/components/conversation-maintenance";
import {
  listConversations,
  renameConversation,

  closeConversations,
  undoCloseConversations,
  deleteConversations,
  conversationStatusCounts,
  getConversation,
  forwardMessages,
  getMessages,
  searchMessageHistory,
  sendInboxMessage,
  sendInboxMedia,
  sendInboxAudio,
  transcribeMessage,
  markConversationRead,
  transferConversation,
  undoTransfer,
  setConversationStatus,
  listNotes,
  addNote,
  listTeamUsers,
  listQueuesForSelect,
  claimConversation,
  releaseConversation,
  startConversation,
  claimConversations,
  releaseConversations,
} from "@/lib/inbox.functions";


export const Route = createFileRoute("/_authenticated/conversations")({
  validateSearch: (search: Record<string, unknown>): { c?: string; m?: string } => ({
    ...(typeof search["c"] === "string" ? { c: search["c"] } : {}),
    ...(typeof search["m"] === "string" ? { m: search["m"] } : {}),
  }),
  component: Page,
});

type ConvRow = {
  id: string;
  status: string;
  unread_count: number;
  last_message: string | null;
  last_message_at: string | null;
  waiting_since: string | null;
  refused?: boolean;
  assigned_user_id: string | null;
  queue_id: string | null;
  is_group?: boolean | null;
  remote_jid?: string | null;
  contacts: { name: string | null; phone: string } | null;
  instances: { name: string } | null;
  queues: { name: string; color: string } | null;
  /** Na busca: trecho da mensagem que bateu com o que foi digitado. */
  match_text?: string | null;
  match_id?: string | null;
};

type SortMode = "recent" | "oldest" | "unread" | "name";
const SORT_KEY = "inbox:sort";
const QUEUE_KEY = "inbox:queue:";
const MINE_KEY = "inbox:mine:";
const WAITING_KEY = "inbox:waiting:";
function readQueueFilter(userId: string): Omit<QueueSegment, "count"> | null {
  try {
    return JSON.parse(window.localStorage.getItem(QUEUE_KEY + userId) ?? "null");
  } catch {
    return null;
  }
}


type InboxMessage = {
  id: string;
  conversation_id?: string;
  from_me: boolean | string | number | null;
  message_type: string;
  content: string | null;
  media_url?: string | null;
  file_name?: string | null;
  transcript?: string | null;
  caption: string | null;
  status: string | null;
  timestamp: string | null;
  participant_jid?: string | null;
  participant_name?: string | null;
  origin?: string | null;
  sent_by_user_id?: string | null;
  sender?: { name: string | null } | null;
  reply_to_message_id?: string | null;
  bot_choice?: string | null;
  edited_at?: string | null;
  original_text?: string | null;
};

// Cabeçalho da conversa: no celular e entre 768 e 1024px a coluna é estreita, e essas ações vão para o menu "⋯".
const HEADER_WIDE = "hidden sm:max-md:inline-flex lg:inline-flex";
const HEADER_NARROW = "sm:max-md:hidden lg:hidden";
/** Abaixo disso os dados do contato abrem numa gaveta, para a conversa não ficar espremida. */
const PANEL_BESIDE_MIN = 1200;
const WAIT_COLOR = {
  // Mais de 1 h: o único vermelho da lista, em selo tingido.
  overdue: "rounded-full bg-destructive/10 px-1.5 font-semibold leading-[18px] text-[#b91c1c] dark:bg-destructive/20 dark:text-[#fca5a5]",
  warn: "text-[#b45309] dark:text-warning",
  ok: "text-muted-foreground",
};
const LIVE_POLL_MS = 30_000;
/** Conversas visitadas ficam guardadas por 30 min e reabrem na hora. */
const MSG_CACHE_MS = 30 * 60_000;
const TAB_COUNT = "ml-0.5 tabular-nums xl:ml-1";
const SWAP_GUARD_MS = 800;

function isOutbound(value: unknown) {
  return value === true || value === 1 || String(value).toLowerCase() === "true";
}

type AlertConv = { is_group?: boolean | null; status?: string | null; assigned_user_id?: string | null; contacts?: { name: string | null; phone: string | null } | null; queues?: { name: string } | null };
async function fetchAlertConv(id: string): Promise<AlertConv | null> {
  const { data, error } = await supabase.from("conversations").select("is_group, status, assigned_user_id, contacts(name, phone), queues(name)").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as AlertConv | null;
}

// Tempo para dar conta de ler e clicar em "Desfazer".

function Page() {
  const qc = useQueryClient();
  const listFn = useServerFn(listConversations);
  const countsFn = useServerFn(conversationStatusCounts);

  const getConvFn = useServerFn(getConversation);
  const getMsgsFn = useServerFn(getMessages);
  const forwardFn = useServerFn(forwardMessages);
  const sendFn = useServerFn(sendInboxMessage);
  const sendMediaFn = useServerFn(sendInboxMedia);
  const sendAudioFn = useServerFn(sendInboxAudio);
  const transcribeFn = useServerFn(transcribeMessage);
  // Transcribe a freshly sent audio in the background, with progress toast.
  const autoTranscribe = (messageId: string | null | undefined, convId: string) => {
    if (!messageId || !FEATURES.transcription) return;
    const id = toast.loading("Transcrevendo áudio…");
    transcribeFn({ data: { message_id: messageId } })
      .then(() => {
        toast.success("Transcrição pronta — já pode ser pesquisada", { id });
        qc.invalidateQueries({ queryKey: ["inbox-msgs", convId] });
      })
      .catch((e: any) => toast.error(friendlyError(e, "Falha ao transcrever"), { id }));
  };
  const markReadFn = useServerFn(markConversationRead);
  const transferFn = useServerFn(transferConversation);
  const undoTransferFn = useServerFn(undoTransfer);
  const statusFn = useServerFn(setConversationStatus);
  const listNotesFn = useServerFn(listNotes);
  const addNoteFn = useServerFn(addNote);
  const usersFn = useServerFn(listTeamUsers);
  const queuesFn = useServerFn(listQueuesForSelect);
  const claimFn = useServerFn(claimConversation);
  const startFn = useServerFn(startConversation);
  const releaseFn = useServerFn(releaseConversation);


  const { session, profile, hasAnyRole } = useAuth();
  // Disponível antes do perfil: o que ficou guardado precisa estar na primeira pintura.
  const authId = session?.user.id ?? "";
  const [resume] = useState(() => readResume(authId));
  const [filter, setFilter] = useState<InboxFilter>(() => resume?.filter ?? "open");
  const [mine, setMine] = useState(false);
  const isMobile = useIsMobile();
  const [waitingOnly, setWaitingOnly] = useState(false);
  // Fila escolhida na barra, lembrada por atendente neste navegador.
  const userId = (profile as any)?.id as string | undefined;
  const userIdRef = useRef(userId);
  useEffect(() => { userIdRef.current = userId; }, [userId]);
  const [queueFilter, setQueueFilter] = useState<Omit<QueueSegment, "count"> | null>(null);
  useEffect(() => {
    if (!userId) return;
    setQueueFilter(readQueueFilter(userId));
    setMine(window.localStorage.getItem(MINE_KEY + userId) === "1");
    setWaitingOnly(window.localStorage.getItem(WAITING_KEY + userId) === "1");
  }, [userId]);
  const chooseMine = (on: boolean) => {
    setMine(on);
    if (!userId) return;
    if (on) window.localStorage.setItem(MINE_KEY + userId, "1");
    else window.localStorage.removeItem(MINE_KEY + userId);
  };
  const chooseWaiting = (on: boolean) => {
    setWaitingOnly(on);
    if (!userId) return;
    if (on) window.localStorage.setItem(WAITING_KEY + userId, "1");
    else window.localStorage.removeItem(WAITING_KEY + userId);
  };
  const chooseQueue = (s: Omit<QueueSegment, "count"> | null) => {
    const next = s && { id: s.id, name: s.name, color: s.color };
    setQueueFilter(next);
    if (!userId) return;
    if (next) window.localStorage.setItem(QUEUE_KEY + userId, JSON.stringify(next));
    else window.localStorage.removeItem(QUEUE_KEY + userId);
  };
  const [q, setQ] = useState("");
  // A busca espera uma pausa na digitação; apagar o texto volta para a aba na hora.
  const [qSettled, setQSettled] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQSettled(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const listTerm = q.trim() ? qSettled : "";
  const [sort, setSort] = useState<SortMode>(() => {
    if (typeof window === "undefined") return "recent";
    const v = window.localStorage.getItem(SORT_KEY);
    return v === "oldest" || v === "unread" || v === "name" ? v : "recent";
  });
  useEffect(() => {
    if (typeof window !== "undefined") window.localStorage.setItem(SORT_KEY, sort);
  }, [sort]);
  const showGroups = useShowGroups();
  const deepLink = Route.useSearch();
  const [selectedId, setSelectedId] = useState<string | null>(() => resumeConversation(resume, deepLink.c, window.innerWidth < 768));
  useEffect(() => { if (deepLink.c) setSelectedId(deepLink.c); }, [deepLink.c]);

  const selectedIdRef = useRef<string | null>(null);
  useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);
  // Texto, citação e nota ficam presos à conversa em que começaram: trocar de cliente nunca os leva junto.
  const [drafts, setDrafts] = useState<Record<string, string>>(() => resume?.drafts ?? {});
  const draft = (selectedId && drafts[selectedId]) || "";
  const draftSize = lengthNotice(draft);
  const setDraft = (text: string) => { if (selectedId) setDrafts((m) => withEntry(m, selectedId, text)); };
  const [replies, setReplies] = useState<Record<string, ReplyTarget>>(() => resume?.replies ?? {});
  const replyTo = (selectedId && replies[selectedId]) || null;
  const setReplyTo = (r: ReplyTarget | null) => { if (selectedId) setReplies((m) => withEntry(m, selectedId, r)); };
  // Busca dentro da conversa aberta: "jump" é a mensagem para onde a tela deve ir.
  const [convSearchOpen, setConvSearchOpen] = useState(false);
  // Gaveta com responsável, fila e notas, para telas sem a coluna da direita.
  const [detailsOpen, setDetailsOpen] = useState(false);
  useEffect(() => setDetailsOpen(false), [selectedId]);
  // Mede o espaço que sobra ao lado do menu: com ele fixo aberto, a mesma janela tem 208px a menos.
  const [panelBeside, setPanelBeside] = useState(false);
  useEffect(() => setDetailsOpen(false), [panelBeside]);
  const columnsRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const measure = () => setPanelBeside(node.clientWidth >= PANEL_BESIDE_MIN);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const [convSearch, setConvSearch] = useState("");
  const [convSearchTerm, setConvSearchTerm] = useState("");
  const [hitIndex, setHitIndex] = useState(0);
  const [jump, setJump] = useState<string | null>(null);
  const [jumpNonce, setJumpNonce] = useState(0);
  // Mensagem em que a conversa abre, quando ela veio de um resultado da busca da lista.
  const [openAt, setOpenAt] = useState<{ conversation: string; message: string } | null>(null);
  useEffect(() => setOpenAt((o) => (o && o.conversation !== selectedId ? null : o)), [selectedId]);
  // Conversa que está parada numa mensagem antiga: mostra o atalho para a última.
  const [landedIn, setLandedIn] = useState<string | null>(null);
  const convSearchRef = useRef<HTMLInputElement | null>(null);
  const closeConvSearch = () => {
    setConvSearchOpen(false);
    setConvSearch("");
    setConvSearchTerm("");
    setJump(null);
  };
  const openConvSearch = () => {
    setConvSearchOpen(true);
    setTimeout(() => {
      convSearchRef.current?.focus();
      convSearchRef.current?.select();
    }, 50);
  };
  useEffect(closeConvSearch, [selectedId]);
  useEffect(() => {
    const t = setTimeout(() => setConvSearchTerm(convSearch.trim()), 300);
    return () => clearTimeout(t);
  }, [convSearch]);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>(() => resume?.notes ?? {});
  // Guarda a cada mudança: ir para outra tela, ou recarregar, não perde o que estava sendo escrito.
  const work = { id: selectedId, filter, drafts, notes: noteDrafts, replies };
  useEffect(() => saveResume(authId, work), [authId, selectedId, filter, drafts, noteDrafts, replies]);
  const noteDraft = (selectedId && noteDrafts[selectedId]) || "";
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Modals: save/edit contact, transfer, new conversation
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [newConvOpen, setNewConvOpen] = useState(false);
  const [forwardOneId, setForwardOneId] = useState<string | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(new Set());
  const [forwardMsgsOpen, setForwardMsgsOpen] = useState(false);
  const [convSelectMode, setConvSelectMode] = useState(false);
  const [selectedConvIds, setSelectedConvIds] = useState<Set<string>>(new Set());
  const [deleteConvsOpen, setDeleteConvsOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<null | "claim" | "close" | "delete">(null);
  const bulkBusy = bulkAction !== null;
  const closeConvsFn = useServerFn(closeConversations);
  const undoCloseFn = useServerFn(undoCloseConversations);
  const claimManyFn = useServerFn(claimConversations);
  const releaseManyFn = useServerFn(releaseConversations);
  const [transferConvsOpen, setTransferConvsOpen] = useState(false);
  const deleteConvsFn = useServerFn(deleteConversations);
  const isSuperAdmin = (profile as any)?.role === "super_admin";
  const canDeleteConvs = hasAnyRole(["super_admin", "admin", "supervisor"]);
  const renameFn = useServerFn(renameConversation);
  const [renameTarget, setRenameTarget] = useState<{ id: string; name: string } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);



  const clearConvSelection = () => {
    setConvSelectMode(false);
    setSelectedConvIds(new Set());
  };
  const refreshLists = () => {
    qc.invalidateQueries({ queryKey: ["inbox-convs"] });
    qc.invalidateQueries({ queryKey: ["inbox-counts"] });
    qc.invalidateQueries({ queryKey: ["inbox-conv"] });
  };
  const undoClose = async (previous: { id: string; status: "open" | "pending" }[]) => {
    markOwnChange(previous.map((p) => p.id));
    try {
      const { reopened } = await undoCloseFn({ data: { previous } });
      const left = previous.length - reopened;
      toast.success(reopened === 1 ? "1 conversa reaberta" : `${reopened} conversas reabertas`, {
        description: left > 0 ? `${left} já ${left === 1 ? "tinha" : "tinham"} mudado de situação e não ${left === 1 ? "foi alterada" : "foram alteradas"}.` : undefined,
      });
    } catch (e: any) {
      toast.error(friendlyBulkError(e, "Não foi possível desfazer"));
    } finally {
      refreshLists();
    }
  };
  const friendlyBulkError = (e: any, fallback: string) => {
    const msg = String(e?.message ?? "");
    if (/sem permiss|permission denied|unauthorized|forbidden|403|401/i.test(msg))
      return "Você não tem permissão para esta ação. Peça a um supervisor ou administrador.";
    return msg || fallback;
  };
  const undoClaims = async (previous: { id: string; status: "open" | "pending" }[]) => {
    markOwnChange(previous.map((p) => p.id));
    try {
      const { released } = await releaseManyFn({ data: { previous } });
      const left = previous.length - released;
      toast.success(`${plural(released, "conversa voltou", "conversas voltaram")} a ficar sem responsável`, {
        description: left > 0 ? `${plural(left, "já tinha", "já tinham")} mudado depois e ${left === 1 ? "ficou como está" : "ficaram como estão"}.` : undefined,
      });
    } catch (e: any) {
      toast.error(friendlyBulkError(e, "Não foi possível desfazer"));
    } finally {
      refreshLists();
    }
  };
  const handleClaimSelected = async () => {
    if (bulkBusy || selectedConvIds.size === 0) return;
    setBulkAction("claim");
    try {
      const { previous } = await claimManyFn({ data: { ids: Array.from(selectedConvIds) } });
      const left = selectedConvIds.size - previous.length;
      const skipped = left > 0 ? `${plural(left, "já tinha responsável ou está fechada e ficou como estava", "já tinham responsável ou estão fechadas e ficaram como estavam")}.` : undefined;
      if (previous.length)
        toast.success(`Você pegou ${plural(previous.length, "conversa", "conversas")}`, {
          description: skipped,
          duration: UNDO_MS,
          action: { label: "Desfazer", onClick: () => void undoClaims(previous) },
        });
      else toast.info("Nenhuma das selecionadas estava livre", { description: skipped });
      clearConvSelection();
    } catch (e: any) {
      toast.error(friendlyBulkError(e, "Erro ao pegar conversas"));
    } finally {
      setBulkAction(null);
      refreshLists();
    }
  };
  const handleCloseSelected = async () => {
    if (bulkBusy || selectedConvIds.size === 0) return;
    setBulkAction("close");
    markOwnChange(Array.from(selectedConvIds));
    try {
      const { closed, previous } = await closeConvsFn({ data: { conversation_ids: Array.from(selectedConvIds) } });
      toast.success(closed === 1 ? "1 conversa fechada" : `${closed} conversas fechadas`, {
        duration: UNDO_MS,
        action: previous.length ? { label: "Desfazer", onClick: () => void undoClose(previous) } : undefined,
      });
      clearConvSelection();
      refreshLists();
    } catch (e: any) {
      toast.error(friendlyBulkError(e, "Erro ao fechar conversas"));
    } finally {
      setBulkAction(null);
    }
  };
  const handleDeleteSelected = async () => {
    if (bulkBusy || selectedConvIds.size === 0) return;
    if (!canDeleteConvs) {
      toast.error("Você não tem permissão para apagar conversas. Peça a um supervisor ou administrador.");
      setDeleteConvsOpen(false);
      return;
    }
    setBulkAction("delete");
    try {
      const ids = Array.from(selectedConvIds);
      const res: any = await deleteConvsFn({ data: { conversation_ids: ids } });
      toast.success(plural(res?.deleted ?? 0, "conversa apagada", "conversas apagadas"));
      if (selectedId && ids.includes(selectedId)) setSelectedId(null);
      setDeleteConvsOpen(false);
      clearConvSelection();
      refreshLists();
    } catch (e: any) {
      toast.error(friendlyBulkError(e, "Erro ao apagar conversas"));
    } finally {
      setBulkAction(null);
    }
  };




  // Attachment (image/video/document/audio file) preview state
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sendingFile, setSendingFile] = useState<{ current: number; total: number } | null>(null);
  const uploading = sendingFile !== null;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pickKindRef = useRef<AttachmentKind>("image");
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  useEffect(() => () => attachmentsRef.current.forEach((a) => URL.revokeObjectURL(a.previewUrl)), []);
  const dropAttachments = (list: Attachment[]) => {
    const ids = new Set(list.map((a) => a.id));
    list.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    setAttachments((all) => all.filter((a) => !ids.has(a.id)));
  };

  // Live audio recording state
  const recRef = useRef<{ mr: MediaRecorder; chunks: Blob[]; stream: MediaStream; conversationId: string; name: string } | null>(null);
  // A gravação pertence à conversa em que começou, mesmo que o atendente abra outra.
  const [recFor, setRecFor] = useState<{ id: string; name: string } | null>(null);
  const recording = recFor !== null;
  const recordingHere = recording && recFor.id === selectedId;
  useEffect(() => () => recRef.current?.stream.getTracks().forEach((t) => t.stop()), []);
  const [recStart, setRecStart] = useState<number | null>(null);
  const [recElapsed, setRecElapsed] = useState(0);
  useEffect(() => {
    if (!recording || recStart == null) return;
    const iv = setInterval(() => setRecElapsed(Math.floor((Date.now() - recStart) / 1000)), 250);
    return () => clearInterval(iv);
  }, [recording, recStart]);

  // Com o tempo real conectado, a tela é atualizada pelos eventos; a consulta periódica vira só reserva.
  const [live, setLive] = useState(false);
  const online = useSyncExternalStore((cb) => onlineManager.subscribe(cb), () => onlineManager.isOnline(), () => true);
  // Pendente quase nunca tem responsável: com "Apenas as minhas", esta aba mostra também as sem responsável.
  const withUnowned = mine && filter === "pending";
  const convsQuery = useQuery({
    // Com busca, vêm as conversas de todas as abas; a tela separa as que estão fora da aba aberta.
    queryKey: ["inbox-convs", listTerm ? "all" : filter, mine, listTerm, showGroups, withUnowned],
    queryFn: () => listFn({ data: { status: listTerm ? "all" : filter, mine, with_unowned: withUnowned, q: listTerm, show_groups: showGroups } }),
    refetchInterval: live ? LIVE_POLL_MS : 5000,
  });
  const convs = convsQuery.data ?? [];
  const convsState = loadState({ hasData: convsQuery.data !== undefined, online, failures: convsQuery.errorUpdateCount });
  const photos = useContactPhotos((convs as { id: string }[]).map((c) => c.id));

  const { data: counts } = useQuery({
    queryKey: ["inbox-counts", mine, showGroups, queueFilter?.id],
    queryFn: () => countsFn({ data: { mine, show_groups: showGroups, queue_id: queueFilter?.id } }),
    refetchInterval: live ? LIVE_POLL_MS : 10000,
  });


  const { data: conv, isError: convFailed, refetch: refetchConv } = useQuery({
    queryKey: ["inbox-conv", selectedId],
    queryFn: () => getConvFn({ data: { id: selectedId! } }),
    enabled: !!selectedId,
    // Enquanto carrega, o cabeçalho usa o que a lista já tem (nome, telefone, status).
    placeholderData: () => (convs as any[]).find((c) => c.id === selectedId) as any,
  });
  // A lista não traz o estado do número: enquanto ele não chega, não dá para dizer que está desconectado.
  const instanceStatus = (conv as any)?.instances?.status as string | undefined;
  const instanceDown = !!instanceStatus && instanceStatus !== "connected";
  const contactName = String((conv as any)?.contacts?.name ?? "").trim();
  const hasName = !!contactName && contactName !== String((conv as any)?.contacts?.phone);
  const currentName = contactDisplayName((conv as any)?.contacts?.name, (conv as any)?.contacts?.phone) || "este contato";
  // O mesmo nome no menu e no título da janela que ele abre.
  const contactAction = (conv as any)?.is_group ? "Editar grupo" : hasName ? "Editar contato" : "Salvar contato";

  // Histórico por conversa: "more" = ainda há mensagens antes das que estão na tela.
  const [olderState, setOlderState] = useState<Record<string, HistoryState>>({});
  const olderStateRef = useRef(olderState);
  olderStateRef.current = olderState;
  const setOlder = useCallback(
    (id: string, s: HistoryState) => setOlderState((p) => (p[id] === s ? p : { ...p, [id]: s })),
    [],
  );
  // Abre com as últimas mensagens; depois relê da mais antiga na tela até agora,
  // para não perder as anteriores já carregadas ao rolar.
  const fetchMessages = useCallback(
    async (id: string) => {
      const prev = qc.getQueryData<InboxMessage[]>(["inbox-msgs", id]);
      const first = prev?.[0]?.timestamp;
      const since = first && isMessageTimestamp(first) ? first : null;
      const rows = (await getMsgsFn({ data: { conversation_id: id, since } })) as InboxMessage[];
      if (!since) setOlder(id, historyAfter(rows.length));
      // Sem estado: a tela foi reaberta com as mensagens ainda em memória. Pode haver anteriores.
      else if (rows.length >= REFRESH_CAP || !olderStateRef.current[id]) setOlder(id, "more");
      return rows;
    },
    [qc, getMsgsFn, setOlder],
  );

  const msgsQuery = useQuery({
    queryKey: ["inbox-msgs", selectedId],
    queryFn: () => fetchMessages(selectedId!),
    enabled: !!selectedId,
    gcTime: MSG_CACHE_MS,
    refetchInterval: live ? LIVE_POLL_MS : 3000,
  });
  const { data: messages = [], isPending: msgsPending } = msgsQuery;
  const msgsState = loadState({ hasData: msgsQuery.data !== undefined, online, failures: msgsQuery.errorUpdateCount });
  // Passar o mouse sobre uma conversa já busca as mensagens, para ela abrir pronta.
  const prefetchTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const prefetchConv = (id: string) => {
    clearTimeout(prefetchTimerRef.current);
    if (id === selectedIdRef.current || qc.getQueryData(["inbox-msgs", id])) return;
    prefetchTimerRef.current = setTimeout(() => {
      void qc.prefetchQuery({ queryKey: ["inbox-msgs", id], queryFn: () => fetchMessages(id), staleTime: 30_000, gcTime: MSG_CACHE_MS });
    }, 150);
  };
  const lastInboundRef = useRef<{ conversation?: string; at: string } | null>(null);
  // Um aviso por conversa: as mensagens seguintes somam no mesmo, em vez de empilhar.
  const alertCountRef = useRef(new Map<string, number>());
  const alertInbound = async (m: InboxMessage) => {
    beep();
    const id = m.conversation_id;
    if (!id) return;
    const count = (alertCountRef.current.get(id) ?? 0) + 1;
    alertCountRef.current.set(id, count);
    const listed = qc.getQueriesData<any[]>({ queryKey: ["inbox-convs"] }).flatMap(([, rows]) => rows ?? []).find((c) => c.id === id);
    const cv: AlertConv | null = listed ?? (await fetchAlertConv(id).catch(() => null));
    // Enquanto buscava o nome, chegou outra: o aviso dela já conta com esta.
    if (alertCountRef.current.get(id) !== count) return;
    const { title, description } = inboundAlertText({
      name: contactDisplayName(cv?.contacts?.name, cv?.contacts?.phone) || "Nova mensagem",
      text: m.content || m.caption || lastMessageText(`[${m.message_type}]`),
      count,
      author: cv?.is_group ? m.participant_name : null,
      queue: cv?.queues?.name,
    });
    const forget = () => alertCountRef.current.delete(id);
    toast.message(title, {
      id: `msg-${id}`,
      description,
      duration: 6_000,
      onDismiss: forget,
      onAutoClose: forget,
      action: id === selectedIdRef.current ? undefined : { label: "Abrir", onClick: () => { forget(); setSelectedId(id); } },
    });
  };
  const [notifyInbound] = useState(() =>
    createInboundNotifier<InboxMessage>({
      me: () => userIdRef.current,
      inView: (id) => id === selectedIdRef.current && document.visibilityState === "visible",
      showGroups: getShowGroups,
      lookup: fetchAlertConv,
      notify: (m) => void alertInbound(m),
    }),
  );
  useEffect(() => {
    if (!selectedId) return;
    alertCountRef.current.delete(selectedId);
    toast.dismiss(`msg-${selectedId}`);
  }, [selectedId]);
  const msgById = useMemo(() => new Map((messages as InboxMessage[]).map((x) => [x.id, x])), [messages]);
  const quoteOf = (id: string) => {
    const q = msgById.get(id);
    return q ? quoteFrom(q) : { type: null, text: "Mensagem anterior", mine: false };
  };

  const viewerImages = useMemo<ViewerImage[]>(
    () =>
      (messages as InboxMessage[])
        .filter((x) => x.message_type === "image" && x.media_url)
        .map((x) => ({
          id: x.id,
          src: x.media_url!,
          caption: x.caption,
          author: isOutbound(x.from_me) ? "Você" : (x.participant_name ?? contactDisplayName((conv as any)?.contacts?.name, (conv as any)?.contacts?.phone)),
          when: x.timestamp ? new Date(x.timestamp).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "",
        })),
    [messages, conv],
  );

  const { data: notes = [], isPending: notesPending } = useQuery({
    queryKey: ["inbox-notes", selectedId],
    queryFn: () => listNotesFn({ data: { conversation_id: selectedId! } }),
    enabled: !!selectedId,
  });

  const { data: users = [] } = useQuery({ queryKey: ["team-users"], queryFn: () => usersFn() });
  const ownerNames = useMemo(() => shortNames(users as any[]), [users]);
  const { data: queues = [], isSuccess: queuesLoaded } = useQuery({ queryKey: ["queues-select"], queryFn: () => queuesFn() });
  // Fila lembrada que foi excluída não pode continuar escondendo conversas.
  useEffect(() => {
    if (queuesLoaded && queueFilter && queueFilter.id !== NO_QUEUE && !(queues as any[]).some((x) => x.id === queueFilter.id)) chooseQueue(null);
  }, [queuesLoaded, queues, queueFilter]);

  useEffect(() => {
    if (selectedId) markReadFn({ data: { id: selectedId } }).then(() => qc.invalidateQueries({ queryKey: ["inbox-convs"] }));
  }, [selectedId, markReadFn, qc]);

  const focusedRef = useRef<string | null>(null);
  // Envio na hora: a mensagem aparece com relógio e sai numa fila por ordem, sem travar a caixa de texto.
  const pendingSends = useOutbox(authId);
  const failedIn = useMemo(
    () => new Set(pendingSends.filter((p) => p.state === "failed").map((p) => p.conversationId)),
    [pendingSends],
  );
  /** Termina quando a conversa aberta já mostra a situação nova. */
  const refreshOwner = (id: string) => {
    qc.invalidateQueries({ queryKey: ["inbox-convs"] });
    qc.invalidateQueries({ queryKey: ["inbox-counts"] });
    return qc.invalidateQueries({ queryKey: ["inbox-conv", id] });
  };
  /** A conversa passou a ser do atendente. Desfazer devolve como estava, sem dono. */
  const claimedToast = (id: string, title: string, was: "open" | "pending", description?: string) =>
    toast.success(title, {
      description,
      duration: UNDO_MS,
      action: {
        label: "Desfazer",
        onClick: () => {
          markOwnChange([id]);
          releaseFn({ data: { id, status: was } })
            .then(() => {
              toast.success(was === "pending" ? "A conversa voltou para Pendentes" : "A conversa voltou a ficar sem responsável");
              refreshOwner(id);
            })
            .catch((e: any) => toast.error(friendlyError(e, "Não foi possível desfazer")));
        },
      },
    });
  // Já era da pessoa: desfazer devolve para Pendentes sem mexer no responsável.
  const startedToast = (id: string, description?: string) =>
    toast.success("Atendimento iniciado", {
      description,
      duration: UNDO_MS,
      action: {
        label: "Desfazer",
        onClick: () => {
          markOwnChange([id]);
          statusFn({ data: { id, status: "pending" } })
            .then(() => {
              toast.success("A conversa voltou para Pendentes");
              refreshOwner(id);
            })
            .catch((e: any) => toast.error(friendlyError(e, "Não foi possível desfazer")));
        },
      },
    });
  const changedByReply = (r: { claimed?: boolean; reopened?: boolean; started?: boolean } | undefined, id: string, to?: string) => {
    if (!r?.claimed && !r?.reopened && !r?.started) return;
    const replied = `Você respondeu${to ? ` ${to}` : ""}${r.claimed ? " e agora é o responsável" : ""}.`;
    if (r.started) startedToast(id, replied);
    else if (!r.reopened) claimedToast(id, "Atendimento iniciado", "pending", replied);
    else
      toast.success("Conversa reaberta", {
        description: replied,
        duration: UNDO_MS,
        action: {
          label: "Fechar de novo",
          onClick: () => {
            markOwnChange([id]);
            statusFn({ data: { id, status: "closed" } })
              .then(() => {
                toast.success("Conversa fechada");
                refreshOwner(id);
              })
              .catch((e: any) => toast.error(friendlyError(e, "Não foi possível fechar")));
          },
        },
      });
    refreshOwner(id);
  };
  const dispatchSend = (p: PendingSend) =>
    void outbox.enqueue(async () => {
      try {
        if (p.audio) {
          const path = p.audio.path ?? (await uploadToBucket(p.audio.file, "audio"));
          p.audio = { ...p.audio, path };
          outbox.patch(p.tempId, { audio: p.audio });
          const r: any = await sendAudioFn({
            data: {
              conversation_id: p.conversationId,
              storage_path: path,
              mime_type: p.audio.file.type || undefined,
              reply_to_message_id: p.replyToId,
            },
          });
          autoTranscribe(r?.message_id, p.conversationId);
          changedByReply(r, p.conversationId, p.to);
        } else {
          const res: any = await sendFn({ data: { conversation_id: p.conversationId, text: p.text, reply_to_message_id: p.replyToId } });
          if (res?.retries) toast.success(`Enviada após ${plural(res.retries, "nova tentativa automática", "novas tentativas automáticas")}`);
          changedByReply(res, p.conversationId, p.to);
        }
        await qc.refetchQueries({ queryKey: ["inbox-msgs", p.conversationId] });
        qc.invalidateQueries({ queryKey: ["inbox-convs"] });
        outbox.remove(p.tempId);
      } catch (e) {
        outbox.patch(p.tempId, { state: "failed" });
        toast.error(friendlyError(e, p.audio ? "Falha ao enviar o áudio" : "Falha ao enviar"), {
          description: `${p.audio ? "O áudio" : "A mensagem"} ficou na conversa${p.to ? ` com ${p.to}` : ""}, com a opção de tentar de novo.`,
        });
      }
    });
  const queueSend = (p: Omit<PendingSend, "tempId" | "at" | "state">) => {
    const pending: PendingSend = { ...p, tempId: `envio-${crypto.randomUUID()}`, at: new Date().toISOString(), state: "sending" };
    outbox.add(pending);
    dispatchSend(pending);
  };
  const retrySend = (p: PendingSend) => {
    outbox.patch(p.tempId, { state: "sending" });
    dispatchSend({ ...p, state: "sending" });
  };
  // Recusada pelo WhatsApp: o texto volta pela fila de envio; o arquivo, que já está guardado, sai pelo encaminhar.
  const [resending, setResending] = useState<Set<string>>(() => new Set());
  const resendRefused = async (m: InboxMessage, kind: "text" | "media") => {
    const id = selectedId;
    if (!id || !conv) return;
    if (kind === "text") {
      queueSend({ conversationId: id, text: m.content!, to: currentName, replyToId: m.reply_to_message_id ?? null });
      return;
    }
    setResending((s) => new Set(s).add(m.id));
    try {
      const { contact_id, instance_id } = conv as any;
      await forwardFn({ data: { message_ids: [m.id], contact_ids: [contact_id], instance_id } });
      await qc.refetchQueries({ queryKey: ["inbox-msgs", id] });
      qc.invalidateQueries({ queryKey: ["inbox-convs"] });
    } catch (e) {
      toast.error(friendlyError(e, "Não foi possível enviar de novo"));
    } finally {
      setResending((s) => new Set([...s].filter((x) => x !== m.id)));
    }
  };
  useUpdateGuard(recording || uploading || attachments.length > 0 || !!replyTo || selectMode || convSelectMode, () => {
    saveResume(authId, { ...work, reloading: true });
    // O endereço pode apontar para outra conversa, aberta antes por um link.
    window.history.replaceState(window.history.state, "", window.location.pathname);
  });
  // Ao falhar, os botões "Tentar de novo" aumentam o balão: rola até eles.
  const failedCount = pendingSends.filter((p) => p.state === "failed").length;
  const shownMessages = useMemo(() => {
    const mine = visiblePending(messages as InboxMessage[], pendingSends.filter((p) => p.conversationId === selectedId));
    return [
      ...(messages as InboxMessage[]),
      ...mine.map((p) => ({
        id: p.tempId,
        from_me: true,
        origin: "agent",
        sender: { name: (profile as any)?.name ?? null },
        sent_by_user_id: (profile as any)?.id ?? null,
        message_type: p.audio ? "audio" : "text",
        content: p.audio ? null : p.text,
        media_url: p.audio?.url ?? null,
        status: p.state,
        timestamp: p.at,
        reply_to_message_id: p.replyToId,
        pending: p,
      })),
    ] as (InboxMessage & { pending?: PendingSend })[];
  }, [messages, pendingSends, selectedId, profile]);
  const dayGroups = groupByDay(shownMessages);

  const prependAnchorRef = useRef<number | null>(null);
  const atBottomRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const scrolledConvRef = useRef<string | null>(null);
  const loadingOlderRef = useRef(false);

  const loadOlder = useCallback(async () => {
    const id = selectedIdRef.current;
    if (!id || loadingOlderRef.current || olderStateRef.current[id] !== "more") return;
    const first = qc.getQueryData<InboxMessage[]>(["inbox-msgs", id])?.[0];
    if (!first?.timestamp || !isMessageTimestamp(first.timestamp)) return;
    loadingOlderRef.current = true;
    setOlder(id, "loading");
    try {
      const rows = (await getMsgsFn({
        data: { conversation_id: id, before: { timestamp: first.timestamp, id: first.id } },
      })) as InboxMessage[];
      const el = scrollRef.current;
      // Guarda a distância até o fim para a tela não pular quando as antigas entram em cima.
      if (el && selectedIdRef.current === id) prependAnchorRef.current = el.scrollHeight - el.scrollTop;
      qc.setQueryData<InboxMessage[]>(["inbox-msgs", id], (cur) => prependOlder(cur, rows));
      setOlder(id, historyAfter(rows.length));
    } catch (e) {
      setOlder(id, "more");
      toast.error(friendlyError(e, "Não foi possível carregar as mensagens anteriores"));
    } finally {
      loadingOlderRef.current = false;
    }
  }, [qc, getMsgsFn, setOlder]);

  // Mensagens do cliente que chegaram enquanto o atendente lia as antigas.
  const [unseen, setUnseen] = useState(0);
  const seenRef = useRef<{ conversation: string | null; id: string | null }>({ conversation: null, id: null });
  const markSeen = () => {
    seenRef.current = { conversation: selectedId, id: shownMessages.filter((m) => !m.pending).at(-1)?.id ?? null };
    setUnseen(0);
  };

  const onMessagesScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    // Só sai do fim quem rolou para cima: foto que cresce também dispara este evento.
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) {
      atBottomRef.current = true;
      setLandedIn(null);
      if (unseen) markSeen();
    } else if (el.scrollTop < lastScrollTopRef.current) atBottomRef.current = false;
    lastScrollTopRef.current = el.scrollTop;
    if (el.scrollTop < 300) void loadOlder();
  };

  // Fotos e vídeos crescem depois de carregar: quem está no fim continua vendo a última mensagem.
  const stickToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el || !atBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
    lastScrollTopRef.current = el.scrollTop;
  }, []);
  // Acompanha qualquer mudança de altura: mídia, reação, transcrição, campo de digitar.
  const messagesRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(stickToBottom);
    observer.observe(node);
    if (node.parentElement) observer.observe(node.parentElement);
    return () => observer.disconnect();
  }, [stickToBottom]);

  const searchHistoryFn = useServerFn(searchMessageHistory);
  const searching = convSearchOpen && !!selectedId && convSearchTerm.length >= 2;
  const { data: hits = [], isFetching: hitsLoading } = useQuery({
    queryKey: ["conv-search", selectedId, convSearchTerm],
    queryFn: () => searchHistoryFn({ data: { q: convSearchTerm, conversation_id: selectedId! } }),
    enabled: searching,
    staleTime: 30_000,
  });
  useEffect(() => setHitIndex(0), [convSearchTerm]);
  const currentHit = searching ? (hits[hitIndex]?.id ?? null) : null;
  useEffect(() => {
    if (!currentHit) return;
    focusedRef.current = null;
    setJump(currentHit);
  }, [currentHit, jumpNonce]);
  // Enter vai para a mais antiga; Shift+Enter, para a mais recente (a lista vem da mais nova).
  const stepHit = (d: 1 | -1) => {
    if (!hits.length) return;
    setHitIndex((i) => (i + d + hits.length) % hits.length);
    setJumpNonce((n) => n + 1);
  };
  const hitsLabel = !searching
    ? ""
    : hitsLoading && !hits.length
      ? "Buscando…"
      : !hits.length
        ? "Nada encontrado"
        : `${hitIndex + 1} de ${hits.length}${hits.length >= 200 ? "+" : ""}`;

  const deepTarget = jump ?? (openAt && openAt.conversation === selectedId ? openAt.message : null) ?? (deepLink.m && selectedId === deepLink.c ? deepLink.m : null);
  const selectedOlder = selectedId ? olderState[selectedId] : undefined;
  // Link para uma mensagem antiga: busca páginas anteriores até ela aparecer.
  useEffect(() => {
    if (!deepTarget || focusedRef.current === deepTarget || msgsPending || msgById.has(deepTarget)) return;
    if (selectedOlder === "more") void loadOlder();
  }, [deepTarget, msgsPending, msgById, selectedOlder, loadOlder]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    const target = deepTarget;
    if (target && focusedRef.current !== target) {
      const node = document.getElementById(`msg-${target}`);
      if (node) {
        prependAnchorRef.current = null;
        focusedRef.current = target;
        scrolledConvRef.current = selectedId;
        node.scrollIntoView({ block: "center" });
        atBottomRef.current = !!el && el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        setLandedIn(atBottomRef.current ? null : selectedId);
        if (!jump) {
          node.classList.add("ring-2", "ring-primary", "rounded-lg");
          setTimeout(() => node.classList.remove("ring-2", "ring-primary", "rounded-lg"), 2500);
        }
        return;
      }
    }
    if (el && prependAnchorRef.current != null) {
      el.scrollTop = el.scrollHeight - prependAnchorRef.current;
      prependAnchorRef.current = null;
      return;
    }
    const last = shownMessages[shownMessages.length - 1];
    if (target && focusedRef.current === target && scrolledConvRef.current === selectedId && !last?.pending) return;
    if (target && focusedRef.current !== target && (msgsPending || selectedOlder === "more" || selectedOlder === "loading")) return;
    // Desce até a última ao abrir a conversa, ao enviar, ou se já estava no fim;
    // quem está lendo mensagens antigas não é puxado para baixo.
    const opened = scrolledConvRef.current !== selectedId;
    if (el && (opened || atBottomRef.current || last?.pending)) {
      scrolledConvRef.current = selectedId;
      atBottomRef.current = true;
      stickToBottom();
    }
  }, [shownMessages.length, failedCount, selectedId, deepTarget, msgsPending, selectedOlder, jumpNonce]);
  useEffect(() => {
    if (atBottomRef.current || seenRef.current.conversation !== selectedId || !seenRef.current.id) return markSeen();
    setUnseen(countNewAfter(shownMessages.map((m) => ({ id: m.id, fromMe: isOutbound(m.from_me) })), seenRef.current.id));
  }, [shownMessages, selectedId]);
  // Leitor de tela: fala só o que o cliente mandou agora, não a conversa que abriu nem as antigas.
  const [announcement, setAnnouncement] = useState("");
  const heardRef = useRef<{ conversation: string | null; id: string | null }>({ conversation: null, id: null });
  useEffect(() => {
    const received = shownMessages.filter((m) => !m.pending);
    const last = received.at(-1)?.id ?? null;
    const heard = heardRef.current;
    heardRef.current = { conversation: selectedId, id: last };
    if (heard.conversation !== selectedId || !heard.id) return setAnnouncement("");
    if (heard.id === last) return;
    const from = received.findIndex((m) => m.id === heard.id);
    const fresh = from < 0 ? [] : received.slice(from + 1).filter((m) => !isOutbound(m.from_me));
    if (!fresh.length) return;
    setAnnouncement(
      fresh.map((m) => `${m.participant_name || "Cliente"}: ${m.content || m.caption || mediaKind(m.message_type)?.label || "mensagem"}`).join(". "),
    );
  }, [shownMessages, selectedId]);
  const goToEnd = () => {
    atBottomRef.current = true;
    setLandedIn(null);
    stickToBottom();
    markSeen();
    focusComposer();
  };

  // Live alert when the webhook fails to process an incoming event.
  useEffect(() => {
    const ch = supabase
      .channel("webhook-failures")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "webhook_events" },
        (payload: any) => {
          const row = payload?.new;
          if (row && row.success === false) {
            toast.error("Falha ao processar mensagem recebida", {
              // O nome técnico começa com um código da empresa ("1a2b3c4d-suporte").
              description: `${(row.instance_name ?? "WhatsApp").replace(/^[0-9a-f]{8}-/, "").toUpperCase()}: confira no celular. O erro está na Auditoria.`,
            });
          }
        },
      )
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, []);

  // Respostas rápidas: "/" no início do campo abre os modelos de texto.
  const quickFn = useServerFn(listQuickReplies);
  const { data: quickReplies = [] } = useQuery({ queryKey: ["quick-replies"], queryFn: () => quickFn(), staleTime: 5 * 60_000 });
  const [qrIndex, setQrIndex] = useState(0);
  const [qrDismissed, setQrDismissed] = useState(false);
  const qrQuery = quickReplyQuery(draft);
  const qrMatches = qrQuery !== null && !qrDismissed ? filterQuickReplies(quickReplies as QuickReply[], qrQuery) : [];
  const qrOpen = qrQuery !== null && !qrDismissed;
  useEffect(() => { setQrIndex(0); }, [qrQuery]);
  useEffect(() => {
    if (qrOpen) document.querySelector('#quick-replies [aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [qrOpen, qrIndex]);
  const toggleQuickReplies = () => {
    setQrDismissed(false);
    setDraft(qrOpen ? "" : "/");
    focusComposer();
  };
  useEffect(() => { if (qrQuery === null) setQrDismissed(false); }, [qrQuery]);
  const pickQuickReply = (r: QuickReply) => {
    setDraft(fillQuickReply(r.body, (conv as any)?.contacts?.name && (conv as any)?.contacts?.name !== (conv as any)?.contacts?.phone ? (conv as any).contacts.name : null));
    requestAnimationFrame(() => composerRef.current?.focus());
  };
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  // Ao abrir a conversa, o cursor já vai para o campo. No toque não, para o teclado não subir sozinho.
  const focusComposer = () => {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) composerRef.current?.focus({ preventScroll: true });
  };
  useEffect(() => { if (selectedId) focusComposer(); }, [selectedId]);
  const leaveConvSearch = () => {
    closeConvSearch();
    focusComposer();
  };
  const openConversation = (id: string, message?: string | null) => {
    setOpenAt(message ? { conversation: id, message } : null);
    if (message) {
      focusedRef.current = null;
      closeConvSearch();
      setJumpNonce((n) => n + 1);
      if (id !== selectedId) setSelectedId(id);
      return;
    }
    if (id !== selectedId) return setSelectedId(id);
    atBottomRef.current = true;
    stickToBottom();
    focusComposer();
  };

  const submitDraft = () => {
    const text = draft.trim();
    if (!text || !selectedId || draftSize?.over || (qrOpen && text === "/")) return;
    setDraft("");
    queueSend({ conversationId: selectedId, text, to: currentName, replyToId: replyTo?.id ?? null });
    setReplyTo(null);
  };

  const noteMut = useMutation({
    mutationFn: (n: { id: string; content: string }) => addNoteFn({ data: { conversation_id: n.id, content: n.content } }),
    onSuccess: (_r, n) => {
      setNoteDrafts((m) => (m[n.id] === n.content ? withEntry(m, n.id, "") : m));
      qc.invalidateQueries({ queryKey: ["inbox-notes", n.id] });
      toast.success("Nota adicionada");
    },
    onError: (e) => toast.error(friendlyError(e, "Falha ao salvar a nota"), { description: "O texto continua no campo." }),
  });

  const refreshConv = (id: string | null) => {
    qc.invalidateQueries({ queryKey: ["inbox-conv", id] });
    qc.invalidateQueries({ queryKey: ["inbox-convs"] });
    qc.invalidateQueries({ queryKey: ["inbox-counts"] });
    qc.invalidateQueries({ queryKey: ["inbox-notes", id] });
  };
  // Trocar responsável ou fila pelo painel deixa a mesma nota e o mesmo registro de "Transferir".
  const assignMut = useMutation({
    mutationFn: (v: { id: string; kind: "user" | "queue"; to: string | null }) =>
      transferFn({ data: { id: v.id, ...(v.kind === "user" ? { target_user_id: v.to } : { target_queue_id: v.to }) } }),
    onSuccess: ({ previous }, { id, kind, to }) => {
      refreshConv(id);
      const isQueue = kind === "queue";
      const target = ((isQueue ? queues : users) as any[]).find((x) => x.id === to)?.name;
      const text = isQueue
        ? (target ? `Conversa movida para a fila ${target}` : "Conversa sem fila")
        : (target ? `Conversa atribuída a ${target}` : "Conversa sem responsável");
      toast.success(text, {
        duration: UNDO_MS,
        action: {
          label: "Desfazer",
          onClick: () =>
            undoTransferFn({ data: { id, kind, from: isQueue ? previous.queue_id : previous.user_id, to } })
              .then(() => toast.success("Troca desfeita"))
              .catch((e: any) => toast.error(friendlyError(e, "Não foi possível desfazer")))
              .finally(() => refreshConv(id)),
        },
      });
    },
    onError: (e: any) => toast.error(friendlyError(e, "Não foi possível alterar a conversa")),
  });

  const STATUS_DONE: Record<string, string> = { open: "Conversa reaberta", pending: "Conversa marcada como pendente", closed: "Conversa fechada" };
  const statusMut = useMutation({
    mutationFn: (s: "open" | "pending" | "closed") =>
      statusFn({ data: { id: selectedId!, status: s } }),
    onMutate: () => {
      if (selectedId) markOwnChange([selectedId]);
      return {
        id: selectedId,
        prev: ((conv as any)?.status ?? null) as "open" | "pending" | "closed" | null,
        // Escolhida antes de a conversa sair da lista.
        next: selectedId ? nextConversation(sortedConvs, selectedId, userId ?? null) : null,
      };
    },
    onSuccess: (_r, s, ctx) => {
      refreshConv(ctx?.id ?? selectedId);
      if (!ctx?.id || !ctx.prev || ctx.prev === s) return;
      const convId = ctx.id;
      const prev = ctx.prev;
      const undo = {
        label: "Desfazer",
        onClick: () => {
          markOwnChange([convId]);
          statusFn({ data: { id: convId, status: prev } })
            .then(() => refreshConv(convId))
            .catch((e: any) => toast.error(friendlyError(e, "Não foi possível desfazer")));
        },
      };
      const next = s === "closed" ? ctx.next : null;
      toast.success(STATUS_DONE[s] ?? "Status atualizado", {
        duration: UNDO_MS,
        ...(next
          ? {
              description: `A seguir: ${contactDisplayName(next.contacts?.name, next.contacts?.phone) || "sem nome"}`,
              action: { label: "Próxima", onClick: () => openConversation(next.id) },
              cancel: undo,
            }
          : { action: undo }),
      });
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao atualizar status")),
  });

  useEffect(() => {
    setSelectMode(false);
    setSelectedMsgIds(new Set());
    setForwardMsgsOpen(false);
  }, [selectedId]);

  const toggleMsgSelected = (id: string) =>
    setSelectedMsgIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const claimMut = useMutation({
    mutationFn: (v: { id: string; was: "open" | "pending" }) => claimFn({ data: { id: v.id } }),
    onSuccess: (r, v) => {
      if (r.ok) claimedToast(v.id, "Atendimento iniciado", v.was);
      else toast.info(`${r.takenBy} acabou de pegar esta conversa`, { description: "Ela continua com quem pegou primeiro." });
      if (r.ok && selectedIdRef.current === v.id) focusComposer();
      // Até a tela trocar de botão, um segundo clique não pega de novo.
      return refreshOwner(v.id);
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao atender")),
  });
  // Transferida para a pessoa e ainda pendente: já é dela, falta começar.
  const startMut = useMutation({
    mutationFn: (id: string) => startFn({ data: { id } }),
    onSuccess: (r, id) => {
      if (r.ok) {
        startedToast(id);
        if (selectedIdRef.current === id) focusComposer();
      } else toast.info("A conversa mudou antes de você iniciar", { description: "Confira o responsável e a situação." });
      return refreshOwner(id);
    },
    onError: (e: any) => toast.error(friendlyError(e, "Falha ao iniciar o atendimento")),
  });
  const claimable = canClaim(conv as any);
  const beginLabel = claimable ? "Pegar atendimento" : canStart(conv as any, userId) ? "Iniciar atendimento" : null;
  const beginBusy = claimMut.isPending || startMut.isPending;
  const begin = () => {
    if (!selectedId || !beginLabel || beginBusy) return;
    if (claimable) claimMut.mutate({ id: selectedId, was: (conv as any).status });
    else startMut.mutate(selectedId);
  };
  // Pegar, Iniciar, Fechar e Reabrir ocupam o mesmo lugar: o segundo clique de um clique duplo cairia no botão que acabou de entrar.
  const mainAction = beginLabel ?? ((conv as any)?.status === "closed" ? "Reabrir" : "Fechar");
  const swapRef = useRef({ id: selectedId, action: mainAction, at: 0 });
  useLayoutEffect(() => {
    const last = swapRef.current;
    if (last.id === selectedId && last.action === mainAction) return;
    swapRef.current = { id: selectedId, action: mainAction, at: last.id === selectedId ? Date.now() : 0 };
  }, [selectedId, mainAction]);
  const setStatusByButton = (status: "open" | "closed") => {
    if (Date.now() - swapRef.current.at > SWAP_GUARD_MS && !statusMut.isPending) statusMut.mutate(status);
  };
  const beginIcon = claimable ? <UserPlus className="h-4 w-4" /> : <Play className="h-4 w-4" />;

  // Em Pendentes, o padrão é quem espera há mais tempo primeiro.
  const effectiveSort: SortMode = filter === "pending" && sort === "recent" ? "oldest" : sort;
  const activeFilterCount = (mine ? 1 : 0) + (showGroups ? 1 : 0) + (sort !== "recent" ? 1 : 0);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const sortedRows = useMemo(() => {
    const arr = [...((convs as ConvRow[]) ?? [])];
    const ts = (v: string | null) => (v ? new Date(v).getTime() : 0);
    switch (effectiveSort) {
      case "oldest":
        return waitingFirst(arr);
      case "unread":
        arr.sort((a, b) => {
          const u = (b.unread_count ?? 0) - (a.unread_count ?? 0);
          return u !== 0 ? u : ts(b.last_message_at) - ts(a.last_message_at);
        });
        break;
      case "name":
        arr.sort((a, b) => {
          const an = (a.contacts?.name ?? a.contacts?.phone ?? "").toLowerCase();
          const bn = (b.contacts?.name ?? b.contacts?.phone ?? "").toLowerCase();
          return an.localeCompare(bn, "pt-BR");
        });
        break;
      default:
        arr.sort((a, b) => ts(b.last_message_at) - ts(a.last_message_at));
    }
    return arr;
  }, [convs, effectiveSort]);
  // A busca procura em tudo, e em Fechadas ninguém espera.
  const canFilterWaiting = !listTerm && filter !== "closed";
  const waitingActive = waitingOnly && canFilterWaiting;
  const sortedAll = useMemo(() => {
    const rows = listTerm && filter !== "all" ? sortedRows.filter((c) => c.status === filter) : sortedRows;
    return waitingActive ? onlyWaiting(rows) : rows;
  }, [sortedRows, listTerm, filter, waitingActive]);
  const sortedConvs = useMemo(() => filterByQueue(sortedAll, queueFilter?.id ?? null), [sortedAll, queueFilter]);
  // Na busca, as abas contam os resultados; o total geral pareceria resultado.
  const tabCounts = useMemo(
    () => (!listTerm ? counts : convsState === "ready" ? countByStatus(filterByQueue(sortedRows, queueFilter?.id ?? null)) : null),
    [listTerm, counts, convsState, sortedRows, queueFilter],
  );
  const waitingCount = useMemo(() => sortedConvs.filter((c) => c.waiting_since).length, [sortedConvs]);
  const queueSegments = useMemo(() => segmentsByQueue(sortedAll, queueFilter), [sortedAll, queueFilter]);
  // Ao selecionar conversas, ficam só os filtros ligados: a barra de ações precisa do espaço.
  const showWaiting = canFilterWaiting && (waitingActive || (waitingCount > 0 && !convSelectMode));
  const showQueues = !!queueFilter || (queueSegments.length > 1 && !convSelectMode);
  const waitingPill = (
    <button
      type="button"
      aria-pressed={waitingActive}
      aria-label={`Esperando resposta: ${waitingCount}`}
      onClick={() => chooseWaiting(!waitingOnly)}
      title={waitingActive ? "Mostrar todas as conversas" : "Mostrar só quem espera resposta, da espera mais longa para a mais curta"}
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        waitingActive ? "border-primary bg-primary/10 text-foreground dark:bg-primary/20" : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {showQueues ? "Esperando" : "Esperando resposta"} <span className="font-semibold tabular-nums text-foreground">{waitingCount}</span>
      {waitingActive && <X className="h-3.5 w-3.5" aria-hidden="true" />}
    </button>
  );
  // Resultados da busca que a aba ou a fila escolhida esconderia.
  const otherConvs = useMemo(() => {
    if (!listTerm) return [];
    const here = new Set(sortedConvs.map((c) => c.id));
    return sortedRows.filter((c) => !here.has(c.id));
  }, [listTerm, sortedRows, sortedConvs]);
  const listed = useMemo(() => [...sortedConvs, ...otherConvs], [sortedConvs, otherConvs]);
  // A lista é uma parada só no Tab; as setas andam nela sem abrir (abrir marca como lida).
  const listRef = useRef<HTMLDivElement>(null);
  useToastsBelow(selectedId ? scrollRef : isMobile ? listRef : null);
  const [listFocusId, setListFocusId] = useState<string | null>(null);
  const inList = (id: string | null) => !!id && listed.some((c) => c.id === id);
  const tabStopId = inList(listFocusId) ? listFocusId : inList(selectedId) ? selectedId : (listed[0]?.id ?? null);
  const focusInList = (id: string) =>
    listRef.current?.querySelector<HTMLElement>(`[data-conversation="${id}"]`)?.focus();
  useEffect(() => { if (selectedId) setListFocusId(selectedId); }, [selectedId]);
  const outside = filter === "all" ? "Em outras filas" : queueFilter ? "Em outras abas e filas" : "Em outras abas";

  // Bulk selection helpers (stable across refetches, filters and pagination)
  const visibleIds = useMemo(() => listed.map((c) => c.id), [listed]);
  const visibleSelectedCount = useMemo(
    () => visibleIds.filter((id) => selectedConvIds.has(id)).length,
    [visibleIds, selectedConvIds],
  );
  const deleteNames = sortedRows
    .filter((c) => selectedConvIds.has(c.id))
    .map((c: any) => ({ id: c.id as string, name: contactDisplayName(c.contacts?.name, c.contacts?.phone) || "Sem nome" }));
  const hiddenSelectedCount = selectedConvIds.size - visibleSelectedCount;
  const allVisibleSelected = visibleIds.length > 0 && visibleSelectedCount === visibleIds.length;
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (selectAllRef.current)
      selectAllRef.current.indeterminate = visibleSelectedCount > 0 && !allVisibleSelected;
  }, [visibleSelectedCount, allVisibleSelected]);
  const toggleSelectAllVisible = () =>
    setSelectedConvIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleIds.forEach((id) => next.delete(id));
      else visibleIds.forEach((id) => next.add(id));
      return next;
    });
  useEffect(() => {
    if (!convSelectMode) return;
    const onKey = (e: KeyboardEvent) => {
      // O Esc que fecha a pergunta de apagar não pode levar junto a seleção.
      if (e.key === "Escape" && !bulkBusy && !e.defaultPrevented) clearConvSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [convSelectMode, bulkBusy]);



  // Atalhos do atendimento. Ignorados enquanto um diálogo está aberto.
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      // Busca, menus e respostas rápidas tratam o próprio Esc antes de chegar aqui.
      if (e.key === "Escape" && !e.defaultPrevented && replyTo && !recordingHere && !convSelectMode && (!typing || el === composerRef.current)) {
        e.preventDefault();
        setReplyTo(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "f" && selectedIdRef.current) {
        e.preventDefault();
        openConvSearch();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "/") {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (e.altKey && !e.ctrlKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        if (!listed.length) return;
        e.preventDefault();
        const i = listed.findIndex((c) => c.id === selectedIdRef.current);
        const next = e.key === "ArrowDown" ? Math.min(i + 1, listed.length - 1) : Math.max(i - 1, 0);
        setSelectedId(listed[i < 0 ? 0 : next].id);
        return;
      }
      if (e.altKey && !e.ctrlKey && selectedIdRef.current) {
        const k = e.key.toLowerCase();
        const cv = conv as any;
        if (k === "p" && beginLabel) { e.preventDefault(); begin(); return; }
        if (k === "c" && cv && cv.status !== "closed") { e.preventDefault(); statusMut.mutate("closed"); return; }
        if (k === "t" && cv) { e.preventDefault(); setTransferModalOpen(true); return; }
      }
      if (!typing && e.key === "?") { e.preventDefault(); setShortcutsOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // --- Attachment / audio helpers ------------------------------------------------
  const openPicker = (kind: AttachmentKind) => {
    pickKindRef.current = kind;
    const el = fileInputRef.current;
    if (!el) return;
    el.value = "";
    el.accept =
      kind === "image"
        ? "image/*"
        : kind === "video"
          ? "video/*"
          : kind === "audio"
            ? "audio/*"
            : ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    el.click();
  };

  const onPickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    previewFiles(Array.from(e.target.files ?? []), pickKindRef.current);
  };

  const previewFiles = (files: File[], kind?: AttachmentKind) => {
    if (uploading || !files.length) return;
    const { accepted, warnings } = selectFiles(files);
    warnings.forEach((w) => toast.warning(w));
    setAttachments(
      accepted.map((file) => ({
        id: crypto.randomUUID(), file, kind: kind ?? kindOfFile(file.type), previewUrl: URL.createObjectURL(file), caption: "",
      })),
    );
  };

  const onPasteFile = (e: React.ClipboardEvent) => {
    const files = pastedFiles(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    previewFiles(files);
  };

  // Arrastar arquivo do computador para a conversa aberta.
  const [dropping, setDropping] = useState(false);
  const innerDragRef = useRef(false);
  const canDrop = !!selectedId && !recordingHere && !uploading && !attachments.length;
  const isFileDrag = (e: { dataTransfer: DataTransfer | null }) => !innerDragRef.current && !!e.dataTransfer?.types.includes("Files");
  useEffect(() => {
    // Fora da conversa, soltar um arquivo abriria ele no lugar do Zapin e perderia os rascunhos.
    const block = (e: DragEvent) => {
      if (e.type === "drop") setDropping(false);
      if (e.defaultPrevented || !isFileDrag(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
    };
    // Foto da própria conversa sendo arrastada não é arquivo novo.
    const start = () => { innerDragRef.current = true; };
    const end = () => { innerDragRef.current = false; };
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    window.addEventListener("dragstart", start);
    window.addEventListener("dragend", end);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
      window.removeEventListener("dragstart", start);
      window.removeEventListener("dragend", end);
    };
  }, []);
  const dropZone = {
    onDragOver: (e: React.DragEvent) => {
      if (!canDrop || !isFileDrag(e) || document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setDropping(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
    },
    onDrop: (e: React.DragEvent) => {
      if (!dropping) return;
      e.preventDefault();
      setDropping(false);
      if (hasFolder(e.dataTransfer.items)) return void toast.info("Não dá para enviar uma pasta. Arraste o arquivo.");
      const files = Array.from(e.dataTransfer.files);
      previewFiles(files);
    },
  };

  const uploadToBucket = async (file: File, subfolder: string) => {
    if (!profile?.company_id) throw new Error("Sessão inválida");
    const safe = (file.name || "arquivo").replace(/[^\w.\-]+/g, "_").slice(-120);
    const ext = safe.includes(".") ? safe.split(".").pop() : "bin";
    const rand =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const path = `${profile.company_id}/inbox/${subfolder}/${rand}.${ext}`;
    const { error } = await supabase.storage
      .from("media")
      .upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (error) throw new Error(error.message);
    return path;
  };

  // Só limpa a citação que foi enviada: durante o envio o atendente pode ter escolhido outra.
  const clearReply = (conversationId: string, id: string | undefined) =>
    setReplies((m) => (m[conversationId]?.id === id ? withEntry(m, conversationId, null) : m));

  const sendAttachments = async () => {
    const id = selectedId;
    if (!attachments.length || !id || uploading) return;
    const list = attachments;
    let sent = 0;
    // A citação vai só no primeiro arquivo.
    let quoted = replyTo?.id;
    try {
      for (const a of list) {
        setSendingFile({ current: sent + 1, total: list.length });
        const path = await uploadToBucket(a.file, a.kind);
        const common = { conversation_id: id, storage_path: path, mime_type: a.file.type || undefined, reply_to_message_id: quoted ?? null };
        if (a.kind === "audio") {
          const r: any = await sendAudioFn({ data: common });
          autoTranscribe(r?.message_id, id);
          changedByReply(r, id, currentName);
        } else {
          const r = await sendMediaFn({ data: { ...common, mediatype: a.kind, caption: a.caption.trim() || undefined, file_name: a.file.name } });
          changedByReply(r, id, currentName);
        }
        sent++;
        clearReply(id, quoted);
        quoted = undefined;
        dropAttachments([a]);
      }
    } catch (e: any) {
      // O que já saiu sai da janela; o que falhou e os seguintes ficam para tentar de novo.
      const { name } = list[sent].file;
      toast.error(friendlyError(e, "Falha ao enviar arquivo"), {
        description: list.length > 1 ? `Parou em "${name}": ${sent} de ${list.length} enviados. Os que faltam continuam na janela.` : undefined,
      });
    } finally {
      setSendingFile(null);
      if (sent) {
        qc.invalidateQueries({ queryKey: ["inbox-msgs", id] });
        qc.invalidateQueries({ queryKey: ["inbox-convs"] });
      }
    }
  };

  const startRecording = async () => {
    if (recording || !selectedId) return;
    const target = {
      id: selectedId,
      name: currentName,
    };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size) chunks.push(ev.data);
      };
      recRef.current = { mr, chunks, stream, conversationId: target.id, name: target.name };
      mr.start();
      setRecFor(target);
      setRecStart(Date.now());
      setRecElapsed(0);
    } catch (e: any) {
      const { title, help } = micErrorText(e);
      toast.error(title, { description: help, duration: 10_000 });
    }
  };

  const finishRecording = (send: boolean) => {
    const r = recRef.current;
    if (!r) {
      setRecFor(null);
      setRecStart(null);
      setRecElapsed(0);
      return;
    }
    r.mr.onstop = async () => {
      r.stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      setRecFor(null);
      setRecStart(null);
      setRecElapsed(0);
      if (!send) return;
      const type = r.mr.mimeType || "audio/webm";
      const blob = new Blob(r.chunks, { type });
      const ext = type.includes("ogg") ? "ogg" : type.includes("mp4") ? "m4a" : "webm";
      const file = new File([blob], `audio-${Date.now()}.${ext}`, { type });
      const quoted = replies[r.conversationId]?.id;
      queueSend({ conversationId: r.conversationId, text: "", to: r.name, replyToId: quoted ?? null, audio: { file, url: URL.createObjectURL(file) } });
      clearReply(r.conversationId, quoted);
    };
    try {
      r.mr.stop();
    } catch {
      // no-op
    }
  };

  // Update tab title with total unread count
  useEffect(() => {
    if (typeof document === "undefined") return;
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    const total = sortedConvs.reduce((s, c) => s + (c.unread_count || 0), 0);
    document.title = total > 0 ? `(${total}) ${base}` : base;
  }, [sortedConvs]);

  // Tempo real: mensagens e conversas da empresa chegam pelo canal e entram direto na tela.
  useEffect(() => {
    if (!profile?.company_id) return;
    const company = `company_id=eq.${profile.company_id}`;
    let listTimer: ReturnType<typeof setTimeout> | undefined;
    let msgsTimer: ReturnType<typeof setTimeout> | undefined;
    // Rajadas (grupos, campanhas) viram uma consulta só da lista e das abas.
    const refreshList = () => {
      clearTimeout(listTimer);
      listTimer = setTimeout(() => {
        qc.invalidateQueries({ queryKey: ["inbox-convs"] });
        qc.invalidateQueries({ queryKey: ["inbox-counts"] });
      }, 300);
    };
    const onMessage = (type: "INSERT" | "UPDATE") => (payload: any) => {
      const m = payload.new as InboxMessage;
      const open = m?.conversation_id && m.conversation_id === selectedIdRef.current;
      if (open) {
        // O evento não traz o nome de quem enviou: o próprio usuário já sabemos; os demais vêm na releitura abaixo.
        if (m.sent_by_user_id && m.sent_by_user_id === (profile as any)?.id) m.sender = { name: (profile as any)?.name ?? null };
        qc.setQueryData(["inbox-msgs", m.conversation_id], (list: InboxMessage[] | undefined) => applyMessageChange(list, m, type));
      }
      // A recusa muda só a mensagem; sem isto, a marca na lista esperaria a próxima releitura.
      if (type === "UPDATE" && isRefused(m)) refreshList();
      if (type === "INSERT") {
        if (open) {
          clearTimeout(msgsTimer);
          msgsTimer = setTimeout(() => qc.invalidateQueries({ queryKey: ["inbox-msgs", m.conversation_id] }), 1500);
        }
        refreshList();
        if (!isOutbound(m.from_me)) void notifyInbound(m);
      }
    };
    let wasLive = false;
    const channel = supabase
      .channel(`inbox-${profile.company_id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: company }, onMessage("INSERT"))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: company }, onMessage("UPDATE"))
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: company }, (payload: any) => {
        // Outro atendente pegou, transferiu ou fechou a conversa aberta aqui: o cabeçalho acompanha.
        const id = selectedIdRef.current;
        const shown: any = id && payload.new?.id === id ? qc.getQueryData(["inbox-conv", id]) : null;
        if (shown && (shown.status !== payload.new.status || (shown.assigned_user_id ?? null) !== (payload.new.assigned_user_id ?? null)))
          qc.invalidateQueries({ queryKey: ["inbox-conv", id] });
        refreshList();
      })
      .subscribe((status) => {
        const ok = status === "SUBSCRIBED";
        setLive(ok);
        // Ao reconectar, busca o que pode ter chegado enquanto estava fora.
        if (ok && wasLive === false) {
          qc.invalidateQueries({ queryKey: ["inbox-msgs"] });
          refreshList();
        }
        wasLive = ok;
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          console.warn("inbox realtime status:", status);
        }
      });
    return () => {
      clearTimeout(listTimer);
      clearTimeout(msgsTimer);
      setLive(false);
      supabase.removeChannel(channel);
    };
  }, [profile?.company_id, qc, notifyInbound]);

  // Fallback notification: server functions already poll the list/messages; this guarantees
  // visible alerts even when the browser cannot keep a realtime socket open.
  useEffect(() => {
    const inbound = (messages as InboxMessage[]).filter((m) => !isOutbound(m.from_me));
    const latest = inbound[inbound.length - 1];
    if (!latest?.id) return;
    const previous = lastInboundRef.current;
    // A consulta não traz conversation_id: a conversa é a que está aberta.
    const conversation = selectedId ?? undefined;
    lastInboundRef.current = { conversation, at: latest.timestamp ?? "" };
    // Trocar de conversa não é mensagem nova.
    if (previous && previous.conversation === conversation && (latest.timestamp ?? "") > previous.at) {
      void notifyInbound({ ...latest, conversation_id: conversation });
    }
  }, [messages, notifyInbound, selectedId]);




  // Ao lado da conversa em telas largas; numa gaveta nas menores.
  const contextPanel = !conv ? (
    convFailed ? (
      <ErrorState error={null} what="os dados da conversa" onRetry={() => void refetchConv()} />
    ) : (
      <div role="status" className="space-y-3">
        <span className="sr-only">Carregando os dados da conversa…</span>
        <Skeleton className="h-4 w-2/3 bg-muted" />
        <Skeleton className="h-3 w-1/2 bg-muted" />
        <Skeleton className="h-8 w-full bg-muted" />
        <Skeleton className="h-8 w-full bg-muted" />
        <Skeleton className="h-16 w-full bg-muted" />
      </div>
    )
  ) : (
    <>
      <ContactDetails
        contact={(conv as any)?.contacts ?? null}
        isGroup={!!(conv as any)?.is_group}
        onEdit={() => {
          setDetailsOpen(false);
          setContactModalOpen(true);
        }}
      />
      <div>
        <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Responsável</p>
        <Select
          value={(conv as any)?.assigned_user_id ?? "__none"}
          onValueChange={(v) => selectedId && assignMut.mutate({ id: selectedId, kind: "user", to: v === "__none" ? null : v })}
        >
          <SelectTrigger className="h-8" aria-label="Responsável">
            <SelectValue placeholder="Atribuir…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Sem responsável</SelectItem>
            {users.map((u: any) => (
              <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <p className="mb-1 text-xs font-medium uppercase text-muted-foreground">Fila</p>
        <Select
          value={(conv as any)?.queue_id ?? "__none"}
          onValueChange={(v) => selectedId && assignMut.mutate({ id: selectedId, kind: "queue", to: v === "__none" ? null : v })}
        >
          <SelectTrigger className="h-8" aria-label="Fila">
            <SelectValue placeholder="Fila…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Sem fila</SelectItem>
            {queues.map((q: any) => (
              <SelectItem key={q.id} value={q.id}><QueueChip queue={q} /></SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {(conv as any).contact_id && <ContactSchedules key={(conv as any).contact_id} contactId={(conv as any).contact_id} />}
      <div className="border-t pt-3">
        <p className="mb-1 flex items-center gap-1 text-xs font-medium uppercase text-muted-foreground">
          <StickyNote className="h-3 w-3" /> Notas internas
        </p>
        <div className="mb-2 space-y-2">
          {notes.length === 0 && <p className="text-xs text-muted-foreground">{notesPending ? "Carregando notas…" : "Nenhuma nota."}</p>}
          {notes.map((n: any) => (
            <div key={n.id} className="rounded border border-warning/30 bg-warning/5 p-2 text-xs">
              <div className="mb-0.5 flex items-center justify-between text-xs text-muted-foreground">
                <span>{n.users?.name ?? "?"}</span>
                <span>{new Date(n.created_at).toLocaleString("pt-BR")}</span>
              </div>
              <p>{n.content}</p>
            </div>
          ))}
        </div>
        <Textarea
          rows={2}
          value={noteDraft}
          onChange={(e) => selectedId && setNoteDrafts((m) => withEntry(m, selectedId, e.target.value))}
          placeholder="Adicionar nota interna…"
          aria-label="Nota interna"
          className="text-xs"
        />
        <Button
          size="sm"
          variant="outline"
          className="mt-2 w-full"
          onClick={() => selectedId && noteMut.mutate({ id: selectedId, content: noteDraft })}
          disabled={!noteDraft.trim() || noteMut.isPending}
        >
          Adicionar nota
        </Button>
      </div>
    </>
  );

  return (
    <AppShell title="Atendimento" hideMobileNav={!!selectedId} compact actions={<SoundToggle />}>
      <CollapseSidebarOnChat active={!!selectedId} />
      <div className={`flex flex-col gap-2 ${selectedId ? "h-[calc(100dvh-5.5rem)]" : "h-[calc(100dvh-8.5rem-env(safe-area-inset-bottom))]"} md:h-[calc(100dvh-5rem)]`}>
      {(!online || convsQuery.isRefetchError) && (
        <div role="status" className="flex shrink-0 items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          <WifiOff className={`h-4 w-4 shrink-0 ${WAIT_COLOR.warn}`} aria-hidden="true" />
          <p className="min-w-0 flex-1">
            <span className="font-medium">{online ? "Não foi possível atualizar as conversas." : "Sem internet."}</span>{" "}
            {online ? "O que aparece aqui pode estar desatualizado." : "Mensagens novas só aparecem quando a conexão voltar."}
          </p>
          {online && (
            <Button size="sm" variant="outline" className="shrink-0" disabled={convsQuery.isFetching} onClick={() => void convsQuery.refetch()}>
              Tentar de novo
            </Button>
          )}
        </div>
      )}
      {recording && !recordingHere && (
        <div role="status" className="flex shrink-0 flex-wrap items-center gap-2 rounded-md border bg-card px-3 py-2">
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
          <p className="min-w-0 flex-1 basis-[85%] truncate text-sm sm:basis-0">
            Gravando para <span className="font-semibold">{recFor.name}</span>
          </p>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => finishRecording(false)}>
            <X className="h-4 w-4" /> Cancelar
          </Button>
          <Button size="sm" variant="outline" onClick={() => setSelectedId(recFor.id)}>
            Voltar à gravação
          </Button>
        </div>
      )}
      <div
        ref={columnsRef}
        className={`grid min-h-0 flex-1 gap-3 ${
          selectedId && panelBeside
            ? "grid-cols-[360px_minmax(0,1fr)_280px]"
            : "grid-cols-1 md:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[360px_minmax(0,1fr)]"
        }`}
      >

        {/* LEFT — list */}
        {/* Celular: nova conversa no alcance do polegar */}
        {!selectedId && (
          <Button
            size="icon"
            className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-5 z-30 h-14 w-14 rounded-full shadow-lg md:hidden"
            onClick={() => setNewConvOpen(true)}
            aria-label="Nova conversa"
          >
            <Plus className="h-6 w-6" />
          </Button>
        )}
        <div className={`-mx-4 min-h-0 min-w-0 flex-col border-y bg-card md:mx-0 md:rounded-lg md:border ${selectedId ? "hidden md:flex" : "flex"}`}>

          <div className="space-y-2 border-b p-3">
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  ref={searchRef}
                  className={`text-ellipsis pl-8 ${q ? "pr-9" : "pr-2"}`}
                  placeholder="Nome, nº, mensagem"
                  aria-label="Buscar conversas por nome, número ou mensagem (Ctrl+K)"
                  title="Buscar por nome, número ou mensagem (Ctrl+K)"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Escape" || !q) return;
                    e.preventDefault();
                    setQ("");
                  }}
                />
                {q && (
                  <button
                    type="button"
                    className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Limpar busca"
                    title="Limpar busca (Esc)"
                    onClick={() => {
                      setQ("");
                      searchRef.current?.focus();
                    }}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <Button size="icon" variant="outline" className="relative shrink-0" aria-label={activeFilterCount ? `Filtros (${activeFilterCount} ativos)` : "Filtros"} title="Filtros e ordenação">
                    <SlidersHorizontal className="h-4 w-4" />
                    {activeFilterCount > 0 && (
                      <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground tabular-nums">
                        {activeFilterCount}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 space-y-3">
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">Ordenar</p>
                    <Select value={sort} onValueChange={(v) => setSort(v as SortMode)}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="recent">Mais recente primeiro</SelectItem>
                        <SelectItem value="oldest">Aguardando há mais tempo</SelectItem>
                        <SelectItem value="unread">Não lidas primeiro</SelectItem>
                        <SelectItem value="name">Por nome (A-Z)</SelectItem>
                      </SelectContent>
                    </Select>
                    {waitingActive ? (
                      <p className="text-xs text-muted-foreground">Em Esperando resposta, quem espera há mais tempo vem primeiro.</p>
                    ) : filter === "pending" && sort === "recent" && (
                      <p className="text-xs text-muted-foreground">Em Pendentes, quem espera há mais tempo vem primeiro.</p>
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={mine} onChange={(e) => chooseMine(e.target.checked)} />
                    Apenas as minhas
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4" checked={showGroups} onChange={(e) => setShowGroups(e.target.checked)} />
                    Mostrar grupos
                  </label>
                </PopoverContent>
              </Popover>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="outline" className="shrink-0" aria-label="Mais ações da lista">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setConvSelectMode(true)} disabled={convSelectMode}>
                    <CheckSquare className="h-4 w-4" /> Selecionar conversas
                  </DropdownMenuItem>
                  {(isSuperAdmin || (profile as any)?.role === "admin") && (
                    <DropdownMenuItem onSelect={() => setMergeOpen(true)}>
                      <Merge className="h-4 w-4" /> Mesclar duplicatas
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => setShortcutsOpen(true)}>
                    <Keyboard className="h-4 w-4" /> Atalhos do teclado
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button size="icon" className="hidden shrink-0 md:inline-flex" onClick={() => setNewConvOpen(true)} aria-label="Nova conversa" title="Nova conversa">
                <Plus className="h-4 w-4" />
              </Button>
            </div>
            {(isSuperAdmin || (profile as any)?.role === "admin") && (
              <MergeDuplicatesButton open={mergeOpen} onOpenChange={setMergeOpen} onDone={refreshLists} />
            )}
            <Tabs value={filter} onValueChange={(v) => setFilter(v as any)}>
              <TabsList className="flex w-full text-foreground/70">
                <TabsTrigger value="open" className="flex-auto px-0.5 text-xs">
                  Abertas {tabCounts ? <span className={TAB_COUNT}>{tabCounts.open}</span> : null}
                </TabsTrigger>
                <TabsTrigger value="pending" className="flex-auto px-0.5 text-xs">
                  {tabCounts?.pending ? (
                    <>
                      <span className="font-semibold text-foreground">Pendentes</span>
                      <span className={`ml-1 min-w-5 rounded-full px-1 text-center font-semibold leading-5 tabular-nums ${PENDING_COLOR}`}>{tabCounts.pending}</span>
                    </>
                  ) : (
                    <>Pendentes {tabCounts ? <span className={TAB_COUNT}>0</span> : null}</>
                  )}
                </TabsTrigger>
                <TabsTrigger value="closed" className="flex-auto px-0.5 text-xs">
                  Fechadas {tabCounts ? <span className={TAB_COUNT}>{tabCounts.closed}</span> : null}
                </TabsTrigger>
                <TabsTrigger value="all" className="flex-auto px-0.5 text-xs">
                  Todas {tabCounts ? <span className={TAB_COUNT}>{tabCounts.all}</span> : null}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {convSelectMode && (
              <div
                className="space-y-2 rounded-md border bg-muted/40 p-2"
                role="toolbar"
                aria-label="Ações em massa de conversas"
                aria-busy={bulkBusy}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium" aria-live="polite">
                    {plural(selectedConvIds.size, "selecionada", "selecionadas")}
                    {hiddenSelectedCount > 0 ? ` (${hiddenSelectedCount} fora do filtro)` : ""}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={clearConvSelection}
                    disabled={bulkBusy}
                    aria-label="Cancelar seleção de conversas"
                  >
                    Cancelar
                  </Button>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    ref={selectAllRef}
                    checked={allVisibleSelected}
                    disabled={bulkBusy || listed.length === 0}
                    onChange={toggleSelectAllVisible}
                  />
                  Selecionar todas visíveis ({listed.length})
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={selectedConvIds.size === 0 || bulkBusy}
                    onClick={handleClaimSelected}
                    aria-label={`Pegar ${plural(selectedConvIds.size, "conversa selecionada", "conversas selecionadas")}`}
                    title="Pega só as que estão sem responsável"
                  >
                    {bulkAction === "claim" && <Loader2 className="h-4 w-4 animate-spin" />}
                    {bulkAction === "claim" ? "Pegando..." : "Pegar"}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={selectedConvIds.size === 0 || bulkBusy}
                    onClick={() => setTransferConvsOpen(true)}
                    aria-label={`Transferir ${plural(selectedConvIds.size, "conversa selecionada", "conversas selecionadas")}`}
                  >
                    Transferir
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={selectedConvIds.size === 0 || bulkBusy}
                    onClick={handleCloseSelected}
                    aria-label={`Fechar ${plural(selectedConvIds.size, "conversa selecionada", "conversas selecionadas")}`}
                  >
                    {bulkAction === "close" && <Loader2 className="h-4 w-4 animate-spin" />}
                    {bulkAction === "close" ? "Fechando..." : "Fechar"}
                  </Button>
                  {canDeleteConvs && (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={selectedConvIds.size === 0 || bulkBusy}
                      onClick={() => setDeleteConvsOpen(true)}
                      aria-label={`Apagar ${plural(selectedConvIds.size, "conversa selecionada", "conversas selecionadas")}`}
                    >
                      {bulkAction === "delete" && <Loader2 className="h-4 w-4 animate-spin" />}
                      {bulkAction === "delete" ? "Apagando..." : "Apagar"}
                    </Button>
                  )}
                </div>
              </div>
            )}


            {(mine || (showWaiting && !showQueues)) && (
              <div className="mb-0! flex flex-wrap gap-1.5">
                {/* Filtro lembrado entre visitas: sempre à vista, para ninguém achar que a lista está vazia. */}
                {mine && (
                  <button
                    type="button"
                    aria-pressed
                    onClick={() => chooseMine(false)}
                    title={withUnowned ? "Mostrar também as conversas dos outros" : "Mostrar também as conversas dos outros e as sem responsável"}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full border border-primary bg-primary/10 px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-primary/20"
                  >
                    <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                    {withUnowned ? "Minhas e sem responsável" : "Só as minhas"} <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
                {showWaiting && !showQueues && waitingPill}
              </div>
            )}
            {showQueues && (
              <QueueFiberBar
                segments={queueSegments}
                selectedId={queueFilter?.id ?? null}
                onSelect={chooseQueue}
                lead={showWaiting ? waitingPill : undefined}
                className="mt-2.5"
              />
            )}
          </div>
          <div
            className="flex-1 space-y-0.5 overflow-y-auto p-2"
            ref={listRef}
            role={listed.length ? "listbox" : undefined}
            aria-multiselectable={convSelectMode ? true : undefined}
            aria-label={listed.length ? (convSelectMode ? "Conversas (modo de seleção)" : "Conversas") : undefined}
          >
            {convsState === "loading" && (
              <div role="status" aria-label="Carregando conversas">
                {[60, 44, 72, 52, 64, 40].map((w, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-1.5">
                    <Skeleton className="h-10 w-10 shrink-0 rounded-full bg-muted" />
                    <div className="flex-1 space-y-2 py-1">
                      <Skeleton className="h-3.5 bg-muted" style={{ width: `${w}%` }} />
                      <Skeleton className="h-3 w-4/5 bg-muted" />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {convsState === "failed" && (
              <ErrorState error={null} what="as conversas" onRetry={() => void convsQuery.refetch()} className="m-1 flex-col items-start" />
            )}
            {convsState === "offline" && (
              <p className="p-6 text-center text-sm text-muted-foreground">As conversas aparecem quando a conexão voltar.</p>
            )}
            {convsState === "ready" && listTerm && listed.length === 0 && (
              <div className="space-y-1 p-6 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Nenhuma conversa encontrada</p>
                <p>
                  {withUnowned
                    ? "A busca olhou as suas conversas e as pendentes sem responsável. Toque em “Minhas e sem responsável” para procurar em todas."
                    : mine
                    ? "A busca olhou só as suas conversas. Toque em “Só as minhas” para procurar em todas."
                    : "Procurei em todas as abas. Confira o nome ou o número digitado."}
                </p>
              </div>
            )}
            {convsState === "ready" && !listTerm && sortedConvs.length === 0 && (
              <div className="space-y-1 p-6 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">
                  {waitingActive
                    ? "Ninguém esperando resposta"
                    : { open: "Nenhuma conversa aberta", pending: "Nenhuma conversa pendente", closed: "Nenhuma conversa fechada", all: "Nenhuma conversa" }[filter]}
                  {queueFilter && (queueFilter.id === NO_QUEUE ? " sem fila" : ` em ${queueFilter.name}`)}
                </p>
                {queueFilter && (
                  <Button size="sm" variant="outline" className="my-1" onClick={() => chooseQueue(null)}>
                    Ver todas as filas
                  </Button>
                )}
                {waitingActive && (
                  <Button size="sm" variant="outline" className="my-1" onClick={() => chooseWaiting(false)}>
                    Mostrar todas as conversas
                  </Button>
                )}
                {mine && !queueFilter && !waitingActive && (
                  <Button size="sm" variant="outline" className="my-1" onClick={() => chooseMine(false)}>
                    Ver as de todos
                  </Button>
                )}
                <p className={queueFilter || waitingActive ? "hidden" : undefined}>
                  {withUnowned
                    ? "Nenhuma pendente sua nem sem responsável."
                    : mine
                    ? "A lista está mostrando só as conversas em que você é responsável."
                    : filter === "pending"
                    ? "Ninguém esperando atendimento agora."
                    : "Use o botão + para iniciar uma conversa."}
                </p>
              </div>
            )}
            {listed.map((c, index) => {
              const elsewhere = index >= sortedConvs.length;
              const active = c.id === selectedId;
              const name = contactDisplayName(c.contacts?.name, c.contacts?.phone) || "?";
              const unread = c.unread_count > 0;
              const wait = c.waiting_since ? Date.now() - new Date(c.waiting_since).getTime() : null;
              const isNew = unread && c.status === "pending";
              // A situação só aparece quando a aba aberta (ou o selo "Novo") já não a diz.
              const showStatus = elsewhere || (filter === "all" && c.status !== "open" && !isNew);
              const checked = selectedConvIds.has(c.id);
              const toggleConv = () =>
                setSelectedConvIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(c.id)) next.delete(c.id);
                  else next.add(c.id);
                  return next;
                });
              return (
                <Fragment key={c.id}>
                {index === sortedConvs.length && (
                  <p className="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground">
                    {sortedConvs.length === 0 && "Nada aqui. "}{outside} ({otherConvs.length})
                  </p>
                )}
                <div
                  role="option"
                  data-conversation={c.id}
                  tabIndex={c.id === tabStopId ? 0 : -1}
                  onFocus={() => setListFocusId(c.id)}
                  aria-selected={convSelectMode ? checked : active}
                  aria-label={conversationLabel({
                    name,
                    isNew,
                    status: showStatus ? conversationStatusLabel(c.status) : null,
                    failed: failedIn.has(c.id),
                    refused: !!c.refused,
                    unread: c.unread_count,
                    waiting: wait !== null ? formatWait(wait) : null,
                    lastAt: formatListTime(c.last_message_at),
                    lastMessage: c.last_message ? lastMessageText(c.last_message) : null,
                    owner: c.assigned_user_id && (!mine || withUnowned) ? (c.assigned_user_id === userId ? "você" : (ownerNames.get(c.assigned_user_id) ?? "outro atendente")) : null,
                    unowned: c.status === "open" && canClaim(c),
                    queue: c.queues?.name,
                  })}
                  onClick={() => (convSelectMode ? toggleConv() : openConversation(c.id, listTerm ? c.match_id : null))}
                  onMouseEnter={() => prefetchConv(c.id)}
                  onMouseLeave={() => clearTimeout(prefetchTimerRef.current)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
                      e.preventDefault();
                      convSelectMode ? toggleConv() : openConversation(c.id, listTerm ? c.match_id : null);
                      return;
                    }
                    if (e.altKey || e.ctrlKey || e.metaKey) return;
                    const to = listMove(e.key, index, listed.length);
                    if (to === null) return;
                    e.preventDefault();
                    focusInList(listed[to].id);
                  }}
                  aria-current={active || undefined}
                  className={`group flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                    active ? "bg-primary/10 dark:bg-primary/15" : "hover:bg-muted"
                  }`}
                >
                  {convSelectMode && (
                    <input
                      type="checkbox"
                      tabIndex={-1}
                      className="h-4 w-4 shrink-0"
                      checked={checked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={toggleConv}
                      aria-label={`Selecionar conversa com ${name}`}
                    />
                  )}

                  <ContactAvatar name={name} photo={photos[c.id]} isGroup={!!c.is_group} className="h-10 w-10" />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className={`truncate text-[15px] leading-5 ${unread ? "font-semibold" : "font-normal"}`}>{name}</span>
                        {isNew && (
                          <span className={`shrink-0 rounded px-1.5 text-xs font-semibold leading-4 ${PENDING_COLOR}`}>Novo</span>
                        )}
                        {showStatus && (
                          <span className="shrink-0 rounded bg-secondary px-1.5 text-xs font-medium leading-4 text-secondary-foreground">{conversationStatusLabel(c.status)}</span>
                        )}
                      </span>
                      <span className={`flex shrink-0 items-center gap-1 text-xs tabular-nums ${wait !== null ? "font-medium" : "text-muted-foreground"}`}>
                        {/* Quem espera resposta mostra há quanto tempo, no lugar da hora. */}
                        <time
                          className={`inline-flex items-center gap-1 ${wait !== null ? WAIT_COLOR[waitTone(wait)] : ""}`}
                          dateTime={c.waiting_since ?? c.last_message_at ?? undefined}
                          title={c.waiting_since ? `Cliente esperando desde ${new Date(c.waiting_since).toLocaleString("pt-BR")}` : c.last_message_at ? new Date(c.last_message_at).toLocaleString("pt-BR") : undefined}
                        >
                          {wait !== null && <Clock className="h-3 w-3" aria-hidden="true" />}
                          {wait !== null ? formatWait(wait) : formatListTime(c.last_message_at)}
                        </time>
                      </span>
                    </div>
                    <div className={`flex items-center justify-between gap-2 text-[13px] leading-[18px] ${unread ? "text-foreground" : "text-muted-foreground"}`}>
                      {listTerm && c.match_text ? (
                        <span className="min-w-0 truncate" title="Trecho encontrado na conversa">
                          <Highlighted text={c.match_text} term={listTerm} />
                        </span>
                      ) : failedIn.has(c.id) ? (
                        <span className="min-w-0 truncate font-medium text-destructive dark:text-red-300">Mensagem não enviada</span>
                      ) : c.refused ? (
                        <span className="min-w-0 truncate font-medium text-destructive dark:text-red-300">Mensagem não entregue</span>
                      ) : !active && drafts[c.id]?.trim() ? (
                        <span className="min-w-0 truncate">
                          <span className="font-medium text-success">Rascunho:</span> {drafts[c.id]}
                        </span>
                      ) : (
                        <LastMessage text={c.last_message} />
                      )}
                      <span className="flex shrink-0 items-center gap-1.5">
                      {c.assigned_user_id && (!mine || withUnowned) && (
                        <span
                          className="inline-flex max-w-[6.5rem] items-center gap-1 text-xs text-muted-foreground"
                          title={`Responsável: ${c.assigned_user_id === userId ? "você" : ((users as any[]).find((u) => u.id === c.assigned_user_id)?.name ?? "outro atendente")}`}
                        >
                          <UserRound className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {c.assigned_user_id === userId ? "Você" : (ownerNames.get(c.assigned_user_id) ?? "Outro")}
                          </span>
                        </span>
                      )}
                      {/* Em Pendentes ninguém tem dono; em Abertas, é o que falta alguém pegar. */}
                      {c.status === "open" && canClaim(c) && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
                          <UserPlus className="h-3 w-3 shrink-0" aria-hidden="true" /> Sem dono
                        </span>
                      )}
                      {unread && (
                        <Badge className="h-[18px] min-w-[18px] shrink-0 justify-center rounded-full px-1.5 text-xs tabular-nums" aria-label={`${c.unread_count} não lidas`}>{c.unread_count}</Badge>
                      )}
                      </span>
                    </div>
                    {c.queues && <QueueChip queue={c.queues} className="max-w-full leading-4" />}
                  </div>
                </div>
                </Fragment>
              );
            })}

          </div>
        </div>

        {/* CENTER — chat */}
        <div {...dropZone} className={`relative min-h-0 min-w-0 flex-col rounded-lg border bg-card ${selectedId ? "flex" : "hidden md:flex"}`}>
          {dropping && canDrop && (
            <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-card/95 p-6 text-center">
              <div className="min-w-0 max-w-full">
                <Paperclip className="mx-auto mb-2 h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="truncate font-medium">
                  Solte para enviar a {contactDisplayName((conv as any)?.contacts?.name, (conv as any)?.contacts?.phone) || "este contato"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">Você confere antes de enviar.</p>
              </div>
            </div>
          )}
          {!selectedId ? (
            <div className="grid flex-1 place-items-center text-center text-sm text-muted-foreground">
              <div>
                <MessageSquare className="mx-auto mb-2 h-8 w-8 opacity-50" aria-hidden="true" />
                <p className="font-medium text-foreground">Selecione uma conversa na lista</p>
                <p className="mt-1 text-xs">
                  <kbd className="rounded border bg-muted px-1 font-mono">Alt</kbd> + <kbd className="rounded border bg-muted px-1 font-mono">↓</kbd> abre a próxima ·{" "}
                  <kbd className="rounded border bg-muted px-1 font-mono">Ctrl</kbd> + <kbd className="rounded border bg-muted px-1 font-mono">/</kbd> mostra os atalhos
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b p-3">
                <Button
                  size="icon"
                  variant="ghost"
                  className="shrink-0 md:hidden"
                  aria-label="Voltar para a lista"
                  onClick={() => setSelectedId(null)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <ContactAvatar
                  name={contactDisplayName((conv as any)?.contacts?.name, (conv as any)?.contacts?.phone) || ""}
                  photo={selectedId ? photos[selectedId] : null}
                  isGroup={(conv as any)?.is_group}
                  className="hidden h-9 w-9 sm:flex"
                />
                <div className="@container relative min-w-0 flex-1">
                  {!panelBeside && (
                    <button
                      type="button"
                      className="absolute -inset-1 z-10 rounded-md sm:-left-12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label="Ver dados do contato, fila e notas"
                      onClick={() => setDetailsOpen(true)}
                    />
                  )}
                  <p className="flex items-center gap-1.5 truncate text-sm font-semibold">

                    {(conv as any)?.is_group && (
                      <Badge variant="secondary" className="h-4 shrink-0 gap-1 text-xs">
                        <Users className="h-3 w-3" /> Grupo
                      </Badge>
                    )}
                    {conv ? (
                      <span className="truncate">
                        {contactDisplayName((conv as any).contacts?.name, (conv as any).contacts?.phone) || "…"}
                      </span>
                    ) : convFailed ? (
                      <span className="truncate font-normal text-muted-foreground">Não foi possível carregar o contato</span>
                    ) : (
                      <Skeleton className="h-4 w-36 bg-muted" />
                    )}
                    {!panelBeside && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
                  </p>
                  <p className={`${conv ? "flex" : "hidden"} min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground`}>
                    <span className="hidden truncate @min-[13rem]:inline">
                      {(conv as any)?.is_group
                        ? ((conv as any)?.remote_jid ?? "")
                        : formatPhoneDisplay((conv as any)?.contacts?.phone)}
                    </span>
                    <span className="hidden shrink-0 @min-[13rem]:inline">·</span>
                    <Badge
                      variant={instanceDown ? "destructive" : "secondary"}
                      className="max-w-full shrink-0 gap-1 px-1.5 py-0.5 text-xs leading-none"
                      title={instanceDown ? "Número de WhatsApp desconectado: novas mensagens podem não chegar aqui" : "Número de WhatsApp desta conversa"}
                    >
                      <Smartphone className="h-3 w-3" />
                      <span className="truncate">{(conv as any)?.instances?.name}</span>
                      {instanceDown && " (desconectado)"}
                    </Badge>
                  </p>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-1.5">
                  {(() => {
                    const cv = conv as any;
                    const isClosed = cv?.status === "closed";
                    const ct = cv?.contacts;
                    return (
                      <>
                        {beginLabel ? (
                          <Button size="sm" className={HEADER_WIDE} onClick={begin} disabled={beginBusy} title={`${beginLabel} (Alt+P)`}>
                            {beginIcon} {beginLabel}
                          </Button>
                        ) : isClosed ? (
                          <Button size="sm" variant="outline" onClick={() => setStatusByButton("open")} title="Reabrir conversa">
                            <Clock4 className="h-4 w-4" /> Reabrir
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => setStatusByButton("closed")} disabled={!cv} title="Fechar conversa (Alt+C)">
                            <CheckCircle2 className="h-4 w-4" /> Fechar
                          </Button>
                        )}
                        <Button size="sm" variant="outline" className={HEADER_WIDE} onClick={() => setTransferModalOpen(true)} disabled={!cv} title="Transferir (Alt+T)">
                          <ArrowRightLeft className="h-4 w-4" /> <span className="hidden xl:inline">Transferir</span>
                          <span className="sr-only xl:hidden">Transferir</span>
                        </Button>
                        <Button
                          size="icon"
                          variant={convSearchOpen ? "secondary" : "outline"}
                          className={`h-9 w-9 ${HEADER_WIDE}`}
                          onClick={() => (convSearchOpen ? leaveConvSearch() : openConvSearch())}
                          aria-label="Buscar nesta conversa"
                          aria-pressed={convSearchOpen}
                          title="Buscar nesta conversa (Ctrl+F)"
                        >
                          <Search className="h-4 w-4" />
                        </Button>
                        {!panelBeside && (
                          <Button
                            size="icon"
                            variant="outline"
                            className="hidden h-9 w-9 lg:inline-flex"
                            onClick={() => setDetailsOpen(true)}
                            aria-label="Dados do contato, fila e notas"
                            title="Dados do contato, fila e notas"
                          >
                            <PanelRight className="h-4 w-4" />
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="outline" className="h-9 w-9" disabled={!cv} aria-label="Mais ações da conversa">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem className={HEADER_NARROW} onSelect={() => setTransferModalOpen(true)}>
                              <ArrowRightLeft className="h-4 w-4" /> Transferir
                            </DropdownMenuItem>
                            <DropdownMenuItem className={HEADER_NARROW} onSelect={openConvSearch}>
                              <Search className="h-4 w-4" /> Buscar nesta conversa
                            </DropdownMenuItem>
                            {!panelBeside && (
                              <DropdownMenuItem onSelect={() => setDetailsOpen(true)}>
                                <StickyNote className="h-4 w-4" /> Dados, fila e notas
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem onSelect={() => setContactModalOpen(true)}>
                              {hasName ? <UserCog className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                              {contactAction}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => {
                                const name = contactDisplayName(ct?.name, ct?.phone) || "?";
                                setRenameTarget({ id: selectedId!, name });
                                setRenameValue(name);
                              }}
                            >
                              <Pencil className="h-4 w-4" /> Renomear
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setScheduleOpen(true)}>
                              <CalendarClock className="h-4 w-4" /> Agendar mensagem
                            </DropdownMenuItem>
                            {!selectMode && (
                              <DropdownMenuItem onSelect={() => setSelectMode(true)}>
                                <CheckSquare className="h-4 w-4" /> Selecionar mensagens
                              </DropdownMenuItem>
                            )}
                            {beginLabel && (
                              <DropdownMenuItem onSelect={() => statusMut.mutate("closed")}>
                                <CheckCircle2 className="h-4 w-4" /> Fechar conversa
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </>
                    );
                  })()}
                </div>

              </div>
              {convSearchOpen && (
                <div className="flex items-center gap-1.5 border-b bg-muted/40 px-3 py-2" role="search">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input
                      ref={convSearchRef}
                      value={convSearch}
                      onChange={(e) => setConvSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          stepHit(e.shiftKey ? -1 : 1);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          leaveConvSearch();
                        }
                      }}
                      placeholder="Buscar nesta conversa"
                      aria-label="Buscar nesta conversa"
                      className="h-8 bg-background pl-8"
                    />
                  </div>
                  <span className="shrink-0 px-1 text-xs tabular-nums text-muted-foreground" aria-live="polite">
                    {hitsLabel}
                  </span>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => stepHit(1)} disabled={hits.length < 2 || !searching} aria-label="Resultado mais antigo" title="Mais antigo (Enter)">
                    <ChevronUp className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => stepHit(-1)} disabled={hits.length < 2 || !searching} aria-label="Resultado mais recente" title="Mais recente (Shift+Enter)">
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" onClick={leaveConvSearch} aria-label="Fechar busca" title="Fechar (Esc)">
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}
              {selectMode && (
                <div
                  className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-2"
                  role="toolbar"
                  aria-label="Ações de seleção de mensagens"
                >
                  <span className="min-w-0 flex-1 truncate text-sm font-medium" aria-live="polite">
                    {plural(selectedMsgIds.size, "mensagem selecionada", "mensagens selecionadas")}
                  </span>
                  <Button
                    size="sm"
                    className="shrink-0"
                    aria-label={`Encaminhar ${plural(selectedMsgIds.size, "mensagem", "mensagens")}`}
                    title="Encaminhar mensagens selecionadas"
                    disabled={selectedMsgIds.size === 0}
                    onClick={() => setForwardMsgsOpen(true)}
                  >
                    <Forward className="h-4 w-4" /> Encaminhar ({selectedMsgIds.size})
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    aria-label="Cancelar seleção de mensagens"
                    title="Cancelar seleção"
                    onClick={() => {
                      setSelectMode(false);
                      setSelectedMsgIds(new Set());
                    }}
                  >
                    <X className="h-4 w-4" /> Cancelar
                  </Button>
                </div>
              )}
              {/* Só aparece com o Tab: evita passar por todos os botões das mensagens. */}
              <button
                type="button"
                onClick={() => composerRef.current?.focus()}
                className="sr-only focus:not-sr-only focus:absolute focus:left-1/2 focus:top-16 focus:z-20 focus:-translate-x-1/2 focus:rounded-md focus:border focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
              >
                Pular para o campo de mensagem
              </button>
              <div ref={scrollRef} onScroll={onMessagesScroll} className="flex-1 overflow-y-auto bg-background p-4">
              <div ref={messagesRef} className="space-y-0.5">
                {shownMessages.length > 0 && (selectedOlder === "more" || selectedOlder === "loading") && (
                  <div className="flex justify-center pb-2">
                    {selectedOlder === "loading" ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando mensagens anteriores…
                      </span>
                    ) : (
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground" onClick={() => void loadOlder()}>
                        Carregar mensagens anteriores
                      </Button>
                    )}
                  </div>
                )}
                {dayGroups.map((day) => (
                <div key={day.key} className="space-y-0.5">
                {day.label && (
                  <div className="pointer-events-none sticky top-0 z-10 flex justify-center py-1.5">
                    <span className="inline-block rounded-full border bg-card px-3 py-0.5 text-xs text-muted-foreground first-letter:uppercase">
                      {day.label}
                    </span>
                  </div>
                )}
                {day.items.map((m: any, i: number) => {
                  const prev = day.items[i - 1] as any | undefined;
                  const sameSender =
                    !!prev &&
                    isOutbound(prev.from_me) === isOutbound(m.from_me) &&
                    (prev.participant_jid ?? null) === (m.participant_jid ?? null) &&
                    (prev.origin ?? null) === (m.origin ?? null) &&
                    (prev.sent_by_user_id ?? null) === (m.sent_by_user_id ?? null);
                  const again = isRefused(m) ? resendKind(shownMessages, shownMessages.indexOf(m)) : null;
                  return (
                    <div
                      key={m.id}
                      id={`msg-${m.id}`}
                      className={m.id === currentHit ? "rounded-lg ring-2 ring-amber-400 ring-offset-2 ring-offset-background" : undefined}
                    >
                    <MessageBubble
                      highlight={searching ? convSearchTerm : undefined}
                      m={m}
                      isGroup={!!(conv as any)?.is_group}
                      grouped={sameSender}
                      quote={m.reply_to_message_id ? quoteOf(m.reply_to_message_id) : null}
                      onReply={() => {
                        setReplyTo({ ...quoteFrom(m), id: m.id });
                        requestAnimationFrame(() => composerRef.current?.focus());
                      }}
                      onForward={() => setForwardOneId(m.id)}
                      onOpenImage={() => setViewerId(m.id)}
                      selectable={selectMode && !m.pending}
                      selected={selectedMsgIds.has(m.id)}
                      onToggleSelect={() => toggleMsgSelected(m.id)}
                      onRetry={m.pending?.state === "failed" ? () => retrySend(m.pending) : undefined}
                      onDiscard={m.pending?.state === "failed" ? () => outbox.remove(m.pending.tempId) : undefined}
                      onResend={again ? () => void resendRefused(m, again) : undefined}
                      resending={resending.has(m.id)}
                    />
                    </div>
                  );
                })}
                </div>
                ))}
                {shownMessages.length === 0 &&
                  (msgsState === "failed" ? (
                    <ErrorState error={null} what="as mensagens" onRetry={() => void msgsQuery.refetch()} />
                  ) : msgsState === "offline" ? (
                    <p className="text-center text-xs text-muted-foreground">As mensagens aparecem quando a conexão voltar.</p>
                  ) : msgsState === "loading" ? (
                    <p className="inline-flex w-full items-center justify-center gap-1.5 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando mensagens…
                    </p>
                  ) : (
                    <p className="text-center text-xs text-muted-foreground">Sem mensagens ainda.</p>
                  ))}
              </div>
              </div>
              <div role="log" aria-label="Mensagens recebidas" className="sr-only">{announcement && <p key={heardRef.current.id}>{announcement}</p>}</div>
              <div role="status" className="relative z-10 h-0 shrink-0">
                {(unseen > 0 || landedIn === selectedId) && (
                  <Button
                    size="sm"
                    className="absolute bottom-3 left-1/2 h-8 -translate-x-1/2 rounded-full shadow-md"
                    onClick={goToEnd}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" /> {unseen === 0 ? "Ir para a última" : unseen === 1 ? "1 nova" : `${unseen} novas`}
                  </Button>
                )}
              </div>
              <div className="border-t p-3">
                {beginLabel && (
                  <Button className={`mb-2 flex w-full ${HEADER_NARROW}`} onClick={begin} disabled={beginBusy}>
                    {beginIcon} {beginLabel}
                  </Button>
                )}
                {(conv as any)?.status === "closed" && (
                  <div role="note" className="mb-2 flex items-start gap-2 rounded-md border bg-muted px-3 py-2 text-sm">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <p className="min-w-0">
                      <span className="font-medium">Conversa fechada.</span>{" "}
                      {reopenHint(conv as any, userId, ownerNames.get((conv as any).assigned_user_id))}
                    </p>
                  </div>
                )}
                {(conv as any)?.instances?.provider === "meta" &&
                  !canSendFreeform("meta", (conv as any)?.last_inbound_at) && (
                    <MetaTemplateSender
                      conversationId={selectedId!}
                      instanceId={(conv as any).instance_id}
                      onSent={() => {
                        qc.invalidateQueries({ queryKey: ["inbox-msgs", selectedId] });
                        refreshOwner(selectedId!);
                      }}
                    />
                  )}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={onPickFile}
                />
                {/* Fica no fluxo: empurra as mensagens para cima, sem cobrir a última. */}
                {replyTo && (
                  <div className="mb-2 flex items-start gap-2 rounded-md border bg-accent px-3 py-2 text-xs">
                    <QuotePreview quote={replyTo} prefix="Respondendo a " className="min-w-0 flex-1" />
                    {!recordingHere && (
                      <button
                        type="button"
                        className="-my-0.5 -mr-1.5 grid h-7 w-7 shrink-0 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label="Cancelar resposta"
                        title="Cancelar resposta (Esc)"
                        onClick={() => setReplyTo(null)}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
                {recordingHere ? (
                  <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2">
                    <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" />
                    <span className="text-sm tabular-nums">
                      Gravando… {Math.floor(recElapsed / 60)}:
                      {(recElapsed % 60).toString().padStart(2, "0")}
                    </span>
                    <div className="ml-auto flex gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => finishRecording(false)}
                        disabled={uploading}
                      >
                        <X className="h-4 w-4" /> Cancelar
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => finishRecording(true)}
                        disabled={uploading}
                      >
                        <Send className="h-4 w-4" /> Enviar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex w-full items-end gap-1.5 sm:gap-2">
                    <div className="relative flex min-w-0 flex-1 items-end">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={uploading}
                            aria-label="Anexar"
                            className="absolute bottom-1 left-1 h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
                          >
                            <Paperclip className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent side="top" align="start">
                          <DropdownMenuItem onClick={() => openPicker("image")}>
                            <ImageIcon className="mr-2 h-4 w-4" /> Imagem
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openPicker("video")}>
                            <VideoIcon className="mr-2 h-4 w-4" /> Vídeo
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openPicker("document")}>
                            <FileText className="mr-2 h-4 w-4" /> Documento
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => openPicker("audio")}>
                            <Music className="mr-2 h-4 w-4" /> Áudio (arquivo)
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      {qrOpen && (
                        <div
                          id="quick-replies"
                          role="listbox"
                          aria-label="Respostas rápidas"
                          className="absolute bottom-full left-0 right-0 z-20 mb-2 max-h-64 overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
                        >
                          {qrMatches.length === 0 ? (
                            <p className="px-3 py-2 text-xs text-muted-foreground">
                              {(quickReplies as QuickReply[]).length === 0
                                ? "Nenhuma resposta rápida. Crie modelos de texto em Modelos."
                                : "Nenhum modelo com esse nome."}
                            </p>
                          ) : (
                            qrMatches.map((r, i) => (
                              <button
                                key={r.id}
                                type="button"
                                role="option"
                                aria-selected={i === qrIndex}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => pickQuickReply(r)}
                                className={`block w-full rounded px-3 py-1.5 text-left ${i === qrIndex ? "bg-accent text-accent-foreground" : "hover:bg-muted"}`}
                              >
                                <span className="block text-sm font-medium">/{r.name}</span>
                                <span className="block truncate text-xs text-muted-foreground">{r.body}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                      {/* Cópia invisível do texto: é ela que dá a altura, e o campo acompanha até 6 linhas. */}
                      <div
                        aria-hidden="true"
                        className="invisible max-h-[170px] min-h-[44px] w-full min-w-0 overflow-hidden whitespace-pre-wrap border py-3 pl-11 pr-3 text-base [overflow-wrap:anywhere] md:max-h-[146px] md:text-sm"
                      >
                        {draft + "\u200b"}
                      </div>
                      <Textarea
                        ref={composerRef}
                        rows={1}
                        className={`absolute inset-0 h-full min-h-0 min-w-0 resize-none py-3 pl-11 [overflow-wrap:anywhere] ${draft ? "pr-3" : "overflow-hidden whitespace-nowrap pr-12 placeholder:truncate"}`}
                        onPaste={onPasteFile}
                        placeholder={isMobile ? "Mensagem" : "Escreva uma mensagem…"}
                        aria-label="Mensagem"
                        aria-invalid={!!draftSize?.over}
                        aria-describedby={draftSize ? "composer-size" : undefined}
                        aria-controls={qrOpen ? "quick-replies" : undefined}
                        aria-expanded={qrOpen}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (qrOpen && qrMatches.length > 0) {
                            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                              e.preventDefault();
                              const d = e.key === "ArrowDown" ? 1 : -1;
                              setQrIndex((i) => (i + d + qrMatches.length) % qrMatches.length);
                              return;
                            }
                            if (e.key === "Enter" || e.key === "Tab") {
                              e.preventDefault();
                              pickQuickReply(qrMatches[qrIndex] ?? qrMatches[0]);
                              return;
                            }
                          }
                          if (qrOpen && e.key === "Escape") {
                            e.preventDefault();
                            setQrDismissed(true);
                            return;
                          }
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            submitDraft();
                          }
                        }}
                      />
                      {/* Só com o campo vazio: escolher um modelo substitui o que está digitado. */}
                      {(!draft || qrOpen) && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="absolute bottom-1 right-1 h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={toggleQuickReplies}
                          aria-label="Respostas rápidas"
                          aria-expanded={qrOpen}
                          title="Respostas rápidas ( / )"
                        >
                          <Zap className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    {draft.trim() && !(qrOpen && draft === "/") ? (
                      <Button
                        size="icon"
                        className="h-11 w-11 shrink-0 rounded-full"
                        onClick={submitDraft}
                        disabled={draftSize?.over}
                        aria-label="Enviar"
                      >
                        <Send className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Button
                        size="icon"
                        className="h-11 w-11 shrink-0 rounded-full"
                        onClick={startRecording}
                        disabled={uploading || recording}
                        aria-label="Gravar áudio"
                      >
                        <Mic className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                )}
                {draftSize && !recordingHere && (
                  <p id="composer-size" role="status" className={`mt-1.5 text-xs ${draftSize.over ? "text-destructive" : "text-muted-foreground"}`}>{draftSize.text}</p>
                )}
              </div>
              <AttachmentDialog
                items={attachments}
                sending={sendingFile}
                replyTo={replyTo}
                onCaption={(id, caption) => setAttachments((l) => l.map((a) => (a.id === id ? { ...a, caption } : a)))}
                onRemove={(id) => dropAttachments(attachments.filter((a) => a.id === id))}
                onCancel={() => dropAttachments(attachments)}
                onSend={() => void sendAttachments()}
              />
            </>
          )}
        </div>

        {/* RIGHT — context */}
        <div className={`${selectedId && panelBeside ? "flex" : "hidden"} min-h-0 min-w-0 flex-col gap-3 overflow-y-auto rounded-lg border bg-card p-3`}>
          {!selectedId ? null : (
            contextPanel
          )}
        </div>
      </div>
      </div>
      <Sheet open={detailsOpen && !!selectedId && !panelBeside} onOpenChange={setDetailsOpen}>
        <SheetContent className="flex w-[85%] flex-col gap-3 overflow-y-auto p-4" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Dados do contato</SheetTitle>
          {contextPanel}
        </SheetContent>
      </Sheet>
      {selectedId && (conv as any)?.contacts?.id && (
        <SaveContactModal
          open={contactModalOpen}
          onOpenChange={setContactModalOpen}
          contactId={(conv as any).contacts.id}
          title={contactAction}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["inbox-conv", selectedId] });
            qc.invalidateQueries({ queryKey: ["inbox-convs"] });
          }}
        />
      )}
      {selectedId && (
        <TransferModal
          open={transferModalOpen}
          onOpenChange={setTransferModalOpen}
          conversationIds={[selectedId]}
          current={{ user: (conv as any)?.assigned_user_id ?? null, queue: (conv as any)?.queue_id ?? null }}
          users={users as any}
          queues={queues as any}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ["inbox-conv", selectedId] });
            qc.invalidateQueries({ queryKey: ["inbox-convs"] });
            qc.invalidateQueries({ queryKey: ["inbox-notes", selectedId] });
          }}
        />
      )}
      <NewConversationModal
        open={newConvOpen}
        onOpenChange={setNewConvOpen}
        userId={userId ?? null}
        currentInstanceId={(conv as any)?.instance_id ?? null}
        onCreated={(cid) => {
          setSelectedId(cid);
          qc.invalidateQueries({ queryKey: ["inbox-convs"] });
        }}
      />
      <ImageViewer
        images={viewerImages}
        openId={viewerId}
        onOpenIdChange={setViewerId}
        onForward={(id) => {
          setViewerId(null);
          setForwardOneId(id);
        }}
      />
      <ForwardMessagesModal
        open={forwardMsgsOpen || !!forwardOneId}
        onOpenChange={(o) => {
          setForwardMsgsOpen(o);
          if (!o) setForwardOneId(null);
        }}
        messageIds={forwardOneId ? [forwardOneId] : Array.from(selectedMsgIds)}
        preview={forwardOneId && msgById.has(forwardOneId) ? quoteFrom(msgById.get(forwardOneId)!) : null}
        defaultInstanceId={(conv as any)?.instance_id ?? null}
        currentContactId={(conv as any)?.contact_id ?? null}
        onDone={() => {
          setSelectMode(false);
          setSelectedMsgIds(new Set());
          qc.invalidateQueries({ queryKey: ["inbox-convs"] });
        }}
      />
      <Dialog open={!!renameTarget} onOpenChange={(o) => { if (!o && !renameBusy) setRenameTarget(null); }}>
        <DialogContent className="sm:max-w-md" {...keepIfDirty(!!renameTarget && renameValue !== renameTarget.name)}>
          <DialogHeader>
            <DialogTitle>Renomear conversa</DialogTitle>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            placeholder="Nome do grupo ou contato"
            aria-label="Novo nome"
            maxLength={120}
          />
          {renameTarget && (
            <RenameHistory
              conversationId={renameTarget.id}
              onUndone={(name: string) => {
                setRenameValue(name);
                setRenameTarget((t) => (t ? { ...t, name } : t));
                refreshLists();
                qc.invalidateQueries({ queryKey: ["inbox-conv"] });
              }}
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)} disabled={renameBusy}>
              Cancelar
            </Button>
            <Button
              disabled={renameBusy || !renameValue.trim()}
              onClick={async () => {
                if (!renameTarget) return;
                setRenameBusy(true);
                try {
                  await renameFn({ data: { conversation_id: renameTarget.id, name: renameValue.trim() } });
                  toast.success("Nome atualizado");
                  setRenameTarget(null);
                  qc.invalidateQueries({ queryKey: ["inbox-convs"] });
                  qc.invalidateQueries({ queryKey: ["inbox-conv"] });
                } catch (e: any) {
                  toast.error(friendlyError(e, "Erro ao renomear"));
                } finally {
                  setRenameBusy(false);
                }
              }}
            >
              {renameBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <TransferModal
        open={transferConvsOpen}
        onOpenChange={setTransferConvsOpen}
        conversationIds={Array.from(selectedConvIds)}
        bulk
        withOthers={sortedRows.filter((c) => selectedConvIds.has(c.id) && c.assigned_user_id && c.assigned_user_id !== userId).length}
        users={users as any}
        queues={queues as any}
        onDone={(result) => {
          if (result === "moved") clearConvSelection();
          refreshLists();
          qc.invalidateQueries({ queryKey: ["inbox-notes"] });
        }}
      />
      <AlertDialog open={deleteConvsOpen} onOpenChange={(o) => { if (!bulkBusy) setDeleteConvsOpen(o); }}>

        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Apagar {selectedConvIds.size === 1 ? "1 conversa" : `${selectedConvIds.size} conversas`}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Todo o histórico de mensagens será apagado. Esta ação não pode ser desfeita.
            </AlertDialogDescription>
            <ul className="space-y-1 text-left text-sm font-medium text-foreground">
              {deleteNames.slice(0, 5).map((c) => <li key={c.id} className="truncate">{c.name}</li>)}
              {selectedConvIds.size > Math.min(deleteNames.length, 5) && (
                <li className="font-normal text-muted-foreground">
                  e mais {selectedConvIds.size - Math.min(deleteNames.length, 5)}
                </li>
              )}
            </ul>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              disabled={bulkBusy}
              aria-busy={bulkAction === "delete"}
              onClick={(e: React.MouseEvent) => { e.preventDefault(); handleDeleteSelected(); }}
            >
              {bulkAction === "delete" && <Loader2 className="h-4 w-4 animate-spin" />}
              {bulkAction === "delete" ? "Apagando..." : selectedConvIds.size === 1 ? "Apagar conversa" : `Apagar ${selectedConvIds.size} conversas`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {conv && (conv as any).contact_id && (conv as any).instance_id && (
        <ScheduleMessageModal
          open={scheduleOpen}
          onOpenChange={setScheduleOpen}
          contactId={(conv as any).contact_id}
          instanceId={(conv as any).instance_id}
          contactLabel={
            (conv as any).contacts?.name ??
            (conv as any).contacts?.phone ??
            "Contato"
          }
          initialText={draft}
          onScheduled={() => {
            setDraft("");
            qc.invalidateQueries({ queryKey: contactSchedulesKey((conv as any).contact_id) });
          }}
        />
      )}
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Atalhos do atendimento</DialogTitle>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {[
              ["Ctrl + K", "Buscar conversa"],
              ["Ctrl + F", "Buscar nesta conversa"],
              ["Alt + ↓ / ↑", "Próxima / anterior conversa"],
              ["↓ / ↑", "Andar pela lista de conversas (Enter abre)"],
              ["Alt + P", "Pegar ou iniciar atendimento"],
              ["Alt + C", "Fechar conversa"],
              ["Alt + T", "Transferir"],
              ["Alt + N", "Ir para os avisos na tela"],
              ["Enter", "Enviar a mensagem"],
              ["Shift + Enter", "Pular linha na mensagem"],
              ["/", "Respostas rápidas (no campo de mensagem)"],
              ["Esc", "Cancelar a resposta a uma mensagem ou limpar a busca"],
              ["Ctrl + /", "Mostrar estes atalhos"],
            ].map(([k, d]) => (
              <div key={k} className="contents">
                <dt><kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">{k}</kbd></dt>
                <dd className="text-muted-foreground">{d}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
    </AppShell>

  );
}

function quoteFrom(m: InboxMessage): Quote {
  const media = mediaKind(m.message_type);
  return {
    type: m.message_type,
    text:
      m.message_type === "location"
        ? (m.caption ?? "")
        : friendlyText(String(m.content ?? m.caption ?? (m.message_type === "document" ? m.file_name : null) ?? (media ? "" : "Mensagem não suportada"))),
    imageUrl: m.message_type === "image" ? m.media_url : null,
    mine: isOutbound(m.from_me),
  };
}

/** Texto com o que foi buscado marcado. */
function Highlighted({ text, term }: { text: string; term: string }) {
  return splitHighlight(text, term).map((p, i) =>
    p.hit ? (
      <mark key={i} className="rounded-sm bg-amber-300/80 text-foreground dark:bg-amber-500/50">
        {p.text}
      </mark>
    ) : (
      p.text
    ),
  );
}

function MessageBubble({
  m,
  isGroup = false,
  grouped = false,
  onReply,
  onForward,
  onOpenImage,
  quote = null,
  selectable = false,
  selected = false,
  onToggleSelect,
  onRetry,
  onDiscard,
  onResend,
  resending = false,
  highlight,
}: {
  m: InboxMessage;
  highlight?: string;
  isGroup?: boolean;
  grouped?: boolean;
  onReply?: () => void;
  quote?: Quote | null;
  onForward?: () => void;
  onOpenImage?: () => void;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onRetry?: () => void;
  onDiscard?: () => void;
  onResend?: () => void;
  resending?: boolean;
}) {
  const refused = isRefused(m);
  const sending = m.status === "sending";
  const failed = m.status === "failed";
  const mine = isOutbound(m.from_me);
  const time = m.timestamp ? new Date(m.timestamp).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
  const showAuthor = isGroup && !mine && !!m.participant_name && !grouped;
  const originLabel = mine && !grouped ? messageOriginLabel(m.origin, m.sender?.name) : "";
  const automated = mine && isAutomatedOrigin(m.origin);
  const quotable = (m.content ?? m.caption ?? "").toString();
  const edited = !!m.edited_at;
  const canReply = !!onReply && (!!quotable || !!mediaKind(m.message_type)) && !sending && !failed && !refused;
  const canForward = !!onForward && m.message_type !== "unknown" && (!!quotable || isForwardableMedia(m)) && !sending && !failed;
  // 28px com mouse; no toque, 36 x 44px.
  const actionClass = "grid h-7 w-7 place-items-center rounded text-muted-foreground [@media(hover:none)]:h-11 [@media(hover:none)]:w-9 hover:bg-black/10 dark:hover:bg-white/10";
  const actions = (canReply || canForward) && (
    <div className="flex opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
      {canReply && (
        <button type="button" onClick={onReply} className={actionClass} title="Responder" aria-label="Responder">
          <Reply className="h-4 w-4" />
        </button>
      )}
      {canForward && (
        <button type="button" onClick={onForward} className={actionClass} title="Encaminhar" aria-label="Encaminhar">
          <Forward className="h-4 w-4" />
        </button>
      )}
    </div>
  );
  const body = m.message_type !== "location" && m.message_type !== "unknown" && (m.content || m.caption) ? (
    <p className="mr-auto min-w-0 whitespace-pre-wrap">
      {m.message_type === "reaction"
        ? `Reagiu com ${m.content}`
        : <Highlighted text={String(m.content ?? m.caption ?? "")} term={highlight ?? ""} />}
    </p>
  ) : null;
  // A hora fica ao lado do texto curto e desce sozinha quando não cabe. Só quando nada vem entre os dois.
  const metaInline = !!body && !(!mine && m.bot_choice) && !(edited && m.original_text == null);
  const meta = (
    <div className={`flex shrink-0 items-center justify-end gap-1 text-xs leading-5 ${metaInline ? "" : "mt-1"} ${mine ? "text-muted-foreground dark:text-white/75" : "text-muted-foreground"}`}>
      {edited && m.original_text != null && <EditedMark original={m.original_text} />}
      <span title={m.timestamp ? new Date(m.timestamp).toLocaleString("pt-BR") : undefined}>{time}</span>
      {sending ? (
        <Clock className="h-3 w-3" role="img" aria-label="Enviando" />
      ) : failed ? (
        <span className="font-medium text-destructive dark:text-red-300">· Não enviada</span>
      ) : refused ? (
        <span className="font-medium text-destructive dark:text-red-300">· Não entregue</span>
      ) : (
        mine && m.status && <span>· {messageStatusLabel(m.status)}</span>
      )}
    </div>
  );
  return (
    <div className={`group flex items-center gap-1 ${mine ? "justify-end" : "justify-start"} ${grouped ? "mt-0.5" : "mt-2"}`}>
      {selectable && (
        <Checkbox
          checked={selected}
          onCheckedChange={() => onToggleSelect?.()}
          aria-label="Selecionar mensagem"
          className="shrink-0 bg-background"
        />
      )}
      {mine && actions}
      <div
        className={`max-w-[min(75%,65ch)] min-w-0 break-words [overflow-wrap:anywhere] rounded-lg px-3 py-2 text-sm shadow-sm ${
          mine
            ? `${automated ? "border border-[#e0e7ff] bg-[#eef2ff] text-foreground dark:border-transparent dark:bg-[#1e2448] dark:text-white" : "border border-[#bbf7d0] bg-[#dcfce7] text-foreground dark:border-transparent dark:bg-[#14532d] dark:text-white"} ${grouped ? "rounded-tr-sm rounded-br-sm" : "rounded-br-sm"}`
            : `bg-card text-foreground border border-border ${grouped ? "rounded-tl-sm rounded-bl-sm" : "rounded-bl-sm"}`
        }`}
      >
        {quote && (
          <QuotePreview quote={quote} className="mb-1 rounded bg-black/5 px-2 py-1 dark:bg-white/10" />
        )}
        {originLabel && (
          <p className="mb-0.5 text-xs font-medium text-muted-foreground dark:text-white/70">{originLabel}</p>
        )}
        {showAuthor && (
          <p className="mb-0.5 text-xs font-semibold text-primary">
            {m.participant_name}
          </p>
        )}


        {m.message_type === "image" && m.media_url && (
          <button
            type="button"
            onClick={selectable ? onToggleSelect : onOpenImage}
            aria-label={selectable ? "Selecionar mensagem" : "Ampliar foto"}
            className={`mb-1 block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selectable ? "" : "cursor-zoom-in"}`}
          >
            <img src={m.media_url} alt={m.caption ?? "Foto"} className="max-h-56 rounded" />
          </button>
        )}
        {m.message_type === "audio" && m.media_url && (
          <div className="mb-1">
            <AudioPlayer src={m.media_url} mine={mine} />
            {FEATURES.transcription && !sending && !failed && <AudioTranscript messageId={m.id} transcript={m.transcript ?? null} />}
          </div>
        )}
        {m.message_type === "video" && m.media_url && (
          <video controls src={m.media_url} className="mb-1 max-h-56 rounded" />
        )}
        {m.message_type === "document" && m.media_url && (
          <a href={m.media_url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-1 underline">
            <FileText className="h-4 w-4" /> {m.file_name ?? "Arquivo"}
          </a>
        )}
        {m.message_type === "sticker" && m.media_url && (
          <img src={m.media_url} alt="" className="mb-1 h-24 w-24" />
        )}
        {m.message_type === "location" && (
          <>
            {mapUrl(m.content) ? (
              <a href={mapUrl(m.content)!} target="_blank" rel="noreferrer" className="flex items-center gap-1 underline">
                <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" /> Localização: ver no mapa
              </a>
            ) : (
              <p className="flex items-center gap-1"><MapPin className="h-4 w-4 shrink-0" aria-hidden="true" /> Localização</p>
            )}
            {m.caption && <p className="whitespace-pre-wrap">{m.caption}</p>}
          </>
        )}
        {m.message_type === "unknown" && (
          <p className="italic opacity-75">{friendlyText(m.content || "[mensagem não suportada]")}</p>
        )}
        {metaInline ? (
          <div className="flex flex-wrap items-end justify-end gap-x-2">
            {body}
            {meta}
          </div>
        ) : body}
        {!mine && m.bot_choice && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground" title="Opção do menu do bot">
            <ListChecks className="h-3 w-3 shrink-0" aria-hidden /> Escolheu: <span className="font-medium text-foreground">{m.bot_choice}</span>
          </p>
        )}
        {!["text", "location", "unknown"].includes(m.message_type) && !m.media_url && !m.content && (
          <p className="italic opacity-75">
            {mediaKind(m.message_type) ? `${mediaKind(m.message_type)!.label} não carregou. Veja no celular.` : "Mensagem não suportada. Veja no celular."}
          </p>
        )}
        {edited && m.original_text == null && (
          <p className="mt-1 text-xs italic text-muted-foreground dark:text-white/75">Editada: veja o texto novo no celular</p>
        )}
        {!metaInline && meta}
        {onResend && (
          <div className="mt-1.5 flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
            <p className="text-xs">O WhatsApp não entregou ao cliente.</p>
            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={onResend} disabled={resending}>
              {resending ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <RotateCw className="h-3 w-3" aria-hidden />} Enviar de novo
            </Button>
          </div>
        )}
        {failed && (onRetry || onDiscard) && (
          <div className="mt-1.5 flex justify-end gap-1">
            {onDiscard && (
              <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={onDiscard}>
                Descartar
              </Button>
            )}
            {onRetry && (
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={onRetry}>
                <RotateCw className="h-3 w-3" aria-hidden /> Tentar de novo
              </Button>
            )}
          </div>
        )}
      </div>
      {!mine && actions}
    </div>
  );
}

/** "Editada": ao clicar, mostra o primeiro texto. */
function EditedMark({ original }: { original: string }) {
  return (
    <>
      <Popover>
        <PopoverTrigger className="rounded underline decoration-dotted underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Editada
        </PopoverTrigger>
        <PopoverContent className="max-h-60 w-72 overflow-y-auto text-sm">
          <p className="mb-1 font-medium">Antes da edição</p>
          <p className="whitespace-pre-wrap break-words text-muted-foreground">{original || "Sem texto"}</p>
        </PopoverContent>
      </Popover>
      <span aria-hidden>·</span>
    </>
  );
}

function CollapseSidebarOnChat({ active }: { active: boolean }) {
  // Não usar setOpen aqui: no menu ele alterna o "fixar", e chamá-lo num efeito repete sem parar.
  const { setOpenMobile } = useSidebar();
  useEffect(() => {
    if (active) setOpenMobile(false);
  }, [active, setOpenMobile]);
  return null;
}

function AudioTranscript({ messageId, transcript }: { messageId: string; transcript: string | null }) {
  const fn = useServerFn(transcribeMessage);
  const qc = useQueryClient();
  const [text, setText] = useState<string | null>(transcript);
  const [busy, setBusy] = useState(false);
  useEffect(() => setText(transcript), [transcript]);
  if (text) {
    return (
      <p className="mt-1 max-w-xs whitespace-pre-wrap border-l-2 border-current/30 pl-2 text-xs italic opacity-80">
        {text}
      </p>
    );
  }
  return (
    <button
      type="button"
      disabled={busy}
      className="mt-1 text-xs underline opacity-70 hover:opacity-100 disabled:opacity-50"
      onClick={async () => {
        setBusy(true);
        try {
          const r: any = await fn({ data: { message_id: messageId } });
          setText(r?.transcript ?? null);
          qc.invalidateQueries({ queryKey: ["inbox-msgs"] });
        } catch (e: any) {
          toast.error(friendlyError(e, "Falha ao transcrever"));
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "Transcrevendo…" : "Transcrever áudio"}
    </button>
  );
}
