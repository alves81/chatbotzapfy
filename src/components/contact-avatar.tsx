import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { User, Users } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { listContactPhotos } from "@/lib/contact-photos.functions";

const REFRESH_MS = 30 * 60_000;
const NEW_CONVERSATION_GAP_MS = 60_000;

/** Fotos por conversa. Conversa que ainda não estava na lista pede nova leitura, no máximo uma por minuto. */
export function useContactPhotos(conversationIds: string[]) {
  const fetchPhotos = useServerFn(listContactPhotos);
  const { data, refetch } = useQuery({
    queryKey: ["contact-photos"],
    queryFn: () => fetchPhotos(),
    staleTime: REFRESH_MS,
    gcTime: 2 * REFRESH_MS,
    refetchInterval: (query) => (query.state.data?.pending ? 3000 : REFRESH_MS),
    retry: 1,
  });
  const seenRef = useRef<Set<string> | null>(null);
  const lastRef = useRef(0);
  const ids = conversationIds.join();
  useEffect(() => {
    if (!data) return;
    const list = ids ? ids.split(",") : [];
    if (!seenRef.current) {
      seenRef.current = new Set(list);
      lastRef.current = Date.now();
      return;
    }
    const seen = seenRef.current;
    if (list.every((id) => seen.has(id) || data.photos[id])) return;
    const timer = setTimeout(() => {
      list.forEach((id) => seen.add(id));
      lastRef.current = Date.now();
      void refetch();
    }, Math.max(0, lastRef.current + NEW_CONVERSATION_GAP_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [ids, data, refetch]);
  return data?.photos ?? {};
}

export function ContactAvatar({
  name,
  photo,
  isGroup,
  className,
}: {
  name: string;
  photo?: string | null;
  isGroup?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const icon = isGroup ? <Users className="h-1/2 w-1/2" /> : <User className="h-1/2 w-1/2" />;
  return (
    <Avatar className={className}>
      <AvatarFallback className="bg-foreground/10 text-sm">
        {!isGroup && /^\p{L}/u.test(name) ? name.charAt(0).toUpperCase() : icon}
      </AvatarFallback>
      {photo && failed !== photo && (
        <img
          src={photo}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(photo)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </Avatar>
  );
}
