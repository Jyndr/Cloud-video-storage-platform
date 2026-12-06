import { useEffect, useRef } from 'react';
import Hls from 'hls.js';

// Plays an HLS master playlist: hls.js on Chrome/Firefox/Edge, native on Safari
export function Player({ src, autoPlay = true }: { src: string; autoPlay?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    if (Hls.isSupported()) {
      hls = new Hls();
      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
    }
    return () => hls?.destroy();
  }, [src]);

  return <video ref={videoRef} controls autoPlay={autoPlay} className="aspect-video w-full bg-black" />;
}