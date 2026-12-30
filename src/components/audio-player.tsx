import { useEffect, useRef, useState } from "react";
import { Play, Pause } from "lucide-react";
import { Button } from "@/components/ui/button";

function fmt(seconds: number) {
  if (!isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

const SPEEDS = [1, 1.5, 2] as const;

export function AudioPlayer({ src, mine = false }: { src: string; mine?: boolean }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => setCurrent(a.currentTime);
    const onLoaded = () => setDuration(Number.isFinite(a.duration) ? a.duration : 0);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onLoaded);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onPause);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onLoaded);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onPause);
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    // play() é rejeitado se o áudio for pausado antes de carregar, por exemplo ao iniciar outro.
    if (a.paused) a.play().catch(() => setPlaying(false));
    else a.pause();
  };

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = audioRef.current;
    const bar = barRef.current;
    if (!a || !bar || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    a.currentTime = ratio * duration;
    setCurrent(a.currentTime);
  };

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(speed);
    setSpeed(SPEEDS[(idx + 1) % SPEEDS.length]);
  };

  const progress = duration ? (current / duration) * 100 : 0;

  const btnBg = mine
    ? "bg-primary hover:bg-primary/90 text-primary-foreground"
    : "bg-primary hover:bg-primary/90 text-primary-foreground";
  const barBg = mine ? "bg-primary/20" : "bg-zinc-300 dark:bg-zinc-700";
  const barFill = mine ? "bg-primary" : "bg-primary";
  const meta = mine ? "text-zinc-700 dark:text-white/80" : "text-zinc-600 dark:text-zinc-300";

  return (
    <div className="flex min-w-[220px] items-center gap-2 py-0.5">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <Button
        type="button"
        size="icon"
        onClick={toggle}
        className={`h-9 w-9 rounded-full shrink-0 ${btnBg}`}
        aria-label={playing ? "Pausar" : "Reproduzir"}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </Button>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div
          ref={barRef}
          onClick={seek}
          className={`relative h-1.5 w-full cursor-pointer rounded-full ${barBg}`}
        >
          <div
            className={`absolute inset-y-0 left-0 rounded-full ${barFill}`}
            style={{ width: `${progress}%` }}
          />
          <div
            className={`absolute top-1/2 -translate-y-1/2 h-3 w-3 rounded-full ${barFill} shadow`}
            style={{ left: `calc(${progress}% - 6px)` }}
          />
        </div>
        <div className={`flex items-center justify-between text-xs ${meta}`}>
          <span>{fmt(current)} / {fmt(duration)}</span>
          <button
            type="button"
            onClick={cycleSpeed}
            className={`rounded px-1.5 py-0.5 text-xs font-medium ${barBg} ${meta} hover:opacity-80`}
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}
