import {useEffect, useRef, useState} from "react";
import {ArchiveImage} from "./ArchiveImage";
import {prepareProse} from "./prose";
import {postEndpoint} from "./routes";

export function RecordSnapshot({entry}) {
  const portrait = entry.layout === "portrait";
  const image = <ArchiveImage src={entry.snapshot} alt={entry.alt} caption={entry.caption || ""} portrait={portrait} />;
  if (!portrait) return image;
  return <div className="record-memory">{image}
    {(entry.quote || entry.credit) && <blockquote><span>FIELD NOTE / {entry.number}</span>
      {entry.quote && <p>{entry.quote}</p>}{entry.credit && <small>{entry.credit}</small>}
    </blockquote>}
  </div>;
}

const minutesByEndpoint = new Map<string, number>();

export function ReadingTime({name, base, zh}) {
  const marker = useRef<HTMLElement>(null);
  const endpoint = postEndpoint(base, name);
  const [minutes, setMinutes] = useState(() => minutesByEndpoint.get(endpoint));
  useEffect(() => {
    if (!endpoint || minutesByEndpoint.has(endpoint)) return;
    const request = new AbortController();
    const observer = new IntersectionObserver(async entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      try {
        const response = await fetch(endpoint, {credentials: "omit", signal: request.signal});
        if (!response.ok) return;
        const post = await response.json();
        if (!post.content || request.signal.aborted) return;
        const {words} = prepareProse(post.content.content, location.href);
        const count = Math.max(1, Math.ceil(words / 300));
        minutesByEndpoint.set(endpoint, count);
        setMinutes(count);
      } catch { /* The timeline remains readable if the full article is unavailable. */ }
    }, {rootMargin: "600px"});
    observer.observe(marker.current!);
    return () => { observer.disconnect(); request.abort(); };
  }, [endpoint]);
  return <><i ref={marker} />{minutes ?? "—"} {zh ? "分钟阅读" : "min read"}</>;
}
