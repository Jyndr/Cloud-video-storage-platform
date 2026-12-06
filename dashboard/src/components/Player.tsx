import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

type QualityLevel = { index: number; height: number; bitrate: number };

// Plays an HLS master playlist: hls.js with clickable quality selector on Chrome/Firefox/Edge, native on Safari
export function Player({ src, autoPlay = true }: { src: string; autoPlay?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1); // -1 = Auto
  const [activeLevel, setActiveLevel] = useState<number | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    if (Hls.isSupported()) {
      hls = new Hls();
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        setLevels(
          data.levels.map((lvl, index) => ({
            index,
            height: lvl.height,
            bitrate: lvl.bitrate,
          })),
        );
        setSelectedLevel(-1);
        setActiveLevel(hls ? hls.currentLevel : null);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        setActiveLevel(data.level);
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
    }

    return () => {
      hls?.destroy();
      hlsRef.current = null;
    };
  }, [src]);

  function chooseLevel(levelIndex: number) {
    setSelectedLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex; // -1 = Auto, >= 0 = lock to that resolution
    }
  }

  const activeHeight = activeLevel !== null ? levels[activeLevel]?.height : undefined;

  return (
    <div>
      <video ref={videoRef} controls autoPlay={autoPlay} className="aspect-video w-full bg-black" />
      {levels.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-800 bg-neutral-950 px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-xs text-neutral-500">Quality:</span>
            <button
              type="button"
              onClick={() => chooseLevel(-1)}
              className={`border px-2.5 py-1 font-mono text-xs transition ${
                selectedLevel === -1
                  ? 'border-white bg-white text-black'
                  : 'border-neutral-800 text-neutral-400 hover:border-neutral-500 hover:text-white'
              }`}
            >
              Auto{selectedLevel === -1 && activeHeight ? ` (${activeHeight}p)` : ''}
            </button>
            {levels.map((lvl) => (
              <button
                key={lvl.index}
                type="button"
                onClick={() => chooseLevel(lvl.index)}
                className={`border px-2.5 py-1 font-mono text-xs transition ${
                  selectedLevel === lvl.index
                    ? 'border-white bg-white text-black'
                    : 'border-neutral-800 text-neutral-400 hover:border-neutral-500 hover:text-white'
                }`}
              >
                {lvl.height}p
              </button>
            ))}
          </div>
          <span className="font-mono text-[11px] text-neutral-500">
            {selectedLevel === -1 ? 'Adaptive bitrate' : `Locked to ${levels[selectedLevel]?.height}p`}
          </span>
        </div>
      )}
    </div>
  );
}
