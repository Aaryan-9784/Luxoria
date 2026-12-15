import React, { useRef, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { fadeUp } from '@/lib/motion';

export default function WatchHero() {
  const videoRef = useRef(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Start muted immediately so the browser allows instant autoplay without stutter
    video.muted = true;
    video.play().catch(() => {});

    const enableAudio = () => {
      const v = videoRef.current;
      if (v) {
        v.muted = false;
        v.volume = 1.0;
        if (v.paused) {
          v.play().catch(() => {});
        }
      }
      cleanup();
    };

    const cleanup = () => {
      ['click', 'touchstart', 'pointerdown', 'keydown'].forEach((evt) => {
        document.removeEventListener(evt, enableAudio);
      });
    };

    ['click', 'touchstart', 'pointerdown', 'keydown'].forEach((evt) => {
      document.addEventListener(evt, enableAudio, { once: true, passive: true });
    });

    return cleanup;
  }, []);

  return (
    <>
      <section className="relative h-screen w-full flex items-center justify-center overflow-hidden bg-black">
        {/* Background Video */}
        <div className="absolute inset-0 z-0">
          <div className="absolute inset-0 bg-black/40 z-10" /> {/* Overlay */}
          <img
            src="/luxoria-hero-poster.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <video 
            ref={videoRef}
            key="luxoria-bg-video"
            autoPlay 
            muted
            loop 
            playsInline
            preload="metadata"
            poster="/luxoria-hero-poster.jpg"
            onCanPlay={() => setIsReady(true)}
            className={`relative w-full h-full object-cover transition-opacity duration-500 ${isReady ? 'opacity-100' : 'opacity-0'}`}
            src="/luxoria-film.mp4"
          />
        </div>

        {/* Content */}
        <div className="relative z-20 text-center text-white px-4 flex flex-col items-center max-w-4xl mx-auto mt-20">
          <motion.div
            initial="hidden"
            animate="visible"
            variants={fadeUp}
            className="space-y-8 flex flex-col items-center"
          >
            <span className="uppercase tracking-[0.3em] text-sm md:text-base font-light text-white/80">
              The Luxoria Experience
            </span>
            <h1 className="text-5xl md:text-7xl font-serif leading-tight">
              Experience Luxury <br className="hidden md:block" /> Beyond Transportation
            </h1>
            <p className="text-lg md:text-xl font-light text-white/90 max-w-2xl mx-auto">
              Every journey becomes a statement.
            </p>
          </motion.div>
        </div>
      </section>
    </>
  );
}
