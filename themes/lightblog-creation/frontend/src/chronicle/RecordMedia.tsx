import {useEffect, useRef, useState} from "react";
import {ArchiveImage} from "./ArchiveImage";
import {prepareProse, readingMinutes} from "./prose";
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

const wordsByEndpoint = new Map<string, number>();

export function useReadingWords<Element extends HTMLElement>(base: string, name: string) {
  const marker = useRef<Element>(null);
  const endpoint = postEndpoint(base, name);
  const [result, setResult] = useState<{endpoint: string; words: number}>();
  useEffect(() => {
    if (!endpoint || wordsByEndpoint.has(endpoint)) return;
    const request = new AbortController();
    const observer = new IntersectionObserver(async entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      try {
        const response = await fetch(endpoint, {credentials: "omit", cache: "no-store", signal: request.signal});
        if (!response.ok) return;
        const post = await response.json();
        if (!post.content || request.signal.aborted) return;
        const {words} = prepareProse(post.content.content, location.href);
        wordsByEndpoint.set(endpoint, words);
        setResult({endpoint, words});
      } catch { /* Keep the list readable if the full article is unavailable. */ }
    }, {rootMargin: "600px"});
    observer.observe(marker.current!);
    return () => { observer.disconnect(); request.abort(); };
  }, [endpoint]);
  return {marker, words: result?.endpoint === endpoint ? result.words : (endpoint ? wordsByEndpoint.get(endpoint) : undefined)};
}

export function ReadingTime({name, base, zh}) {
  const {marker, words} = useReadingWords<HTMLElement>(base, name);
  return <><i ref={marker} />{words == null ? "—" : readingMinutes(words)} {zh ? "分钟阅读" : "min read"}</>;
}
