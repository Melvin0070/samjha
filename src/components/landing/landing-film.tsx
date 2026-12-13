"use client";

import { useState } from "react";
import styles from "./landing.module.css";

const VIDEO_ID = "a8tjQftM6BY";

export function LandingFilm() {
  const [playing, setPlaying] = useState(false);
  return (
    <>
      <div className={styles.filmFrame}>
        {playing ? <iframe
          src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1`}
          title="Samjha film on YouTube"
          allow="autoplay; encrypted-media; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          ref={(frame) => frame?.focus()}
        /> : <button className={styles.filmPoster} type="button" onClick={() => setPlaying(true)}>
          <span className={styles.playIcon} aria-hidden="true">▶</span><span>Play the film</span>
        </button>}
      </div>
      <a className={styles.filmLink} href={`https://www.youtube.com/watch?v=${VIDEO_ID}`}>Watch on YouTube ↗</a>
    </>
  );
}
