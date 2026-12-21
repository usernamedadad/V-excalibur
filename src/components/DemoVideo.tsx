import { useCallback, type ComponentPropsWithRef } from "react";

const films = {
  overview: {
    src: "/showcase/overview.mp4",
    poster: "/showcase/overview.png",
    english: "/showcase/overview.en.vtt",
    chinese: "/showcase/overview.zh.vtt",
    title: ["从收据识别架构图到流向演示", "Draw and present a receipt recognition workflow"],
  },
  mcp: {
    src: "/showcase/mcp-demo.mp4",
    poster: "/showcase/mcp-demo.jpg",
    english: "/showcase/mcp.en.vtt",
    chinese: "/showcase/mcp.zh.vtt",
    title: ["和 Agent 在同一张画布上绘图", "Draw with your agent on a shared canvas"],
  },
};

type Props = Pick<ComponentPropsWithRef<"video">, "ref" | "muted" | "preload" | "onTimeUpdate"> & {
  film: keyof typeof films;
  en: boolean;
};

export default function DemoVideo({ film, en, ...props }: Props) {
  const { src, poster, english, chinese, title } = films[film];
  // Both recordings show their original interface in English. Offer Chinese subtitles by default.
  const translate = !en;
  const setLanguage = useCallback((el: HTMLTrackElement | null) => {
    if (el) el.track.mode = translate && el.srclang === (en ? "en" : "zh") ? "showing" : "disabled";
  }, [translate, en]);
  return (
    <video controls playsInline preload="none" src={src} poster={poster}
      aria-label={title[en ? 1 : 0]} {...props}>
      <track kind="subtitles" src={chinese} srcLang="zh" label="简体中文"
        ref={setLanguage} />
      <track kind="subtitles" src={english} srcLang="en" label="English"
        ref={setLanguage} />
      {film === "mcp" && <track kind="chapters" src="/showcase/mcp-demo.vtt" srcLang="zh" label="章节" />}
    </video>
  );
}
