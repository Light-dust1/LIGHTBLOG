import clsx from "clsx";
import gsap from "gsap";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuCommand, LuImages } from "react-icons/lu";
import SiteConsole from "./site-console/SiteConsole";
import VisitorNetworkBadge from "./VisitorNetworkBadge";
import "./cover-picker/cover-entry.css";

const DRAWER_MS = 220;
const floatingClasses = {
  dark:"floating-nav", about:"floating-nav-about", moments:"floating-nav-moments", gallery:"floating-nav-gallery",
  bili:"floating-nav-bili", friends:"floating-nav-friends", guestbook:"floating-nav-guestbook",
};

const NavBar = ({ navLinks, logoSrc, loopAudioSrc, content, navigate, cancelNavigation }) => {
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isIndicatorActive, setIsIndicatorActive] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);

  const audioElementRef = useRef(null);
  const navContainerRef = useRef(null);
  const menuBtnRef = useRef(null);
  const closeBtnRef = useRef(null);
  const consoleTriggerRef = useRef(null);
  const audioRequestedRef = useRef(false);
  const drawerTimerRef = useRef(null);
  const drawerFrameRef = useRef(null);

  const cancelDrawerTransition = useCallback(() => {
    window.clearTimeout(drawerTimerRef.current);
    cancelAnimationFrame(drawerFrameRef.current);
  }, []);
  const resetMobileDrawer = useCallback(() => {
    cancelDrawerTransition();
    setDrawerVisible(false);
    setMobileOpen(false);
    setDrawerMounted(false);
    document.body.style.overflow = "";
  }, [cancelDrawerTransition]);

  // Halo renders a new document for each personal column. Carry the current track across that navigation.
  useEffect(() => {
    const audio = audioElementRef.current;
    const key = "lightblog.navigation.audio";
    const restore = (cachedPage = false) => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(key));
        const navigation = performance.getEntriesByType("navigation")[0]?.type;
        const relatedPage = cachedPage || navigation === "back_forward" ||
          (navigation === "navigate" && saved?.from === document.referrer);
        const canRestore = relatedPage && saved?.src === audio.src;
        if (!canRestore && !cachedPage) {
          sessionStorage.removeItem(key);
          return;
        }
        const playing = canRestore && saved.playing !== false;
        if (canRestore && Number.isFinite(saved.time)) audio.currentTime = saved.time;
        audioRequestedRef.current = playing;
        setIsAudioPlaying(playing);
        setIsIndicatorActive(playing);
        // A cached document can keep React's state while the browser stops its media.
        if (cachedPage && playing) audio.play()?.catch(() => {
          setIsAudioPlaying(false);
          setIsIndicatorActive(false);
        });
        if (cachedPage && !playing) audio.pause();
      } catch { /* Storage can be disabled by the browser. */ }
    };
    restore();
    const remember = () => {
      try {
        if (!audioRequestedRef.current && audio.currentTime === 0) sessionStorage.removeItem(key);
        else {
          const page = new URL(location.href);
          page.hash = "";
          sessionStorage.setItem(key, JSON.stringify({
            from: page.href, src: audio.src, time: audio.currentTime, playing: audioRequestedRef.current,
          }));
        }
      } catch { /* Playback still works within this page. */ }
    };
    const restoreCachedPage = event => {
      if (event.persisted) restore(true);
    };
    window.addEventListener("pagehide", remember);
    window.addEventListener("pageshow", restoreCachedPage);
    return () => {
      window.removeEventListener("pagehide", remember);
      window.removeEventListener("pageshow", restoreCachedPage);
    };
  }, [loopAudioSrc]);

  const closeConsole = useCallback(() => {
    setConsoleOpen(false);
    requestAnimationFrame(() => {
      const target = window.matchMedia("(min-width: 768px)").matches
        ? consoleTriggerRef.current
        : menuBtnRef.current;
      target?.focus({ preventScroll: true });
    });
  }, []);

  const showCoverPicker = () => window.dispatchEvent(new CustomEvent("showHeroPreview"));

  const switchCoverFromNav = () => {
    cancelNavigation();
    if (drawerMounted) resetMobileDrawer();
    showCoverPicker();
  };

  const switchCoverFromConsole = () => {
    cancelNavigation();
    closeConsole();
    requestAnimationFrame(() => {
      if (content.channel === "home") showCoverPicker();
      else {
        const home = new URL(content.homepage, location.href);
        home.searchParams.set("cover","select");
        navigate(home);
      }
    });
  };

  const openConsole = () => {
    if (!window.matchMedia("(min-width: 768px)").matches) return;
    resetMobileDrawer();
    setConsoleOpen(true);
  };

  const [isNavVisible, setIsNavVisible] = useState(true);
  const [currentScrollY,setScrollY] = useState(window.scrollY);
  const [lastScrollY,setLastScrollY] = useState(window.scrollY);
  useEffect(() => {
    const scroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, []);
  const navTheme = {profile:"about", glimmer:"moments", album:"gallery", videos:"bili", friends:"friends", guestbook:"guestbook"}[content.channel] || "dark";
  const isLightNav = navTheme !== "dark";
  const closeMobile = useCallback(() => {
    cancelDrawerTransition();
    setDrawerVisible(false);
    menuBtnRef.current?.focus();
    drawerTimerRef.current = window.setTimeout(resetMobileDrawer, DRAWER_MS);
  }, [cancelDrawerTransition, resetMobileDrawer]);

  const openMobile = useCallback(() => {
    cancelDrawerTransition();
    setMobileOpen(true);
    setDrawerMounted(true);
    document.body.style.overflow = "hidden";
    drawerFrameRef.current = requestAnimationFrame(() => {
      drawerFrameRef.current = requestAnimationFrame(() => setDrawerVisible(true));
    });
  }, [cancelDrawerTransition]);

  const toggleAudioIndicator = () => {
    const playing = !isAudioPlaying;
    audioRequestedRef.current = playing;
    setIsAudioPlaying(playing);
    setIsIndicatorActive(playing);
  };

  useEffect(() => {
    resetMobileDrawer();
    setConsoleOpen(false);
    return cancelDrawerTransition;
  }, [content.channel, cancelDrawerTransition, resetMobileDrawer]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnMobile = () => {
      if (!desktop.matches) setConsoleOpen(false);
    };
    desktop.addEventListener("change", closeOnMobile);
    return () => desktop.removeEventListener("change", closeOnMobile);
  }, []);

  useEffect(() => {
    if (!drawerMounted) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") closeMobile();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerMounted, closeMobile]);

  useEffect(() => {
    if (!drawerVisible) return undefined;
    const id = window.setTimeout(() => closeBtnRef.current?.focus(), 40);
    return () => window.clearTimeout(id);
  }, [drawerVisible]);

  useEffect(() => {
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    if (isAudioPlaying) {
      audioElementRef.current?.play()?.catch(() => {
        setIsAudioPlaying(false);
        setIsIndicatorActive(false);
      });
    } else {
      audioElementRef.current?.pause();
    }
  }, [isAudioPlaying]);

  useEffect(() => {
    if (!navContainerRef.current) return;

    navContainerRef.current.classList.toggle(floatingClasses[navTheme], currentScrollY > 0);
    if (currentScrollY !== lastScrollY || currentScrollY === 0) setIsNavVisible(currentScrollY === 0 || currentScrollY < lastScrollY);
    setLastScrollY(currentScrollY);
  }, [currentScrollY, lastScrollY, navTheme]);

  useEffect(() => {
    if (!navContainerRef.current) return;
    gsap.to(navContainerRef.current, {
      y: isNavVisible ? 0 : -100,
      opacity: isNavVisible ? 1 : 0,
      duration: 0.2,
    });
  }, [isNavVisible]);

  const desktopLinkClass = (active) =>
    clsx("nav-hover-btn", isLightNav && `nav-hover-btn--${navTheme}`, {
      "text-[#7C5CFF]": active && navTheme === "bili",
      "text-[#FF8FAB]":
        active &&
        (navTheme === "ai" ||
          navTheme === "guestbook" ||
          navTheme === "gallery" ||
          navTheme === "moments" ||
          navTheme === "about"),
      "text-[#102A24]": active && navTheme === "friends",
      "text-yellow-300": active && navTheme === "dark",
    });
  const isLinkActive = item => item.channel
    ? item.channel === content.channel || (item.channel === "glimmer" && content.channel === "album")
    : item.to && new URL(item.to, location.href).href === location.href;
  const handleNavClick = (event, item) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
      (item.target && item.target !== "_self")) return;
    const destination = new URL(item.to, location.href);
    if (destination.origin === location.origin && destination.pathname === location.pathname &&
      destination.search === location.search && !destination.hash) {
      event.preventDefault();
      navigate(destination);
    }
  };

  const renderDesktopLink = (item) => {
    if (item.action === "console") {
      return (
        <button
          key={item.label}
          ref={consoleTriggerRef}
          type="button"
          className={clsx(desktopLinkClass(consoleOpen), "nav-console-trigger")}
          aria-haspopup="dialog"
          aria-expanded={consoleOpen}
          aria-controls={consoleOpen ? "site-console" : undefined}
          onClick={openConsole}
        >
          <LuCommand aria-hidden="true" />
          {item.label}
        </button>
      );
    }
    return (
      <a
        key={item.label}
        href={item.to}
        target={item.target}
        rel={item.target === "_blank" ? "noopener" : undefined}
        className={desktopLinkClass(isLinkActive(item))}
        onClick={event => handleNavClick(event,item)}
      >
        {item.label}
      </a>
    );
  };

  const renderMobileLink = (item) => {
    if (item.action === "console") return null;
    const active = isLinkActive(item);
    return (
      <a
        key={item.label}
        href={item.to}
        target={item.target}
        rel={item.target === "_blank" ? "noopener" : undefined}
        className={clsx(
          "nav-mobile-link",
          `nav-mobile-link--${navTheme}`,
          active && `nav-mobile-link--active-${navTheme}`
        )}
        onClick={event => {
          handleNavClick(event,item);
          closeMobile();
        }}
      >
        {item.label}
      </a>
    );
  };

  const mobileDrawer =
    drawerMounted &&
    createPortal(
      <div className="nav-mobile-root md:hidden" aria-hidden={!drawerVisible}>
        <button
          type="button"
          className={clsx(
            "nav-mobile-backdrop",
            `nav-mobile-backdrop--${navTheme}`,
            drawerVisible && "is-open"
          )}
          aria-label="关闭导航菜单"
          tabIndex={drawerVisible ? 0 : -1}
          onClick={closeMobile}
        />
        <div
          id="site-mobile-nav"
          role="dialog"
          aria-modal="true"
          aria-label="站点导航"
          aria-hidden={!drawerVisible}
          className={clsx(
            "nav-mobile-drawer",
            `nav-mobile-drawer--${navTheme}`,
            drawerVisible && "is-open"
          )}
        >
          <div className="nav-mobile-drawer-head">
            <span className="nav-mobile-drawer-title">菜单</span>
            <button
              ref={closeBtnRef}
              type="button"
              className="nav-mobile-close"
              aria-label="关闭菜单"
              onClick={closeMobile}
            >
              <span aria-hidden>x</span>
            </button>
          </div>
          <nav className="nav-mobile-links">{navLinks.map((item) => renderMobileLink(item))}</nav>
        </div>
      </div>,
      document.body
    );

  return (
    <>
      <div
        ref={navContainerRef}
        className={clsx(
          "fixed inset-x-0 top-2 z-50 h-14 border-none transition-all duration-700 sm:inset-x-4 sm:top-4 sm:h-16 md:inset-x-6",
          !isLightNav && currentScrollY === 0 && "hero-nav-at-top",
          isLightNav && currentScrollY === 0 && floatingClasses[navTheme]
        )}
      >
        <header className="absolute top-1/2 w-full -translate-y-1/2">
          <nav className="flex size-full min-w-0 items-center justify-between gap-2 px-2 sm:gap-3 sm:p-4">
            <div className="nav-left-tools">
              <a
                href={content.homepage}
                className="block shrink-0"
                aria-label="Home"
                onClick={event => handleNavClick(event,{ to: content.homepage })}
              >
                <img
                  src={logoSrc}
                  alt="logo"
                  className="h-8 w-8 rounded-full object-cover sm:h-10 sm:w-10"
                />
              </a>
              {!isLightNav && currentScrollY === 0 && (
                <>
                  <button
                    type="button"
                    onClick={switchCoverFromNav}
                    className="nav-cover-trigger"
                    aria-label="切换首页封面"
                    title="切换首页封面"
                  >
                    <LuImages aria-hidden="true" /><span>SWITCH COVER</span>
                  </button>
                  <VisitorNetworkBadge className="nav-left-network" endpoint={content.networkEndpoint} />
                </>
              )}
            </div>

            <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2">
              <div className="hidden items-center justify-end md:flex">
                {navLinks.map((item) => renderDesktopLink(item))}
              </div>

              <button
                ref={menuBtnRef}
                type="button"
                className={clsx(
                  "nav-menu-btn md:hidden",
                  navTheme !== "dark" && `nav-menu-btn--${navTheme}`
                )}
                aria-label="打开导航菜单"
                aria-expanded={mobileOpen}
                aria-controls="site-mobile-nav"
                onClick={openMobile}
              >
                <span className="nav-menu-btn-bar" />
                <span className="nav-menu-btn-bar" />
                <span className="nav-menu-btn-bar" />
              </button>

              <button
                onClick={toggleAudioIndicator}
                className="ml-0.5 flex shrink-0 items-center space-x-0.5 sm:ml-2 md:ml-4"
                type="button"
                aria-label={isAudioPlaying ? "暂停背景音乐" : "播放背景音乐"} aria-pressed={isAudioPlaying}
              >
                <audio
                  ref={audioElementRef}
                  className="hidden"
                  src={loopAudioSrc}
                  preload="none" loop
                />
                {[1, 2, 3, 4].map((bar) => (
                  <div
                    key={bar}
                    className={clsx("indicator-line", {
                      active: isIndicatorActive,
                      "indicator-line-bili": navTheme === "bili",
                      "indicator-line-friends": navTheme === "friends",
                      "indicator-line-ai":
                        navTheme === "ai" ||
                        navTheme === "guestbook" ||
                        navTheme === "gallery" ||
                        navTheme === "moments" ||
                        navTheme === "about",
                    })}
                    style={{
                      animationDelay: `${bar * 0.1}s`,
                    }}
                  />
                ))}
              </button>
            </div>
          </nav>
        </header>
      </div>
      {mobileDrawer}
      <SiteConsole content={content}
        open={consoleOpen}
        onClose={closeConsole}
        onSwitchCover={switchCoverFromConsole}
        isAudioPlaying={isAudioPlaying}
        onToggleAudio={toggleAudioIndicator}
      />
    </>
  );
};

export default NavBar;
