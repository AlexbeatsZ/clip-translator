import {
  AlertCircle,
  Check,
  ChevronDown,
  ClipboardList,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Languages,
  Pin,
  RotateCw,
  Settings,
  TextCursorInput,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Segmented } from "../components/controls";
import { api, errorMessage, events } from "../lib/ipc";
import { AUTO_DETECT, LANGUAGES, languageLabel, providerMeta } from "../lib/languages";
import type { ProgressStage, TranslationResult } from "../lib/types";
import "../styles/panel.css";

const TEXT_WIDTH = 420;
const MAX_CONTENT_HEIGHT = 640;

type View =
  | { state: "idle" }
  | { state: "loading"; requestId: number; stage: ProgressStage; image: boolean }
  | { state: "done"; result: TranslationResult };

export function ResultPanel() {
  const [view, setView] = useState<View>({ state: "idle" });
  const [pinned, setPinned] = useState(false);
  const [manual, setManual] = useState(false);
  const latestRequest = useRef(0);

  useEffect(() => {
    let disposed = false;
    const unlistenProgress = events.progress(({ requestId, stage }) => {
      if (requestId < latestRequest.current) return;
      latestRequest.current = requestId;
      setView((current) => ({
        state: "loading",
        requestId,
        stage,
        image: stage === "ocr" || stage === "compose" || (current.state === "loading" && current.requestId === requestId && current.image),
      }));
    });
    const unlistenResult = events.result((result) => {
      if (result.requestId < latestRequest.current) return;
      latestRequest.current = result.requestId;
      setManual(false);
      setView({ state: "done", result });
    });
    // The panel web view may load after the first result was produced.
    void api.pendingResult().then((result) => {
      if (!disposed && result && result.requestId >= latestRequest.current) {
        latestRequest.current = result.requestId;
        setView({ state: "done", result });
      }
    });
    return () => {
      disposed = true;
      void unlistenProgress.then((stop) => stop());
      void unlistenResult.then((stop) => stop());
    };
  }, []);

  const close = useCallback(() => {
    setPinned(false);
    void api.dismissResult().catch(() => undefined);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close]);

  const togglePin = () => {
    const next = !pinned;
    setPinned(next);
    void api.setPanelPinned(next).catch(() => undefined);
  };

  const result = view.state === "done" ? view.result : null;
  const width = result?.kind === "image" ? imagePanelWidth(result) : TEXT_WIDTH;
  const frameRef = useAutoFit(width, view);

  return (
    <div className="panel" ref={frameRef}>
      <header className="panel-bar" data-tauri-drag-region>
        <SourceChip view={view} manual={manual} />
        <span className="bar-spacer" data-tauri-drag-region />
        <button type="button" className="icon-btn" aria-pressed={pinned} title={pinned ? "取消固定" : "固定浮窗（点击外部不关闭）"} aria-label="固定浮窗" onClick={togglePin}>
          <Pin size={14} />
        </button>
        <button type="button" className="icon-btn" title="关闭 (Esc)" aria-label="关闭" onClick={close}>
          <X size={15} />
        </button>
      </header>
      <div className="panel-scroll">
        <div className="panel-content" data-measure>
          {view.state === "done" ? (
            <ResultView key={view.result.requestId} result={view.result} onEdit={() => setManual(true)} />
          ) : (
            <LoadingView stage={view.state === "loading" ? view.stage : "capture"} image={view.state === "loading" && view.image} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Reports the natural content size to the backend so the native panel hugs its content. */
function useAutoFit(width: number, view: View) {
  const frameRef = useRef<HTMLDivElement>(null);
  const lastSize = useRef("");

  const fit = useCallback(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const bar = frame.querySelector<HTMLElement>(".panel-bar");
    const content = frame.querySelector<HTMLElement>("[data-measure]");
    if (!bar || !content) return;
    const height = Math.ceil(bar.offsetHeight + Math.min(content.scrollHeight, MAX_CONTENT_HEIGHT));
    const key = `${width}x${height}`;
    if (key === lastSize.current) return;
    lastSize.current = key;
    void api.fitResultPanel(width, height).catch(() => undefined);
  }, [width]);

  useLayoutEffect(() => {
    fit();
  }, [fit, view]);

  useEffect(() => {
    const content = frameRef.current?.querySelector<HTMLElement>("[data-measure]");
    if (!content) return;
    const observer = new ResizeObserver(() => fit());
    observer.observe(content);
    return () => observer.disconnect();
  }, [fit]);

  return frameRef;
}

function imagePanelWidth(result: TranslationResult) {
  const scale = window.devicePixelRatio || 1;
  const natural = (result.width ?? 800) / scale + 24;
  return Math.round(Math.min(720, Math.max(400, natural)));
}

function SourceChip({ view, manual }: { view: View; manual: boolean }) {
  let icon: ReactNode = <TextCursorInput size={13} />;
  let label = "正在读取";
  if (view.state === "done") {
    const { result } = view;
    if (manual || result.errorCode === "no-input") {
      label = "手动输入";
    } else if (result.kind === "image") {
      icon = <ImageIcon size={13} />;
      label = "剪贴板图片";
    } else if (result.kind === "error") {
      icon = <AlertCircle size={13} />;
      label = "ClipLingo";
    } else if (result.source === "selection") {
      label = "选中文字";
    } else {
      icon = <ClipboardList size={13} />;
      label = "剪贴板文字";
    }
  } else if (view.state === "loading" && view.image) {
    icon = <ImageIcon size={13} />;
    label = "剪贴板图片";
  }
  return (
    <span className="source-chip" data-tauri-drag-region>
      {icon}
      <span data-tauri-drag-region>{label}</span>
    </span>
  );
}

const STAGE_LABEL: Record<ProgressStage, string> = {
  capture: "正在读取选区或剪贴板…",
  ocr: "正在本地识别图片中的文字…",
  translate: "正在翻译…",
  compose: "正在把译文绘制回图片…",
};

function LoadingView({ stage, image: imageFlow }: { stage: ProgressStage; image: boolean }) {
  return (
    <div className="loading" role="status" aria-live="polite">
      <div className="loading-label">
        <CircularProgress />
        <span>{STAGE_LABEL[stage]}</span>
      </div>
      {imageFlow && (
        <ol className="stage-track" aria-hidden="true">
          {(["ocr", "translate", "compose"] as const).map((item, index) => {
            const current = ["ocr", "translate", "compose"].indexOf(stage);
            return <li key={item} className={index < current ? "done" : index === current ? "active" : ""} />;
          })}
        </ol>
      )}
      <LinearProgress />
    </div>
  );
}

function CircularProgress({ small = false }: { small?: boolean }) {
  return (
    <svg className={`md3-circular ${small ? "small" : ""}`} viewBox="0 0 40 40" aria-hidden="true">
      <circle className="md3-circular-track" cx="20" cy="20" r="16" />
      <circle className="md3-circular-active" cx="20" cy="20" r="16" />
    </svg>
  );
}

function LinearProgress() {
  return <div className="md3-linear" role="progressbar" aria-label="正在翻译"><span /><span /></div>;
}

function ResultView({ result, onEdit }: { result: TranslationResult; onEdit: () => void }) {
  if (result.kind === "error" && result.errorCode !== "no-input") return <ErrorView result={result} />;
  if (result.kind === "image") return <ImageResult result={result} />;
  return <TextResult result={result} onEdit={onEdit} />;
}

function ErrorView({ result }: { result: TranslationResult }) {
  const noInput = result.errorCode === "no-input";
  return (
    <div className="empty-state">
      <span className="empty-icon">{noInput ? <ClipboardList size={18} /> : <AlertCircle size={18} />}</span>
      <div className="empty-title">{noInput ? "没有可翻译的内容" : "翻译失败"}</div>
      <p className="empty-desc">{noInput ? "先选中一段文字，或者复制文字、截图到剪贴板，再按快捷键。" : result.error}</p>
      {!noInput && <ErrorActions result={result} />}
    </div>
  );
}

function ErrorActions({ result, onRetry }: { result: TranslationResult; onRetry?: () => void }) {
  if (result.errorCode === "missing-key") {
    return (
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void api.openSettings()}>
        <Settings size={12} /> 配置 {providerMeta(result.provider).shortName} 密钥
      </button>
    );
  }
  return (
    <button type="button" className="btn btn-sm" onClick={onRetry ?? (() => void api.triggerTranslation())}>
      <RotateCw size={12} /> 重试
    </button>
  );
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1400);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const run = async (id: string, action: () => Promise<unknown>) => {
    try {
      await action();
      setError("");
      setCopied(id);
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return { copied, error, run };
}

function TextResult({ result, onEdit }: { result: TranslationResult; onEdit: () => void }) {
  const [target, setTarget] = useState(result.targetLanguage ?? "zh");
  const [sourceText, setSourceText] = useState(result.sourceText ?? "");
  const [translated, setTranslated] = useState(result.translatedText ?? "");
  const [error, setError] = useState(result.errorCode === "no-input" ? "" : result.error ?? "");
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { copied, error: copyError, run } = useCopy();

  useEffect(() => () => { request.current += 1; }, []);
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(240, Math.max(80, input.scrollHeight))}px`;
  }, [sourceText]);

  const updateSource = (text: string) => {
    request.current += 1;
    setSourceText(text);
    setTranslated("");
    setError("");
    setBusy(false);
    onEdit();
  };

  const retranslate = async (language = target) => {
    setTarget(language);
    if (!sourceText.trim()) return;
    const id = ++request.current;
    setBusy(true);
    setTranslated("");
    setError("");
    try {
      const text = await api.translateText(sourceText, language, result.sourceLanguage ?? undefined, result.provider ?? undefined);
      if (id === request.current) setTranslated(text);
    } catch (err) {
      if (id === request.current) setError(errorMessage(err));
    } finally {
      if (id === request.current) setBusy(false);
    }
  };

  return (
    <div className="text-result">
      <div className="source-editor">
        <div className="editor-label-row">
          <label htmlFor="source-input">原文</label>
          <span className="bar-spacer" />
          <button type="button" className="icon-btn clear-source" aria-label="清空原文" title="清空原文" disabled={!sourceText} onClick={() => { updateSource(""); inputRef.current?.focus(); }}>
            <X size={16} />
          </button>
        </div>
        <textarea
          id="source-input"
          ref={inputRef}
          className="source-text selectable"
          aria-label="原文"
          placeholder="输入或粘贴要翻译的文字"
          value={sourceText}
          spellCheck={false}
          onChange={(event) => updateSource(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void retranslate();
            }
          }}
        />
      </div>

      <div className="editor-actions">
        <div className="lang-row">
          <span className="lang-from">{languageLabel(result.sourceLanguage ?? AUTO_DETECT.code)}</span>
          <span className="lang-arrow">→</span>
          <span className="lang-select">
            <select aria-label="目标语言" value={target} onChange={(event) => void retranslate(event.target.value)}>
              {LANGUAGES.map((language) => <option key={language.code} value={language.code}>{language.label}</option>)}
            </select>
            <ChevronDown size={12} aria-hidden="true" />
          </span>
        </div>
        <button type="button" className="btn btn-primary translate-submit" disabled={!sourceText.trim() || busy} onClick={() => void retranslate()} title="翻译（⌘/Ctrl+Enter）">
          {busy ? <CircularProgress small /> : <Languages size={17} />}
          {busy ? "翻译中" : "翻译"}
        </button>
      </div>

      <div className="translation-block" aria-busy={busy}>
        <div className="translation-label">译文</div>
        {busy ? (
          <div className="translation-loading" role="status" aria-live="polite">
            <LinearProgress />
            <span>正在翻译…</span>
          </div>
        ) : error ? (
          <div className="inline-error" role="alert">
            <p>{error}</p>
            <ErrorActions result={{ ...result, errorCode: result.errorCode === "missing-key" ? "missing-key" : "provider" }} onRetry={() => void retranslate()} />
          </div>
        ) : translated ? (
          <div className="translated-text selectable" aria-live="polite">{translated}</div>
        ) : (
          <div className="translation-placeholder">输入文字后，点击翻译</div>
        )}
      </div>

      <footer className="result-foot">
        <span className="provider-tag">{providerMeta(result.provider).shortName}</span>
        {copyError && <span className="foot-error">{copyError}</span>}
        <span className="bar-spacer" />
        <button type="button" className="btn btn-ghost btn-sm" disabled={!sourceText} onClick={() => void run("source", () => api.copyText(sourceText))}>
          {copied === "source" ? <Check size={14} /> : <Copy size={14} />}
          {copied === "source" ? "已复制" : "原文"}
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!translated || busy} onClick={() => void run("translation", () => api.copyText(translated))}>
          {copied === "translation" ? <Check size={14} /> : <Copy size={14} />}
          {copied === "translation" ? "已复制" : "复制译文"}
        </button>
      </footer>
    </div>
  );
}

type ImageTab = "translated" | "original" | "text";

function ImageResult({ result }: { result: TranslationResult }) {
  const hasTranslatedImage = !!result.translatedImageDataUrl;
  const hasOriginal = !!result.imageDataUrl;
  // Without a translation (e.g. missing key) still let the user read and copy the OCR text.
  const segments = result.segments.length > 0 ? result.segments : (result.sourceText ? result.sourceText.split("\n\n").map((source) => ({ source, translated: "" })) : []);
  const hasText = segments.length > 0;
  const [tab, setTab] = useState<ImageTab>(hasTranslatedImage ? "translated" : hasText ? "text" : "original");
  const [savedPath, setSavedPath] = useState("");
  const { copied, error: actionError, run } = useCopy();

  const imageUrl = tab === "original" ? result.imageDataUrl : result.translatedImageDataUrl;
  const tabs: { value: ImageTab; label: string; disabled?: boolean }[] = [];
  if (hasTranslatedImage) tabs.push({ value: "translated", label: "译图" });
  if (hasOriginal) tabs.push({ value: "original", label: "原图" });
  if (hasText && (hasOriginal || hasTranslatedImage)) tabs.push({ value: "text", label: "文字" });

  const save = async () => {
    if (!result.translatedImageDataUrl) return;
    try {
      setSavedPath(await api.saveImage(result.translatedImageDataUrl));
    } catch (err) {
      void run("save-error", () => Promise.reject(err));
    }
  };

  const allTranslated = result.segments.map((segment) => segment.translated).join("\n\n");
  const copyTextValue = allTranslated || result.sourceText || "";

  return (
    <div className="image-result">
      {result.notice && <div className="notice">{result.notice}</div>}
      {result.error && (
        <div className="inline-error boxed">
          <p>{result.error}</p>
          <ErrorActions result={result} />
        </div>
      )}

      {tab === "text" ? (
        <ol className="segments selectable">
          {segments.map((segment, index) => (
            <li key={index}>
              <p className={segment.translated ? "segment-source" : "segment-translated"}>{segment.source}</p>
              {segment.translated && <p className="segment-translated">{segment.translated}</p>}
            </li>
          ))}
        </ol>
      ) : (
        imageUrl && (
          <div className="image-frame">
            <img src={imageUrl} alt={tab === "original" ? "原图" : "翻译后的图片"} draggable={false} />
          </div>
        )
      )}

      <footer className="result-foot">
        {tabs.length > 1 ? <Segmented label="显示内容" value={tab} options={tabs} onChange={setTab} /> : <span className="provider-tag">本地 OCR</span>}
        {(actionError || savedPath) && (
          <span className={actionError ? "foot-error" : "foot-note"}>
            {actionError ||
              (
                <>
                  已保存到下载
                  <button type="button" className="link-btn" onClick={() => void api.revealPath(savedPath)}>
                    显示
                  </button>
                </>
              )}
          </span>
        )}
        <span className="bar-spacer" />
        {tab === "text" || !hasTranslatedImage ? (
          <button type="button" className="btn btn-primary btn-sm" disabled={!copyTextValue} onClick={() => void run("text", () => api.copyText(copyTextValue))}>
            {copied === "text" ? <Check size={12} /> : <FileText size={12} />}
            {copied === "text" ? "已复制" : allTranslated ? "复制译文" : "复制识别文字"}
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void save()} title="保存译图到“下载”文件夹">
              <Download size={12} /> 保存
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void run("image", () => api.copyImage((tab === "original" ? result.imageDataUrl : result.translatedImageDataUrl) ?? ""))}
            >
              {copied === "image" ? <Check size={12} /> : <Copy size={12} />}
              {copied === "image" ? "已复制" : tab === "original" ? "复制原图" : "复制译图"}
            </button>
          </>
        )}
      </footer>
    </div>
  );
}
