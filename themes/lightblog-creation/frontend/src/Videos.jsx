import AcgNavigation from "./AcgNavigation";
import { readWatchlist } from "./watchlist";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  LuArrowUpRight,
  LuCalendarDays,
  LuClock3,
  LuChevronDown,
  LuPlay,
  LuVideo,
  LuX,
} from "react-icons/lu";
import {
  formatVideoDate,
  getBiliEmbedSrc,
  getBiliVideoHref,
  getVideoGridVariant,
} from "./biliVideoModel.js";
import { createRoot } from "react-dom/client";
import { biliSyncNotice, loadBiliOwnerFeed } from "./biliOwnerFeed.js";

function BiliVideoPlayer({ video, onClose }) {
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    const savedOverflow = ["overflow", "overflow-x", "overflow-y"].map(
      (property) => ({
        property,
        value: document.body.style.getPropertyValue(property),
        priority: document.body.style.getPropertyPriority(property),
      }),
    );
    dialog.showModal();
    document.body.style.setProperty("overflow", "hidden");
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      savedOverflow.forEach(({ property }) =>
        document.body.style.removeProperty(property),
      );
      savedOverflow.forEach(({ property, value, priority }) => {
        if (value) document.body.style.setProperty(property, value, priority);
      });
      if (opener?.isConnected) opener.focus?.({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialogRef}
      className="bili-video-player"
      aria-labelledby="bili-player-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <header>
          <span>
            <LuVideo aria-hidden="true" /> BILIBILI
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="关闭视频"
            title="关闭视频"
          >
            <LuX aria-hidden="true" />
          </button>
        </header>
        <div className="bili-video-player__screen">
          <iframe
            src={getBiliEmbedSrc(video.bvid)}
            title={`B站视频：${video.title}`}
            allow="fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
        <footer>
          <h2 id="bili-player-title">{video.title}</h2>
          <a
            href={getBiliVideoHref(video.bvid)}
            target="_blank"
            rel="noopener noreferrer"
          >
            B站观看 <LuArrowUpRight aria-hidden="true" />
          </a>
        </footer>
      </div>
    </dialog>,
    document.body,
  );
}

function VideoCard({ video, onPlay }) {
  const [failedCover, setFailedCover] = useState(null);
  const coverFailed = failedCover === video.cover;
  const article = Boolean(video.href);
  const href = article ? video.href : getBiliVideoHref(video.bvid);
  const label = `${article ? "打开" : "播放"}：${video.title}`;
  const cover = (
    <>
      {video.cover && !coverFailed ? (
        <img src={video.cover} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
          onError={() => setFailedCover(video.cover)} />
      ) : (
        <LuVideo className="owner-video-card__fallback" aria-hidden="true" />
      )}
      <span className="owner-video-card__play" aria-hidden="true"><LuPlay /></span>
      {!article && <span className="owner-video-card__duration">
        <LuClock3 aria-hidden="true" />
        {video.duration}
      </span>}
    </>
  );
  return (
    <article className="owner-video-card" data-video-bvid={video.bvid}>
      {article ? (
        <a className="owner-video-card__cover" href={href} aria-label={label} title={label}>{cover}</a>
      ) : (
        <button className="owner-video-card__cover" type="button" onClick={() => onPlay(video)}
          aria-label={label} title={label}>{cover}</button>
      )}
      <div className="owner-video-card__details">
        <h3>{article ? <a href={href}>{video.title}</a> : video.title}</h3>
        <p>{video.description}</p>
        <div className="owner-video-card__footer">
          <time dateTime={video.publishedAt}>
            <LuCalendarDays aria-hidden="true" />
            {formatVideoDate(video.publishedAt)}
          </time>
          <a
            href={href}
            target={article ? undefined : "_blank"}
            rel={article ? undefined : "noopener noreferrer"}
          >
            {article ? "查看视频" : "B站观看"} <LuArrowUpRight aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  );
}

function MyBiliVideos({ videos, posts, ownerName, ownerUrl, feedUrl }) {
  const [playingVideo, setPlayingVideo] = useState(null);
  const [visibleCount, setVisibleCount] = useState(6);
  const [feed, setFeed] = useState(null);
  const [syncNotice, setSyncNotice] = useState("");
  const gridRef = useRef(null);
  const sourceVideos = feed?.items ?? videos;
  const profileUrl = feed?.ownerUrl ?? ownerUrl;
  const profileName = feed?.ownerName || ownerName;
  const publicVideos = [...sourceVideos.filter(video => getBiliVideoHref(video.bvid)), ...posts];

  useEffect(() => {
    if (!feedUrl) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 8000);
    loadBiliOwnerFeed(feedUrl, ownerUrl, {signal: controller.signal})
      .then((result) => {
        if (!active) return;
        if (result.ready) setFeed(result);
        setSyncNotice(biliSyncNotice(result));
      })
      .catch(() => {
        if (active) setSyncNotice("暂用已收录视频");
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [feedUrl, ownerUrl]);
  useEffect(() => {
    setVisibleCount(6);
  }, [sourceVideos]);
  useEffect(() => {
    if (
      playingVideo &&
      !sourceVideos?.some((video) => video?.bvid === playingVideo.bvid)
    )
      setPlayingVideo(null);
  }, [playingVideo, sourceVideos]);

  const loadMore = () => {
    const nextCard = visibleCount;
    setVisibleCount((count) => count + 6);
    requestAnimationFrame(() => {
      const buttons = gridRef.current?.querySelectorAll(
        ".owner-video-card__cover",
      );
      buttons?.[nextCard]?.focus({ preventScroll: true });
    });
  };
  return (
    <section className="owner-videos" aria-labelledby="owner-videos-title">
      <header className="owner-videos__heading">
        <div>
          <p className="owner-videos__eyebrow">
            <LuVideo aria-hidden="true" /> MY UPLOADS
          </p>
          <h2 id="owner-videos-title">
            我的视频 <span>{publicVideos.length} 条投稿</span>
          </h2>
        </div>
        {profileUrl && <a className="owner-videos__profile" href={profileUrl} target="_blank" rel="noopener noreferrer">
          {profileName}<LuArrowUpRight aria-hidden="true" />
        </a>}
      </header>
      {syncNotice && <p className="owner-videos__sync-status" role="status">{syncNotice}</p>}
      <div
        ref={gridRef}
        className="owner-videos__grid"
        data-layout={getVideoGridVariant(publicVideos.length)}
      >
        {publicVideos.slice(0, visibleCount).map((video) => (
          <VideoCard key={video.bvid || video.href} video={video} onPlay={setPlayingVideo} />
        ))}
      </div>
      {visibleCount < publicVideos.length && (
        <div className="owner-videos__more">
          <button type="button" onClick={loadMore} aria-label="加载更多视频">
            <LuChevronDown aria-hidden="true" />
            加载更多 <span>{publicVideos.length - visibleCount}</span>
          </button>
        </div>
      )}
      {!publicVideos.length && (
        <p className="owner-videos__empty">还没有公开的视频</p>
      )}
      {playingVideo && (
        <BiliVideoPlayer
          video={playingVideo}
          onClose={() => setPlayingVideo(null)}
        />
      )}
    </section>
  );
}

export function mountView() {
  const mount = document.querySelector("[data-bili-stage]");
  const watchlist = document.querySelector("[data-watchlist]");
  const mediaRoot = mount && createRoot(mount);
  const watchRoot = watchlist && createRoot(watchlist);
  if (mediaRoot) {
    const videos = Array.from(mount.querySelectorAll("[data-bvid]"), node => ({ ...node.dataset }));
    const fallback = document.querySelector("[data-bili-posts]");
    const posts = Array.from(fallback?.querySelectorAll(".owner-video-card") ?? [], node => {
      const cover = node.querySelector(".owner-video-card__cover");
      return { href: cover.href, cover: cover.querySelector("img").src, title: node.querySelector("h3").textContent,
        description: node.querySelector("p").textContent, publishedAt: node.dataset.publishedAt };
    });
    mediaRoot.render(<MyBiliVideos videos={videos} posts={posts} ownerName={mount.dataset.ownerName}
      ownerUrl={mount.dataset.ownerUrl} feedUrl={mount.dataset.feedUrl} />);
    fallback?.remove();
  }
  watchRoot?.render(<AcgNavigation initialItems={readWatchlist(watchlist)} feedUrl={watchlist.dataset.feedUrl} />);
  return () => {
    watchRoot?.unmount();
    mediaRoot?.unmount();
  };
}
