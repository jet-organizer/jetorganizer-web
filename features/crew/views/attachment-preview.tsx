"use client";

import { Button, Modal, Spinner } from "@heroui/react";
import { ChevronLeft, ChevronRight, Download, FileWarning, Printer, ZoomIn, ZoomOut } from "lucide-react";
import Image from "next/image";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Attachment } from "../models/record";
import { loadAttachment, saveAttachment } from "./attachment-file";

function Loading() {
  return <div className="absolute inset-0 grid place-items-center"><Spinner aria-label="Loading preview" /></div>;
}

type Preview = { pdf: PDFDocumentProxy } | { src: string; name: string };

function PreviewPage({ preview, page, zoom, onError }: {
  preview: Preview; page: number; zoom: number; onError: (failed: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState<number>();
  const viewport = useRef<HTMLDivElement>(null);
  const lastZoom = useRef(zoom);

  useLayoutEffect(() => {
    const view = viewport.current;
    if (!view || !ratio) return;
    // Keep the same part of the page in view when changing magnification.
    const scale = zoom / lastZoom.current;
    view.scrollLeft = (view.scrollLeft + view.clientWidth / 2) * scale - view.clientWidth / 2;
    view.scrollTop = (view.scrollTop + view.clientHeight / 2) * scale - view.clientHeight / 2;
    lastZoom.current = zoom;
  }, [ratio, zoom]);

  useEffect(() => {
    if (!("pdf" in preview)) return;
    const { pdf } = preview;
    let cancelled = false;
    let render: RenderTask | undefined;
    async function draw() {
      const sheet = await pdf.getPage(page);
      const target = canvas.current;
      if (cancelled || !target) return;
      const { width, height } = sheet.getViewport({ scale: 1 });
      // Bound the canvas size independently of the physical page size and zoom.
      const viewport = sheet.getViewport({ scale: 2600 / Math.max(width, height) });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      render = sheet.render({ canvas: target, viewport });
      await render.promise;
      if (!cancelled) setRatio(width / height);
    }
    draw().catch(() => { if (!cancelled) onError(true); });
    return () => { cancelled = true; render?.cancel(); };
  }, [preview, page, onError]);

  return (
    <div ref={viewport} className="absolute inset-0 flex overflow-auto overscroll-contain [container-type:size]">
      {!ratio && <Loading />}
      <div className="relative m-auto shrink-0" style={{
        width: ratio ? `calc(min(100cqw - 32px, (100cqh - 32px) * ${ratio}) * ${zoom / 100})` : "100%",
        aspectRatio: ratio,
        visibility: ratio ? "visible" : "hidden",
      }}>
        {"pdf" in preview ? (
          <canvas ref={canvas} role="img" aria-label={`Page ${page} of ${preview.pdf.numPages}`}
            className="h-full w-full shadow-sm" />
        ) : (
          <Image fill unoptimized loading="eager" src={preview.src} alt={preview.name}
            className="object-contain" onError={() => onError(true)}
            onLoad={({ currentTarget }) => setRatio(currentTarget.naturalWidth / currentTarget.naturalHeight)} />
        )}
      </div>
    </div>
  );
}

type Props = {
  files: (Attachment | File)[];
  initialIndex?: number;
  close: () => void;
};

export function AttachmentPreview({ files, initialIndex = 0, close }: Props) {
  const [index, setIndex] = useState(initialIndex);
  const file = files[index];
  const count = files.length;

  useEffect(() => {
    if (count < 2) return;
    function navigate(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const step = event.key === "ArrowLeft" ? -1 : 1;
      setIndex(current => Math.max(0, Math.min(current + step, count - 1)));
    }
    document.addEventListener("keydown", navigate);
    return () => document.removeEventListener("keydown", navigate);
  }, [count]);

  if (!file) return null;
  return (
    <Modal.Backdrop isOpen onOpenChange={open => { if (!open) close(); }}>
      <Modal.Container placement="center" scroll="inside" className="p-2 sm:p-6">
        <Modal.Dialog className="h-[90dvh] max-w-[960px] rounded-[13px] border border-border p-0">
          <Modal.CloseTrigger aria-label="Close preview" />
          <Modal.Header className="min-w-0 gap-2 border-b border-separator py-3 pr-14 pl-4 sm:flex-row sm:items-center sm:gap-4 sm:pr-16">
            <div className="min-w-0 flex-1 space-y-0.5" aria-live="polite" aria-atomic="true">
              <Modal.Heading title={file.name} className="truncate text-sm">{file.name}</Modal.Heading>
              <p className="text-xs text-muted">Attachment preview · {Math.ceil(file.size / 1024)} KB</p>
            </div>
            {count > 1 && (
              <div role="group" aria-label="Attachments" className="flex shrink-0 items-center gap-2">
                <Button isIconOnly type="button" variant="outline" size="sm" className="rounded-lg"
                  aria-label="Previous attachment" aria-keyshortcuts="ArrowLeft"
                  isDisabled={index === 0} onPress={() => setIndex(index - 1)}>
                  <ChevronLeft aria-hidden size={17} />
                </Button>
                <span aria-live="polite" aria-atomic="true" className="text-[13px] font-medium tabular-nums">
                  File {index + 1} of {count}
                </span>
                <Button isIconOnly type="button" variant="outline" size="sm" className="rounded-lg"
                  aria-label="Next attachment" aria-keyshortcuts="ArrowRight"
                  isDisabled={index === count - 1} onPress={() => setIndex(index + 1)}>
                  <ChevronRight aria-hidden size={17} />
                </Button>
              </div>
            )}
          </Modal.Header>
          <PreviewContent key={index} file={file} />
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

type GeneratedPdf = { documentUrl: string; name: string; recheckAccess?: boolean };

async function loadPreview(file: Attachment | File | GeneratedPdf, signal: AbortSignal) {
  if (!("documentUrl" in file)) return loadAttachment(file, signal);
  const response = await fetch(file.documentUrl, { signal, cache: "no-store", redirect: "error" });
  if (!response.ok || response.headers.get("Content-Type") !== "application/pdf") throw new Error("Unavailable");
  return response.blob();
}

function PrintButton({ pdf, authorize }: { pdf: Blob; authorize: (action: () => void) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const target = frame.current;
    if (!target) return;
    const url = URL.createObjectURL(pdf);
    target.src = url;
    return () => URL.revokeObjectURL(url);
  }, [pdf]);
  return <>
    <iframe ref={frame} title="Printable logbook" aria-hidden tabIndex={-1}
      className="pointer-events-none absolute size-px opacity-0"
      onLoad={() => { if (frame.current?.src.startsWith("blob:")) setReady(true); }} />
    <Button type="button" variant="outline" size="sm" isDisabled={!ready}
      onPress={() => authorize(() => frame.current?.contentWindow?.print())}>
      <Printer size={15} aria-hidden />Print
    </Button>
  </>;
}

export function PreviewContent({ file, documentAction }: {
  file: Attachment | File | GeneratedPdf;
  documentAction?: (pdf: Blob) => React.ReactNode;
}) {
  const [attachment, setAttachment] = useState<Blob>();
  const [preview, setPreview] = useState<Preview>();
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [accessLost, setAccessLost] = useState(false);
  const checking = useRef<AbortController | null>(null);

  async function authorize(action: () => void) {
    if ("documentUrl" in file && file.recheckAccess) {
      if (checking.current || accessLost) return;
      const controller = new AbortController();
      checking.current = controller;
      try {
        const result = await fetch(file.documentUrl, {
          method: "HEAD", cache: "no-store", redirect: "error", signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!result.ok) return setAccessLost(true);
      } catch {
        if (!controller.signal.aborted) setAccessLost(true);
        return;
      } finally {
        checking.current = null;
      }
    }
    action();
  }

  const pages = preview && "pdf" in preview ? preview.pdf.numPages : 1;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let task: PDFDocumentLoadingTask | undefined;
    let src: string | undefined;
    async function open() {
      const blob = await loadPreview(file, signal);
      if (signal.aborted) return;
      setAttachment(blob);
      if (blob.type !== "application/pdf") {
        src = URL.createObjectURL(blob);
        setPreview({ src, name: file.name });
        return;
      }
      const [pdfjs, data] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), blob.arrayBuffer()]);
      if (signal.aborted) return;
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).href;
      task = pdfjs.getDocument({ data, useWasm: false, useSystemFonts: true });
      const pdf = await task.promise;
      if (!signal.aborted) setPreview({ pdf });
    }
    open().catch(() => { if (!signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      checking.current?.abort();
      if (src) URL.revokeObjectURL(src);
      void task?.destroy();
    };
  }, [file]);

  return (
    <>
      <Modal.Body className="relative m-0! overflow-hidden bg-surface-secondary p-0">
        {accessLost ? <p role="alert" className="grid h-full place-content-center p-5 text-center text-sm">
          Unable to verify the current revision and your access. Reopen the logbook.
        </p> : failed ? (
          <div role="alert" className="grid h-full place-content-center justify-items-center gap-3 p-5 text-center">
            <FileWarning aria-hidden size={28} />
            <p>{attachment ? "This file can’t be previewed." : "Couldn’t open this file. Try reopening the document."}</p>
          </div>
        ) : !preview ? <Loading /> : (
          <PreviewPage key={page} preview={preview} page={page} zoom={zoom} onError={setFailed} />
        )}
      </Modal.Body>
      <Modal.Footer className="mt-0! flex-wrap justify-center gap-3 border-t border-separator p-3 sm:gap-x-5">
        {pages > 1 && !failed && (
          <div className="flex items-center gap-1">
            <Button isIconOnly type="button" variant="ghost" size="sm" aria-label="Previous page"
              isDisabled={page === 1} onPress={() => setPage(page - 1)}><ChevronLeft size={17} /></Button>
            <span className="text-xs tabular-nums" aria-live="polite">Page {page} of {pages}</span>
            <Button isIconOnly type="button" variant="ghost" size="sm" aria-label="Next page"
              isDisabled={page === pages} onPress={() => setPage(page + 1)}><ChevronRight size={17} /></Button>
          </div>
        )}
        {!failed && <div className="flex items-center gap-1">
          <Button isIconOnly type="button" variant="ghost" size="sm" aria-label="Zoom out"
            isDisabled={!preview || zoom === 100} onPress={() => setZoom(zoom - 25)}><ZoomOut size={17} /></Button>
          <Button type="button" variant="ghost" size="sm" aria-label={`Reset zoom, currently ${zoom}%`} className="tabular-nums"
            isDisabled={!preview} onPress={() => setZoom(100)}>{zoom}%</Button>
          <Button isIconOnly type="button" variant="ghost" size="sm" aria-label="Zoom in"
            isDisabled={!preview || zoom === 300} onPress={() => setZoom(zoom + 25)}><ZoomIn size={17} /></Button>
        </div>}
        {"documentUrl" in file && attachment && !accessLost && <PrintButton pdf={attachment} authorize={authorize} />}
        {("id" in file || "documentUrl" in file) && <Button size="sm" type="button"
          variant={"documentUrl" in file ? "primary" : "outline"} className="gap-2 rounded-lg sm:ml-auto"
          isDisabled={!attachment || accessLost} onPress={() => attachment && authorize(() => saveAttachment(file.name, attachment))}>
          <Download size={15} aria-hidden />{"documentUrl" in file ? "Download PDF" : "Download"}
        </Button>}
        {"documentUrl" in file && attachment && preview && !failed && !accessLost && documentAction?.(attachment)}
      </Modal.Footer>
    </>
  );
}
