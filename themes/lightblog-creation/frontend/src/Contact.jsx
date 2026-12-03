import { useEffect, useRef, useState } from "react";

import {
  createSettledDrawState,
  getDrawDigits,
} from "./contactLotteryState";
import {
  DEFAULT_WALLPAPER_ASPECT_RATIO,
  getWallpaperCardStyle,
} from "./wallpaperFrameLayout";
import { loadWallpaperGift, pickWallpaperPosterImage } from "./wallpaperGiftLoader";
const wallpaperLoadingText = "高清壁纸正在路上...";
const getRandomInt = (min, max) =>
  Math.floor(Math.random() * (max - min + 1)) + min;

const getPrizeByDrawNumber = (prizes, number) => {
  if (number <= 332) return prizes[0];
  if (number <= 665) return prizes[1];
  return prizes[2];
};

const getNumberForPrize = (prize) => {
  if (prize.id === "homepage") return getRandomInt(0, 332);
  if (prize.id === "blog") return getRandomInt(333, 665);
  return getRandomInt(666, 998);
};

const getWeightedPrize = (prizes) => {
  const roll = Math.random() * 10;
  if (roll < 0.5) return prizes[0];
  if (roll < 1) return prizes[1];
  return prizes[2];
};

const getPrizeForAutoDraw = (prizes, completedDraws) => {
  if (completedDraws === 0) return prizes[0];
  if (completedDraws === 1) return prizes[1];
  return getWeightedPrize(prizes);
};

const Contact = ({ prizes, wallpapers, wallpaperEndpoint }) => {
  useEffect(() => {
    if (window.location.hash !== "#end") return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("end")?.scrollIntoView({ behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const fallbackWallpaper = wallpapers[0];
  const pickWallpaperGift = () => wallpapers[Math.floor(Math.random() * wallpapers.length)];

  const [activePrize, setActivePrize] = useState(prizes[0]);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawCount, setDrawCount] = useState(0);
  const [autoDrawCount, setAutoDrawCount] = useState(0);
  const [drawNumber, setDrawNumber] = useState(0);
  const [slotDigits, setSlotDigits] = useState(() => getDrawDigits(0));
  const [resultOpen, setResultOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [cheatOpen, setCheatOpen] = useState(false);
  const [cheatCode, setCheatCode] = useState("");
  const [drawHistory, setDrawHistory] = useState([]);
  const [activeWallpaper, setActiveWallpaper] = useState(() =>
    pickWallpaperGift()
  );
  const [wallpaperLoadStatus, setWallpaperLoadStatus] = useState("idle");
  const [wallpaperOrientation, setWallpaperOrientation] = useState("landscape");
  const [wallpaperAspectRatio, setWallpaperAspectRatio] = useState(
    DEFAULT_WALLPAPER_ASPECT_RATIO
  );
  const lifetime = useRef(null);
  const displayedRecord = useRef(null);
  const fallbackTried = useRef(false);
  const drawingRef = useRef(false);
  const drawRunIdRef = useRef(0);
  const spinTimerRef = useRef(null);
  const settleTimerRef = useRef(null);

  useEffect(() => {
    lifetime.current = new AbortController();
    return () => {
      lifetime.current.abort();
      drawRunIdRef.current += 1;
      drawingRef.current = false;
      if (spinTimerRef.current) window.clearInterval(spinTimerRef.current);
      if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);
    };
  }, []);

  const drawPrize = (forcedNumber) => {
    if (drawingRef.current) return;
    drawingRef.current = true;
    displayedRecord.current = null;
    fallbackTried.current = false;
    const drawRunId = drawRunIdRef.current + 1;
    drawRunIdRef.current = drawRunId;
    if (spinTimerRef.current) window.clearInterval(spinTimerRef.current);
    if (settleTimerRef.current) window.clearTimeout(settleTimerRef.current);

    setIsDrawing(true);
    setResultOpen(false);
    setWallpaperLoadStatus("idle");
    setWallpaperOrientation("landscape");
    setWallpaperAspectRatio(DEFAULT_WALLPAPER_ASPECT_RATIO);
    const isForcedDraw = typeof forcedNumber === "number";

    const category = isForcedDraw
      ? getPrizeByDrawNumber(prizes, forcedNumber)
      : getPrizeForAutoDraw(prizes, autoDrawCount);
    const item = category.items?.length ? category.items[Math.floor(Math.random() * category.items.length)] : null;
    const nextPrize = item ? { ...category, ...item } : category;
    const nextNumber = isForcedDraw ? forcedNumber : getNumberForPrize(nextPrize);
    const recordId = `${Date.now()}-${nextNumber}`;

    spinTimerRef.current = window.setInterval(() => {
      setSlotDigits(getDrawDigits(Math.floor(Math.random() * 1000)));
    }, 90);

    settleTimerRef.current = window.setTimeout(() => {
      if (drawRunIdRef.current !== drawRunId) return;
      if (spinTimerRef.current) window.clearInterval(spinTimerRef.current);
      spinTimerRef.current = null;
      settleTimerRef.current = null;

      const settledState = createSettledDrawState({
        prize: nextPrize,
        number: nextNumber,
      });

      displayedRecord.current = recordId;
      setDrawNumber(settledState.drawNumber);
      setSlotDigits(settledState.slotDigits);
      setActivePrize(nextPrize);
      if (settledState.shouldLoadWallpaper) {
        setActiveWallpaper(null);
        setWallpaperOrientation("landscape");
        setWallpaperAspectRatio(DEFAULT_WALLPAPER_ASPECT_RATIO);
        setWallpaperLoadStatus(settledState.wallpaperLoadStatus);
      }
      setDrawCount((count) => count + 1);
      if (!isForcedDraw) {
        setAutoDrawCount((count) => count + 1);
      }
      setDrawHistory((history) =>
        [
          {
            id: recordId,
            number: nextNumber,
            prize: nextPrize,
            wallpaper: null,
          },
          ...history,
        ].slice(0, 8)
      );

      drawingRef.current = false;
      setIsDrawing(settledState.isDrawing);
      setResultOpen(settledState.resultOpen);

      if (settledState.shouldLoadWallpaper) {
        const signal = lifetime.current.signal;
        loadWallpaperGift({ endpoint: wallpaperEndpoint, base: document.baseURI,
          apiOnly: nextNumber === 999, pickFallback: pickWallpaperGift, signal }).then(wallpaper => {
          if (signal.aborted) return;
          setDrawHistory(history => history.map(record =>
            record.id === recordId ? { ...record, wallpaper } : record));
          if (displayedRecord.current === recordId) {
            setActiveWallpaper(wallpaper);
            setWallpaperLoadStatus(wallpaper?.url ? "loading" : "unavailable");
          }
        });
      }
    }, 1100);
  };

  const drawCheatPrize = () => {
    const parsedNumber = Number.parseInt(cheatCode, 10);
    if (Number.isNaN(parsedNumber)) return;
    const safeNumber = Math.max(0, Math.min(999, parsedNumber));
    setCheatCode(String(safeNumber).padStart(3, "0"));
    drawPrize(safeNumber);
  };

  const openHistoryResult = (record) => {
    displayedRecord.current = record.id;
    fallbackTried.current = false;
    setDrawNumber(record.number);
    setSlotDigits(getDrawDigits(record.number));
    setActivePrize(record.prize);
    if (record.prize.id === "wallpaper") {
      setActiveWallpaper(record.wallpaper || null);
      setWallpaperOrientation("landscape");
      setWallpaperAspectRatio(DEFAULT_WALLPAPER_ASPECT_RATIO);
      setWallpaperLoadStatus(record.wallpaper && !record.wallpaper.url ? "unavailable" : "loading");
    } else {
      setWallpaperOrientation("landscape");
      setWallpaperAspectRatio(DEFAULT_WALLPAPER_ASPECT_RATIO);
      setWallpaperLoadStatus("idle");
    }
    setHistoryOpen(false);
    setResultOpen(true);
  };

  const resultPoster =
    activePrize.id === "wallpaper"
      ? {
          image: pickWallpaperPosterImage(activeWallpaper),
          label: activeWallpaper?.label || fallbackWallpaper.label,
          meta: activeWallpaper?.album || fallbackWallpaper.album,
        }
      : {
          image: activePrize.visual || fallbackWallpaper.url,
          label: activePrize.label,
          meta: activePrize.title,
        };

  const openPrize = () => {
    window.open(activePrize.href, "_blank", "noopener,noreferrer");
  };

  const drawCode = String(drawNumber).padStart(3, "0");
  const wallpaperCardClassName =
    activePrize.id === "wallpaper"
      ? [
          "wallpaper-prize-card is-wallpaper-result",
          wallpaperOrientation === "portrait" ? "is-portrait-result" : "",
        ]
          .filter(Boolean)
          .join(" ")
      : "wallpaper-prize-card is-text-result";
  const wallpaperMediaClassName = [
    "wallpaper-prize-media",
    wallpaperOrientation === "portrait" ? "is-portrait" : "is-landscape",
    wallpaperLoadStatus === "loaded"
      ? "is-loaded"
      : wallpaperLoadStatus === "unavailable"
        ? "is-unavailable"
        : "is-loading",
  ].join(" ");
  const wallpaperFrameStyle = getWallpaperCardStyle(wallpaperAspectRatio);
  const wallpaperStatusText =
    wallpaperLoadStatus === "unavailable"
      ? "暂时没有拿到高清壁纸"
      : wallpaperLoadingText;
  const wallpaperStatusDetail =
    wallpaperLoadStatus === "unavailable"
      ? activeWallpaper?.licenseNote || "可以稍后再试一次。"
      : "Loading gallery wallpaper";

  return (
    <>
      <section
        id="end"
        className="source-lottery-section my-20 min-h-96 w-screen px-4 md:px-10"
      >
        <div className="source-arcade-shell">
        <div className="source-arcade-bg-grid" aria-hidden="true" />

        <div className="source-lottery-stage">
          <div className="source-arcade-machine">
            <div className="source-machine-crown" aria-hidden="true" />
            <div className="source-arcade-marquee">
              <span />
              <strong>SOURCE SLOT</strong>
              <span />
            </div>

            <div className="source-machine-body">
              <div className="source-screen-bay">
                <div className="source-arcade-screen">
                  <div className="source-screen-glass" aria-hidden="true" />
                  <div
                    className={
                      isDrawing ? "source-reels is-spinning" : "source-reels"
                    }
                  >
                    {slotDigits.map((digit, index) => (
                      <div
                        className="source-reel-card source-digit-card"
                        key={`${index}-${drawCount}`}
                      >
                        <span>{digit}</span>
                        <strong>{["HUN", "TEN", "ONE"][index]}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="source-machine-controls">
                <div
                  className={
                    isDrawing
                      ? "source-arcade-lever is-pulled"
                      : "source-arcade-lever"
                  }
                >
                  <button
                    type="button"
                    onClick={() => drawPrize()}
                    aria-label="Pull to draw a source prize"
                  >
                    <span className="source-lever-stick" />
                    <span className="source-lever-ball" />
                  </button>
                  <p>PULL</p>
                </div>

                <button
                  type="button"
                  className="source-arcade-draw-btn"
                  onClick={() => drawPrize()}
                  disabled={isDrawing}
                >
                  {isDrawing ? "DRAWING" : "START"}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="source-outer-tools" aria-label="Source slot tools">
          <button
            type="button"
            className={manualOpen ? "source-manual-book is-open" : "source-manual-book"}
            onClick={() => setManualOpen((open) => !open)}
            aria-expanded={manualOpen}
          >
            <span>USER</span>
            <strong>MANUAL</strong>
          </button>

          <div className="source-tool-dock">
            <button
              type="button"
              className={historyOpen ? "source-tool-chip is-open" : "source-tool-chip"}
              onClick={() => setHistoryOpen((open) => !open)}
              aria-expanded={historyOpen}
            >
              <span>History</span>
              <strong>{drawHistory.length}</strong>
            </button>
            <button
              type="button"
              className={cheatOpen ? "source-tool-chip source-tool-chip--cheat is-open" : "source-tool-chip source-tool-chip--cheat"}
              onClick={() => setCheatOpen((open) => !open)}
              aria-expanded={cheatOpen}
            >
              <span>Cheat</span>
              <strong>000</strong>
            </button>
          </div>
        </div>

        </div>
      </section>

      {manualOpen && (
        <div className="source-manual-modal" role="dialog" aria-modal="true">
          <button
            type="button"
            className="source-manual-backdrop"
            aria-label="Close source manual"
            onClick={() => setManualOpen(false)}
          />
          <div className="source-manual-result-card">
            <button
              type="button"
              className="source-tool-close"
              onClick={() => setManualOpen(false)}
            >
              Close
            </button>
            <div className="source-manual-page">
              <p>使用说明</p>
              <h3>抽奖魔法书</h3>
              <span>点击拉杆或开始按钮会抽出一个三位数，并打开对应奖品卡片。</span>
              <span>第一次固定获得首页学习来源，第二次获得{prizes[1].items?.length ? "本站文章" : "博客主题来源"}。</span>
              <span>从第三次开始进入概率池：前两种文字奖品各占 0.5 份，壁纸奖品占 9 份。</span>
              <span>壁纸优先从配置的接口抽取，普通号码在接口不可用时使用本地壁纸。999 单独检查接口。</span>
              <span>历史记录会保留最近八次抽奖，测试模式可输入三位数检查指定结果。</span>
            </div>
          </div>
        </div>
      )}

      {historyOpen && (
        <div className="source-tool-modal source-history-modal" role="dialog" aria-modal="true">
          <button
            type="button"
            className="source-tool-backdrop source-history-backdrop"
            aria-label="Close history records"
            onClick={() => setHistoryOpen(false)}
          />
          <div className="source-tool-result-card source-history-result-card">
            <button
              type="button"
              className="source-tool-close"
              onClick={() => setHistoryOpen(false)}
            >
              Close
            </button>
            <div className="source-history-card">
              <p>History Records</p>
              {drawHistory.length ? (
                <div className="source-history-list">
                  {drawHistory.map((record) => (
                    <button
                      type="button"
                      key={record.id}
                      onClick={() => openHistoryResult(record)}
                    >
                      <span>{String(record.number).padStart(3, "0")}</span>
                      <small>{record.prize.label}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <span className="source-history-empty">
                  No draws yet. Pull the lever once and the number will be stored here.
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {cheatOpen && (
        <div className="source-tool-modal source-cheat-modal" role="dialog" aria-modal="true">
          <button
            type="button"
            className="source-tool-backdrop source-cheat-backdrop"
            aria-label="Close cheat mode"
            onClick={() => setCheatOpen(false)}
          />
          <div className="source-tool-result-card source-cheat-result-card">
            <button
              type="button"
              className="source-tool-close"
              onClick={() => setCheatOpen(false)}
            >
              Close
            </button>
            <div className="source-cheat-card">
              <p>Cheat Mode</p>
              <span className="source-cheat-note">
                输入任意三位数字，可直接检查它对应的奖品结果。
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={3}
                value={cheatCode}
                placeholder="000"
                onChange={(event) =>
                  setCheatCode(event.target.value.replace(/\D/g, "").slice(0, 3))
                }
              />
              <button
                type="button"
                onClick={() => {
                  drawCheatPrize();
                  setCheatOpen(false);
                }}
                disabled={isDrawing || cheatCode.length === 0}
              >
                Set Number
              </button>
            </div>
          </div>
        </div>
      )}

      {resultOpen && (
        <div className="wallpaper-prize-modal" role="dialog" aria-modal="true">
          <button
            type="button"
            className="wallpaper-prize-backdrop"
            aria-label="Close source result"
            onClick={() => {
              setResultOpen(false);
              setWallpaperLoadStatus("idle");
              setWallpaperOrientation("landscape");
            }}
          />
          <div className={wallpaperCardClassName} style={wallpaperFrameStyle}>
            <button
              type="button"
              className="wallpaper-prize-close"
              onClick={() => {
                setResultOpen(false);
                setWallpaperLoadStatus("idle");
                setWallpaperOrientation("landscape");
              }}
            >
              Close
            </button>
            {activePrize.id === "wallpaper" ? (
              <div className={wallpaperMediaClassName}>
                {wallpaperLoadStatus !== "loaded" && (
                  <div className="wallpaper-prize-loading" aria-live="polite">
                    <span>{wallpaperStatusText}</span>
                    <small>{wallpaperStatusDetail}</small>
                  </div>
                )}
                {resultPoster.image && (
                  <a href={activeWallpaper.url} target="_blank" rel="noopener noreferrer"
                     className="wallpaper-original" aria-label="打开壁纸原图" title="打开原图">
                  <img
                    key={resultPoster.image}
                    src={resultPoster.image}
                    alt={`${resultPoster.label} wallpaper`}
                    className={
                      wallpaperLoadStatus === "loaded" ? "is-loaded" : ""
                    }
                    onLoad={(event) => {
                      const { naturalWidth, naturalHeight } =
                        event.currentTarget;
                      const nextAspectRatio =
                        naturalWidth > 0 && naturalHeight > 0
                          ? naturalWidth / naturalHeight
                          : DEFAULT_WALLPAPER_ASPECT_RATIO;
                      setWallpaperAspectRatio(nextAspectRatio);
                      setWallpaperOrientation(
                        naturalWidth > 0 &&
                          naturalHeight > 0 &&
                          naturalWidth < naturalHeight
                          ? "portrait"
                          : "landscape"
                      );
                      setWallpaperLoadStatus("loaded");
                    }}
                    onError={() => {
                      let replacement;
                      if (activeWallpaper?.url && resultPoster.image !== activeWallpaper.url) {
                        replacement = { ...activeWallpaper, previewUrl: activeWallpaper.url };
                      } else if (drawNumber !== 999 && !fallbackTried.current) {
                        fallbackTried.current = true;
                        replacement = wallpapers.find(w => w.url !== activeWallpaper?.url);
                      }
                      const next = replacement || { url: "", licenseNote: "图片暂时无法加载。" };
                      setActiveWallpaper(next);
                      setWallpaperLoadStatus(next.url ? "loading" : "unavailable");
                      const id = displayedRecord.current;
                      setDrawHistory(history => history.map(record =>
                        record.id === id ? { ...record, wallpaper: next } : record));
                    }}
                  />
                  </a>
                )}
              </div>
            ) : (
              <>
                <p>Source Result</p>
                <h3>{activePrize.title}</h3>
                <span>
                  No. {drawCode} · {resultPoster.meta}
                </span>
                <p className="wallpaper-prize-description">
                  {activePrize.description}
                </p>
                <div className="wallpaper-prize-actions">
                  <button type="button" onClick={openPrize}>
                    {activePrize.action}
                  </button>
                  <button type="button" onClick={() => setResultOpen(false)}>
                    Keep Reading
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default Contact;
