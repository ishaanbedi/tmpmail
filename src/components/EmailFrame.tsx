import { useEffect, useMemo, useRef, useState } from "react";

const REMOTE_PATTERN = /(src|background)\s*=\s*["']?\s*(https?:)?\/\/|url\(\s*["']?\s*(https?:)?\/\//i;

export function hasRemoteContent(html: string) {
  return REMOTE_PATTERN.test(html);
}

/**
 * Renders untrusted email HTML in a sandboxed iframe: no scripts, no forms,
 * no top navigation. Remote images (often tracking pixels) are blocked by
 * CSP until the user opts in.
 */
export function EmailFrame({ html, allowRemote }: { html: string; allowRemote: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(160);

  const srcDoc = useMemo(() => {
    const origin = window.location.origin;
    const remote = allowRemote ? " https: http:" : "";
    const csp = [
      "default-src 'none'",
      `img-src data: blob: cid: ${origin}${remote}`,
      `style-src 'unsafe-inline'${remote}`,
      `font-src data:${remote}`,
      `media-src data:${remote}`,
      "base-uri 'none'", // emails can't re-point relative URLs at their own server
      "form-action 'none'",
    ].join("; ");
    // Defense in depth: the sandbox already blocks these, but strip them anyway.
    const body = html
      .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?\s*(refresh|content-security-policy|set-cookie)[^>]*>/gi, "")
      .replace(/<base\b[^>]*>/gi, "");
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="referrer" content="no-referrer">
<base target="_blank">
<style>
  html{color-scheme:light}
  body{margin:0;padding:24px;background:#fff;color:#171717;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;overflow-wrap:anywhere}
  img{max-width:100%;height:auto}
  table{max-width:100%}
  pre{white-space:pre-wrap}
  a{color:#0068d6}
</style></head><body>${body}</body></html>`;
  }, [html, allowRemote]);

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | undefined;
    const measure = () => {
      const doc = frame.contentDocument;
      if (!doc?.body) return;
      // Measure the body, not <html>, so the frame can shrink as well as grow.
      const style = doc.defaultView?.getComputedStyle(doc.body);
      const margin = style ? parseFloat(style.marginTop) + parseFloat(style.marginBottom) : 0;
      setHeight(Math.max(80, Math.ceil(doc.body.getBoundingClientRect().height + margin)));
    };
    const onLoad = () => {
      measure();
      const body = frame.contentDocument?.body;
      if (body) {
        observer = new ResizeObserver(measure);
        observer.observe(body);
      }
    };
    frame.addEventListener("load", onLoad);
    return () => {
      frame.removeEventListener("load", onLoad);
      observer?.disconnect();
    };
  }, [srcDoc]);

  return (
    <iframe
      ref={ref}
      title="Email content"
      srcDoc={srcDoc}
      // allow-same-origin (without allow-scripts) lets us measure height; no script can run.
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className="block w-full rounded-xl border bg-white"
      style={{ height }}
    />
  );
}
